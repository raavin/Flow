import { ProfileAvatar } from '@/components/profile-avatar'
import { lazy, Suspense, useEffect } from 'react'
import { ListingImage } from '@/components/listing-image'
import { DeferredSection } from '@/components/deferred-section'
import { listingDetailRoute, sellerProfileRoute, businessProfileRoute } from '@/route-definitions'
import { ContactSeller } from '@/components/contact-seller'
import { AppDialog } from '@/components/app-dialog'
import { ListingGallery } from '@/components/listing-gallery'
import { fetchPublicListingDetail, listingPhotos, type ListingDisplay } from '@/lib/listing-detail'
import { browseFlow, type PublicPerson } from '@/lib/public-browse'
import { publicListingRoute } from '@/public-routes'
import { SaveButton, ShareButton } from '@/components/public/cards'
import { DELIVERY_METHODS, priceText } from '@/lib/marketplace-model'
import { featureError } from '@/lib/supplier-requests'
const ApplyTemplateDialog = lazy(() =>
  import('@/components/apply-template-dialog').then((m) => ({ default: m.ApplyTemplateDialog })),
)
const MoneyEntryForm = lazy(() =>
  import('@/components/money-entry-form').then((m) => ({ default: m.MoneyEntryForm })),
)
const PublicListingReviews = lazy(() =>
  import('./public-marketplace').then((m) => ({ default: m.PublicListingReviews })),
)
const PublicListingList = lazy(() =>
  import('./public-marketplace').then((m) => ({ default: m.PublicListingList })),
)
import { listingTemplateBlocks } from '@/lib/apply-template'
import { useState } from 'react'
import { ChevronLeft, MapPin, RotateCcw, Truck } from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppCard, AppPanel, AppSelect, AppTextarea, SectionHeading } from '@superapp/ui'

import { fetchMarketplaceProjects } from '@/lib/marketplace'
import {
  fetchBusinessListings,
  fetchListingDetail,
  fetchListingImages,
  fetchMoreFromSeller,
  fetchSellerPublicProfile,
  hasPurchasedListing,
} from '@/lib/marketplace'
import { addToCart } from '@/lib/cart'
import {
  checkCanReview,
  createReview,
  fetchListingReviews,
  fetchSellerReviews,
  formatRating,
  respondToReview,
} from '@/lib/reviews'
import { useAppStore } from '@/hooks/useAppStore'

// ─── Shared components ────────────────────────────────────────────────────────

function StarDisplay({ rating, size = 'sm' }: { rating: number; size?: 'sm' | 'lg' }) {
  const full = Math.floor(rating)
  const hasHalf = rating - full >= 0.4 && rating - full < 0.9
  const empty = 5 - full - (hasHalf ? 1 : 0)
  const cls = size === 'lg' ? 'text-base' : 'text-xs'
  return (
    <span className={`${cls} text-ink/70`} aria-label={`${rating.toFixed(1)} stars`}>
      {'★'.repeat(full)}
      {hasHalf ? '½' : ''}
      {'☆'.repeat(empty)}
    </span>
  )
}

function StarPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          className={`text-2xl transition ${n <= value ? 'text-ink' : 'text-ink/20'} hover:text-ink`}
          onClick={() => onChange(n)}
          aria-label={`${n} star${n !== 1 ? 's' : ''}`}
        >
          ★
        </button>
      ))}
    </div>
  )
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-AU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

function timeAgo(iso: string) {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d`
  return formatDate(iso)
}

const ListingPublicEvents = lazy(() =>
  import('./public-events').then((m) => ({ default: m.ListingPublicEvents })),
)



// ─── Reviews list ─────────────────────────────────────────────────────────────

function ReviewsList({
  listingId,
  sellerId,
  showRespondButton,
}: {
  listingId: string
  sellerId: string
  showRespondButton: boolean
}) {
  const { session } = useAppStore()
  const queryClient = useQueryClient()
  const reviewsQuery = useQuery({
    queryKey: ['listing-reviews', listingId],
    queryFn: () => fetchListingReviews(listingId),
  })
  const [respondingTo, setRespondingTo] = useState<string | null>(null)
  const [responseText, setResponseText] = useState('')

  const respondMutation = useMutation({
    mutationFn: ({ reviewId, body }: { reviewId: string; body: string }) =>
      respondToReview(reviewId, body),
    onSuccess: () => {
      setRespondingTo(null)
      setResponseText('')
      void queryClient.invalidateQueries({
        queryKey: ['listing-reviews', listingId],
      })
      void queryClient.invalidateQueries({
        queryKey: ['seller-reviews', sellerId],
      })
    },
  })

  const reviews = reviewsQuery.data ?? []
  const isSeller = session?.user.id === sellerId

  if (!reviews.length) {
    return <AppPanel className="text-sm text-ink/60">No reviews yet.</AppPanel>
  }

  return (
    <div className="space-y-5">
      {reviews.map((review) => (
        <div key={review.id} className="space-y-3">
          {/* Reviewer message */}
          <div className="flex gap-3">
            <ProfileAvatar profileId={review.reviewerId} label={review.reviewerDisplayName || review.reviewerHandle || '?'} size={32} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm text-ink/55">
                <span className="font-extrabold text-ink">
                  {review.reviewerDisplayName ||
                    (review.reviewerHandle ? `@${review.reviewerHandle}` : 'Buyer')}
                </span>
                <span>·</span>
                <StarDisplay rating={review.rating} />
                <span>·</span>
                <span>{timeAgo(review.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm text-ink/80 leading-relaxed">{review.body}</p>
            </div>
          </div>

          {/* Seller reply */}
          {review.responseBody ? (
            <div className="flex gap-3 pl-6">
              <ProfileAvatar profileId={review.sellerId} label="Seller" size={32} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm text-ink/55">
                  <span className="font-extrabold text-ink">Shop owner</span>
                  {review.responseAt ? (
                    <>
                      <span>·</span>
                      <span>{timeAgo(review.responseAt)}</span>
                    </>
                  ) : null}
                </div>
                <p className="mt-1 text-sm text-ink/75 leading-relaxed">{review.responseBody}</p>
              </div>
            </div>
          ) : isSeller && showRespondButton ? (
            respondingTo === review.id ? (
              <div className="flex gap-3 pl-6">
                <ProfileAvatar profileId={review.sellerId} label="Seller" size={32} />
                <div className="min-w-0 flex-1 space-y-2">
                  <AppTextarea
                    value={responseText}
                    onChange={(e) => setResponseText(e.target.value)}
                    className="min-h-20 text-sm"
                    placeholder="Write a response..."
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <AppButton
                      disabled={!responseText.trim() || respondMutation.isPending}
                      onClick={() =>
                        respondMutation.mutate({
                          reviewId: review.id,
                          body: responseText.trim(),
                        })
                      }
                    >
                      {respondMutation.isPending ? 'Saving…' : 'Post response'}
                    </AppButton>
                    <AppButton
                      variant="ghost"
                      onClick={() => {
                        setRespondingTo(null)
                        setResponseText('')
                      }}
                    >
                      Cancel
                    </AppButton>
                  </div>
                </div>
              </div>
            ) : (
              <button
                type="button"
                className="pl-6 text-xs text-ink/50 hover:text-ink hover:underline"
                onClick={() => setRespondingTo(review.id)}
              >
                Reply
              </button>
            )
          ) : null}
        </div>
      ))}
    </div>
  )
}

// ─── Write review ─────────────────────────────────────────────────────────────

function WriteReviewSection({
  listingId,
  sellerId,
  listingTitle,
}: {
  listingId: string
  sellerId: string
  listingTitle?: string
}) {
  const { session } = useAppStore()
  const queryClient = useQueryClient()
  const [rating, setRating] = useState(5)
  const [body, setBody] = useState('')

  const canReviewQuery = useQuery({
    queryKey: ['can-review', listingId, session?.user.id],
    queryFn: () => checkCanReview(listingId, session!.user.id),
    enabled: Boolean(session?.user.id),
  })

  const submitMutation = useMutation({
    mutationFn: () =>
      createReview({
        listingId,
        orderId: canReviewQuery.data!.orderId!,
        sellerId,
        reviewerId: session!.user.id,
        rating,
        body,
        listingTitle,
      }),
    onSuccess: () => {
      setBody('')
      setRating(5)
      void queryClient.invalidateQueries({
        queryKey: ['listing-reviews', listingId],
      })
      void queryClient.invalidateQueries({ queryKey: ['listing', listingId] })
    },
  })

  if (!session) return null
  if (canReviewQuery.isPending) return null
  if (canReviewQuery.data?.alreadyReviewed) {
    return (
      <AppPanel tone="teal" className="text-sm text-ink/70">
        You've already reviewed this listing.
      </AppPanel>
    )
  }
  if (!canReviewQuery.data?.canReview) return null

  return (
    <AppCard className="space-y-4">
      <SectionHeading eyebrow="Your review" title="Write a review" />
      <StarPicker value={rating} onChange={setRating} />
      <AppTextarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        className="min-h-28"
        aria-label="Review"
        placeholder="What was it like? Be honest and specific."
      />
      <AppButton
        disabled={!body.trim() || submitMutation.isPending}
        onClick={() => submitMutation.mutate()}
      >
        {submitMutation.isPending ? 'Submitting…' : 'Submit review'}
      </AppButton>
    </AppCard>
  )
}

// ─── More from seller grid ────────────────────────────────────────────────────

function MoreFromSeller({
  sellerId,
  excludeId,
  sellerName,
}: {
  sellerId: string
  excludeId: string
  sellerName: string
}) {
  const moreQuery = useQuery({
    queryKey: ['more-from-seller', sellerId, excludeId],
    queryFn: () => fetchMoreFromSeller(sellerId, excludeId, 4),
    enabled: Boolean(sellerId),
  })
  const items = moreQuery.data ?? []
  if (!items.length) return null

  return (
    <AppCard className="space-y-4">
      <p className="text-sm font-semibold text-ink">More from {sellerName}</p>
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
        {items.map((item) => {
          const path = item.coverImagePath
          return (
            <Link
              key={item.id}
              to="/app/marketplace/listings/$listingId"
              params={{ listingId: item.id }}
              className="group"
            >
              <div className="aspect-square bg-cloud border border-border overflow-hidden">
                {path ? (
                  <ListingImage
                    path={path}
                    loading="lazy"
                    decoding="async"
                    alt={item.title}
                    className="h-full w-full object-cover group-hover:scale-[1.03] transition"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center">
                    <span className="text-xs text-ink/30 uppercase tracking-widest">No image</span>
                  </div>
                )}
              </div>
              <p className="mt-1.5 text-xs font-medium text-ink line-clamp-2 group-hover:underline">
                {item.title}
              </p>
              <p className="text-xs text-ink/55">{item.priceLabel}</p>
            </Link>
          )
        })}
      </div>
    </AppCard>
  )
}

// ─── Listing detail ───────────────────────────────────────────────────────────

export function ListingDetailPage() {
  const { listingId } = listingDetailRoute.useParams()
  return <ListingDetailView key={listingId} listingId={listingId} />
}

export function PublicListingDetailPage() {
  const { listingId } = publicListingRoute.useParams()
  return <ListingDetailView key={listingId} listingId={listingId} publicView />
}

export function ListingDetailView({
  listingId,
  publicView = false,
}: {
  listingId: string
  publicView?: boolean
}) {
  const { session } = useAppStore()
  const queryClient = useQueryClient()
  const [projectOpen, setProjectOpen] = useState(false)
  const listingPath = publicView
    ? `/marketplace/${listingId}`
    : `/app/marketplace/listings/${listingId}`
  const listingQuery = useQuery<ListingDisplay | null>({
    queryKey: session ? ['listing', listingId] : ['public-listing-detail', listingId],
    queryFn: () => (session ? fetchListingDetail(listingId) : fetchPublicListingDetail(listingId)),
  })
  const imagesQuery = useQuery({
    queryKey: ['listing-images', listingId],
    queryFn: () => fetchListingImages(listingId),
    enabled: !!session && !!listingQuery.data && (!publicView || listingQuery.data.is_published),
  })
  const sellerQuery = useQuery({
    queryKey: [session ? 'seller-profile' : 'public-seller-profile', listingQuery.data?.owner_id],
    queryFn: async () => {
      if (session) return fetchSellerPublicProfile(listingQuery.data!.owner_id)
      const seller = (
        await browseFlow<PublicPerson>('sellers', { id: listingQuery.data!.owner_id })
      )[0]
      return seller ? { businessName: seller.name || seller.handle } : null
    },
    enabled: Boolean(listingQuery.data?.owner_id),
  })
  const projectsQuery = useQuery({
    queryKey: ['marketplace-projects', session?.user.id],
    queryFn: () => fetchMarketplaceProjects(session!.user.id),
    enabled: !!session && projectOpen,
  })
  const purchaseQuery = useQuery({
    queryKey: ['has-purchased', listingId],
    queryFn: () => hasPurchasedListing(listingId),
    enabled:
      Boolean(session) &&
      Boolean(listingQuery.data?.kind === 'template' && (listingQuery.data?.price_cents ?? 0) > 0),
  })
  const [projectId, setProjectId] = useState('')
  const [budgetOpen, setBudgetOpen] = useState(false)
  const [moneyNotice, setMoneyNotice] = useState('')
  const [useTemplate, setUseTemplate] = useState(false)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [deliveryOpen, setDeliveryOpen] = useState(false)

  const addToCartMutation = useMutation({
    mutationFn: () =>
      addToCart({
        ownerId: session!.user.id,
        listingId,
        linkedProjectId: projectId || null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] })
    },
  })

  const listing = listingQuery.data
  if (!listing || (publicView && !listing.is_published))
    return (
      <AppCard className="p-8 text-center text-sm text-ink/60">
        {listingQuery.isPending
          ? 'Loading listing…'
          : listingQuery.isError
            ? 'Could not load this listing. Try again.'
            : 'This listing is unavailable.'}
        {listingQuery.isError && (
          <AppButton variant="secondary" onClick={() => void listingQuery.refetch()}>
            Try again
          </AppButton>
        )}
        <Link
          to={publicView ? '/marketplace' : '/app/marketplace'}
          className="mt-4 block underline"
        >
          Marketplace
        </Link>
      </AppCard>
    )

  const seller = sellerQuery.data
  const images = listingPhotos(
    listing.photos ?? imagesQuery.data ?? [],
    listing.cover_image_path,
    listing.title,
  )
  const milestoneCount = listing.template_payload?.milestones?.length ?? 0
  const taskCount = listing.template_payload?.tasks?.length ?? 0
  const avgRating = listing.review_count > 0 ? listing.rating_sum / listing.review_count : 0
  const isFreeTemplate = listing.kind === 'template' && listing.pricing_mode === 'free'
  const canImport =
    Boolean(session && listing.template_payload) && (isFreeTemplate || purchaseQuery.data === true)

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <Link
          to={publicView ? '/marketplace' : '/app/marketplace'}
          className="inline-flex items-center gap-1 text-sm text-ink/65 hover:text-ink"
        >
          <ChevronLeft className="h-4 w-4" />
          Marketplace
        </Link>
        {listing.is_published && <ShareButton path={`/marketplace/${listing.id}`} />}
      </div>

      {/* Main two-column layout */}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        {/* Left: gallery */}
        <AppCard>
          <ListingGallery images={images} title={listing.title} />
          {imagesQuery.isError && (
            <p role="alert" className="mt-3 text-sm text-danger">
              Some photos could not load.{' '}
              <button onClick={() => void imagesQuery.refetch()} className="underline">
                Try again
              </button>
            </p>
          )}
        </AppCard>

        {/* Right: buy column */}
        <div className="space-y-4">
          <AppCard className="space-y-4">
            {/* Category + title */}
            <div>
              <p className="ui-eyebrow">
                {listing.kind} · {listing.category}
              </p>
              <h1 className="mt-1 text-2xl font-light tracking-tight text-ink leading-snug">
                {listing.title}
              </h1>
            </div>

            {/* Seller + rating */}
            <div className="flex flex-wrap items-center gap-3">
              {listing.owner_id ? (
                <Link
                  to={publicView ? '/sellers/$sellerId' : '/app/marketplace/seller/$sellerId'}
                  params={{ sellerId: listing.owner_id }}
                >
                  <p className="text-sm font-medium text-ink hover:underline">
                    {seller?.businessName ??
                      (sellerQuery.isPending ? 'Loading seller…' : 'View seller')}
                  </p>
                </Link>
              ) : (
                <p className="text-sm text-ink/60">Flow template</p>
              )}
              {listing.review_count > 0 ? (
                <span className="flex items-center gap-1 text-sm text-ink/65">
                  <StarDisplay rating={avgRating} />
                  <span className="text-xs">({listing.review_count})</span>
                </span>
              ) : null}
            </div>

            {/* Returns */}
            {listing.return_policy ? (
              <p className="flex items-center gap-1.5 text-sm text-ink/70">
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                {listing.return_policy}
              </p>
            ) : null}

            {/* Location */}
            {listing.location_label ? (
              <p className="flex items-center gap-1.5 text-xs text-ink/50">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {listing.location_label}
              </p>
            ) : null}

            {/* Price */}
            <p className="text-2xl font-semibold text-ink">
              {listing.price_label ||
                priceText(listing.pricing_mode, listing.price_cents, listing.currency_code)}
            </p>

            {/* Project data loads only when someone chooses to link this item. */}
            {session && (
              <button
                type="button"
                className="text-sm underline"
                aria-expanded={projectOpen}
                onClick={() => {
                  setProjectOpen((v) => !v)
                  if (projectOpen) {
                    setProjectId('')
                    addToCartMutation.reset()
                  }
                }}
              >
                Link to a project
              </button>
            )}
            {projectOpen && projectsQuery.isPending && (
              <p role="status" className="text-sm">
                Loading projects…
              </p>
            )}
            {projectOpen && projectsQuery.isError && (
              <p role="alert" className="text-sm text-danger">
                Could not load projects.{' '}
                <button onClick={() => void projectsQuery.refetch()} className="underline">
                  Try again
                </button>
              </p>
            )}
            {projectOpen && projectsQuery.data?.length ? (
              <AppSelect
                aria-label="Project"
                value={projectId}
                onChange={(e) => {
                  setProjectId(e.target.value)
                  addToCartMutation.reset()
                }}
              >
                <option value="">Link to a project (optional)</option>
                {(projectsQuery.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </AppSelect>
            ) : null}

            {projectOpen && projectsQuery.isSuccess && !projectsQuery.data.length && (
              <p className="text-sm text-ink/65">
                No projects yet.{' '}
                <Link to="/app/projects" className="underline">
                  Create a project
                </Link>
              </p>
            )}
            {/* CTA */}
            {listing.owner_id && (
              <ContactSeller
                sellerId={listing.owner_id}
                title={listing.title}
                label={listing.pricing_mode === 'quote' ? 'Ask for a price' : 'Message seller'}
                returnTo={listingPath}
              />
            )}
            {listing.owner_id && (
              <p className="text-sm text-ink/65">
                {listing.seller_type === 'business' ? 'Business seller' : 'Individual seller'} ·{' '}
                {listing.delivery_method === 'arrange'
                  ? 'Arrange with seller'
                  : DELIVERY_METHODS[listing.delivery_method]}
              </p>
            )}
            <p className="text-xs text-ink/65">
              {isFreeTemplate
                ? 'Use this template to add its steps to your plan.'
                : listing.owner_id
                  ? listing.pricing_mode === 'free'
                    ? listing.delivery_method === 'online'
                      ? 'Contact the seller for access.'
                      : listing.delivery_method === 'in_person' || listing.kind === 'experience'
                        ? 'Contact the seller to arrange a time.'
                        : 'Arrange collection or delivery with the seller.'
                    : 'Arrange payment and delivery with the seller. Flow does not process or protect payments.'
                  : 'This is a sample listing. Purchase and delivery are not available.'}
            </p>
            {projectOpen && projectId ? (
              <AppButton
                variant="secondary"
                disabled={!session || addToCartMutation.isPending || addToCartMutation.isSuccess}
                onClick={() => addToCartMutation.mutate()}
                className="w-full justify-center"
              >
                {addToCartMutation.isPending
                  ? 'Saving…'
                  : addToCartMutation.isSuccess
                    ? 'Saved'
                    : 'Save to project'}
              </AppButton>
            ) : (
              <SaveButton kind="listings" id={listingId} />
            )}

            {listing.kind === 'template' ? (
              <div className="space-y-1">
                {!session ? (
                  <Link
                    to="/signin"
                    search={{ returnTo: listingPath }}
                    className="ui-button ui-button--primary w-full justify-center"
                  >
                    Use template
                  </Link>
                ) : (
                  <AppButton
                    variant="primary"
                    disabled={!canImport}
                    onClick={() => setUseTemplate(true)}
                    className="w-full justify-center"
                  >
                    Use template
                  </AppButton>
                )}
                {session && isFreeTemplate && !listing.template_payload && (
                  <p className="text-sm text-ink/65">No template steps provided.</p>
                )}
                {!canImport && session && !isFreeTemplate ? (
                  <p className="text-center text-xs text-ink/50">
                    {listing.owner_id
                      ? 'Contact the creator for access'
                      : 'Sample template; access is unavailable.'}
                  </p>
                ) : null}
              </div>
            ) : null}

            {useTemplate && listing.template_payload && (
              <Suspense fallback={<p role="status">Opening template…</p>}>
                <ApplyTemplateDialog
                  template={{
                    id: listing.id,
                    title: listing.title,
                    blocks: listingTemplateBlocks(listing.template_payload),
                  }}
                  onClose={() => setUseTemplate(false)}
                />
              </Suspense>
            )}
            {projectId && (
              <AppButton
                variant="secondary"
                onClick={() => setBudgetOpen(true)}
                className="w-full justify-center"
              >
                Add to budget
              </AppButton>
            )}
            {moneyNotice && (
              <p role="status" className="text-sm">
                {moneyNotice}
              </p>
            )}
            {addToCartMutation.error && <p role="alert" className="text-danger">{featureError(addToCartMutation.error)}</p>}
            {budgetOpen && (
              <AppDialog title="Add to budget" onClose={() => setBudgetOpen(false)}>
                {listing.currency_code !== 'AUD' && (
                  <p className="mb-4 text-sm">
                    This listing is priced in {listing.currency_code}. Enter your estimate in AUD
                    for the project budget.
                  </p>
                )}
                <Suspense fallback={<p role="status">Loading form…</p>}>
                  <MoneyEntryForm
                    listingId={listingId}
                    projectId={projectId}
                    defaultTitle={listing.title}
                    defaultCounterparty={seller?.businessName}
                    defaultEstimateCents={
                      listing.pricing_mode === 'quote' || listing.currency_code !== 'AUD'
                        ? undefined
                        : listing.price_cents
                    }
                    onCancel={() => setBudgetOpen(false)}
                    onSaved={() => {
                      setBudgetOpen(false)
                      setMoneyNotice('Cost added to your project budget.')
                    }}
                  />
                </Suspense>
              </AppDialog>
            )}

            <Link
              to={publicView ? '/saved' : '/app/marketplace/cart'}
              className="ui-button ui-button--ghost w-full justify-center"
            >
              Saved items
            </Link>
          </AppCard>

          {/* Accordion: item details */}
          <AppCard className="space-y-0">
            <button
              type="button"
              className="flex w-full items-center justify-between py-1 text-sm font-semibold text-ink"
              aria-expanded={detailsOpen}
              onClick={() => setDetailsOpen((v) => !v)}
            >
              <span>Item details</span>
              <span className="text-ink/40">{detailsOpen ? '▲' : '▼'}</span>
            </button>
            {detailsOpen ? (
              <div className="mt-3 space-y-3 text-sm text-ink/75">
                {listing.item_condition !== 'not_applicable' && (
                  <p>
                    Condition:{' '}
                    {listing.item_condition === 'new'
                      ? 'New'
                      : listing.item_condition === 'used'
                        ? 'Used'
                        : 'Refurbished'}
                  </p>
                )}
                {listing.description ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{listing.description}</p>
                ) : listing.summary ? (
                  <p className="leading-relaxed">{listing.summary}</p>
                ) : null}
                {listing.kind === 'template' && (milestoneCount > 0 || taskCount > 0) ? (
                  <div className="space-y-3 pt-1">
                    {milestoneCount > 0 ? (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink/40 mb-1.5">
                          {milestoneCount} timeline block
                          {milestoneCount !== 1 ? 's' : ''}
                        </p>
                        <ul className="space-y-1">
                          {listing.template_payload!.milestones!.map((m, i) => (
                            <li key={i} className="flex items-center gap-2 text-sm text-ink/70">
                              <span className="h-1.5 w-1.5 rounded-full bg-teal/60 shrink-0" />
                              {m.title}
                              <span className="text-ink/35 text-xs">{m.lane}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                    {taskCount > 0 ? (
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wider text-ink/40 mb-1.5">
                          {taskCount} task{taskCount !== 1 ? 's' : ''}
                        </p>
                        <ul className="space-y-1">
                          {listing.template_payload!.tasks!.map((t, i) => (
                            <li key={i} className="flex items-center gap-2 text-sm text-ink/70">
                              <span className="h-1.5 w-1.5 rounded-full bg-ink/25 shrink-0" />
                              {t.title}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
          </AppCard>

          {/* Accordion: delivery & policies */}
          <AppCard className="space-y-0">
            <button
              type="button"
              className="flex w-full items-center justify-between py-1 text-sm font-semibold text-ink"
              aria-expanded={deliveryOpen}
              onClick={() => setDeliveryOpen((v) => !v)}
            >
              <span>Delivery &amp; policies</span>
              <span className="text-ink/40">{deliveryOpen ? '▲' : '▼'}</span>
            </button>
            {deliveryOpen ? (
              <div className="mt-3 space-y-2 text-sm text-ink/75">
                {listing.fulfillment_days_min != null ? (
                  <p className="flex items-center gap-2">
                    <Truck className="h-3.5 w-3.5 shrink-0 text-ink/40" />
                    Delivery in {listing.fulfillment_days_min}
                    {listing.fulfillment_days_max &&
                    listing.fulfillment_days_max !== listing.fulfillment_days_min
                      ? `–${listing.fulfillment_days_max}`
                      : ''}{' '}
                    day{listing.fulfillment_days_min !== 1 ? 's' : ''}
                  </p>
                ) : null}
                {listing.fulfillment_notes ? <p>{listing.fulfillment_notes}</p> : null}
                {listing.return_policy ? (
                  <p className="flex items-center gap-2">
                    <RotateCcw className="h-3.5 w-3.5 shrink-0 text-ink/40" />
                    {listing.return_policy}
                  </p>
                ) : null}
                {!listing.fulfillment_days_min &&
                !listing.fulfillment_notes &&
                !listing.return_policy ? (
                  <p className="text-ink/40">No delivery details provided.</p>
                ) : null}
              </div>
            ) : null}
          </AppCard>
        </div>
      </div>

      {/* Reviews section */}
      <DeferredSection key={`events-${listingId}`} label="Events" minHeight={60}>
        <Suspense fallback={null}>
          <ListingPublicEvents listingId={listingId} />
        </Suspense>
      </DeferredSection>
      <DeferredSection key={listingId} label="Reviews" minHeight={220}>
        {!session ? (
          <Suspense fallback={<p role="status">Loading reviews…</p>}>
            <PublicListingReviews listingId={listingId} />
          </Suspense>
        ) : (
          <>
            <AppCard className="space-y-5">
              <div className="flex items-center justify-between">
                <SectionHeading
                  eyebrow="Reviews"
                  title={`${listing.review_count} review${listing.review_count !== 1 ? 's' : ''}${listing.review_count > 0 ? ` · ${formatRating(listing.rating_sum, listing.review_count)} ★` : ''}`}
                />
              </div>
              <ReviewsList
                listingId={listingId}
                sellerId={listing.owner_id}
                showRespondButton={session?.user.id === listing.owner_id}
              />
            </AppCard>

            {/* Write review (purchase-gated) */}
            {listing.owner_id && (
              <WriteReviewSection
                listingId={listingId}
                sellerId={listing.owner_id}
                listingTitle={listing.title}
              />
            )}
          </>
        )}
      </DeferredSection>
      {/* More from seller */}
      {listing.owner_id && (
        <DeferredSection key={`more-${listingId}`} label="More from this seller" minHeight={80}>
          {!session ? (
            <Suspense fallback={null}>
              <PublicListingList
                options={{ seller: listing.owner_id, exclude: listingId }}
                related
              />
            </Suspense>
          ) : (
            <MoreFromSeller
              sellerId={listing.owner_id}
              excludeId={listingId}
              sellerName={seller?.businessName ?? 'this seller'}
            />
          )}
        </DeferredSection>
      )}
    </div>
  )
}

// ─── Seller profile ───────────────────────────────────────────────────────────

export function SellerProfilePage() {
  const { sellerId } = sellerProfileRoute.useParams()
  const profileQuery = useQuery({
    queryKey: ['seller-profile', sellerId],
    queryFn: () => fetchSellerPublicProfile(sellerId),
  })
  const listingsQuery = useQuery({
    queryKey: ['business-listings', sellerId],
    queryFn: () => fetchBusinessListings(sellerId),
  })
  const reviewsQuery = useQuery({
    queryKey: ['seller-reviews', sellerId],
    queryFn: () => fetchSellerReviews(sellerId, 6),
  })

  const profile = profileQuery.data
  const listings = listingsQuery.data ?? []
  const reviews = reviewsQuery.data ?? []
  const avgRating =
    profile && profile.totalReviewCount > 0
      ? (profile.totalRatingSum / profile.totalReviewCount).toFixed(1)
      : null

  const yearsActive = profile?.memberSince
    ? Math.max(1, new Date().getFullYear() - new Date(profile.memberSince).getFullYear())
    : null

  return (
    <div className="space-y-4">
      <Link
        to="/app/marketplace"
        className="inline-flex items-center gap-1 text-sm text-ink/50 hover:text-ink"
      >
        <ChevronLeft className="h-4 w-4" />
        Marketplace
      </Link>

      {/* Seller card */}
      <AppCard className="space-y-4">
        <div className="flex flex-col items-center gap-3 text-center sm:flex-row sm:items-start sm:text-left">
          <ProfileAvatar profileId={sellerId} label={profile?.businessName || '?'} size={64} eager />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-semibold text-ink">
              {profile?.businessName ??
                (profileQuery.isPending ? 'Loading…' : 'Seller unavailable')}
            </h1>
            {profile?.serviceArea ? (
              <p className="text-sm text-ink/55 flex items-center justify-center gap-1 sm:justify-start">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {profile.serviceArea}
              </p>
            ) : null}
            {/* Stats row */}
            <div className="mt-3 flex flex-wrap items-center gap-4 text-sm justify-center sm:justify-start">
              {avgRating ? (
                <span className="flex items-center gap-1 font-semibold">
                  <span className="text-ink">★ {avgRating}</span>
                  <span className="text-ink/50">({profile?.totalReviewCount})</span>
                </span>
              ) : null}
              {profile?.totalSales ? (
                <span className="text-ink/65">
                  <span className="font-semibold text-ink">
                    {profile.totalSales.toLocaleString()}
                  </span>{' '}
                  sales
                </span>
              ) : null}
              {yearsActive ? (
                <span className="text-ink/65">
                  <span className="font-semibold text-ink">{yearsActive}</span> year
                  {yearsActive !== 1 ? 's' : ''} on Flow
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            {/* Message seller — opens DM */}
            <ContactSeller
              sellerId={sellerId}
              title={profile?.businessName ?? 'Marketplace enquiry'}
            />
          </div>
        </div>

        {profile?.availabilityNotes ? (
          <AppPanel tone="butter" className="text-sm text-ink/70">
            {profile.availabilityNotes}
          </AppPanel>
        ) : null}
      </AppCard>

      {/* Reviews preview */}
      {reviews.length > 0 ? (
        <AppCard className="space-y-4">
          <SectionHeading
            eyebrow="Reviews"
            title={`Shop reviews (${profile?.totalReviewCount ?? 0})`}
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {reviews.slice(0, 3).map((review) => (
              <div key={review.id} className="ui-panel space-y-2">
                <StarDisplay rating={review.rating} />
                <p className="text-sm text-ink/80 line-clamp-4">{review.body}</p>
                <p className="text-xs text-ink/45">
                  {review.reviewerDisplayName ||
                    (review.reviewerHandle ? `@${review.reviewerHandle}` : 'Buyer')}{' '}
                  · {formatDate(review.createdAt)}
                </p>
              </div>
            ))}
          </div>
        </AppCard>
      ) : null}

      {/* Listings grid */}
      <div className="space-y-2">
        <p className="text-sm font-semibold text-ink">Listings from this shop</p>
        {listings.length === 0 ? (
          <AppCard className="text-sm text-ink/60">No active listings yet.</AppCard>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {listings
              .filter((l) => l.is_published)
              .map((listing) => (
                <Link
                  key={listing.id}
                  to="/app/marketplace/listings/$listingId"
                  params={{ listingId: listing.id }}
                >
                  <AppCard className="h-full hover:-translate-y-0.5 transition space-y-1.5 bg-cloud">
                    <p className="text-xs font-semibold uppercase tracking-wider text-ink/40">
                      {listing.kind}
                    </p>
                    <h3 className="text-base font-medium text-ink">{listing.title}</h3>
                    <p className="text-sm text-ink/60 line-clamp-2">{listing.summary}</p>
                    <p className="text-sm font-semibold text-ink">
                      {listing.price_label ||
                        priceText(listing.pricing_mode, listing.price_cents, listing.currency_code)}
                    </p>
                  </AppCard>
                </Link>
              ))}
          </div>
        )}
      </div>
    </div>
  )
}

// Legacy business profile redirect
export function BusinessProfilePage() {
  const { ownerId } = businessProfileRoute.useParams()
  const navigate = useNavigate()
  useEffect(() => {
    void navigate({
      to: '/app/marketplace/seller/$sellerId',
      params: { sellerId: ownerId },
      replace: true,
    })
  }, [navigate, ownerId])
  return null
}

export { ListingsManagementPage } from './listing-manager'

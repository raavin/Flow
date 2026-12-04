import { FeedAdminLink } from '@/components/feed-admin-link'
import { categoryBrowseRoute, searchRoute } from '@/route-definitions'
import { MarketplaceViews } from '@/components/section-views'
import { PrivacySettings } from '@/components/privacy-settings'
import { BusinessSettings } from '@/components/business-settings'
import { QueryFeedback, MutationFeedback } from '@/components/request-feedback'
import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AppButton,
  AppCard,
  AppInput,
  AppPanel,
  AppSelect,
  AppTextarea,
  FieldLabel,
  SectionHeading,
} from '@superapp/ui'

import { useAppStore } from '@/hooks/useAppStore'
import { fetchCartItems, removeCartItem, updateCartItem } from '@/lib/cart'
import { formatCurrency, supportsCartQuantity } from '@/lib/commerce'
import { AppDialog } from '@/components/app-dialog'
import { MoneyEntryForm } from '@/components/lazy-money-entry'
import { PublicListingList } from './public-marketplace'
import type { CartItem } from '@superapp/types'
import { summarizeSavedItems } from '@/lib/marketplace-model'
import { fetchMarketplaceProjects } from '@/lib/marketplace'
import { universalSearch } from '@/lib/search'
import { updateProfileSettings } from '@/lib/profile'
import { fetchSocialProfile } from '@/lib/social'

const ProfilePhotoEditor = lazy(() => import('@/components/profile-photo-editor'))

export function CategoryBrowsePage() {
  const { category } = categoryBrowseRoute.useParams()
  const kind = ['template', 'service', 'product', 'digital', 'experience'].includes(
    category.toLowerCase(),
  )
    ? category.toLowerCase()
    : undefined
  return (
    <div className="space-y-4">
      <MarketplaceViews active="browse" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl">{category}</h1>
        <Link to="/app/marketplace" className="text-sm underline">
          All listings
        </Link>
      </div>
      <PublicListingList options={kind ? { kind } : { category }} />
    </div>
  )
}

export function CartReviewPage() {
  const { session } = useAppStore()
  const queryClient = useQueryClient()
  const cartQuery = useQuery({
    queryKey: ['cart'],
    queryFn: () => fetchCartItems({ status: 'draft' }),
  })
  const projectsQuery = useQuery({
    queryKey: ['marketplace-projects', session?.user.id],
    queryFn: () => fetchMarketplaceProjects(session!.user.id),
    enabled: !!session,
  })
  const removeMutation = useMutation({
    mutationFn: (cartItemId: string) => removeCartItem(cartItemId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
      void queryClient.invalidateQueries({ queryKey: ['cart-count'] })
    },
  })
  const updateMutation = useMutation({
    mutationFn: (input: {
      cartItemId: string
      quantity?: number
      linkedProjectId?: string | null
      bookingDate?: string | null
      bookingNote?: string | null
    }) => updateCartItem(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['cart'] })
    },
  })

  const [budgetItem, setBudgetItem] = useState<CartItem | null>(null)
  const [budgetNotice, setBudgetNotice] = useState('')
  const summary = summarizeSavedItems(cartQuery.data ?? [])

  return (
    <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
      <div className="xl:col-span-2">
        <MarketplaceViews active="saved" />
      </div>
      <AppCard className="space-y-4">
        <SectionHeading level={1} title="Saved items" />
        <QueryFeedback query={cartQuery} />
        <QueryFeedback query={projectsQuery} />
        <MutationFeedback mutation={updateMutation} />
        <MutationFeedback mutation={removeMutation} />
        {budgetNotice && <p role="status">{budgetNotice}</p>}
        <div className="grid gap-3">
          {(cartQuery.data ?? []).map((item) => {
            const listing = item.listing
            return (
              <AppPanel key={item.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    {listing ? (
                      <Link
                        to="/app/marketplace/listings/$listingId"
                        params={{ listingId: listing.id }}
                        className="font-semibold underline"
                      >
                        {listing.title}
                      </Link>
                    ) : (
                      <p>Listing unavailable</p>
                    )}
                    <p className="text-sm text-ink/65">
                      {listing ? `${listing.kind} · ${listing.priceLabel}` : '$0'} ·{' '}
                      {item.linkedProjectId ? 'linked to project' : 'no project yet'}
                    </p>
                    {listing?.sku ? (
                      <p className="text-xs text-ink/50">Code: {listing.sku}</p>
                    ) : null}
                  </div>
                  <p className="text-lg font-extrabold text-ink">
                    {listing?.pricingMode === 'quote'
                      ? 'Price on request'
                      : `${listing?.pricingMode === 'from' ? 'From ' : ''}${formatCurrency((listing?.priceCents ?? 0) * item.quantity, listing?.currencyCode ?? 'AUD')}`}
                  </p>
                </div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  <AppSelect
                    aria-label={`Project for ${listing?.title ?? 'saved item'}`}
                    value={item.linkedProjectId ?? ''}
                    onChange={(event) =>
                      updateMutation.mutate({
                        cartItemId: item.id,
                        linkedProjectId: event.target.value || null,
                      })
                    }
                  >
                    <option value="">No linked project</option>
                    {(projectsQuery.data ?? []).map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.title}
                      </option>
                    ))}
                  </AppSelect>
                  <AppInput
                    type="date"
                    aria-label={`Date for ${listing?.title ?? 'saved item'}`}
                    value={item.bookingDate ? item.bookingDate.slice(0, 10) : ''}
                    onChange={(event) =>
                      updateMutation.mutate({
                        cartItemId: item.id,
                        bookingDate: event.target.value
                          ? `${event.target.value}T09:00:00.000Z`
                          : null,
                      })
                    }
                  />
                  <AppInput
                    className="md:col-span-2"
                    value={item.bookingNote ?? ''}
                    onChange={(event) =>
                      updateMutation.mutate({
                        cartItemId: item.id,
                        bookingNote: event.target.value,
                      })
                    }
                    aria-label="Booking or delivery note"
                    placeholder="Booking or delivery note"
                  />
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {supportsCartQuantity(listing?.kind ?? 'template') ? (
                    <>
                      <AppButton
                        aria-label={`Decrease quantity for ${listing?.title}`}
                        variant="ghost"
                        onClick={() =>
                          updateMutation.mutate({
                            cartItemId: item.id,
                            quantity: Math.max(1, item.quantity - 1),
                          })
                        }
                      >
                        -
                      </AppButton>
                      <span className="min-w-10 text-center text-sm font-bold text-ink">
                        {item.quantity}
                      </span>
                      <AppButton
                        aria-label={`Increase quantity for ${listing?.title}`}
                        variant="ghost"
                        onClick={() =>
                          updateMutation.mutate({
                            cartItemId: item.id,
                            quantity: item.quantity + 1,
                          })
                        }
                      >
                        +
                      </AppButton>
                    </>
                  ) : (
                    <span className="text-sm text-ink/55">Quantity fixed to 1 for this item</span>
                  )}
                  {listing && item.linkedProjectId && (
                    <AppButton variant="secondary" onClick={() => setBudgetItem(item)}>
                      Add to budget
                    </AppButton>
                  )}
                  <div className="ml-auto">
                    <AppButton variant="ghost" onClick={() => removeMutation.mutate(item.id)}>
                      Remove
                    </AppButton>
                  </div>
                </div>
              </AppPanel>
            )
          })}
          {!cartQuery.data?.length ? (
            <p className="text-sm text-ink/60">
              Your selected services and products will appear here while you shop.
            </p>
          ) : null}
        </div>
      </AppCard>

      <AppCard className="space-y-4 self-start">
        <SectionHeading title="Listed prices" />
        {Object.entries(summary.totals).map(([currency, total]) => (
          <div
            key={currency}
            className="flex items-center justify-between border-b border-border py-2"
          >
            <span>{currency}</span>
            <strong className="tabular-nums">{formatCurrency(total, currency)}</strong>
          </div>
        ))}
        {summary.quotes > 0 && (
          <p className="text-sm">
            {summary.quotes} item{summary.quotes === 1 ? '' : 's'} need a price from the seller and
            are not included.
          </p>
        )}
        {summary.from > 0 && (
          <p className="text-sm">Includes starting prices; the final cost may be higher.</p>
        )}
        <p className="text-sm text-ink/65">
          Saving an item does not reserve it, place an order or change your budget. Choose a project
          and Add to budget to record an estimate. Confirm delivery costs with the seller.
        </p>
        <Link
          to="/app/marketplace/requests"
          search={{}}
          className="inline-flex min-h-11 items-center underline"
        >
          Requests and quotes
        </Link>
      </AppCard>
      {budgetItem?.listing && (
        <AppDialog title="Add to budget" onClose={() => setBudgetItem(null)}>
          {budgetItem.listing.currencyCode !== 'AUD' && (
            <p className="mb-4 text-sm">
              This listing is priced in {budgetItem.listing.currencyCode}. Enter your estimate in
              AUD for the project budget.
            </p>
          )}
          <MoneyEntryForm
            listingId={budgetItem.listingId}
            projectId={budgetItem.linkedProjectId ?? undefined}
            defaultTitle={budgetItem.listing.title}
            defaultEstimateCents={
              budgetItem.listing.pricingMode === 'quote' ||
              budgetItem.listing.currencyCode !== 'AUD'
                ? undefined
                : budgetItem.listing.priceCents * budgetItem.quantity
            }
            onCancel={() => setBudgetItem(null)}
            onSaved={() => {
              setBudgetItem(null)
              setBudgetNotice('Cost added to your project budget.')
            }}
          />
        </AppDialog>
      )}
    </div>
  )
}

export function SearchPage() {
  const { session } = useAppStore()
  const { q } = searchRoute.useSearch()
  const query = q ?? ''
  const navigate = useNavigate({ from: searchRoute.fullPath })
  const setQuery = (q: string) => void navigate({ search: { q: q || undefined }, replace: true })
  const [debounced, setDebounced] = useState(query)
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250)
    return () => clearTimeout(timer)
  }, [query])
  const searchQuery = useQuery({
    queryKey: ['search', debounced, session?.user.id],
    queryFn: () => universalSearch(debounced),
  })

  const projectItems = (searchQuery.data?.projects ?? []).map((item) => ({
    id: item.id,
    label: item.title,
    href: `/app/projects/${item.id}` as const,
  }))
  const listingItems = (searchQuery.data?.listings ?? []).map((item) => ({
    id: item.id,
    label: item.title,
    href: `/app/marketplace/listings/${item.id}` as const,
  }))
  const messageItems = (searchQuery.data?.messages ?? []).map((item) => ({
    id: item.id,
    label: item.title,
    href: (item.kind === 'post'
      ? `/app/messages/post/${item.id}`
      : `/app/messages/dm/${item.id}`) as string,
  }))
  const jobItems = (searchQuery.data?.jobs ?? []).map((item) => ({
    id: item.id,
    label: item.title,
    href: `/app/jobs/${item.id}` as const,
  }))
  const supportItems = (searchQuery.data?.support ?? []).map((item) => ({
    id: item.id,
    label: item.title,
    href: `/app/support/${item.slug}`,
  }))

  return (
    <div className="space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading level={1} title="Search" />
        <AppInput
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="py-4 text-base"
          aria-label="Search Flow"
          placeholder="Search people, topics, posts or projects"
        />
      </AppCard>
      <QueryFeedback query={searchQuery} />
      <div className="grid gap-4 md:grid-cols-2">
        <ResultCard
          title="People"
          items={(searchQuery.data?.people ?? []).map((p) => ({
            id: p.id,
            label: `${p.display_name || p.handle} · @${p.handle}`,
            href: `/app/messages/profile/${p.id}`,
          }))}
        />
        <ResultCard
          title="Topics"
          items={(searchQuery.data?.topics ?? []).map((t) => ({
            id: t.id,
            label: `#${t.label}`,
            href: `/app/messages/topics/${t.slug}`,
          }))}
        />
        <ResultCard title="Projects" items={projectItems} />
        <ResultCard title="Listings" items={listingItems} />
        <ResultCard title="Messages" items={messageItems} />
        <ResultCard title="Jobs" items={jobItems} />
        <ResultCard title="Help centre" items={supportItems} />
      </div>
    </div>
  )
}

export function SettingsPage() {
  const { session, profile, refreshProfile } = useAppStore()
  const queryClient = useQueryClient()
  const socialProfileQuery = useQuery({
    queryKey: ['social-profile', session?.user.id, session?.user.id],
    queryFn: () => fetchSocialProfile(session!.user.id, session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const [firstName, setFirstName] = useState(profile?.first_name ?? '')
  const [lastName, setLastName] = useState(profile?.last_name ?? '')
  const [location, setLocation] = useState(profile?.location ?? '')
  const [timeZone, setTimeZone] = useState(profile?.time_zone ?? 'Australia/Sydney')
  const [bio, setBio] = useState('')
  const [handle, setHandle] = useState('')
  const [profileRefreshFailed, setProfileRefreshFailed] = useState(false)

  useEffect(() => {
    setBio(socialProfileQuery.data?.profile?.bio ?? '')
    setHandle(socialProfileQuery.data?.profile?.handle ?? '')
  }, [socialProfileQuery.data?.profile?.bio, socialProfileQuery.data?.profile?.handle])
  const mutation = useMutation({
    onMutate: () => setProfileRefreshFailed(false),
    mutationFn: () => {
      const handleError = settingsValidateHandle(handle)
      if (handleError) throw new Error(handleError)
      return updateProfileSettings({
        userId: session!.user.id,
        firstName,
        lastName,
        location,
        timeZone,
        integrations: profile?.integrations ?? [],
        bio,
        handle: handle.trim() || undefined,
      })
    },
    onSuccess: async () => {
      void queryClient.invalidateQueries({
        queryKey: ['social-profile', session?.user.id, session?.user.id],
      })
      // A failed refresh must not turn a completed save into a failed mutation.
      await refreshProfile().catch(() => setProfileRefreshFailed(true))
    },
  })

  return (
    <div className="grid gap-4 xl:grid-cols-[0.85fr_1.15fr]">
      <AppCard className="space-y-4">
        <SectionHeading level={1} title="Profile" />
        {session && <Suspense fallback={<p className="text-sm text-muted">Loading profile image…</p>}>
          <ProfilePhotoEditor key={session.user.id} userId={session.user.id} name={`${firstName} ${lastName}`.trim() || handle || 'You'} />
        </Suspense>}
        <FieldLabel>
          First name
          <AppInput
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            placeholder="First name"
          />
        </FieldLabel>
        <FieldLabel>
          Last name
          <AppInput
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            placeholder="Last name"
          />
        </FieldLabel>
        <FieldLabel>
          Location
          <AppInput
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Location"
          />
        </FieldLabel>
        <FieldLabel>
          Time zone
          <AppInput
            value={timeZone}
            onChange={(event) => setTimeZone(event.target.value)}
            placeholder="Time zone"
          />
        </FieldLabel>
        <FieldLabel>
          Username
          <div className="relative">
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-ink/40">
              @
            </span>
            <AppInput
              value={handle}
              onChange={(event) =>
                setHandle(
                  event.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9_.-]/g, '')
                    .slice(0, 30),
                )
              }
              style={{ paddingLeft: '1.75rem' }}
              placeholder="yourhandle"
            />
          </div>
        </FieldLabel>
        <FieldLabel>
          Bio
          <AppTextarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            className="min-h-24"
            placeholder="Bio"
          />
        </FieldLabel>
        <AppButton disabled={!session || mutation.isPending} onClick={() => mutation.mutate()}>
          {mutation.isPending ? 'Saving…' : 'Save profile'}
        </AppButton>
        <MutationFeedback mutation={mutation} success="Profile saved." />
        {profileRefreshFailed && <p role="status" className="text-sm text-muted">Reload the page to show your updated account details.</p>}
      </AppCard>

      <BusinessSettings />
      <AppCard className="space-y-3">
        <SectionHeading title="Feed" />
        <p className="text-sm text-ink/65">
          Choose topics, post types and how much variety you see in Discover.
        </p>
        <Link to="/app/settings/feed" className="inline-flex min-h-11 items-center underline">
          Feed preferences
        </Link>
        <FeedAdminLink />
      </AppCard>
      <PrivacySettings />
      <AppCard className="space-y-3">
        <SectionHeading title="Help and your data" />
        <p className="text-sm text-ink/65">Find a guide, read the policies or request access, correction or account deletion.</p>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link to="/app/support" className="inline-flex min-h-11 items-center underline">Help centre</Link>
          <Link to="/privacy" className="inline-flex min-h-11 items-center underline">Privacy policy</Link>
          <Link to="/terms" className="inline-flex min-h-11 items-center underline">Terms of use</Link>
          <Link to="/help/$slug" params={{ slug: 'data-requests' }} className="inline-flex min-h-11 items-center underline">Data and account requests</Link>
          <Link to="/contact" className="inline-flex min-h-11 items-center underline">Contact Flow</Link>
        </div>
      </AppCard>
    </div>
  )
}

function settingsValidateHandle(handle: string) {
  if (!handle) return null
  if (handle.length < 3) return 'Handle must be at least 3 characters.'
  if (!/^[a-z0-9][a-z0-9_.-]*$/.test(handle))
    return 'Only lowercase letters, numbers, underscores, hyphens and dots.'
  return null
}

function ResultCard({
  title,
  items,
}: {
  title: string
  items: Array<{ id: string; label: string; href: string }>
}) {
  return (
    <AppCard className="space-y-4">
      <SectionHeading title={title} />
      <div className="grid gap-2">
        {items.map((item) => (
          <Link key={item.id} to={item.href as never}>
            <AppPanel className="rounded-control p-3 text-sm transition hover:-translate-y-0.5 hover:shadow-md">
              {item.label}
            </AppPanel>
          </Link>
        ))}
        {!items.length ? <p className="text-sm text-ink/55">No matches yet.</p> : null}
      </div>
    </AppCard>
  )
}

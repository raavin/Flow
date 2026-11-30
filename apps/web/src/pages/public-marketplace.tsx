import { ListingImage } from '@/components/listing-image'
import { DELIVERY_METHODS } from '@/lib/marketplace-model'
import { useState, lazy, Suspense } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { publicMarketplaceRoute, publicListingRoute, publicSellerRoute } from '@/public-routes'
import {
  browseFlow,
  browseCursor,
  publicPrice,
  validPublicId,
  type PublicListing,
  type PublicPerson,
  type PublicReview,
} from '@/lib/public-browse'
import { useBrowsing } from '@/hooks/useBrowsing'

import { QueryFeedback } from '@/components/request-feedback'
import { DeferredSection } from '@/components/deferred-section'
import {
  AccountAction,
  EmptyPublic,
  MoreButton,
  PublicListingCard,
  SaveButton,
  ShareButton,
} from '@/components/public/cards'
const ListingPublicEvents = lazy(() =>
  import('./public-events').then((m) => ({ default: m.ListingPublicEvents })),
)
export function PublicListingList({ options = {} }: { options?: Record<string, unknown> }) {
  const query = useInfiniteQuery({
    queryKey: ['public-listings', options],
    initialPageParam: undefined as ReturnType<typeof browseCursor>,
    queryFn: ({ pageParam }) => browseFlow<PublicListing>('listings', { ...options, ...pageParam }),
    getNextPageParam: browseCursor,
  })
  const rows = query.data?.pages.flat() ?? []
  return (
    <>
      <QueryFeedback query={query} />
      <div className="public-listings">
        {rows.map((l, i) => (
          <PublicListingCard key={l.id} listing={l} eager={i < 2} />
        ))}
      </div>
      {!query.isPending && !query.isError && !rows.length && (
        <EmptyPublic title="No listings found">Try another category or search.</EmptyPublic>
      )}
      <MoreButton
        hasNext={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onClick={() => void query.fetchNextPage()}
      />
    </>
  )
}
export function PublicMarketplacePage() {
  const { q = '', category = '' } = publicMarketplaceRoute.useSearch()
  const [input, setInput] = useState(q)
  const navigate = useNavigate()
  const b = useBrowsing()
  return (
    <>
      <div className="public-page-head">
        <div>
          <h1>Marketplace</h1>
          <p>Products, services, experiences and templates.</p>
        </div>
        <AccountAction
          destination="/app/marketplace/manage"
          className="ui-button ui-button--secondary"
        >
          Create listing
        </AccountAction>
      </div>
      <form
        className="public-search-form"
        onSubmit={(e) => {
          e.preventDefault()
          void navigate({ to: '/marketplace', search: { q: input.trim(), category } })
        }}
      >
        <input
          type="search"
          aria-label="Search marketplace"
          className="ui-input"
          placeholder="Search listings"
          value={input}
          maxLength={120}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="ui-button ui-button--primary">Search</button>
      </form>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <label className="text-sm">
          Type{' '}
          <select
            aria-label="Listing type"
            className="ui-input ui-select ml-2 w-auto"
            value={b.preferences.marketplaceKind ?? ''}
            onChange={(e) => b.changePreferences({ marketplaceKind: e.target.value })}
          >
            {[
              ['', 'All listings'],
              ['product', 'Products'],
              ['service', 'Services'],
              ['digital', 'Digital items'],
              ['experience', 'Experiences'],
              ['template', 'Templates'],
            ].map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {category && (
          <Link to="/marketplace" search={{ q, category: '' }} className="text-sm underline">
            Clear category: {category}
          </Link>
        )}
      </div>
      <PublicListingList options={{ q, category, kind: b.preferences.marketplaceKind ?? '' }} />
    </>
  )
}
export function PublicListingPage() {
  const { listingId } = publicListingRoute.useParams()
  const query = useQuery({
    queryKey: ['public-listing', listingId],
    queryFn: () =>
      validPublicId(listingId)
        ? browseFlow<PublicListing>('listings', { id: listingId })
        : Promise.resolve([]),
  })
  const l = query.data?.[0]
  const delivery =
    l?.delivery_method === 'arrange'
      ? 'Arrange with seller'
      : DELIVERY_METHODS[l?.delivery_method as keyof typeof DELIVERY_METHODS]
  return (
    <>
      <QueryFeedback query={query} />
      {l ? (
        <>
          <div className="public-page-head">
            <Link to="/marketplace" className="text-sm underline">
              Marketplace
            </Link>
            <ShareButton path={`/marketplace/${l.id}`} />
          </div>
          {!!l.photos?.length && (
            <div className="public-image-gallery mb-6">
              {l.photos.map((photo, i) => (
                <ListingImage
                  key={photo.path}
                  path={photo.path}
                  alt={photo.alt || `${l.title}, photo ${i + 1}`}
                  loading={i === 0 ? 'eager' : 'lazy'}
                />
              ))}
            </div>
          )}
          <div className="public-page-head">
            <div>
              <h1>{l.title}</h1>
              <p>
                {l.category}
                {l.location ? ` · ${l.location}` : ''}
              </p>
            </div>
            <p className="text-xl font-bold">{publicPrice(l)}</p>
          </div>
          <div className="mb-6 flex flex-wrap items-center gap-4">
            <SaveButton kind="listings" id={l.id} />
            <AccountAction
              destination={`/app/marketplace/listings/${l.id}`}
              className="ui-button ui-button--primary"
            >
              {l.kind === 'template' ? 'Use template' : 'Contact seller'}
            </AccountAction>
            {l.seller_id && (
              <Link
                to="/sellers/$sellerId"
                params={{ sellerId: l.seller_id }}
                className="text-sm underline"
              >
                Seller profile
              </Link>
            )}
          </div>
          <section className="public-panel">
            <h2 className="font-semibold">Description</h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed">
              {l.description || l.summary}
            </p>
            {l.seller_id && l.kind !== 'template' && delivery && (
              <p className="mt-4 text-sm">Delivery: {delivery}</p>
            )}
            {l.item_condition && l.item_condition !== 'not_applicable' && (
              <p className="mt-2 text-sm">Condition: {l.item_condition}</p>
            )}
            {l.return_policy && (
              <>
                <h2 className="mt-5 font-semibold">Returns</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm">{l.return_policy}</p>
              </>
            )}
          </section>
          <DeferredSection label="Events">
            <Suspense fallback={null}>
              <ListingPublicEvents listingId={l.id} />
            </Suspense>
          </DeferredSection>
          <DeferredSection label="Reviews">
            <PublicListingReviews listingId={l.id} />
          </DeferredSection>
        </>
      ) : (
        !query.isPending &&
        !query.isError && (
          <EmptyPublic title="Listing unavailable">
            It may have been unpublished or removed.{' '}
            <Link to="/marketplace" className="underline">
              Browse listings
            </Link>
            .
          </EmptyPublic>
        )
      )}
    </>
  )
}
function PublicListingReviews({ listingId }: { listingId: string }) {
  const query = useInfiniteQuery({
    queryKey: ['public-reviews', listingId],
    initialPageParam: undefined as ReturnType<typeof browseCursor>,
    queryFn: ({ pageParam }) =>
      browseFlow<PublicReview>('reviews', { id: listingId, ...pageParam }),
    getNextPageParam: browseCursor,
  })
  const rows = query.data?.pages.flat() ?? []
  return (
    <section className="public-panel mt-6">
      <h2 className="font-semibold">Reviews</h2>
      <QueryFeedback query={query} />
      {rows.length
        ? rows.map((r) => (
            <article key={r.id} className="border-b border-border py-4 text-sm">
              <p aria-label={`${r.rating} out of 5 stars`}>
                {'★'.repeat(r.rating)}
                {'☆'.repeat(5 - r.rating)}
              </p>
              <p className="mt-2 whitespace-pre-wrap">{r.body}</p>
              {r.response && (
                <div className="mt-3 border-l-2 border-border pl-3">
                  <strong>Seller response</strong>
                  <p>{r.response}</p>
                </div>
              )}
            </article>
          ))
        : !query.isPending &&
          !query.isError && <p className="mt-3 text-sm text-ink/60">No reviews yet.</p>}
      <MoreButton
        hasNext={query.hasNextPage}
        loading={query.isFetchingNextPage}
        onClick={() => void query.fetchNextPage()}
      />
    </section>
  )
}
export function PublicSellerPage() {
  const { sellerId } = publicSellerRoute.useParams()
  const query = useQuery({
    queryKey: ['public-seller', sellerId],
    queryFn: () =>
      validPublicId(sellerId)
        ? browseFlow<PublicPerson>('sellers', { id: sellerId })
        : Promise.resolve([]),
  })
  const s = query.data?.[0]
  return (
    <>
      <QueryFeedback query={query} />
      {s ? (
        <>
          <div className="public-panel mb-6">
            <div className="public-page-head">
              <div>
                <h1>{s.name || s.handle}</h1>
                <p>
                  {s.category}
                  {s.service_area ? ` · ${s.service_area}` : ''}
                </p>
              </div>
              <Link
                to="/people/$profileId"
                params={{ profileId: s.id }}
                className="text-sm underline"
              >
                Public posts
              </Link>
            </div>
            {s.bio && <p className="text-sm whitespace-pre-wrap">{s.bio}</p>}
          </div>
          <h2 className="mb-4 font-semibold">Listings</h2>
          <PublicListingList options={{ seller: s.id }} />
        </>
      ) : (
        !query.isPending &&
        !query.isError && (
          <EmptyPublic title="Seller unavailable">
            No public seller profile is available.
          </EmptyPublic>
        )
      )}
    </>
  )
}

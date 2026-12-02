import { ProfileAvatar } from '@/components/profile-avatar'
import { useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { publicMarketplaceRoute, publicSellerRoute } from '@/public-routes'
import {
  browseFlow,
  browseCursor,
  validPublicId,
  type PublicListing,
  type PublicPerson,
  type PublicReview,
} from '@/lib/public-browse'
import { useBrowsing } from '@/hooks/useBrowsing'

import { QueryFeedback } from '@/components/request-feedback'
import {
  AccountAction,
  EmptyPublic,
  MoreButton,
  PublicListingCard,
} from '@/components/public/cards'
export function PublicListingList({
  options = {},
  related = false,
}: {
  options?: Record<string, unknown>
  related?: boolean
}) {
  const query = useInfiniteQuery({
    queryKey: ['public-listings', options],
    initialPageParam: undefined as ReturnType<typeof browseCursor>,
    queryFn: ({ pageParam, signal }) => browseFlow<PublicListing>('listings', { ...options, ...pageParam }, signal),
    getNextPageParam: browseCursor,
  })
  const rows = (query.data?.pages.flat() ?? []).filter((item) => item.id !== options.exclude)
  if (related && !rows.length && !query.isError) return null
  return (
    <>
      {related && <h2 className="mb-3 font-semibold">More from this seller</h2>}
      <QueryFeedback query={query} nextPageErrorHandled />
      <div className="public-listings">
        {rows.map((l, i) => (
          <PublicListingCard key={l.id} listing={l} eager={i < 2} />
        ))}
      </div>
      {!related && !query.isPending && !query.isError && !rows.length && (
        <EmptyPublic title="No listings found">Try another category or search.</EmptyPublic>
      )}
      <MoreButton query={query} resetKey={JSON.stringify(options)} automatic={!related} />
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
export function PublicListingReviews({ listingId }: { listingId: string }) {
  const query = useInfiniteQuery({
    queryKey: ['public-reviews', listingId],
    initialPageParam: undefined as ReturnType<typeof browseCursor>,
    queryFn: ({ pageParam, signal }) =>
      browseFlow<PublicReview>('reviews', { id: listingId, ...pageParam }, signal),
    getNextPageParam: browseCursor,
  })
  const rows = query.data?.pages.flat() ?? []
  return (
    <section className="public-panel mt-6">
      <h2 className="font-semibold">Reviews</h2>
      <QueryFeedback query={query} nextPageErrorHandled />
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
      <MoreButton query={query} automatic={false} />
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
              <div className="flex min-w-0 items-center gap-3">
                <ProfileAvatar profileId={s.id} label={s.name || s.handle || '?'} size={64} eager />
                <div>
                <h1>{s.name || s.handle}</h1>
                <p>
                  {s.category}
                  {s.service_area ? ` · ${s.service_area}` : ''}
                </p>
                </div>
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

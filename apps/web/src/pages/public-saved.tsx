import { PublicEventCard } from '@/components/public/event-card'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useBrowsing } from '@/hooks/useBrowsing'
import { useAppStore } from '@/hooks/useAppStore'
import {
  browseFlow,
  type PublicPost,
  type PublicListing,
  type PublicEvent,
} from '@/lib/public-browse'
import { getVisitorState, clearVisitorState } from '@/lib/visitor-state'
import { QueryFeedback } from '@/components/request-feedback'
import { PublicPostCard, PublicListingCard, EmptyPublic } from '@/components/public/cards'
export function PublicSavedPage() {
  const b = useBrowsing()
  const { session } = useAppStore()
  const [tab, setTab] = useState<'posts' | 'listings' | 'events'>('posts')
  const [page, setPage] = useState(0)
  const ids = b[tab]
  const currentPage = Math.min(page, Math.max(0, Math.ceil(ids.length / 12) - 1))
  const visible = ids.slice(currentPage * 12, (currentPage + 1) * 12)
  const query = useQuery({
    queryKey: ['public-saved', tab, visible],
    queryFn: () =>
      visible.length
        ? browseFlow<PublicPost | PublicListing | PublicEvent>(tab, { ids: visible })
        : Promise.resolve([]),
  })
  return (
    <>
      <div className="public-page-head">
        <div>
          <h1>Saved</h1>
          <p>
            {session
              ? 'Private saves in your account.'
              : 'Saved on this browser. Sign in to keep these in your account.'}
          </p>
        </div>
        {!session && (
          <button
            className="text-sm underline"
            onClick={() => {
              clearVisitorState()
              setPage(0)
            }}
          >
            Clear browser saves
          </button>
        )}
      </div>
      {getVisitorState().claimedBy && !session && (
        <p className="public-notice">
          Some saves are waiting to sync with the account you last signed into. Sign back in or
          clear browser saves.
        </p>
      )}
      <div className="public-tabs" role="tablist" aria-label="Saved content">
        {(['posts', 'listings', 'events'] as const).map((k) => (
          <button
            role="tab"
            key={k}
            aria-selected={tab === k}
            onClick={() => {
              setTab(k)
              setPage(0)
            }}
          >
            {k === 'posts' ? 'Posts' : k === 'events' ? 'Events' : 'Marketplace'} ({b[k].length})
          </button>
        ))}
      </div>
      <QueryFeedback query={query} />
      {ids.length ? (
        <>
          <div
            className={
              tab === 'posts' ? 'public-feed' : tab === 'events' ? 'grid gap-3' : 'public-listings'
            }
          >
            {query.data?.map((item, i) =>
              tab === 'events' ? (
                <PublicEventCard key={item.id} event={item as PublicEvent} />
              ) : tab === 'posts' ? (
                <PublicPostCard key={item.id} post={item as PublicPost} eager={i < 2} />
              ) : (
                <PublicListingCard key={item.id} listing={item as PublicListing} eager={i < 2} />
              ),
            )}
          </div>
          {query.data && query.data.length < visible.length && (
            <p className="mt-4 text-sm text-ink/60">
              Some saved items are no longer public.
              {session && (
                <>
                  {' '}
                  Check{' '}
                  <Link to="/app/messages" className="underline">
                    your account
                  </Link>{' '}
                  for posts shared with you.
                </>
              )}
            </p>
          )}
          <div className="mt-5 flex gap-3">
            <button
              className="ui-button ui-button--secondary"
              disabled={!currentPage}
              onClick={() => setPage(Math.max(0, currentPage - 1))}
            >
              Previous
            </button>
            <span className="self-center text-sm">
              {currentPage * 12 + 1}–{Math.min((currentPage + 1) * 12, ids.length)} of {ids.length}
            </span>
            <button
              className="ui-button ui-button--secondary"
              disabled={(currentPage + 1) * 12 >= ids.length}
              onClick={() => setPage(currentPage + 1)}
            >
              Next
            </button>
          </div>
        </>
      ) : (
        !query.isPending && (
          <EmptyPublic title="No saved items yet">
            Use Save on a post or listing to keep it here.
          </EmptyPublic>
        )
      )}
    </>
  )
}

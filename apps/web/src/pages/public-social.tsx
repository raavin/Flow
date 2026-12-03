import { ProfileAvatar } from '@/components/profile-avatar'
import { useFeedPreferences } from '@/hooks/useFeedPreferences'
import { useEffect, useState, lazy, Suspense } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  publicHomeRoute,
  publicPostRoute,
  publicProfileRoute,
  publicTopicRoute,
  publicSearchRoute,
} from '@/public-routes'
import {
  browseFlow,
  browseCursor,
  validPublicId,
  type PublicPost,
  type PublicPerson,
  type PublicTopic,
  type PublicListing,
  type PublicEvent,
} from '@/lib/public-browse'
import { useBrowsing } from '@/hooks/useBrowsing'
import { useAppStore } from '@/hooks/useAppStore'
import { QueryFeedback } from '@/components/request-feedback'
import {
  AccountAction,
  EmptyPublic,
  MoreButton,
  PersonLink,
  PublicListingCard,
  PublicPostCard,
} from '@/components/public/cards'
const DiscoverFeed = lazy(() =>
  import('@/components/discover-feed').then((m) => ({
    default: m.DiscoverFeed,
  })),
)
const TrendingTopics = lazy(() =>
  import('@/components/discover-feed').then((m) => ({
    default: m.TrendingTopics,
  })),
)
const EventCard = lazy(() =>
  import('@/components/public/event-card').then((m) => ({
    default: m.PublicEventCard,
  })),
)
export function PublicPostList({ options = {} }: { options?: Record<string, unknown> }) {
  const { preferences } = useBrowsing()
  const settings = { showReviews: preferences.showReviews ?? true, ...options }
  const query = useInfiniteQuery({
    queryKey: ['public-posts', settings],
    initialPageParam: undefined as ReturnType<typeof browseCursor>,
    queryFn: ({ pageParam, signal }) => browseFlow<PublicPost>('posts', { ...settings, ...pageParam }, signal),
    getNextPageParam: browseCursor,
  })
  const rows = query.data?.pages.flat() ?? []
  return (
    <>
      <QueryFeedback query={query} nextPageErrorHandled />
      {!query.isPending && !query.isError && !rows.length ? (
        <EmptyPublic title="No public posts here yet">
          <Link to="/marketplace" className="underline">
            Browse the marketplace
          </Link>{' '}
          or <AccountAction destination="/app/messages">join the conversation</AccountAction>.
        </EmptyPublic>
      ) : (
        <div className="public-feed">
          {rows.map((p, i) => (
            <PublicPostCard key={p.id} post={p} eager={i < 2} />
          ))}
        </div>
      )}
      <MoreButton query={query} resetKey={JSON.stringify(settings)} />
    </>
  )
}
export function PublicFeedPage() {
  const { returnTo } = publicHomeRoute.useSearch()
  const { session, loading } = useAppStore()
  const navigate = useNavigate()
  const b = useBrowsing()
  const f = useFeedPreferences()
  const discover = f.preferences.default_feed === 'discover'
  useEffect(() => {
    if (returnTo && !loading)
      void navigate(
        session
          ? { to: returnTo, replace: true }
          : { to: '/signin', search: { returnTo }, replace: true },
      )
  }, [returnTo, loading, session, navigate])
  return (
    <>
      <div className="public-page-head">
        <div>
          <h1>Feed</h1>
          <p>Public posts from the Flow community.</p>
        </div>
        <AccountAction destination="/app/messages" className="ui-button ui-button--secondary">
          Write a post
        </AccountAction>
      </div>
      <div className="mb-4 flex items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap gap-2" aria-label="Feed view">
          {(['following', 'discover'] as const).map((mode) => (
            <button
              key={mode}
              className={`ui-button ${f.preferences.default_feed === mode ? 'ui-button--primary' : 'ui-button--ghost'}`}
              aria-pressed={f.preferences.default_feed === mode}
              disabled={f.pending || !f.ready}
              onClick={() =>
                void f.change({ ...f.preferences, default_feed: mode }).catch(() => {})
              }
            >
              {mode === 'following' ? 'Latest' : 'Discover'}
            </button>
          ))}
          {session && (
            <Link to="/app/messages" className="inline-flex min-h-11 items-center underline">
              Following
            </Link>
          )}
        </div>
        {!discover && (
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={b.preferences.showReviews ?? true}
              onChange={(e) => b.changePreferences({ showReviews: e.target.checked })}
            />
            Show reviews
          </label>
        )}
      </div>
      {discover ? (
        <Suspense fallback={<p>Loading Discover…</p>}>
          <DiscoverFeed />
        </Suspense>
      ) : (
        <PublicPostList />
      )}
    </>
  )
}
export function PublicExplorePage() {
  const topics = useQuery({
    queryKey: ['public-topics'],
    queryFn: () => browseFlow<PublicTopic>('topics'),
  })
  const people = useQuery({
    queryKey: ['public-people'],
    queryFn: () => browseFlow<PublicPerson>('people'),
  })
  return (
    <>
      <div className="public-page-head">
        <h1>Explore</h1>
        <Link to="/search" className="ui-button ui-button--secondary">
          Search Flow
        </Link>
      </div>
      <Suspense fallback={<p>Loading discussions…</p>}>
        <TrendingTopics />
      </Suspense>
      <div className="grid gap-6 md:grid-cols-2">
        <section className="public-panel">
          <h2 className="font-semibold">Topics</h2>
          <QueryFeedback query={topics} />
          {topics.data?.length
            ? topics.data.map((t) => (
                <Link
                  key={t.slug}
                  to="/topics/$slug"
                  params={{ slug: t.slug }}
                  className="flex items-center justify-between border-b border-border py-3 text-sm"
                >
                  <span>#{t.label}</span>
                  <span className="text-ink/60">{t.posts} posts</span>
                </Link>
              ))
            : !topics.isPending &&
              !topics.isError && (
                <p className="mt-3 text-sm text-ink/60">
                  Topics appear when people use them in public posts.
                </p>
              )}
        </section>
        <section className="public-panel">
          <h2 className="font-semibold">People</h2>
          <QueryFeedback query={people} />
          {people.data?.map((p) => (
            <PersonLink key={p.id} person={p} />
          ))}
        </section>
      </div>
    </>
  )
}
export function PublicPostPage() {
  const { postId } = publicPostRoute.useParams()
  const query = useQuery({
    queryKey: ['public-post', postId],
    queryFn: () =>
      validPublicId(postId) ? browseFlow<PublicPost>('posts', { id: postId }) : Promise.resolve([]),
  })
  const post = query.data?.[0]
  return (
    <>
      <div className="public-page-head">
        <h1>Post</h1>
        <Link to="/">Back to feed</Link>
      </div>
      <QueryFeedback query={query} />
      {post ? (
        <>
          {post.reply_to && (
            <Link
              to="/post/$postId"
              params={{ postId: post.reply_to }}
              className="mb-3 block text-sm underline"
            >
              View parent post
            </Link>
          )}
          <div className="public-feed">
            <PublicPostCard post={post} detail eager />
          </div>
          <h2 className="mb-3 mt-7 font-semibold">Replies</h2>
          <PublicPostList options={{ parent: postId, showReviews: true }} />
        </>
      ) : (
        !query.isPending &&
        !query.isError && (
          <EmptyPublic title="Post unavailable">
            It may have been removed or its audience changed.{' '}
            <AccountAction destination={`/app/messages/post/${postId}`}>
              Sign in to check access
            </AccountAction>
            .
          </EmptyPublic>
        )
      )}
    </>
  )
}
export function PublicProfilePage() {
  const { profileId } = publicProfileRoute.useParams()
  const query = useQuery({
    queryKey: ['public-profile', profileId],
    queryFn: () =>
      validPublicId(profileId)
        ? browseFlow<PublicPerson>('people', { id: profileId })
        : Promise.resolve([]),
  })
  const person = query.data?.[0]
  return (
    <>
      <QueryFeedback query={query} />
      {person ? (
        <>
          <div className="public-panel mb-6">
            <div className="public-page-head">
              <div className="flex min-w-0 items-center gap-3">
                <ProfileAvatar profileId={person.id} label={person.name || person.handle || '?'} size={64} eager />
                <div>
                <h1>{person.name || person.handle}</h1>
                <p>@{person.handle}</p>
                </div>
              </div>
              <AccountAction
                destination={`/app/messages/profile/${person.id}`}
                className="ui-button ui-button--secondary"
              >
                Follow or message
              </AccountAction>
            </div>
            {person.bio && (
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{person.bio}</p>
            )}
          </div>
          <h2 className="mb-4 font-semibold">Public posts</h2>
          <PublicPostList options={{ author: person.id }} />
        </>
      ) : (
        !query.isPending &&
        !query.isError && (
          <EmptyPublic title="Profile unavailable">
            This profile is private or no longer available.
          </EmptyPublic>
        )
      )}
    </>
  )
}
export function PublicTopicPage() {
  const { slug } = publicTopicRoute.useParams()
  return (
    <>
      <div className="public-page-head">
        <h1>#{slug}</h1>
        <Link to="/explore">All topics</Link>
      </div>
      <PublicPostList options={{ topic: slug }} />
    </>
  )
}
export function PublicSearchPage() {
  const { q = '', tab = 'posts' } = publicSearchRoute.useSearch()
  const [input, setInput] = useState(q)
  const navigate = useNavigate()
  useEffect(() => setInput(q), [q])
  return (
    <>
      <div className="public-page-head">
        <h1>Search</h1>
      </div>
      <form
        className="public-search-form"
        onSubmit={(e) => {
          e.preventDefault()
          void navigate({ to: '/search', search: { q: input.trim(), tab } })
        }}
      >
        <input
          className="ui-input"
          type="search"
          aria-label="Search public content"
          placeholder="Search posts, people, listings or events"
          value={input}
          maxLength={120}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="ui-button ui-button--primary">Search</button>
      </form>
      <nav className="public-tabs" aria-label="Search results">
        {[
          ['posts', 'Posts'],
          ['people', 'People'],
          ['listings', 'Marketplace'],
          ['events', 'Events'],
        ].map(([value, label]) => (
          <Link
            key={value}
            to="/search"
            search={{ q, tab: value }}
            aria-current={tab === value ? 'page' : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      {q ? (
        tab === 'posts' ? (
          <PublicPostList key={q} options={{ q }} />
        ) : (
          <PublicSearchResults
            key={tab + q}
            kind={tab === 'people' ? 'people' : tab === 'events' ? 'events' : 'listings'}
            q={q}
          />
        )
      ) : (
        <p className="text-sm text-ink/65">
          Search public posts, people, marketplace listings and events.
        </p>
      )}
    </>
  )
}
function PublicSearchResults({ kind, q }: { kind: 'people' | 'listings' | 'events'; q: string }) {
  const query = useInfiniteQuery({
    queryKey: ['public-search', kind, q],
    initialPageParam: undefined as Record<string, string> | undefined,
    queryFn: ({ pageParam, signal }) =>
      browseFlow<PublicPerson | PublicListing | PublicEvent>(kind, {
        q,
        ...pageParam,
      }, signal),
    getNextPageParam: (rows): Record<string, string> | undefined => {
      if (rows.length !== 12) return undefined
      const last = rows[rows.length - 1]
      return kind === 'people'
        ? { afterHandle: (last as PublicPerson).handle, afterId: last.id }
        : kind === 'events'
          ? { before: (last as PublicEvent).starts_at, beforeId: last.id }
          : { before: (last as PublicListing).created_at, beforeId: last.id }
    },
  })
  const rows = query.data?.pages.flat() ?? []
  return (
    <>
      <QueryFeedback query={query} nextPageErrorHandled />
      {rows.length ? (
        <div
          className={
            kind === 'listings'
              ? 'public-listings'
              : kind === 'events'
                ? 'grid gap-3'
                : 'public-panel'
          }
        >
          {rows.map((p, i) =>
            kind === 'people' ? (
              <PersonLink key={p.id} person={p as PublicPerson} />
            ) : kind === 'events' ? (
              <Suspense key={p.id} fallback={null}>
                <EventCard event={p as PublicEvent} />
              </Suspense>
            ) : (
              <PublicListingCard key={p.id} listing={p as PublicListing} eager={i < 2} />
            ),
          )}
        </div>
      ) : (
        !query.isPending &&
        !query.isError && <EmptyPublic title="No results">Try a different search.</EmptyPublic>
      )}
      <MoreButton query={query} resetKey={`${kind}:${q}`} />
    </>
  )
}

import { lazy, Suspense, useMemo, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { AppButton } from '@superapp/ui'
import { AppDialog } from './app-dialog'
import { QueryFeedback } from './request-feedback'
import { PublicPostCard, MoreButton } from './public/cards'
import { useAppStore } from '@/hooks/useAppStore'
import { useFeedPreferences } from '@/hooks/useFeedPreferences'
import { createDiscoverySnapshot, loadDiscoveryPosts, loadTrends } from '@/lib/discovery'
import type { FeedPreferences } from '@/lib/discovery-model'
import type { PublicPost } from '@/lib/public-browse'
const FeedControls = lazy(() =>
  import('./feed-controls').then((m) => ({ default: m.FeedControls })),
)
export function DiscoverFeed() {
  const { session } = useAppStore(),
    f = useFeedPreferences()
  const [settings, setSettings] = useState(false),
    [revision, setRevision] = useState(0)
  const seed = useMemo(
    () => `${new Date().toISOString().slice(0, 10)}:${revision}:${session?.user.id ?? 'visitor'}`,
    [revision, session?.user.id],
  )
  const key = ['discovery', session?.user.id ?? 'visitor', f.preferences, seed]
  const snapshot = useQuery({
    queryKey: key,
    queryFn: () => createDiscoverySnapshot(f.preferences, seed),
    enabled: f.ready && !f.pending,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const ranked = snapshot.data?.posts ?? []
  const posts = useInfiniteQuery({
    queryKey: ['discovery-posts', ...key.slice(1)],
    initialPageParam: 0,
    queryFn: async ({ pageParam }) => ({
      rows: await loadDiscoveryPosts(
        ranked.slice(pageParam, pageParam + 20).map((p) => p.id),
        f.preferences,
      ),
      next: pageParam + 20,
    }),
    getNextPageParam: (page) => (page.next < ranked.length ? page.next : undefined),
    enabled: !!snapshot.data && !f.pending,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const visible = posts.data?.pages.flatMap((p) => p.rows) ?? []
  const reasons = useMemo(() => new Map(snapshot.data?.posts.map((post) => [post.id, post.reason]) ?? []), [snapshot.data])
  const mix = [0, 1, 2].map((n) => ranked.slice(0, 20).filter((p) => p.pool === n).length)
  return (
    <section className="space-y-4" aria-label="Discover feed">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink/65">
          {f.preferences.preset[0].toUpperCase() + f.preferences.preset.slice(1)} mix
        </p>
        <div className="flex gap-2">
          <AppButton variant="secondary" onClick={() => setSettings(true)}>
            Feed settings
          </AppButton>
          <AppButton
            variant="ghost"
            disabled={snapshot.isFetching || posts.isFetching}
            onClick={() => setRevision((n) => n + 1)}
          >
            Refresh feed
          </AppButton>
        </div>
      </div>
      <div aria-live="polite">
        {f.canUndo && (
          <button
            className="min-h-10 text-sm underline"
            disabled={f.pending}
            onClick={() => void f.undo().catch(() => {})}
          >
            Undo last feed preference change
          </button>
        )}
      </div>
      <p className="text-xs text-ink/60">
        {snapshot.data && !snapshot.data.config.enabled
          ? 'Discovery ranking is paused. Showing latest eligible posts.'
          : ranked.length
            ? `First ${Math.min(20, ranked.length)} posts: ${mix[0]} from your interests, ${mix[1]} nearby, ${mix[2]} new topics or voices. The mix adjusts when there are fewer posts.`
            : 'Your interests, nearby conversations and new voices.'}
      </p>
      {f.error && (
        <p role="alert" className="text-danger">
          {f.error}{' '}
          <button onClick={f.retry} className="underline">
            Retry
          </button>
        </p>
      )}
      <QueryFeedback query={snapshot} />
      {!!snapshot.data && <QueryFeedback query={posts} nextPageErrorHandled />}
      <div className="public-feed">
        {visible.map((post, i) => (
          <div key={post.id} className={i >= 3 ? "flow-deferred-row" : undefined}>
            <PublicPostCard post={post} eager={i < 2} />
            <FeedPostMenu
              post={post}
              reason={reasons.get(post.id) ?? 'Eligible public post'}
            />
          </div>
        ))}
      </div>
      {!!snapshot.data && !posts.isPending && !posts.isError && !visible.length && (
        <p className="ui-panel p-4 text-sm">
          No posts match your preferences yet. Try another topic or check your hidden post types.
        </p>
      )}
      <MoreButton query={posts} resetKey={JSON.stringify(key)} />
      {!!snapshot.data && !posts.hasNextPage && visible.length > 0 && (
        <p className="text-xs text-ink/60">
          You’re up to date with this selection. Refresh for a new mix.
        </p>
      )}
      {settings && (
        <AppDialog title="Feed settings" onClose={() => setSettings(false)}>
          <Suspense fallback={<p>Loading settings…</p>}>
            <FeedControls />
          </Suspense>
        </AppDialog>
      )}
    </section>
  )
}
export function FeedPostMenu({ post, reason }: { post: PublicPost; reason: string }) {
  const f = useFeedPreferences(),
    [notice, setNotice] = useState('')
  const change = (next: FeedPreferences) => {
    void f.change(next).then(
      () => setNotice('Feed preference saved.'),
      () => {},
    )
  }
  return (
    <div className="border-x border-b border-border px-4 py-2 text-xs">
      <details>
        <summary className="min-h-9 cursor-pointer py-2">Why this post?</summary>
        <p className="mb-2 text-ink/65">{reason}. Popularity does not establish accuracy.</p>
        <fieldset disabled={f.pending || !f.ready} className="space-y-2">
          {(post.topics ?? []).map((t) => (
            <div key={t.slug} className="flex flex-wrap items-center gap-2">
              <span>#{t.label}</span>
              {(['more', 'less', 'hide'] as const).map((w) => (
                <button
                  key={w}
                  className="min-h-10 rounded border border-border px-2"
                  onClick={() =>
                    change({
                      ...f.preferences,
                      topic_weights: {
                        ...f.preferences.topic_weights,
                        [t.slug]: w,
                      },
                    })
                  }
                >
                  {w === 'more' ? 'More like this' : w === 'less' ? 'Less like this' : 'Hide topic'}
                </button>
              ))}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button
              className="min-h-10 underline"
              onClick={() =>
                change({
                  ...f.preferences,
                  kind_weights: {
                    ...f.preferences.kind_weights,
                    [post.content_kind]: 'less',
                  },
                })
              }
            >
              Fewer posts of this type
            </button>
            <button
              className="min-h-10 underline"
              onClick={() =>
                change({
                  ...f.preferences,
                  hidden_authors: [...f.preferences.hidden_authors, post.author.id].slice(-200),
                })
              }
            >
              Hide this person in Discover
            </button>
            <button
              className="min-h-10 underline"
              onClick={() =>
                change({
                  ...f.preferences,
                  hidden_posts: [...f.preferences.hidden_posts, post.id].slice(-200),
                })
              }
            >
              Hide this post
            </button>
          </div>
        </fieldset>
      </details>
      {f.error && <p role="alert" className="text-danger">{f.error}</p>}
      {notice && <p role="status">{notice}</p>}
    </div>
  )
}
export function TrendingTopics() {
  const f = useFeedPreferences(),
    { session } = useAppStore(),
    [scope, setScope] = useState('all')
  const query = useQuery({
    queryKey: ['feed-trends', session?.user.id, scope, f.preferences],
    queryFn: () => loadTrends(f.preferences, scope),
    enabled: f.ready && !f.pending,
    staleTime: 180000,
    refetchOnWindowFocus: false,
  })
  if (query.data?.mode === 'off') return null
  return (
    <section className="public-panel mb-6 space-y-3" aria-label="Trending topics">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          {query.data?.mode === 'active' ? 'Active discussions' : 'Trending'}
        </h2>
        <label className="text-sm">
          Scope{' '}
          <select className="ui-select" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="all">Across Flow</option>
            <option value="topics">My topics</option>
          </select>
        </label>
      </div>
      <QueryFeedback query={query} />
      {query.data && (
        <p className="text-xs text-ink/60">
          Public activity in the last {query.data.hours} hours.
          {query.data.mode === 'active'
            ? ' Flow is building a seven-day baseline before labelling activity as trending.'
            : ''}
        </p>
      )}
      {query.data?.items.map((t) => (
        <Link
          key={t.slug}
          to="/topics/$slug"
          params={{ slug: t.slug }}
          className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-b border-border py-2 text-sm"
        >
          <span>#{t.label}</span>
          <span className="text-ink/60">
            {t.people} people · {t.authors} authors
          </span>
        </Link>
      ))}
      {query.data && !query.data.items.length && (
        <p className="text-sm text-ink/60">
          Not enough public activity in this scope yet. A topic needs at least{' '}
          {query.data.min_people} people and {query.data.min_authors} authors.
        </p>
      )}
      <Link to="/help" hash="feed" className="inline-flex min-h-10 items-center text-xs underline">
        How trending works
      </Link>
    </section>
  )
}

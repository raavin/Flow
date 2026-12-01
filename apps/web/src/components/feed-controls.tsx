import { StatusIndicator } from './status-indicator'
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { AppButton, AppSelect } from '@superapp/ui'
import { useAppStore } from '@/hooks/useAppStore'
import { useFeedPreferences } from '@/hooks/useFeedPreferences'
import {
  defaultFeedPreferences,
  postKinds,
  presets,
  type FeedPreferences,
} from '@/lib/discovery-model'
export const kindNames: Record<string, string> = {
  note: 'General posts',
  update: 'Updates',
  product: 'Products',
  opinion: 'Opinions',
  claim: 'Claims',
  review: 'Reviews',
}
export function FeedControls() {
  const f = useFeedPreferences(),
    { session } = useAppStore()
  const [topic, setTopic] = useState(''),
    [notice, setNotice] = useState('')
  function change(next: FeedPreferences) {
    setNotice('')
    void f.change(next).then(
      () => setNotice(session ? 'Preferences saved.' : 'Preferences saved on this browser.'),
      () => {},
    )
  }
  const weights = ['more', 'normal', 'less', 'hide'] as const
  return (
    <div className="space-y-5 text-sm">
      <p className="text-ink/65">
        Choose what Discover shows you. Topic filters use the tags attached to posts. Following
        stays in date order.
      </p>
      {f.error && (
        <p role="alert" className="text-danger">
          {f.error}{' '}
          <button type="button" className="underline" onClick={f.retry}>
            Reload preferences
          </button>
        </p>
      )}
      <fieldset disabled={!f.ready || f.pending} className="space-y-5 disabled:opacity-60">
        <div>
          <h3 className="mb-2 font-semibold">Variety</h3>
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <AppButton
                key={p}
                variant={f.preferences.preset === p ? 'primary' : 'secondary'}
                aria-pressed={f.preferences.preset === p}
                onClick={() => change({ ...f.preferences, preset: p })}
              >
                {p[0].toUpperCase() + p.slice(1)}
              </AppButton>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink/60">
            Familiar favours your interests. Balanced mixes interests and new voices. Explore makes
            more room for unfamiliar topics.
          </p>
        </div>
        <div>
          <h3 className="font-semibold">Topics</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            <input
              aria-label="Topic to add"
              className="ui-input min-w-0 flex-1"
              value={topic}
              maxLength={80}
              placeholder="e.g. gardening"
              onChange={(e) => setTopic(e.target.value.toLowerCase().replace(/^#/, ''))}
            />
            <AppButton
              variant="secondary"
              disabled={
                !/^[a-z0-9][a-z0-9_-]{0,79}$/.test(topic) ||
                Object.keys(f.preferences.topic_weights).length >= 40
              }
              onClick={() => {
                change({
                  ...f.preferences,
                  topic_weights: {
                    ...f.preferences.topic_weights,
                    [topic]: 'more',
                  },
                })
                setTopic('')
              }}
            >
              Add topic
            </AppButton>
          </div>
          <div className="mt-2 divide-y divide-border">
            {Object.entries(f.preferences.topic_weights).map(([slug, weight]) => (
              <div key={slug} className="flex items-center gap-3 py-2">
                <span className="min-w-0 flex-1 break-words">#{slug}</span>
                <AppSelect
                  aria-label={`Preference for ${slug}`}
                  value={weight}
                  onChange={(e) =>
                    change({
                      ...f.preferences,
                      topic_weights: {
                        ...f.preferences.topic_weights,
                        [slug]: e.target.value as typeof weight,
                      },
                    })
                  }
                >
                  {weights.map((w) => (
                    <option key={w} value={w}>
                      {w[0].toUpperCase() + w.slice(1)}
                    </option>
                  ))}
                </AppSelect>
                <button
                  type="button"
                  className="min-h-11 px-2 underline"
                  aria-label={`Remove preference for ${slug}`}
                  onClick={() => {
                    const next = { ...f.preferences.topic_weights }
                    delete next[slug]
                    change({ ...f.preferences, topic_weights: next })
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink/60">
            Followed topics also count as interests. Hide always excludes a tagged topic from
            Discover; Less reduces its priority.
          </p>
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Post types</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {postKinds.map((kind) => (
              <label key={kind} className="flex items-center justify-between gap-3">
                {kindNames[kind]}
                <AppSelect
                  aria-label={`${kindNames[kind]} preference`}
                  value={f.preferences.kind_weights[kind] ?? 'normal'}
                  onChange={(e) =>
                    change({
                      ...f.preferences,
                      kind_weights: {
                        ...f.preferences.kind_weights,
                        [kind]: e.target.value as 'more',
                      },
                    })
                  }
                >
                  {weights.map((w) => (
                    <option key={w} value={w}>
                      {w[0].toUpperCase() + w.slice(1)}
                    </option>
                  ))}
                </AppSelect>
              </label>
            ))}
          </div>
          <p className="mt-2 text-xs text-ink/60">
            These labels are chosen by authors. They are not fact-checks.
          </p>
        </div>
        <div className="space-y-3">
          <h3 className="font-semibold">Following</h3>
          <label className="flex gap-3">
            <input
              type="checkbox"
              checked={f.preferences.show_reflows}
              onChange={(e) => change({ ...f.preferences, show_reflows: e.target.checked })}
            />
            Show Reflows from people I follow
          </label>
          {!!f.preferences.hidden_reflows.length && (
            <button
              className="min-h-11 underline"
              type="button"
              onClick={() => change({ ...f.preferences, hidden_reflows: [] })}
            >
              Show Reflows from all {f.preferences.hidden_reflows.length} hidden accounts
            </button>
          )}
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">Learn from my activity</h3>
          <label className="flex gap-3">
            <input
              type="checkbox"
              checked={f.preferences.use_activity}
              disabled={!session}
              onChange={(e) => change({ ...f.preferences, use_activity: e.target.checked })}
            />
            Use my likes and Reflows to suggest topics
          </label>
          <p className="text-xs text-ink/60">
            {session
              ? 'Only activity after you enable this is used, for up to seven days. Private messages, saves, projects and money are excluded.'
              : 'Sign in to enable learning. Visitors use explicit preferences only.'}
          </p>
          {f.learned.length > 0 ? (
            <ul className="space-y-1">
              {f.learned.map((t) => (
                <li key={t.slug} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    #{t.label} · {t.posts} {t.posts === 1 ? 'post' : 'posts'}
                  </span>
                  <button
                    type="button"
                    className="min-h-10 underline"
                    onClick={() =>
                      change({
                        ...f.preferences,
                        topic_weights: {
                          ...f.preferences.topic_weights,
                          [t.slug]: 'less',
                        },
                      })
                    }
                  >
                    Suggest less
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ink/60">No topics learned yet.</p>
          )}
          {session && (
            <AppButton
              variant="secondary"
              onClick={() =>
                void f.resetLearning().then(
                  () =>
                    setNotice(
                      'Learned interests reset. Your chosen topics and follows are unchanged.',
                    ),
                  () => {},
                )
              }
            >
              Reset learned interests
            </AppButton>
          )}
        </div>
        {(!!f.preferences.hidden_authors.length || !!f.preferences.hidden_posts.length) && (
          <div>
            <h3 className="font-semibold">Hidden in Discover</h3>
            <p>
              {f.preferences.hidden_authors.length} accounts · {f.preferences.hidden_posts.length}{' '}
              posts
            </p>
            <AppButton
              variant="secondary"
              onClick={() =>
                change({
                  ...f.preferences,
                  hidden_authors: [],
                  hidden_posts: [],
                })
              }
            >
              Clear hidden posts and accounts
            </AppButton>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <AppButton variant="secondary" onClick={() => change({ ...defaultFeedPreferences })}>
            Reset feed preferences
          </AppButton>
          {f.canUndo && (
            <AppButton
              variant="ghost"
              onClick={() => {
                void f.undo().then(
                  () => setNotice('Last change undone.'),
                  () => {},
                )
              }}
            >
              Undo last change
            </AppButton>
          )}
        </div>
      </fieldset>
      {notice && <p role="status"><StatusIndicator tone="success">{notice}</StatusIndicator></p>}
      <Link to="/help" hash="feed" className="inline-flex min-h-11 items-center underline">
        How feeds and trending work
      </Link>
    </div>
  )
}

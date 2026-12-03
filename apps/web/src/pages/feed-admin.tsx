import { StatusIndicator } from '@/components/status-indicator'
import { useEffect, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppCard, SectionHeading } from '@superapp/ui'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/hooks/useAppStore'
import { defaultFeedConfig, presets, type FeedConfig } from '@/lib/discovery-model'
import { QueryFeedback, MutationFeedback } from '@/components/request-feedback'
type AdminState = {
  admin: boolean
  version: number
  config: FeedConfig
  defaults: FeedConfig
  history: {
    version: number
    reason: string
    config: FeedConfig
    created_at: string
  }[]
}
const bounds = [
  [
    'candidates_per_pool',
    'Candidates per source',
    20,
    100,
    'Higher values offer more choice and increase query/response size.',
  ],
  [
    'author_limit',
    'Posts per author',
    1,
    10,
    'Target per 20 posts; relaxed only when supply is too small.',
  ],
  ['topic_limit', 'Posts per topic', 2, 20, 'Target per 20 posts; includes every attached topic.'],
  [
    'freshness_hours',
    'Freshness half-life (hours)',
    1,
    168,
    'A post’s freshness contribution halves after this time.',
  ],
  [
    'engagement_cap',
    'Positive engagement cap',
    1,
    100,
    'Count each person once per post; extra volume above this cap adds nothing.',
  ],
  [
    'trend_hours',
    'Trending window (hours)',
    1,
    24,
    'Recent public activity compared with the preceding seven-day baseline.',
  ],
  [
    'trend_min_people',
    'Minimum people per trend',
    5,
    1000,
    'A minimum of five is enforced by the server.',
  ],
  [
    'trend_min_authors',
    'Minimum authors per trend',
    3,
    100,
    'A minimum of three original authors is enforced.',
  ],
  [
    'trend_cache_seconds',
    'Trend cache (seconds)',
    60,
    900,
    'Reused across visitors; refreshed on demand, with no background worker.',
  ],
] as const
export function FeedAdminPage() {
  const { session } = useAppStore(),
    client = useQueryClient(),
    key = ['feed-admin', session?.user.id]
  const account = useRef(session?.user.id)
  account.current = session?.user.id
  const active = useRef(true)
  useEffect(() => {
    active.current = true
    return () => {
      active.current = false
    }
  }, [session?.user.id])
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc('feed_admin', {
        p_action: 'status',
      })
      if (error) throw error
      return data as AdminState
    },
    enabled: !!session,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  })
  const [config, setConfig] = useState<FeedConfig>(defaultFeedConfig),
    [reason, setReason] = useState(''),
    [saved, setSaved] = useState(false)
  const [editingVersion, setEditingVersion] = useState(0)
  useEffect(() => {
    if (query.data?.config) {
      setConfig(query.data.config)
      setEditingVersion(query.data.version)
    }
  }, [query.data?.config, query.data?.version])
  const mutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase!.rpc('feed_admin', {
        p_action: 'save',
        p_config: config,
        p_version: editingVersion,
        p_reason: reason,
      })
      if (error) throw error
      return data as AdminState
    },
    onSuccess: (data) => {
      if (!active.current || account.current !== session?.user.id) return
      client.setQueryData(key, data)
      setReason('')
      setSaved(true)
      void client.invalidateQueries({ queryKey: ['feed-trends'] })
    },
  })
  const dirty = JSON.stringify(config) !== JSON.stringify(query.data?.config)
  const invalid =
    presets.some((p) => config.pools[p].reduce((a, b) => a + b, 0) !== 100) ||
    Object.values(config.weights).reduce((a, b) => a + b, 0) !== 100
  function edit(next: FeedConfig) {
    setConfig(next)
    setSaved(false)
  }
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading level={1} title="Feed administration" />
        <QueryFeedback query={query} />
        {query.data && !query.data.admin ? (
          <p>This account does not have feed administrator access.</p>
        ) : (
          query.data?.admin && (
            <>
              <p className="text-sm text-ink/65">
                These settings apply across Flow. Privacy, blocks, explicit exclusions and author
                opt-outs always take precedence. Changes affect new or refreshed Discover
                selections. Current version: {query.data.version}.
              </p>
              <MutationFeedback mutation={mutation} />
              {mutation.isError && (
                <AppButton variant="secondary" onClick={() => void query.refetch()}>
                  Reload current settings
                </AppButton>
              )}
              {saved && (
                <p role="status">
                  <StatusIndicator tone="success">Feed settings saved. Existing scrolling sessions keep their order until refreshed.</StatusIndicator>
                </p>
              )}
              <form
                className="space-y-6"
                onSubmit={(e) => {
                  e.preventDefault()
                  mutation.mutate()
                }}
              >
                <fieldset disabled={mutation.isPending} className="min-w-0 space-y-6">
                  <div className="flex flex-wrap gap-5">
                    <label className="flex gap-2">
                      <input
                        type="checkbox"
                        checked={config.enabled}
                        onChange={(e) => edit({ ...config, enabled: e.target.checked })}
                      />
                      Enable discovery ranking
                    </label>
                    <label className="flex gap-2">
                      <input
                        type="checkbox"
                        checked={config.trending_enabled}
                        onChange={(e) =>
                          edit({
                            ...config,
                            trending_enabled: e.target.checked,
                          })
                        }
                      />
                      Show trending
                    </label>
                  </div>
                  <p className="text-xs text-ink/60">
                    Pausing ranking uses latest eligible posts. Pausing trending hides its panel.
                    Neither changes audiences.
                  </p>
                  <label className="block text-sm font-semibold">
                    Ranking method
                    <select
                      className="ui-select mt-2 block"
                      value={config.algorithm}
                      onChange={(e) =>
                        edit({
                          ...config,
                          algorithm: e.target.value as FeedConfig['algorithm'],
                        })
                      }
                    >
                      <option value="mixed">Weighted mix</option>
                      <option value="diverse">Diversity reranking (MMR trial)</option>
                    </select>
                  </label>
                  {config.algorithm === 'diverse' && (
                    <label className="block text-sm">
                      Repetition penalty (0–1)
                      <input
                        className="ui-input ml-2 w-24"
                        type="number"
                        required
                        min="0"
                        max="1"
                        step="0.05"
                        value={config.diversity}
                        onChange={(e) => edit({ ...config, diversity: e.target.valueAsNumber })}
                      />
                    </label>
                  )}
                  <section>
                    <h2 className="mb-2 font-semibold">Preset mix</h2>
                    <p className="mb-3 text-sm text-ink/65">
                      Each row must total 100%. These are targets; sparse sources backfill from
                      other eligible posts.
                    </p>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr>
                            <th className="py-2 pr-3">Preset</th>
                            <th>Interests %</th>
                            <th>Nearby %</th>
                            <th>New voices %</th>
                            <th>Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {presets.map((p) => (
                            <tr key={p} className="border-t border-border">
                              <th className="py-2 pr-3 font-medium">
                                {p[0].toUpperCase() + p.slice(1)}
                              </th>
                              {config.pools[p].map((n, i) => (
                                <td key={i} className="p-1">
                                  <input
                                    aria-label={`${p} ${['interests', 'nearby', 'new voices'][i]} percentage`}
                                    className="ui-input w-20"
                                    type="number"
                                    required
                                    min="0"
                                    max="100"
                                    value={n}
                                    onChange={(e) => {
                                      const values = [...config.pools[p]] as [
                                        number,
                                        number,
                                        number,
                                      ]
                                      values[i] = e.target.valueAsNumber
                                      edit({
                                        ...config,
                                        pools: { ...config.pools, [p]: values },
                                      })
                                    }}
                                  />
                                </td>
                              ))}
                              <td>{config.pools[p].reduce((a, b) => a + b, 0)}%</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-3 font-semibold">Ranking weights</h2>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {Object.entries(config.weights).map(([k, v]) => (
                        <label key={k} className="flex items-center justify-between gap-3 text-sm">
                          {k[0].toUpperCase() + k.slice(1)}
                          <input
                            className="ui-input w-24"
                            type="number"
                            required
                            min="0"
                            max="100"
                            value={v}
                            onChange={(e) =>
                              edit({
                                ...config,
                                weights: {
                                  ...config.weights,
                                  [k]: e.target.valueAsNumber,
                                },
                              })
                            }
                          />
                        </label>
                      ))}
                    </div>
                    <p className="mt-2 text-xs text-ink/60">
                      Must total 100. Engagement counts distinct people and is capped; replies and
                      reading time do not add ranking points.
                    </p>
                  </section>
                  <section className="grid gap-4 sm:grid-cols-2">
                    {bounds.map(([key, label, min, max, help]) => (
                      <label key={key} className="block text-sm">
                        <span className="font-semibold">{label}</span>
                        <input
                          className="ui-input my-2 block w-full"
                          type="number"
                          required
                          min={min}
                          max={max}
                          value={config[key]}
                          onChange={(e) => edit({ ...config, [key]: e.target.valueAsNumber })}
                        />
                        <span className="text-xs text-ink/60">{help}</span>
                      </label>
                    ))}
                  </section>
                  {dirty && (
                    <details open className="ui-panel p-4">
                      <summary className="cursor-pointer font-semibold"><StatusIndicator tone="warning">Unsaved changes</StatusIndicator></summary>
                      <ul className="mt-2 space-y-1 text-xs">
                        {Object.keys(config)
                          .filter(
                            (k) =>
                              JSON.stringify(config[k as keyof FeedConfig]) !==
                              JSON.stringify(query.data!.config[k as keyof FeedConfig]),
                          )
                          .map((k) => (
                            <li key={k}>
                              <strong>{k.replaceAll('_', ' ')}</strong>:{' '}
                              {JSON.stringify(query.data!.config[k as keyof FeedConfig])} →{' '}
                              {JSON.stringify(config[k as keyof FeedConfig])}
                            </li>
                          ))}
                      </ul>
                    </details>
                  )}
                  <label className="block text-sm font-semibold">
                    Reason for change
                    <input
                      className="ui-input mt-2 w-full"
                      minLength={5}
                      maxLength={300}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Reduce repeated authors after reviewing the feed"
                    />
                  </label>
                  {invalid && (
                    <p role="alert" className="text-danger">Each preset and the ranking weights must total 100.</p>
                  )}
                  <div className="flex flex-wrap gap-3">
                    <AppButton
                      type="submit"
                      disabled={!dirty || invalid || reason.trim().length < 5 || mutation.isPending}
                    >
                      {mutation.isPending ? 'Saving…' : 'Save changes'}
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        edit(query.data!.defaults)
                        setReason('Restore default feed settings')
                      }}
                    >
                      Load defaults
                    </AppButton>
                    <AppButton
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        edit(query.data!.config)
                        setReason('')
                      }}
                    >
                      Discard edits
                    </AppButton>
                  </div>
                </fieldset>
              </form>
              <details className="border-t border-border pt-4">
                <summary className="cursor-pointer font-semibold">
                  Change history and restore
                </summary>
                <div className="divide-y divide-border">
                  {query.data.history.map((h) => (
                    <div
                      key={h.version}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                    >
                      <div>
                        <p>
                          Version {h.version} · {new Date(h.created_at).toLocaleString()}
                        </p>
                        <p className="text-ink/65">{h.reason}</p>
                      </div>
                      <AppButton
                        variant="secondary"
                        disabled={mutation.isPending}
                        onClick={() => {
                          edit(h.config)
                          setReason(`Restore configuration from version ${h.version}`)
                        }}
                      >
                        Load version {h.version}
                      </AppButton>
                    </div>
                  ))}
                </div>
                <p className="text-xs">
                  Loading a version only fills the form. Review and save it to apply a new version.
                </p>
              </details>
              <section className="space-y-2 border-t border-border pt-4 text-sm">
                <h2 className="font-semibold">How to tune the feed</h2>
                <ol className="list-decimal space-y-2 pl-5">
                  <li>
                    Start from defaults. Check Following, Discover and Explore with different
                    accounts and preference presets.
                  </li>
                  <li>
                    Change one group of parameters at a time and record the reason. Keep room for
                    new voices; increasing engagement weight can favour established posts.
                  </li>
                  <li>
                    Review the old and new values, then save. Refresh Discover to evaluate the new
                    selection.
                  </li>
                  <li>
                    Watch useful variety, hidden-content feedback and query latency. More replies or
                    time spent are not sufficient evidence of improvement.
                  </li>
                  <li>
                    Use change history to load a previous version, then save to roll back. Keep
                    privacy and participation safeguards intact.
                  </li>
                </ol>
                <p>
                  Trending needs seven days of collected activity before it uses the “Trending”
                  label. Until then it shows Active discussions. No historical engagement is
                  invented.
                </p>
                <a
                  className="underline"
                  href="https://github.com/raavin/Flow/blob/main/docs/admin/feed-administration.md"
                  target="_blank"
                  rel="noreferrer"
                >
                  Full administrator guide
                </a>
              </section>
            </>
          )
        )}
        <Link
          to="/app/settings/feed"
          className="inline-flex min-h-11 items-center text-sm underline"
        >
          Personal feed preferences
        </Link>
      </AppCard>
    </div>
  )
}

export const postKinds = ['note', 'update', 'product', 'opinion', 'claim', 'review'] as const
export const presets = ['familiar', 'balanced', 'explore'] as const
export type FeedPreferences = {
  preset: (typeof presets)[number]
  default_feed: 'following' | 'discover'
  topic_weights: Record<string, 'more' | 'normal' | 'less' | 'hide'>
  kind_weights: Record<string, 'more' | 'normal' | 'less' | 'hide'>
  hidden_authors: string[]
  hidden_posts: string[]
  hidden_reflows: string[]
  show_reflows: boolean
  use_activity: boolean
}
export const defaultFeedPreferences: FeedPreferences = {
  preset: 'balanced',
  default_feed: 'following',
  topic_weights: {},
  kind_weights: {},
  hidden_authors: [],
  hidden_posts: [],
  hidden_reflows: [],
  show_reflows: true,
  use_activity: false,
}
export type FeedConfig = {
  enabled: boolean
  trending_enabled: boolean
  algorithm: 'mixed' | 'diverse'
  pools: Record<(typeof presets)[number], [number, number, number]>
  weights: {
    interests: number
    relationships: number
    freshness: number
    engagement: number
  }
  candidates_per_pool: number
  author_limit: number
  topic_limit: number
  freshness_hours: number
  engagement_cap: number
  diversity: number
  trend_hours: number
  trend_min_people: number
  trend_min_authors: number
  trend_cache_seconds: number
}
export const defaultFeedConfig: FeedConfig = {
  enabled: true,
  trending_enabled: true,
  algorithm: 'mixed',
  pools: {
    familiar: [70, 20, 10],
    balanced: [50, 25, 25],
    explore: [30, 25, 45],
  },
  weights: { interests: 45, relationships: 25, freshness: 20, engagement: 10 },
  candidates_per_pool: 60,
  author_limit: 2,
  topic_limit: 6,
  freshness_hours: 48,
  engagement_cap: 20,
  diversity: 0.3,
  trend_hours: 2,
  trend_min_people: 5,
  trend_min_authors: 3,
  trend_cache_seconds: 300,
}
export type FeedCandidate = {
  id: string
  author_id: string
  created_at: string
  kind: string
  topics: { slug: string; label: string }[]
  followed: boolean
  nearby: boolean
  positive_people: number
}
export type RankedPost = FeedCandidate & {
  pool: number
  reason: string
  score: number
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export function cleanFeedPreferences(raw: unknown): FeedPreferences {
  const p = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  function weights(value: unknown, kinds = false) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
    return Object.fromEntries(
      Object.entries(value)
        .filter(
          ([k, v]) =>
            (kinds
              ? (postKinds as readonly string[]).includes(k)
              : /^[a-z0-9][a-z0-9_-]{0,79}$/.test(k)) &&
            ['more', 'normal', 'less', 'hide'].includes(String(v)),
        )
        .slice(0, 40),
    ) as FeedPreferences['topic_weights']
  }
  const ids = (v: unknown) =>
    Array.isArray(v)
      ? [
          ...new Set(
            v
              .filter((x): x is string => typeof x === 'string' && uuid.test(x))
              .map((x) => x.toLowerCase()),
          ),
        ].slice(-200)
      : []
  return {
    preset: presets.includes(p.preset as (typeof presets)[number])
      ? (p.preset as (typeof presets)[number])
      : 'balanced',
    default_feed: p.default_feed === 'discover' ? 'discover' : 'following',
    topic_weights: weights(p.topic_weights),
    kind_weights: weights(p.kind_weights, true),
    hidden_authors: ids(p.hidden_authors),
    hidden_posts: ids(p.hidden_posts),
    hidden_reflows: ids(p.hidden_reflows),
    show_reflows: p.show_reflows !== false,
    use_activity: p.use_activity === true,
  }
}
function hash(value: string) {
  let n = 2166136261
  for (let i = 0; i < value.length; i++) n = Math.imul(n ^ value.charCodeAt(i), 16777619)
  return n >>> 0
}
export function rankDiscovery(
  candidates: FeedCandidate[],
  preferences: FeedPreferences,
  config: FeedConfig,
  context: {
    now: number
    seed: string
    subscribed: string[]
    learned: string[]
  },
) {
  const interests = new Set([
    ...context.subscribed,
    ...(preferences.use_activity ? context.learned : []),
  ])
  Object.entries(preferences.topic_weights).forEach(([slug, weight]) => {
    if (weight === 'more' || weight === 'normal') interests.add(slug)
    else interests.delete(slug)
  })
  const rows: RankedPost[] = [...new Map(candidates.map((p) => [p.id, p])).values()]
    .filter(
      (p) =>
        !preferences.hidden_posts.includes(p.id) &&
        !preferences.hidden_authors.includes(p.author_id) &&
        preferences.kind_weights[p.kind] !== 'hide' &&
        !p.topics.some((t) => preferences.topic_weights[t.slug] === 'hide'),
    )
    .map((p) => {
      const matching = p.topics.filter((t) => interests.has(t.slug))
      const pool = matching.length ? 0 : p.nearby || p.followed ? 1 : 2
      const more = matching.some((t) => preferences.topic_weights[t.slug] === 'more')
      const less =
        p.topics.some((t) => preferences.topic_weights[t.slug] === 'less') ||
        preferences.kind_weights[p.kind] === 'less'
      const freshness = Math.pow(
        0.5,
        Math.max(0, context.now - Date.parse(p.created_at)) / 3600000 / config.freshness_hours,
      )
      const engagement =
        Math.log1p(Math.min(config.engagement_cap, p.positive_people)) /
        Math.log1p(config.engagement_cap)
      const score =
        (config.weights.interests * (matching.length ? (more ? 1 : 0.75) : 0) +
          config.weights.relationships * (p.followed ? 1 : p.nearby ? 0.6 : 0) +
          config.weights.freshness * freshness +
          config.weights.engagement * engagement +
          (preferences.kind_weights[p.kind] === 'more' ? 10 : 0)) *
        (less ? 0.4 : 1)
      return {
        ...p,
        pool,
        score,
        reason: matching.length
          ? `Topic: ${matching[0].label}`
          : p.followed
            ? 'From someone you follow'
            : p.nearby
              ? 'Reflowed by someone you follow'
              : 'New topic or voice',
      }
    })
  if (!config.enabled)
    return rows
      .sort(
        (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || a.id.localeCompare(b.id),
      )
      .map((p) => ({ ...p, reason: 'Latest eligible post' }))
  const remaining = rows.sort(
    (a, b) => b.score - a.score || hash(context.seed + a.id) - hash(context.seed + b.id),
  )
  const output: RankedPost[] = []
  const weights = config.pools[preferences.preset]
  const used = [0, 0, 0]
  let authorCounts = new Map<string, number>(),
    topicCounts = new Map<string, number>()
  const similarity = (a: FeedCandidate, b: FeedCandidate) =>
    a.author_id === b.author_id
      ? 1
      : a.topics.length || b.topics.length
        ? a.topics.filter((t) => b.topics.some((x) => x.slug === t.slug)).length /
          new Set([...a.topics, ...b.topics].map((t) => t.slug)).size
        : 0
  while (remaining.length) {
    if (output.length % 20 === 0) {
      authorCounts = new Map()
      topicCounts = new Map()
    }
    const permitted = (p: RankedPost) =>
      (authorCounts.get(p.author_id) ?? 0) < config.author_limit &&
      p.topics.every((t) => (topicCounts.get(t.slug) ?? 0) < config.topic_limit)
    let eligible = remaining.filter(permitted)
    // Sparse feeds backfill rather than loop or invent posts. Hard exclusions above never relax.
    if (!eligible.length) eligible = remaining
    const available = new Set(eligible.map((p) => p.pool))
    const pool = [0, 1, 2]
      .filter((n) => available.has(n))
      .sort(
        (a, b) =>
          (weights[b] * (output.length + 1)) / 100 -
          used[b] -
          ((weights[a] * (output.length + 1)) / 100 - used[a]),
      )[0]
    const options = eligible.filter((p) => p.pool === pool)
    const recent = output.slice(-20)
    const adjusted = (p: RankedPost) =>
      (pool === 2
        ? 0.35 * (1 - hash(context.seed + p.id) / 4294967295) +
          (0.15 * p.score) / 100 -
          (p.topics.some((t) => preferences.topic_weights[t.slug] === 'less') ||
          preferences.kind_weights[p.kind] === 'less'
            ? 0.5
            : 0)
        : p.score / 100) -
      (config.algorithm === 'diverse'
        ? config.diversity * Math.max(0, ...recent.map((q) => similarity(p, q)))
        : 0)
    // Rotate the exploration pool, including posts with no engagement, without unstable random paging.
    options.sort(
      (a, b) => adjusted(b) - adjusted(a) || hash(context.seed + a.id) - hash(context.seed + b.id),
    )
    const chosen = options[0]
    output.push(chosen)
    used[pool]++
    authorCounts.set(chosen.author_id, (authorCounts.get(chosen.author_id) ?? 0) + 1)
    chosen.topics.forEach((t) => topicCounts.set(t.slug, (topicCounts.get(t.slug) ?? 0) + 1))
    remaining.splice(
      remaining.findIndex((p) => p.id === chosen.id),
      1,
    )
  }
  return output
}

import { describe, it, expect } from 'vitest'
import {
  rankDiscovery,
  cleanFeedPreferences,
  defaultFeedPreferences as prefs,
  defaultFeedConfig as config,
  type FeedCandidate,
} from './discovery-model'
const now = Date.parse('2026-11-30T10:00:00Z'),
  context = { now, seed: 'test', subscribed: ['gardening'], learned: [] }
const post = (id: string, patch: Partial<FeedCandidate> = {}): FeedCandidate => ({
  id,
  author_id: 'author-' + id,
  created_at: new Date(now).toISOString(),
  kind: 'note',
  topics: [],
  followed: false,
  nearby: false,
  positive_people: 0,
  ...patch,
})
const sources = () =>
  Array.from({ length: 120 }, (_, i) =>
    post(String(i), {
      topics: [{ slug: i < 40 ? 'gardening' : 'topic-' + i, label: 'Topic ' + i }],
      nearby: i >= 40 && i < 80,
    }),
  )
describe('Discover ranking', () => {
  it('uses a 50/25/25 mix when all sources have enough supply', () => {
    const rows = rankDiscovery(sources(), prefs, { ...config, topic_limit: 20 }, context).slice(
      0,
      20,
    )
    expect([0, 1, 2].map((n) => rows.filter((p) => p.pool === n).length)).toEqual([10, 5, 5])
  })
  it('keeps exclusions hard during sparse backfill and deduplicates originals', () => {
    const rows = rankDiscovery(
      [
        post('1'),
        post('1'),
        post('2', { kind: 'review' }),
        post('3', { topics: [{ slug: 'hidden', label: 'Hidden' }] }),
        post('4', { author_id: 'hidden' }),
      ],
      {
        ...prefs,
        kind_weights: { review: 'hide' },
        topic_weights: { hidden: 'hide' },
        hidden_authors: ['hidden'],
      },
      config,
      context,
    )
    expect(rows.map((p) => p.id)).toEqual(['1'])
  })
  it('keeps the same order for a snapshot but refreshes unfamiliar voices with a new seed', () => {
    const a = rankDiscovery(sources(), prefs, config, context)
    expect(rankDiscovery(sources(), prefs, config, context)).toEqual(a)
    expect(rankDiscovery(sources(), prefs, config, { ...context, seed: 'refresh' })).not.toEqual(a)
  })
  it('caps repeated authors and topics when alternatives exist', () => {
    const rows = rankDiscovery(
      sources().map((p, i) => ({
        ...p,
        author_id: i < 10 ? 'prolific' : p.author_id,
      })),
      prefs,
      config,
      context,
    ).slice(0, 20)
    expect(rows.filter((p) => p.author_id === 'prolific').length).toBeLessThanOrEqual(2)
    expect(
      rows.filter((p) => p.topics.some((t) => t.slug === 'gardening')).length,
    ).toBeLessThanOrEqual(6)
  })
  it('does not require engagement for unfamiliar voices and respects Less in that pool', () => {
    const candidates = [
      post('disliked', { topics: [{ slug: 'sport', label: 'Sport' }] }),
      post('new'),
    ]
    const rows = rankDiscovery(candidates, { ...prefs, topic_weights: { sport: 'less' } }, config, {
      ...context,
      subscribed: [],
    })
    expect(rows.map((p) => p.id)).toEqual(['new', 'disliked'])
  })
  it('ignores learned topics unless explicitly enabled and honours explicit Less over learning', () => {
    const candidates = [post('a', { topics: [{ slug: 'sport', label: 'Sport' }] })],
      c = { ...context, learned: ['sport'] }
    expect(rankDiscovery(candidates, prefs, config, c)[0].pool).toBe(2)
    expect(rankDiscovery(candidates, { ...prefs, use_activity: true }, config, c)[0].pool).toBe(0)
    expect(
      rankDiscovery(
        candidates,
        { ...prefs, use_activity: true, topic_weights: { sport: 'less' } },
        config,
        c,
      )[0].pool,
    ).toBe(2)
  })
  it('caps engagement influence and decays freshness', () => {
    const rows = rankDiscovery(
      [
        post('cap', { positive_people: 20 }),
        post('huge', { positive_people: 2000 }),
        post('old', { created_at: '2026-11-01T00:00:00Z' }),
      ],
      prefs,
      config,
      context,
    )
    expect(rows.find((p) => p.id === 'cap')!.score).toBe(rows.find((p) => p.id === 'huge')!.score)
    expect(rows.find((p) => p.id === 'old')!.score).toBeLessThan(
      rows.find((p) => p.id === 'cap')!.score,
    )
  })
  it('can pause ranking without bypassing hides', () => {
    const rows = rankDiscovery(
      [post('old', { created_at: '2026-10-01T00:00Z' }), post('new'), post('hidden')],
      { ...prefs, hidden_posts: ['hidden'] },
      { ...config, enabled: false },
      context,
    )
    expect(rows.map((p) => p.id)).toEqual(['new', 'old'])
  })
  it('MMR favours a different topic when relevance is equal', () => {
    const candidates = [
      post('a', { topics: [{ slug: 'gardening', label: 'Garden' }] }),
      post('b', { topics: [{ slug: 'gardening', label: 'Garden' }] }),
      post('c', { topics: [{ slug: 'food', label: 'Food' }] }),
    ]
    const rows = rankDiscovery(
      candidates,
      prefs,
      { ...config, algorithm: 'diverse', diversity: 1 },
      { ...context, subscribed: ['gardening', 'food'] },
    )
    expect(rows[0].topics[0].slug).not.toBe(rows[1].topics[0].slug)
  })
  it('sanitizes malformed local preferences and bounds maps and exclusions', () => {
    expect(
      cleanFeedPreferences({
        preset: 'evil',
        topic_weights: { good: 'hide', BAD: 'more' },
        hidden_posts: ['secret'],
        use_activity: 'yes',
      }),
    ).toMatchObject({
      preset: 'balanced',
      topic_weights: { good: 'hide' },
      hidden_posts: [],
      use_activity: false,
    })
    expect(
      Object.keys(
        cleanFeedPreferences({
          topic_weights: Object.fromEntries(
            Array.from({ length: 100 }, (_, i) => ['topic' + i, 'more']),
          ),
        }).topic_weights,
      ),
    ).toHaveLength(40)
  })
})

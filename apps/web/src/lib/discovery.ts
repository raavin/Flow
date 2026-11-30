import { supabase } from './supabase'
import {
  defaultFeedConfig,
  rankDiscovery,
  type FeedCandidate,
  type FeedConfig,
  type FeedPreferences,
} from './discovery-model'
import type { PublicPost } from './public-browse'
export async function createDiscoverySnapshot(preferences: FeedPreferences, seed: string) {
  if (!supabase) return { posts: [], config: defaultFeedConfig, version: 0 }
  const { data, error } = await supabase.rpc('discovery_candidates', {
    p_preferences: preferences,
    p_seed: seed,
  })
  if (error) throw error
  const config = (data?.config ?? defaultFeedConfig) as FeedConfig
  const posts = rankDiscovery((data?.candidates ?? []) as FeedCandidate[], preferences, config, {
    now: Date.parse(data?.at ?? new Date().toISOString()),
    seed,
    subscribed: data?.subscribed ?? [],
    learned: (data?.learned ?? []).map((t: { slug: string }) => t.slug),
  })
  return { posts, config, version: data?.config_version ?? 0 }
}
export async function loadDiscoveryPosts(
  ids: string[],
  preferences: FeedPreferences,
): Promise<PublicPost[]> {
  if (!ids.length || !supabase) return []
  const { data, error } = await supabase.rpc('discovery_posts', {
    p_ids: ids,
    p_preferences: preferences,
  })
  if (error) throw error
  return data ?? []
}
export type Trends = {
  mode: 'off' | 'active' | 'trending'
  items: { slug: string; label: string; people: number; authors: number }[]
  hours: number
  computed_at: string | null
  min_people: number
  min_authors: number
}
export async function loadTrends(preferences: FeedPreferences, scope: string): Promise<Trends> {
  if (!supabase)
    return {
      mode: 'off',
      items: [],
      hours: 2,
      computed_at: null,
      min_people: 5,
      min_authors: 3,
    }
  const { data, error } = await supabase.rpc('discovery_trends', {
    p_preferences: preferences,
    p_scope: scope,
  })
  if (error) throw error
  return data ?? { mode: 'off', items: [], hours: 2, min_people: 5, min_authors: 3 }
}

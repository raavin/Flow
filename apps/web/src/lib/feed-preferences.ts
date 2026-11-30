import {
  cleanFeedPreferences,
  defaultFeedPreferences,
  type FeedPreferences,
} from './discovery-model'
import { supabase } from './supabase'
export type FeedPreferenceState = {
  preferences: FeedPreferences
  version: number
  learning_since: string | null
  learned: { slug: string; label: string; posts: number }[]
}
type LocalFeedState = {
  preferences: FeedPreferences
  edited: boolean
  claimedBy?: string
}
const key = 'flow-feed-preferences-v1'
let memory: LocalFeedState = {
  preferences: defaultFeedPreferences,
  edited: false,
}
let cached: string | null | undefined
let durable = true
const listeners = new Set<() => void>()
export function getLocalFeedPreferences(): LocalFeedState {
  if (!durable) return memory
  try {
    const raw = localStorage.getItem(key)
    if (raw !== cached) {
      cached = raw
      const data = raw && raw.length <= 25000 ? JSON.parse(raw) : {}
      memory = {
        preferences: cleanFeedPreferences(data?.preferences),
        edited: data?.edited === true,
        ...(typeof data?.claimedBy === 'string' ? { claimedBy: data.claimedBy } : {}),
      }
    }
  } catch {
    /* Keep explicit choices in memory if storage is unavailable. */
  }
  return memory
}
export function writeLocalFeedPreferences(state: LocalFeedState) {
  memory = state
  try {
    cached = JSON.stringify(state)
    localStorage.setItem(key, cached)
    durable = true
  } catch {
    durable = false /* In-memory fallback. */
  }
  listeners.forEach((fn) => fn())
}
export function subscribeFeedPreferences(fn: () => void) {
  listeners.add(fn)
  const changed = () => {
    getLocalFeedPreferences()
    fn()
  }
  window.addEventListener('storage', changed)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', changed)
  }
}
export async function loadFeedPreferences(uid: string): Promise<FeedPreferenceState> {
  if (!supabase)
    return {
      preferences: defaultFeedPreferences,
      version: 0,
      learning_since: null,
      learned: [],
    }
  const local = getLocalFeedPreferences()
  const importing = local.edited && (!local.claimedBy || local.claimedBy === uid)
  if (importing) writeLocalFeedPreferences({ ...local, claimedBy: uid })
  const { data, error } = await supabase.rpc('discovery_preferences', {
    p_action: importing ? 'import' : 'get',
    p_expected_user: uid,
    p_preferences: importing ? local.preferences : {},
  })
  if (error) throw error
  if (importing && getLocalFeedPreferences().claimedBy === uid)
    writeLocalFeedPreferences({
      preferences: defaultFeedPreferences,
      edited: false,
    })
  return {
    preferences: cleanFeedPreferences(data?.preferences),
    version: data?.version ?? 0,
    learning_since: data?.learning_since ?? null,
    learned: data?.learned ?? [],
  }
}

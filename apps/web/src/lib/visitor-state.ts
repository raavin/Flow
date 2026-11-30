// Only public identifiers and explicit display choices are stored on this device.
// Never persist account data, post text, tokens, or a queued public interaction.
export type BrowsePreferences = {
  theme?: 'mono' | 'clean' | 'quirky' | 'flow'
  showReviews?: boolean
  marketplaceKind?: string
}
export type VisitorState = {
  version: 1
  posts: string[]
  listings: string[]
  events: string[]
  preferences: BrowsePreferences
  claimedBy?: string
}
export const VISITOR_KEY = 'flow-visitor-v1'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const empty = (): VisitorState => ({
  version: 1,
  posts: [],
  listings: [],
  events: [],
  preferences: {},
})
export function cleanPreferences(value: unknown): BrowsePreferences {
  const p = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  return {
    ...(['mono', 'clean', 'quirky', 'flow'].includes(String(p.theme))
      ? { theme: p.theme as BrowsePreferences['theme'] }
      : {}),
    ...(typeof p.showReviews === 'boolean' ? { showReviews: p.showReviews } : {}),
    ...(['', 'product', 'service', 'digital', 'template', 'experience'].includes(
      String(p.marketplaceKind),
    )
      ? { marketplaceKind: String(p.marketplaceKind) }
      : {}),
  }
}
export function parseVisitorState(raw: string | null): VisitorState {
  try {
    if (!raw || raw.length > 40000) return empty()
    const p = JSON.parse(raw)
    if (p?.version !== 1) return empty()
    const ids = (v: unknown): string[] =>
      Array.isArray(v)
        ? [
            ...new Set(v.filter((id): id is string => typeof id === 'string' && UUID.test(id))),
          ].slice(-200)
        : []
    return {
      version: 1,
      posts: ids(p.posts),
      listings: ids(p.listings),
      events: ids(p.events),
      preferences: cleanPreferences(p.preferences),
      ...(typeof p.claimedBy === 'string' && UUID.test(p.claimedBy)
        ? { claimedBy: p.claimedBy }
        : {}),
    }
  } catch {
    return empty()
  }
}
let memory: VisitorState | undefined
let cachedRaw: string | null | undefined
let durable = true
const listeners = new Set<() => void>()
export function getVisitorState(): VisitorState {
  if (!durable && memory) return memory
  try {
    const raw = localStorage.getItem(VISITOR_KEY)
    if (!memory || raw !== cachedRaw) {
      memory = parseVisitorState(raw)
      cachedRaw = raw
    }
  } catch {
    durable = false
  }
  return memory ?? (memory = empty())
}
export function hasVisitorState(s: VisitorState) {
  return !!(
    s.posts.length ||
    s.listings.length ||
    s.events.length ||
    Object.keys(s.preferences).length
  )
}
export function visitorStorageAvailable() {
  return durable
}
export function writeVisitorState(next: VisitorState) {
  memory = next
  try {
    cachedRaw = JSON.stringify(next)
    localStorage.setItem(VISITOR_KEY, cachedRaw)
    durable = true
  } catch {
    durable = false
  }
  listeners.forEach((fn) => fn())
}
export function subscribeVisitorState(fn: () => void) {
  listeners.add(fn)
  const storage = () => {
    getVisitorState()
    fn()
  }
  window.addEventListener('storage', storage)
  return () => {
    listeners.delete(fn)
    window.removeEventListener('storage', storage)
  }
}
export function toggleVisitorSave(kind: 'posts' | 'listings' | 'events', id: string) {
  if (!UUID.test(id)) return
  const s = getVisitorState()
  if (s.claimedBy)
    throw new Error(
      'These saves are waiting for another account. Clear them or sign back into that account.',
    )
  writeVisitorState({
    ...s,
    [kind]: s[kind].includes(id) ? s[kind].filter((x) => x !== id) : [...s[kind], id].slice(-200),
  })
}
export function setVisitorPreferences(p: BrowsePreferences) {
  const s = getVisitorState()
  if (!s.claimedBy)
    writeVisitorState({ ...s, preferences: { ...s.preferences, ...cleanPreferences(p) } })
}
export function claimVisitorState(userId: string): VisitorState | null {
  const s = getVisitorState()
  if (!hasVisitorState(s) || (s.claimedBy && s.claimedBy !== userId)) return null
  const claimed = { ...s, claimedBy: userId }
  writeVisitorState(claimed)
  return claimed
}
export function finishVisitorImport(snapshot: VisitorState) {
  const current = getVisitorState()
  if (current.claimedBy !== snapshot.claimedBy) return
  const preferences = { ...current.preferences }
  for (const key of Object.keys(snapshot.preferences) as (keyof BrowsePreferences)[])
    if (preferences[key] === snapshot.preferences[key]) delete preferences[key]
  writeVisitorState({
    ...empty(),
    posts: current.posts.filter((id) => !snapshot.posts.includes(id)),
    listings: current.listings.filter((id) => !snapshot.listings.includes(id)),
    events: current.events.filter((id) => !snapshot.events.includes(id)),
    preferences,
  })
}
export function clearVisitorState() {
  writeVisitorState(empty())
}

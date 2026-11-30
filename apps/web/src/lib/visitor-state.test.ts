import { beforeEach, expect, it, vi } from 'vitest'
import {
  claimVisitorState,
  clearVisitorState,
  finishVisitorImport,
  getVisitorState,
  parseVisitorState,
  setVisitorPreferences,
  toggleVisitorSave,
  visitorStorageAvailable,
  writeVisitorState,
  VISITOR_KEY,
} from './visitor-state'
const a = '00000000-0000-0000-0000-000000000001',
  b = '00000000-0000-0000-0000-000000000002'
beforeEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  clearVisitorState()
})
it('accepts only bounded public identifiers and known display choices', () => {
  const parsed = parseVisitorState(
    JSON.stringify({
      version: 1,
      posts: [a, a, '/app/budgets', '<script>'],
      listings: [b],
      events: [b],
      preferences: {
        theme: 'clean',
        showReviews: false,
        marketplaceKind: 'experience',
        token: 'secret',
      },
      privateNote: 'secret',
    }),
  )
  expect(parsed).toEqual({
    version: 1,
    posts: [a],
    listings: [b],
    events: [b],
    preferences: { theme: 'clean', showReviews: false, marketplaceKind: 'experience' },
  })
  expect(parseVisitorState('{broken')).toEqual({
    version: 1,
    posts: [],
    listings: [],
    events: [],
    preferences: {},
  })
  expect(parseVisitorState('x'.repeat(40001)).posts).toEqual([])
})
it('keeps browser saves after a failed import and never transfers them to a different account', () => {
  toggleVisitorSave('posts', a)
  setVisitorPreferences({ theme: 'mono' })
  const claim = claimVisitorState(a)!
  expect(claimVisitorState(b)).toBeNull()
  expect(getVisitorState().posts).toEqual([a])
  expect(claimVisitorState(a)).toEqual(claim)
  expect(() => toggleVisitorSave('events', b)).toThrow(/another account/)
  finishVisitorImport(claim)
  expect(getVisitorState().posts).toEqual([])
  expect(getVisitorState().claimedBy).toBeUndefined()
})
it('acknowledges only the imported snapshot, preserving newer saves and preferences', () => {
  toggleVisitorSave('posts', a)
  setVisitorPreferences({ theme: 'mono' })
  const snapshot = claimVisitorState(a)!
  writeVisitorState({ ...snapshot, posts: [a, b], preferences: { theme: 'clean' } })
  finishVisitorImport(snapshot)
  expect(getVisitorState().posts).toEqual([b])
  expect(getVisitorState().preferences).toEqual({ theme: 'clean' })
})
it('retains saves in memory if writing is blocked but reading storage still works', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('Quota exceeded')
  })
  toggleVisitorSave('posts', a)
  expect(getVisitorState().posts).toEqual([a])
  expect(visitorStorageAvailable()).toBe(false)
  toggleVisitorSave('events', b)
  expect(getVisitorState().posts).toEqual([a])
  expect(getVisitorState().events).toEqual([b])
})
it('reads changes from another tab and produces a stable snapshot between changes', () => {
  const first = getVisitorState()
  expect(getVisitorState()).toBe(first)
  localStorage.setItem(VISITOR_KEY, JSON.stringify({ ...first, posts: [a] }))
  expect(getVisitorState().posts).toEqual([a])
  expect(getVisitorState()).toBe(getVisitorState())
})
it('limits each save list to 200 without duplicating items', () => {
  const ids = Array.from(
    { length: 250 },
    (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, '0')}`,
  )
  expect(parseVisitorState(JSON.stringify({ version: 1, posts: ids })).posts).toHaveLength(200)
  toggleVisitorSave('posts', a)
  toggleVisitorSave('posts', a)
  expect(getVisitorState().posts).toEqual([])
})

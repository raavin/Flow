import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => ({ supabase: { rpc } }))
import {
  getLocalFeedPreferences,
  writeLocalFeedPreferences,
  loadFeedPreferences,
} from './feed-preferences'
import { defaultFeedPreferences } from './discovery-model'
beforeEach(() => {
  localStorage.clear()
  writeLocalFeedPreferences({
    preferences: defaultFeedPreferences,
    edited: false,
  })
  rpc.mockReset()
})
afterEach(() => vi.restoreAllMocks())
it('imports visitor choices once and uses the account preferences returned by the server', async () => {
  writeLocalFeedPreferences({
    preferences: { ...defaultFeedPreferences, preset: 'explore' },
    edited: true,
  })
  rpc.mockResolvedValue({
    data: {
      preferences: { ...defaultFeedPreferences, preset: 'familiar' },
      version: 3,
      learned: [],
    },
    error: null,
  })
  expect((await loadFeedPreferences('alice')).preferences.preset).toBe('familiar')
  expect(rpc).toHaveBeenCalledWith(
    'discovery_preferences',
    expect.objectContaining({
      p_action: 'import',
      p_expected_user: 'alice',
      p_preferences: expect.objectContaining({ preset: 'explore' }),
    }),
  )
  expect(getLocalFeedPreferences().edited).toBe(false)
  await loadFeedPreferences('alice')
  expect(rpc).toHaveBeenLastCalledWith(
    'discovery_preferences',
    expect.objectContaining({ p_action: 'get' }),
  )
})
it('keeps a failed import bound to its account instead of transferring it to the next account', async () => {
  writeLocalFeedPreferences({
    preferences: { ...defaultFeedPreferences, preset: 'explore' },
    edited: true,
  })
  rpc.mockResolvedValueOnce({ error: new Error('offline') })
  await expect(loadFeedPreferences('alice')).rejects.toThrow('offline')
  expect(getLocalFeedPreferences().claimedBy).toBe('alice')
  rpc.mockResolvedValue({
    data: { preferences: defaultFeedPreferences },
    error: null,
  })
  await loadFeedPreferences('bob')
  expect(rpc).toHaveBeenLastCalledWith(
    'discovery_preferences',
    expect.objectContaining({ p_action: 'get', p_expected_user: 'bob' }),
  )
  expect(getLocalFeedPreferences().claimedBy).toBe('alice')
})
it('sanitizes tampered local state', () => {
  localStorage.setItem(
    'flow-feed-preferences-v1',
    JSON.stringify({
      preferences: {
        preset: 'bad',
        hidden_posts: ['not-an-id'],
        topic_weights: { test: 'hide' },
      },
      edited: true,
    }),
  )
  expect(getLocalFeedPreferences().preferences).toMatchObject({
    preset: 'balanced',
    hidden_posts: [],
    topic_weights: { test: 'hide' },
  })
})
it('retains explicit choices in memory when local storage writes fail', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
    throw new Error('Storage full')
  })
  writeLocalFeedPreferences({
    preferences: { ...defaultFeedPreferences, preset: 'explore' },
    edited: true,
  })
  expect(getLocalFeedPreferences().preferences.preset).toBe('explore')
})

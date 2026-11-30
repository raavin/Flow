import '../test-setup'
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { PropsWithChildren } from 'react'
const state = vi.hoisted(() => ({ uid: 'alice', rpc: vi.fn() }))
vi.mock('./useAppStore', () => ({
  useAppStore: () => ({
    session: state.uid ? { user: { id: state.uid } } : null,
    profile: state.uid ? { id: state.uid } : null,
  }),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { rpc: state.rpc } }))
import { useFeedPreferences } from './useFeedPreferences'
import { defaultFeedPreferences as preferences } from '@/lib/discovery-model'
const clients: QueryClient[] = []
function setup() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  clients.push(client)
  client.setQueryData(['feed-preferences', 'alice'], {
    preferences,
    version: 1,
    learned: [],
    learning_since: null,
  })
  const wrapper = ({ children }: PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { ...renderHook(() => useFeedPreferences(), { wrapper }), client }
}
afterEach(() => {
  cleanup()
  clients.splice(0).forEach((c) => c.clear())
  state.rpc.mockReset()
  state.uid = 'alice'
})
it('optimistically changes preferences and restores them with a shared error when saving fails', async () => {
  let done!: (v: unknown) => void
  state.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve
      }),
  )
  const { result, client } = setup()
  let saving!: Promise<unknown>
  act(() => {
    saving = result.current.change({ ...preferences, preset: 'explore' }).catch(() => {})
  })
  await waitFor(() => expect(result.current.preferences.preset).toBe('explore'))
  expect(result.current.pending).toBe(true)
  await act(async () => {
    done({ error: new Error('Offline') })
    await saving
  })
  expect(client.getQueryData(['feed-preferences', 'alice'])).toMatchObject({
    preferences: { preset: 'balanced' },
  })
  await waitFor(() => expect(result.current.preferences.preset).toBe('balanced'))
  expect(client.getQueryData(['feed-preference-error', 'alice'])).toBe('Offline')
})
it('keeps undo outside the individual post component and sends the current version', async () => {
  state.rpc.mockResolvedValue({
    data: {
      preferences: { ...preferences, preset: 'explore' },
      version: 2,
      learned: [],
    },
    error: null,
  })
  const { result, client, unmount } = setup()
  await act(() => result.current.change({ ...preferences, preset: 'explore' }))
  await waitFor(() => expect(result.current.canUndo).toBe(true))
  expect(client.getQueryData(['feed-preference-undo', 'alice'])).toEqual(preferences)
  expect(state.rpc).toHaveBeenCalledWith(
    'discovery_preferences',
    expect.objectContaining({ p_version: 1, p_expected_user: 'alice' }),
  )
  unmount()
  expect(client.getQueryData(['feed-preference-undo', 'alice'])).toEqual(preferences)
})
it('does not restore account data after logout unmounts a pending mutation', async () => {
  let done!: (v: unknown) => void
  state.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve
      }),
  )
  const { result, client, unmount } = setup()
  let saving!: Promise<unknown>
  act(() => {
    saving = result.current.change({ ...preferences, preset: 'explore' }).catch(() => {})
  })
  await waitFor(() => expect(state.rpc).toHaveBeenCalled())
  unmount()
  client.clear()
  await act(async () => {
    done({
      data: {
        preferences: { ...preferences, preset: 'explore' },
        version: 2,
        learned: [],
      },
      error: null,
    })
    await saving
  })
  expect(client.getQueryCache().getAll()).toHaveLength(0)
})

it('finishes a save after hiding a post unmounts its controls, without losing the new version', async () => {
  let done!: (v: unknown) => void
  state.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        done = resolve
      }),
  )
  const { result, client, unmount } = setup()
  let saving!: Promise<unknown>
  act(() => {
    saving = result.current.change({ ...preferences, preset: 'explore' })
  })
  await waitFor(() => expect(state.rpc).toHaveBeenCalled())
  unmount()
  await act(async () => {
    done({
      data: { preferences: { ...preferences, preset: 'explore' }, version: 2, learned: [] },
      error: null,
    })
    await saving
  })
  expect(client.getQueryData(['feed-preferences', 'alice'])).toMatchObject({ version: 2 })
  expect(client.getQueryData(['feed-preference-undo', 'alice'])).toEqual(preferences)
})

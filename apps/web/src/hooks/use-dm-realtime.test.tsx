import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useDmRealtime } from './use-dm-realtime'
const mocks = vi.hoisted(() => ({
  channels: [] as { status: (s: string) => void; change: () => void }[],
  remove: vi.fn(),
  rpc: vi.fn().mockResolvedValue({ error: null }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    removeChannel: mocks.remove,
    channel: () => {
      const listeners = { status: (() => {}) as (s: string) => void, change: () => {} }
      mocks.channels.push(listeners)
      const channel = {
        on: (_type: string, _filter: unknown, callback: () => void) => {
          listeners.change = callback
          return channel
        },
        subscribe: (callback: (s: string) => void) => {
          listeners.status = callback
          return channel
        },
      }
      return channel
    },
  },
}))
afterEach(() => {
  cleanup()
  mocks.channels.length = 0
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.useRealTimers()
})
it('batches message bursts and cancels a pending refresh when leaving a thread', async () => {
  vi.useFakeTimers()
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const { unmount } = renderHook(() => useDmRealtime('thread'), {
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  })
  await act(async () => {})
  mocks.rpc.mockClear()
  invalidate.mockClear()
  act(() => { for (let i = 0; i < 20; i++) mocks.channels[0].change() })
  expect(mocks.rpc).not.toHaveBeenCalled()
  await act(async () => { vi.advanceTimersByTime(250) })
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  expect(invalidate.mock.calls.filter(([filter]) => filter?.queryKey?.[0] === 'dm-messages')).toHaveLength(1)
  act(() => mocks.channels[0].change())
  unmount()
  await act(async () => { vi.advanceTimersByTime(250) })
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  client.clear()
})
it('does not mark hidden-tab messages read or refetch until the conversation is visible', () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const client = new QueryClient()
  const invalidate = vi.spyOn(client, 'invalidateQueries')
  const { unmount } = renderHook(() => useDmRealtime('thread'), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  act(() => {
    mocks.channels[0].status('SUBSCRIBED')
    mocks.channels[0].change()
  })
  expect(mocks.rpc).not.toHaveBeenCalled()
  expect(invalidate).not.toHaveBeenCalled()
  visibility.mockReturnValue('visible')
  act(() => document.dispatchEvent(new Event('visibilitychange')))
  expect(invalidate).toHaveBeenCalledWith({ queryKey: ['dm-messages', 'thread'] })
  expect(mocks.rpc).toHaveBeenCalledWith('mark_dm_read', { p_thread_id: 'thread' })
  unmount()
  client.clear()
})
it('uses live updates with a slow safety refresh, falls back on failure and ignores old threads', () => {
  const client = new QueryClient()
  const invalidation = vi.spyOn(client, 'invalidateQueries')
  const { result, rerender, unmount } = renderHook(({ id }) => useDmRealtime(id), {
    initialProps: { id: 'first' },
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
  expect(result.current).toBe(15_000)
  act(() => mocks.channels[0].status('SUBSCRIBED'))
  expect(result.current).toBe(60_000)
  expect(invalidation).toHaveBeenCalledWith({ queryKey: ['dm-messages', 'first'] })
  act(() => mocks.channels[0].change())
  expect(mocks.rpc).toHaveBeenCalledWith('mark_dm_read', { p_thread_id: 'first' })
  act(() => mocks.channels[0].status('CHANNEL_ERROR'))
  expect(result.current).toBe(15_000)
  act(() => mocks.channels[0].status('SUBSCRIBED'))
  rerender({ id: 'second' })
  expect(result.current).toBe(15_000)
  invalidation.mockClear()
  act(() => {
    mocks.channels[0].status('SUBSCRIBED')
    mocks.channels[0].change()
  })
  expect(result.current).toBe(15_000)
  expect(invalidation).not.toHaveBeenCalled()
  act(() => mocks.channels[1].status('SUBSCRIBED'))
  expect(result.current).toBe(60_000)
  unmount()
  expect(mocks.remove).toHaveBeenCalledTimes(2)
  client.clear()
})

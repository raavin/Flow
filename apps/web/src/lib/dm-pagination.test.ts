import { beforeEach, expect, it, vi } from 'vitest'
import { DM_PAGE_SIZE, dmMessageCursor, fetchDmMessagePage } from './dm'
const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  calls: {} as Record<string, ReturnType<typeof vi.fn>>,
}))
vi.mock('./supabase', () => ({ supabase: { from: mocks.from } }))
beforeEach(() => {
  const chain: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void) => resolve({ data: [], error: null }),
  }
  for (const key of ['select', 'eq', 'order', 'limit', 'or', 'abortSignal']) {
    mocks.calls[key] = vi.fn(() => chain)
    chain[key] = mocks.calls[key]
  }
  mocks.from.mockReturnValue(chain)
})
it('requests only the latest page, in deterministic order, and supports cancellation', async () => {
  const signal = new AbortController().signal
  await fetchDmMessagePage('thread', undefined, signal)
  expect(mocks.calls.eq).toHaveBeenCalledWith('thread_id', 'thread')
  expect(mocks.calls.order.mock.calls).toEqual([
    ['created_at', { ascending: false }],
    ['id', { ascending: false }],
  ])
  expect(mocks.calls.limit).toHaveBeenCalledWith(50)
  expect(mocks.calls.abortSignal).toHaveBeenCalledWith(signal)
})
it('continues at the timestamp and ID boundary so equal timestamps do not lose messages', async () => {
  const message = {
    id: '00000000-0000-0000-0000-000000000001',
    created_at: '2026-11-30T03:00:00.123456+00:00',
  }
  const cursor = dmMessageCursor(Array.from({ length: DM_PAGE_SIZE }, () => message))
  await fetchDmMessagePage('thread', cursor)
  expect(mocks.calls.or).toHaveBeenCalledWith(
    `created_at.lt.${message.created_at},and(created_at.eq.${message.created_at},id.lt.${message.id})`,
  )
  expect(dmMessageCursor([message])).toBeUndefined()
})
it('rejects filter syntax supplied in a cursor', async () => {
  await expect(
    fetchDmMessagePage('thread', {
      id: 'x),thread_id.neq.private',
      createdAt: '2026-11-30T03:00:00Z',
    }),
  ).rejects.toThrow('Invalid message cursor')
  expect(mocks.calls.or).not.toHaveBeenCalled()
})

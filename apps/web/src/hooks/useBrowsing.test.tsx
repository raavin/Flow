import '../test-setup'
import { StrictMode } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
const mocks = vi.hoisted(() => ({ uid: undefined as string | undefined, rpc: vi.fn() }))
vi.mock('./useAppStore', () => ({
  useAppStore: () => ({
    session: mocks.uid ? { user: { id: mocks.uid } } : null,
    profile: mocks.uid ? { id: mocks.uid } : null,
    loading: false,
  }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    rpc: mocks.rpc,
    from: () => {
      const q = {
        select: () => q,
        eq: () => q,
        is: () => q,
        limit: () => Promise.resolve({ data: [], error: null }),
        maybeSingle: () => Promise.resolve({ data: null, error: null }),
      }
      return q
    },
  },
}))
import { BrowsingProvider, useBrowsing } from './useBrowsing'
import {
  claimVisitorState,
  clearVisitorState,
  getVisitorState,
  toggleVisitorSave,
  setVisitorPreferences,
} from '@/lib/visitor-state'
const a = '00000000-0000-0000-0000-000000000001',
  b = '00000000-0000-0000-0000-000000000002'
let client: QueryClient
function Probe() {
  const x = useBrowsing()
  return (
    <>
      <div data-testid="saved">{x.posts.join(',')}</div>
      <div data-testid="error">{x.error}</div>
      <div>{x.pending ? 'Importing' : 'Ready'}</div>
      <button onClick={() => void x.save('posts', a)}>Save A</button>
      <button onClick={() => void x.save('posts', b)}>Save B</button>
    </>
  )
}
function App() {
  return (
    <StrictMode>
      <QueryClientProvider client={client}>
        <BrowsingProvider>
          <Probe />
        </BrowsingProvider>
      </QueryClientProvider>
    </StrictMode>
  )
}
beforeEach(() => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  mocks.uid = undefined
  mocks.rpc.mockReset()
  clearVisitorState()
})
afterEach(() => {
  cleanup()
  client.clear()
})
it('imports once under StrictMode and supplies the expected account to the database', async () => {
  toggleVisitorSave('posts', a)
  mocks.uid = a
  mocks.rpc.mockResolvedValue({ data: { posts: 1 }, error: null })
  render(<App />)
  await waitFor(() => expect(getVisitorState().posts).toEqual([]))
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).toHaveBeenCalledWith(
    'merge_visitor_state',
    expect.objectContaining({ p_expected_user: a, p_posts: [a] }),
  )
  expect(screen.getByText('Ready')).toBeInTheDocument()
})
it('keeps failed saves tied to their original account through an account switch', async () => {
  toggleVisitorSave('posts', a)
  mocks.uid = a
  let rejectImport: (v: unknown) => void = () => {}
  mocks.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        rejectImport = resolve
      }),
  )
  const ui = render(<App />)
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1))
  mocks.uid = b
  ui.rerender(<App />)
  await waitFor(() => expect(screen.getByTestId('error')).toHaveTextContent('different account'))
  await act(async () => rejectImport({ error: new Error('Account changed') }))
  expect(getVisitorState().claimedBy).toBe(a)
  expect(getVisitorState().posts).toEqual([a])
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  expect(claimVisitorState(b)).toBeNull()
  mocks.rpc.mockResolvedValue({ data: { posts: 1 }, error: null })
  mocks.uid = a
  ui.rerender(<App />)
  await waitFor(() => expect(getVisitorState().posts).toEqual([]))
})
it('rolls back a failed save without removing another optimistic save', async () => {
  mocks.uid = a
  const requests: Array<(v: unknown) => void> = []
  mocks.rpc.mockImplementation(() => new Promise((resolve) => requests.push(resolve)))
  render(<App />)
  await waitFor(() => expect(client.getQueryData(['browsing-state', a])).toBeDefined())
  fireEvent.click(screen.getByText('Save A'))
  await waitFor(() => expect(requests).toHaveLength(1))
  fireEvent.click(screen.getByText('Save B'))
  await waitFor(() => expect(requests).toHaveLength(2))
  await act(async () => requests[0]({ error: new Error('Offline') }))
  expect(screen.getByTestId('saved').textContent).toBe(b)
  await act(async () => requests[1]({ data: { posts: 1 }, error: null }))
})

it('keeps an explicitly chosen visitor theme when the account query contains an older preference', async () => {
  toggleVisitorSave('posts', a)
  setVisitorPreferences({ theme: 'clean' })
  mocks.uid = a
  client.setQueryData(['browsing-state', a], {
    posts: [],
    listings: [],
    events: [],
    preferences: { theme: 'quirky' },
  })
  let finish: (value: unknown) => void = () => {}
  mocks.rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  render(<App />)
  await waitFor(() => expect(mocks.rpc).toHaveBeenCalledTimes(1))
  await act(async () => finish({ data: { posts: 1 }, error: null }))
  await waitFor(() => expect(document.documentElement.getAttribute('data-theme')).toBe('clean'))
  expect(getVisitorState().preferences).toEqual({})
})

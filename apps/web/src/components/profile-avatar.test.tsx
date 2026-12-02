import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
const mocks = vi.hoisted(() => ({ load: vi.fn(), viewer: null as string | null }))
vi.mock('@/lib/profile-photos', () => ({ loadProfilePhoto: mocks.load, validProfileId: (id: string) => Boolean(id) }))
vi.mock('@/hooks/useAppStore', () => ({ useAppStore: () => ({ session: mocks.viewer ? { user: { id: mocks.viewer } } : null, loading: false }) }))
import { ProfileAvatar } from './profile-avatar'
const clients: QueryClient[] = []
let intersection: IntersectionObserverCallback
beforeEach(() => {
  vi.resetAllMocks(); mocks.viewer = null
  mocks.load.mockResolvedValue({ url: 'https://storage.test/avatar', path: 'photo', colour: 'sage' })
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { intersection = callback }
    observe() {} disconnect() {} unobserve() {}
  })
})
afterEach(() => { cleanup(); clients.splice(0).forEach((c) => c.clear()); vi.unstubAllGlobals() })
function open(eager = false) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  const tree = () => <QueryClientProvider client={client}><ProfileAvatar profileId="alice" label="Alice Smith" eager={eager} /></QueryClientProvider>
  return { ...render(tree()), tree, client }
}
it('shows coloured initials immediately and waits until near the viewport to fetch', async () => {
  const view = open()
  expect(view.container).toHaveTextContent('AS')
  expect(mocks.load).not.toHaveBeenCalled()
  await act(() => intersection([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver))
  await waitFor(() => expect(view.container.querySelector('img')).toHaveAttribute('src', 'https://storage.test/avatar'))
  expect(mocks.load).toHaveBeenCalledOnce()
  expect(view.container.querySelector('span')).toHaveStyle({ backgroundColor: '#A5C7B5' })
})
it('falls back to initials when an image fails, without a retry loop', async () => {
  const view = open(true)
  await waitFor(() => expect(view.container.querySelector('img')).not.toBeNull())
  fireEvent.error(view.container.querySelector('img')!)
  expect(view.container.querySelector('img')).toBeNull()
  expect(view.container).toHaveTextContent('AS')
  expect(mocks.load).toHaveBeenCalledOnce()
})
it('never reuses a previous viewer’s cached image after the account changes', async () => {
  mocks.viewer = 'bob'
  const view = open(true)
  await waitFor(() => expect(view.container.querySelector('img')).not.toBeNull())
  mocks.viewer = null
  mocks.load.mockResolvedValue(null)
  view.rerender(view.tree())
  expect(view.container.querySelector('img')).toBeNull()
  await waitFor(() => expect(mocks.load).toHaveBeenLastCalledWith('alice', null, expect.any(AbortSignal)))
})

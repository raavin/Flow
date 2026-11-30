import '../test-setup'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
const mocks = vi.hoisted(() => ({ signedIn: true, save: vi.fn() }))
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: mocks.signedIn ? { user: { id: 'me' } } : null }),
}))
vi.mock('@/lib/reflow', () => ({ setPostReflow: mocks.save }))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    to,
    search,
  }: {
    children: React.ReactNode
    to: string
    search: { returnTo: string }
  }) => <a href={to + '?returnTo=' + encodeURIComponent(search.returnTo)}>{children}</a>,
}))
import { ReflowButton } from './reflow-button'
const clients: QueryClient[] = []
function show(post = { id: 'p', canReflow: true, viewerReposted: false, repostCount: 2 }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  clients.push(client)
  return render(
    <QueryClientProvider client={client}>
      <ReflowButton post={post} />
    </QueryClientProvider>,
  )
}
afterEach(() => {
  cleanup()
  clients.splice(0).forEach((c) => c.clear())
  mocks.save.mockReset()
  mocks.signedIn = true
})
it('offers a sign-in link to visitors without making a write', () => {
  mocks.signedIn = false
  show()
  expect(screen.getByRole('link', { name: /Reflow/ })).toHaveAttribute(
    'href',
    '/signin?returnTo=%2Fpost%2Fp',
  )
  expect(mocks.save).not.toHaveBeenCalled()
})
it('shows a pressed undo button and prevents duplicate requests while saving', async () => {
  let finish!: () => void
  mocks.save.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve
      }),
  )
  show({ id: 'p', canReflow: true, viewerReposted: true, repostCount: 3 })
  const button = screen.getByRole('button', { name: 'Undo Reflow' })
  expect(button).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(button)
  await waitFor(() => expect(button).toBeDisabled())
  fireEvent.click(button)
  expect(mocks.save).toHaveBeenCalledExactlyOnceWith('p', false)
  finish()
  await waitFor(() => expect(button).not.toBeDisabled())
})
it('hides unavailable Reflows but allows an existing one to be undone', () => {
  show({ id: 'p', canReflow: false, viewerReposted: false, repostCount: 0 })
  expect(screen.queryByRole('button')).toBeNull()
  show({ id: 'p', canReflow: false, viewerReposted: true, repostCount: 1 })
  expect(screen.getByRole('button', { name: 'Undo Reflow' })).toBeEnabled()
})
it('explains a failed save and enables retry', async () => {
  mocks.save.mockRejectedValue(new Error('no longer public'))
  show()
  fireEvent.click(screen.getByRole('button', { name: 'Reflow' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Try again')
  expect(screen.getByRole('button', { name: 'Reflow' })).toBeEnabled()
})

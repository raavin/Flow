import './test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn() }))
vi.mock('@/hooks/useAppStore', () => ({
  AppStoreProvider: ({ children }: { children: React.ReactNode }) => children,
  useAppStore: () => ({
    session: null,
    profile: null,
    loading: false,
    accountError: null,
  }),
}))
vi.mock('@/lib/supabase', () => ({
  supabase: { rpc: mocks.rpc, from: mocks.from },
}))
import { router as baseRouter } from './router'
import { defaultFeedPreferences, defaultFeedConfig } from './lib/discovery-model'
import { writeLocalFeedPreferences, getLocalFeedPreferences } from './lib/feed-preferences'
import { clearVisitorState, getVisitorState } from './lib/visitor-state'
const postId = '10000000-0000-0000-0000-000000000001',
  personId = '00000000-0000-0000-0000-000000000001',
  listingId = '20000000-0000-0000-0000-000000000001',
  eventId = '30000000-0000-0000-0000-000000000001'
const person = {
  id: personId,
  name: 'Sam',
  handle: 'sam',
  bio: 'Public biography',
}
const post = {
  id: postId,
  author: person,
  body: 'A public conversation',
  created_at: '2026-11-30T02:00:00Z',
  likes: 3,
  replies: 0,
  media: [],
  content_kind: 'opinion',
}
const listing = {
  id: listingId,
  seller_id: personId,
  title: 'Workshop booking',
  summary: 'Make something',
  description: 'Workshop information',
  kind: 'experience',
  category: 'Classes',
  price_cents: 2000,
  currency_code: 'AUD',
  pricing_mode: 'fixed',
  photos: [],
  fulfillment_notes: 'Booking confirmed with the seller.',
}
const event = {
  id: eventId,
  title: 'Community workshop',
  description: 'Public event details',
  starts_at: '2026-12-12T00:00:00Z',
  ends_at: '2026-12-12T02:00:00Z',
  timezone: 'Australia/Melbourne',
  is_all_day: false,
  event_type: 'event',
  admission: 'paid',
  listing,
  organizer: person,
}
const clients: QueryClient[] = []
beforeEach(() => {
  clearVisitorState()
  writeLocalFeedPreferences({
    preferences: defaultFeedPreferences,
    edited: false,
  })
  mocks.from.mockReset()
  mocks.rpc.mockReset()
  mocks.rpc.mockImplementation(async (name: string, args: Record<string, unknown>) => {
    if (name === 'discovery_trends')
      return {
        data: {
          mode: 'active',
          items: [],
          hours: 2,
          min_people: 5,
          min_authors: 3,
        },
        error: null,
      }
    if (name === 'discovery_candidates')
      return {
        data: {
          config: defaultFeedConfig,
          candidates: [
            {
              id: postId,
              author_id: personId,
              created_at: post.created_at,
              kind: 'opinion',
              topics: [],
              followed: false,
              nearby: false,
              positive_people: 3,
            },
          ],
          subscribed: [],
          learned: [],
          at: post.created_at,
        },
        error: null,
      }
    if (name === 'discovery_posts') return { data: [post], error: null }
    if (name === 'get_profile_photos') return { data: [], error: null }
    if (name !== 'browse_flow') throw new Error('Visitors must not mutate server data')
    const options = args.p_options as Record<string, unknown>
    const data =
      args.p_kind === 'posts'
        ? options.parent
          ? []
          : [post]
        : args.p_kind === 'people' || args.p_kind === 'sellers'
          ? [person]
          : args.p_kind === 'listings'
            ? [listing]
            : args.p_kind === 'events'
              ? [event]
              : []
    return { data, error: null }
  })
})
afterEach(() => {
  cleanup()
  clients.splice(0).forEach((c) => c.clear())
})
async function open(path: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  const router = createRouter({
    routeTree: baseRouter.routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  await waitFor(() => expect(router.state.status).toBe('idle'))
  return router
}
it.each([
  ['/', 'Feed'],
  ['/explore', 'Explore'],
  [`/post/${postId}`, 'Post'],
  [`/people/${personId}`, 'Sam'],
  ['/topics/design', '#design'],
  ['/search?q=party', 'Search'],
  ['/marketplace', 'Marketplace'],
  [`/marketplace/${listingId}`, 'Workshop booking'],
  [`/sellers/${personId}`, 'Sam'],
  ['/saved', 'Saved'],
  ['/events', 'Events'],
  [`/events/${eventId}`, 'Community workshop'],
  ['/about', 'About Flow'],
  ['/privacy', 'Privacy and audiences'],
  ['/help', 'Help'],
])('opens public content without private table requests: %s', async (path, heading) => {
  await open(path)
  expect(await screen.findByRole('heading', { name: heading, level: 1 })).toBeInTheDocument()
  expect(mocks.from).not.toHaveBeenCalled()
})
it('opens full buyer details and returns sign-in to the same listing', async () => {
  await open(`/marketplace/${listingId}`)
  expect(await screen.findByText('Workshop information')).toBeVisible()
  expect(screen.getByText('No photos added')).toBeVisible()
  const contact = screen.getByRole('link', { name: 'Message seller' })
  const url = new URL(contact.getAttribute('href')!, 'https://flow.test')
  expect(url.pathname).toBe('/signin')
  expect(url.searchParams.get('returnTo')).toBe(`/marketplace/${listingId}`)
  fireEvent.click(screen.getByRole('button', { name: /Delivery/ }))
  expect(screen.getByText('Booking confirmed with the seller.')).toBeVisible()
  expect(mocks.from).not.toHaveBeenCalled()
})
it.each([
  '/app/budgets',
  '/app/wallet',
  '/app/calendar',
  '/app/projects',
  '/app/marketplace/sales',
  '/app/messages/dm',
])('requires sign-in for private page %s', async (path) => {
  const router = await open(path)
  await waitFor(() => expect(router.state.location.pathname).toBe('/signin'))
  expect(router.state.location.search).toEqual(expect.objectContaining({ returnTo: path }))
  expect(mocks.from).not.toHaveBeenCalled()
})
it('saves locally without a server write and reads it after reopening Saved', async () => {
  await open(`/post/${postId}`)
  fireEvent.click(await screen.findByRole('button', { name: 'Save post' }))
  await waitFor(() => expect(getVisitorState().posts).toEqual([postId]))
  expect(mocks.rpc.mock.calls.every(([name]) => ['browse_flow', 'get_profile_photos'].includes(name))).toBe(true)
  cleanup()
  await open('/saved')
  expect(await screen.findByText('A public conversation')).toBeInTheDocument()
})
it('preserves the intended conversation when sign-in is needed', async () => {
  const router = await open(`/post/${postId}`)
  fireEvent.click(await screen.findByRole('link', { name: 'Reply or act on this post' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/signin'))
  expect(router.state.location.search.returnTo).toBe(`/app/messages/post/${postId}`)
})
it('links ticket details to the same marketplace listing without implying a booking', async () => {
  await open(`/events/${eventId}`)
  expect(await screen.findByRole('link', { name: 'Workshop booking' })).toHaveAttribute(
    'href',
    `/marketplace/${listingId}`,
  )
  expect(screen.getByText(/does not book a place/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Sign in to add to calendar' })).toHaveAttribute(
    'href',
    expect.stringContaining('/signin?returnTo='),
  )
})

it('offers visitor discovery controls, keeps writes local and supports undo after hiding a post', async () => {
  await open('/')
  fireEvent.click(await screen.findByRole('button', { name: 'Discover' }))
  expect(
    await screen.findByText('New topic or voice. Popularity does not establish accuracy.'),
  ).toBeInTheDocument()
  fireEvent.click(await screen.findByText('Why this post?'))
  fireEvent.click(await screen.findByRole('button', { name: 'Hide this post' }))
  await waitFor(() => expect(getLocalFeedPreferences().preferences.hidden_posts).toEqual([postId]))
  fireEvent.click(
    await screen.findByRole('button', {
      name: 'Undo last feed preference change',
    }),
  )
  await waitFor(() => expect(getLocalFeedPreferences().preferences.hidden_posts).toEqual([]))
  expect(
    mocks.rpc.mock.calls.every(([name]) =>
      ['browse_flow', 'discovery_candidates', 'discovery_posts', 'get_profile_photos'].includes(name),
    ),
  ).toBe(true)
})

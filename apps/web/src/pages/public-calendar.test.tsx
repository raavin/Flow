import '../test-setup'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { DateTime } from 'luxon'
const mocks = vi.hoisted(() => ({ browse: vi.fn() }))
vi.mock('@/lib/public-browse', () => ({ browseFlow: mocks.browse, validPublicId: () => true }))
vi.mock('@/public-routes', () => ({ publicEventRoute: {} }))
vi.mock('@/hooks/useAppStore', () => ({ useAppStore: () => ({ session: null }) }))
vi.mock('@tanstack/react-router', () => ({
  useNavigate: () => vi.fn(),
  Link: ({ children, params }: { children: ReactNode; params: { eventId: string } }) => <a href={`/events/${params.eventId}`}>{children}</a>,
}))
vi.mock('@/components/public/cards', () => ({
  AccountAction: ({ children }: { children: ReactNode }) => <button>{children}</button>,
  EmptyPublic: () => <p>No events</p>, MoreButton: () => null, SaveButton: () => null, ShareButton: () => null,
}))
vi.mock('@/components/public/event-card', () => ({ PublicEventCard: ({ event }: { event: { title: string } }) => <article>{event.title}</article> }))
import { PublicEventsPage } from './public-events'
afterEach(() => { cleanup(); vi.useRealTimers() })
it('keeps the month visible while loading and makes date cells and event links separate targets', async () => {
  vi.setSystemTime(new Date('2026-12-14T12:00:00Z'))
  let finish!: (rows: unknown[]) => void
  mocks.browse.mockResolvedValueOnce([]).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const { container } = render(<QueryClientProvider client={client}><PublicEventsPage /></QueryClientProvider>)
  await waitFor(() => expect(mocks.browse).toHaveBeenCalledTimes(1))
  fireEvent.click(screen.getByRole('tab', { name: 'Calendar' }))
  const calendar = screen.getByRole('table', { name: 'December 2026' })
  expect(calendar).toHaveAttribute('aria-busy', 'true')
  expect(calendar.querySelector('.calendar-progress')).toHaveAttribute('data-busy', 'true')
  expect(container.querySelector('p[role="status"]')).toBeNull()
  await waitFor(() => expect(finish).toBeDefined())
  finish([{ id: 'launch', title: 'Launch day', is_all_day: true, starts_at: '2026-12-17T00:00:00Z', ends_at: '2026-12-18T00:00:00Z' }])
  const day = await screen.findByRole('button', { name: `${DateTime.fromISO('2026-12-17').toLocaleString(DateTime.DATE_FULL)}, 1 loaded events` })
  expect(day).toHaveClass('public-event-day')
  expect(day.querySelector('.calendar-date')).toHaveTextContent('17')
  fireEvent.click(day)
  expect(day).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('link', { name: 'Launch day' })).toHaveAttribute('href', '/events/launch')
  expect(day.querySelector('a')).toBeNull()
  expect(calendar).toHaveAttribute('aria-busy', 'false')
  expect(calendar.querySelector('.calendar-progress')).not.toHaveAttribute('data-busy')
  client.clear()
})

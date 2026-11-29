import '../test-setup'
import { vi, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CalendarEditor, type CalendarDraft } from './calendar-editor'
import { expandOccurrences, writeCalendarEvent, type CalendarEventRow } from '@/lib/calendar'
vi.mock('@/lib/calendar', async (original) => ({
  ...(await original<typeof import('@/lib/calendar')>()),
  writeCalendarEvent: vi.fn(),
}))
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open')
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const master: CalendarEventRow = {
  id: 'series',
  version: 3,
  ownerId: 'alice',
  projectId: null,
  title: 'Monthly review',
  startsAt: '2026-01-30T09:00:00Z',
  endsAt: '2026-01-30T10:00:00Z',
  rrule: 'RRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=-1;COUNT=12',
  timezone: 'UTC',
  isAllDay: false,
  notes: null,
  color: null,
  meetingUrl: '',
  location: '',
  availability: 'busy',
  reminderMinutes: null,
}
const occurrence = expandOccurrences(
  [master],
  [],
  new Date('2026-03-01'),
  new Date('2026-04-01'),
)[0]
const draft: CalendarDraft = {
  id: master.id,
  event: occurrence,
  occurrence,
  master,
}
function mount() {
  const onClose = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { mutations: { retry: false } } })}
    >
      <CalendarEditor ownerId="alice" draft={draft} projects={[]} onClose={onClose} />
    </QueryClientProvider>,
  )
  return onClose
}
it('keeps a one-off edit and preserves an imported custom repeat rule', async () => {
  vi.mocked(writeCalendarEvent).mockResolvedValue('series')
  mount()
  expect(screen.getByLabelText('Apply changes to')).toHaveValue('this')
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'March review' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() =>
    expect(writeCalendarEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: 'this',
        version: 3,
        instanceDate: '2026-03-31',
        event: expect.objectContaining({
          title: 'March review',
          rrule: master.rrule,
        }),
      }),
    ),
  )
})
it('uses the original start for whole-series edits and retains input after a server conflict', async () => {
  vi.mocked(writeCalendarEvent).mockRejectedValue({
    message: 'This event changed. Reload it before saving',
  })
  const close = mount()
  fireEvent.change(screen.getByLabelText('Apply changes to'), {
    target: { value: 'all' },
  })
  expect(screen.getByLabelText('Starts')).toHaveValue('2026-01-30T09:00')
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Revised review' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Reload it before saving')
  expect(screen.getByLabelText('Title')).toHaveValue('Revised review')
  expect(close).not.toHaveBeenCalled()
})
it('splits the remaining count without discarding custom BYSETPOS rules', async () => {
  vi.mocked(writeCalendarEvent).mockResolvedValue('new-series')
  mount()
  fireEvent.change(screen.getByLabelText('Apply changes to'), {
    target: { value: 'future' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() => expect(writeCalendarEvent).toHaveBeenCalled())
  const input = vi.mocked(writeCalendarEvent).mock.calls[0][0]
  expect(input.scope).toBe('future')
  expect(input.event?.rrule).toContain('BYSETPOS=-1')
  expect(input.event?.rrule).toContain('COUNT=10')
})

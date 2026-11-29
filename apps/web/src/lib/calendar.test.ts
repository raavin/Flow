import { it, expect } from 'vitest'
import { expandOccurrences, type CalendarEventRow, type CalendarEventException } from './calendar'
import { buildRRule, recurrenceConfig, wallToInstant, recurringStarts } from './calendar-dates'
import { calendarExport } from './calendar-export'
const base: CalendarEventRow = {
  id: 'event',
  ownerId: 'owner',
  projectId: null,
  title: 'Meeting',
  startsAt: '2026-10-02T22:00:00Z',
  endsAt: '2026-10-02T23:00:00Z',
  isAllDay: false,
  rrule: 'FREQ=DAILY;COUNT=4',
  timezone: 'Australia/Melbourne',
  notes: null,
  color: null,
  location: '',
  meetingUrl: '',
  availability: 'busy',
  reminderMinutes: null,
  version: 1,
}
const range = (start = '2026-10-01', end = '2026-10-09') =>
  [new Date(start), new Date(end)] as const
it('keeps 8am Melbourne recurrences at 8am across daylight saving', () => {
  const occurrences = expandOccurrences([base], [], ...range())
  expect(occurrences.map((o) => o.startsAt)).toEqual([
    '2026-10-02T22:00:00.000Z',
    '2026-10-03T21:00:00.000Z',
    '2026-10-04T21:00:00.000Z',
    '2026-10-05T21:00:00.000Z',
  ])
  expect(occurrences.map((o) => o.instanceDate)).toEqual([
    '2026-10-03',
    '2026-10-04',
    '2026-10-05',
    '2026-10-06',
  ])
})
it('skips nonexistent spring times without consuming COUNT; resolves fall ambiguity consistently', () => {
  expect(() => wallToInstant('2026-10-04T02:30', 'Australia/Melbourne')).toThrow('does not exist')
  expect(wallToInstant('2026-04-05T02:30', 'Australia/Melbourne')).toBe('2026-04-04T15:30:00.000Z')
  const starts = recurringStarts(
    'FREQ=DAILY;COUNT=3',
    '2026-10-02T16:30:00Z',
    'Australia/Melbourne',
    ...range(),
  )
  expect(starts.map((d) => d.toISOString())).toEqual([
    '2026-10-02T16:30:00.000Z',
    '2026-10-04T15:30:00.000Z',
    '2026-10-05T15:30:00.000Z',
  ])
})
it('skips invalid monthly dates and leap days using RRULE rules', () => {
  const event = {
    ...base,
    timezone: 'UTC',
    startsAt: '2026-01-31T09:00:00Z',
    endsAt: '2026-01-31T10:00:00Z',
    rrule: 'FREQ=MONTHLY;COUNT=3',
  }
  expect(
    expandOccurrences([event], [], ...range('2026-01-01', '2026-07-01')).map((o) => o.instanceDate),
  ).toEqual(['2026-01-31', '2026-03-31', '2026-05-31'])
  expect(
    recurringStarts(
      'FREQ=YEARLY;COUNT=2',
      '2024-02-29T09:00:00Z',
      'UTC',
      ...range('2024-01-01', '2030-01-01'),
    ).map((d) => d.toISOString().slice(0, 10)),
  ).toEqual(['2024-02-29', '2028-02-29'])
})
it('shows an overlapping multi-day occurrence and excludes an exclusive end boundary', () => {
  const event = {
    ...base,
    timezone: 'UTC',
    startsAt: '2026-10-01T23:00:00Z',
    endsAt: '2026-10-03T01:00:00Z',
    rrule: 'FREQ=WEEKLY;COUNT=2',
  }
  expect(expandOccurrences([event], [], ...range('2026-10-02', '2026-10-03'))).toHaveLength(1)
  expect(
    expandOccurrences(
      [{ ...event, rrule: null }],
      [],
      ...range('2026-10-03T01:00:00Z', '2026-10-04'),
    ),
  ).toHaveLength(0)
})
it('honours deleted, moved-in and moved-out exceptions using original event-zone dates', () => {
  const ex: CalendarEventException = {
    id: 'ex',
    eventId: base.id,
    originalDate: '2026-10-03',
    exceptionType: 'modified',
    newTitle: 'Moved',
    newStartsAt: '2026-12-01T02:00:00Z',
    newEndsAt: '2026-12-01T03:00:00Z',
    newNotes: '',
  }
  expect(expandOccurrences([base], [ex], ...range()).map((o) => o.instanceDate)).not.toContain(
    '2026-10-03',
  )
  const moved = expandOccurrences([base], [ex], ...range('2026-12-01', '2026-12-02'))
  expect(moved).toHaveLength(1)
  expect(moved[0].instanceDate).toBe('2026-10-03')
  expect(moved[0].title).toBe('Moved')
  expect(expandOccurrences([base], [{ ...ex, exceptionType: 'deleted' }], ...range())).toHaveLength(
    3,
  )
})
it('keeps all-day dates and normalises legacy inclusive ends', () => {
  const occurrences = expandOccurrences(
    [
      {
        ...base,
        isAllDay: true,
        startsAt: '2026-10-01T00:00:00Z',
        endsAt: '2026-10-03T23:59:59Z',
        rrule: null,
      },
    ],
    [],
    ...range(),
  )
  expect(occurrences[0].endsAt).toBe('2026-10-04T00:00:00.000Z')
})
it('round-trips common repeat settings including nth weekday and UNTIL', () => {
  const rule = buildRRule(
    {
      freq: 'monthly',
      interval: 2,
      monthlyMode: 'lastWeekday',
      endType: 'date',
      until: '2027-01-30',
    },
    new Date(base.startsAt),
    'Australia/Melbourne',
  )
  const config = recurrenceConfig(rule, 'Australia/Melbourne')
  expect(config).toMatchObject({
    freq: 'monthly',
    interval: 2,
    monthlyMode: 'lastWeekday',
    endType: 'date',
    until: '2027-01-30',
  })
})
it('exports valid exclusive all-day dates, escapes content and includes reminder alarms', () => {
  const occ = expandOccurrences(
    [
      {
        ...base,
        isAllDay: true,
        rrule: null,
        title: 'Venue, food; party\nPlan',
        startsAt: '2026-10-01T00:00:00Z',
        endsAt: '2026-10-02T00:00:00Z',
        reminderMinutes: 15,
      },
    ],
    [],
    ...range(),
  )
  const ics = calendarExport(occ)
  expect(ics).toContain('DTEND;VALUE=DATE:20261002')
  expect(ics).toContain('SUMMARY:Venue\\, food\\; party\\nPlan')
  expect(ics).toContain('TRIGGER:-PT15M')
  expect(ics).not.toContain('RRULE:')
})

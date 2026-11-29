// @vitest-environment node
import { it, expect } from 'vitest'
import { parseCalendarImport } from './calendar-import'
import { calendarExport } from './calendar-export'
import { expandOccurrences } from './calendar'
const file = (events: string) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.replaceAll('\n', '\r\n')}\r\nEND:VCALENDAR\r\n`
const meeting = `BEGIN:VEVENT
UID:meeting@example.test
DTSTART;TZID=Australia/Melbourne:20261003T080015
DTEND;TZID=Australia/Melbourne:20261003T090015
RRULE:FREQ=DAILY;COUNT=4
EXDATE;TZID=Australia/Melbourne:20261004T080015
SUMMARY:Planning
BEGIN:VALARM
TRIGGER:-PT15M
ACTION:DISPLAY
DESCRIPTION:Reminder
END:VALARM
END:VEVENT`
it('imports local-time recurring events, alarms, exclusions and moved occurrences', async () => {
  const items = await parseCalendarImport(
    file(
      meeting +
        `\nBEGIN:VEVENT
UID:meeting@example.test
RECURRENCE-ID;TZID=Australia/Melbourne:20261005T080015
DTSTART;TZID=Australia/Melbourne:20261006T110015
DTEND;TZID=Australia/Melbourne:20261006T120015
SUMMARY:Moved meeting
END:VEVENT`,
    ),
    'alice',
    'UTC',
  )
  expect(items).toHaveLength(1)
  expect(items[0].event).toMatchObject({
    startsAt: '2026-10-02T22:00:15.000Z',
    reminderMinutes: 15,
    timezone: 'Australia/Melbourne',
    rrule: 'RRULE:FREQ=DAILY;COUNT=4',
  })
  expect(items[0].exceptions).toMatchObject([
    { date: '2026-10-04', deleted: true },
    {
      date: '2026-10-05',
      deleted: false,
      event: { startsAt: '2026-10-06T00:00:15.000Z' },
    },
  ])
  const occurrence = expandOccurrences(
    [{ ...items[0].event, id: 'one', version: 1 }],
    [],
    new Date('2026-10-01'),
    new Date('2026-10-10'),
  )
  expect(occurrence[1].startsAt).toBe('2026-10-03T21:00:15.000Z')
})
it('uses stable owner-scoped IDs and preserves exclusive all-day dates on export/import', async () => {
  const a = await parseCalendarImport(file(meeting), 'alice', 'UTC'),
    again = await parseCalendarImport(file(meeting), 'alice', 'UTC'),
    b = await parseCalendarImport(file(meeting), 'bob', 'UTC')
  expect(a[0].id).toBe(again[0].id)
  expect(a[0].id).not.toBe(b[0].id)
  const original = {
    ...a[0].event,
    id: 'all-day',
    version: 1,
    isAllDay: true,
    rrule: null,
    startsAt: '2026-11-29T00:00:00Z',
    endsAt: '2026-12-02T00:00:00Z',
    title: 'Dinner, drinks; friends\nBring a plate',
  }
  const exported = calendarExport(
    expandOccurrences([original], [], new Date('2026-11-01'), new Date('2027-01-01')),
  )
  const imported = await parseCalendarImport(exported, 'alice', 'Australia/Melbourne')
  expect(imported[0].event).toMatchObject({
    title: original.title,
    isAllDay: true,
    startsAt: '2026-11-29T00:00:00.000Z',
    endsAt: '2026-12-02T00:00:00.000Z',
  })
})
it('rejects unsupported rules/zones and missing series rather than changing their meaning', async () => {
  await expect(
    parseCalendarImport(
      file(meeting.replaceAll('Australia/Melbourne', 'Windows Unknown Zone')),
      'alice',
      'UTC',
    ),
  ).rejects.toThrow('Unsupported time zone')
  await expect(
    parseCalendarImport(
      file(meeting.replace('FREQ=DAILY;COUNT=4', 'FREQ=HOURLY;COUNT=4')),
      'alice',
      'UTC',
    ),
  ).rejects.toThrow('daily')
  await expect(
    parseCalendarImport(
      file(
        meeting.replace('UID:meeting@example.test', 'RECURRENCE-ID:20261003T080015Z\nUID:missing'),
      ),
      'alice',
      'UTC',
    ),
  ).rejects.toThrow('missing its original')
  await expect(parseCalendarImport('x'.repeat(1000001), 'alice', 'UTC')).rejects.toThrow('smaller')
})

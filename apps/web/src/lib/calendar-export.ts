import type { CalendarOccurrence } from './calendar'
import type { LinkedCalendarItem } from './calendar-linked'
const escape = (s: string) =>
  s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,')
const stamp = (s: string) =>
  new Date(s)
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z')
function fold(line: string) {
  let row = '',
    bytes = 0
  const lines: string[] = []
  for (const c of line) {
    const n = new TextEncoder().encode(c).length
    if (bytes + n > 75) {
      lines.push(row)
      row = ' '
      bytes = 1
    }
    row += c
    bytes += n
  }
  return [...lines, row].join('\r\n')
}
/** Snapshot of the visible date range; no invitation sending or subscription. */
export function calendarExport(
  items: (CalendarOccurrence | LinkedCalendarItem)[],
  now = new Date(),
) {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Flow//Calendar//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ]
  for (const item of items) {
    const id = 'key' in item ? item.key : item.id
    lines.push(
      'BEGIN:VEVENT',
      `UID:${escape(id)}@flow`,
      `DTSTAMP:${stamp(now.toISOString())}`,
      `SUMMARY:${escape(item.title)}`,
    )
    if (item.isAllDay)
      lines.push(
        `DTSTART;VALUE=DATE:${item.startsAt.slice(0, 10).replaceAll('-', '')}`,
        `DTEND;VALUE=DATE:${item.endsAt.slice(0, 10).replaceAll('-', '')}`,
      )
    else lines.push(`DTSTART:${stamp(item.startsAt)}`, `DTEND:${stamp(item.endsAt)}`)
    if ('notes' in item) {
      if (item.notes) lines.push(`DESCRIPTION:${escape(item.notes)}`)
      if (item.location) lines.push(`LOCATION:${escape(item.location)}`)
      if (item.meetingUrl) lines.push(`URL:${escape(item.meetingUrl)}`)
      lines.push(`TRANSP:${item.availability === 'free' ? 'TRANSPARENT' : 'OPAQUE'}`)
      if (item.reminderMinutes !== null)
        lines.push(
          'BEGIN:VALARM',
          'ACTION:DISPLAY',
          `DESCRIPTION:${escape(item.title)}`,
          `TRIGGER:-PT${item.reminderMinutes}M`,
          'END:VALARM',
        )
    } else lines.push(`DESCRIPTION:${escape(item.detail)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}
export function downloadCalendar(contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'flow-calendar.ics'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

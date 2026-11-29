import ICAL from 'ical.js'
import { DateTime } from 'luxon'
import { validZone, validateRule, wallToInstant } from './calendar-dates'
import type { EventInput } from './calendar'
export type ImportedEvent = {
  id: string
  uid: string
  event: EventInput
  exceptions: { date: string; deleted: boolean; event?: EventInput }[]
}
async function importId(owner: string, uid: string) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`Flow calendar\0${owner}\0${uid}`),
  )
  const bytes = new Uint8Array(hash)
  bytes[6] = (bytes[6] & 15) | 80
  bytes[8] = (bytes[8] & 63) | 128
  const s = Array.from(bytes.slice(0, 16), (b) => b.toString(16).padStart(2, '0')).join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}
export async function parseCalendarImport(
  text: string,
  ownerId: string,
  defaultZone: string,
): Promise<ImportedEvent[]> {
  if (new TextEncoder().encode(text).length > 1_000_000)
    throw new Error('Choose a calendar file smaller than 1 MB.')
  const calendar = new ICAL.Component(ICAL.parse(text))
  if (calendar.name !== 'vcalendar') throw new Error('Choose an iCalendar (.ics) file.')
  const components = calendar.getAllSubcomponents('vevent')
  if (!components.length || components.length > 250)
    throw new Error('Import between 1 and 250 events at a time.')
  const result: ImportedEvent[] = []
  const byUid = new Map<string, ImportedEvent>()
  function read(component: ICAL.Component): EventInput {
    const icalEvent = new ICAL.Event(component)
    const start = icalEvent.startDate
    const end = icalEvent.endDate
    const tz = component.getFirstProperty('dtstart')?.getParameter('tzid')
    const zone = start.isDate
      ? defaultZone
      : start.toString().endsWith('Z')
        ? 'UTC'
        : typeof tz === 'string'
          ? tz
          : defaultZone
    if (!validZone(zone))
      throw new Error(
        `Unsupported time zone: ${zone}. Export using an IANA time zone, such as Australia/Melbourne.`,
      )
    const convert = (time: ICAL.Time, property: string) => {
      if (time.isDate) return `${time.toString().slice(0, 10)}T00:00:00.000Z`
      if (time.toString().endsWith('Z')) return new Date(time.toString()).toISOString()
      const explicitZone = component.getFirstProperty(property)?.getParameter('tzid')
      return wallToInstant(time.toString(), typeof explicitZone === 'string' ? explicitZone : zone)
    }
    const startsAt = convert(start, 'dtstart'),
      endsAt = convert(end, 'dtend')
    if (new Date(endsAt) <= new Date(startsAt))
      throw new Error(
        `Add an end time to “${icalEvent.summary || 'Untitled event'}” before importing.`,
      )
    if (component.hasProperty('rdate') || component.getAllProperties('rrule').length > 1)
      throw new Error(
        'This file uses multiple repeat rules or additional repeat dates. Export the date range as individual events.',
      )
    const rr = component.getFirstPropertyValue('rrule')
    const rrule = rr ? `RRULE:${String(rr)}` : null
    validateRule(rrule)
    const url = String(component.getFirstPropertyValue('url') ?? '')
    if (url && !/^https?:\/\//.test(url))
      throw new Error('This file contains an unsupported event link.')
    const event: EventInput = {
      ownerId,
      title: icalEvent.summary || 'Untitled event',
      startsAt,
      endsAt,
      projectId: null,
      rrule,
      isAllDay: start.isDate,
      timezone: zone,
      color: null,
      notes: icalEvent.description || null,
      location: icalEvent.location || '',
      meetingUrl: url,
      availability: component.getFirstPropertyValue('transp') === 'TRANSPARENT' ? 'free' : 'busy',
      reminderMinutes: null,
    }
    const alarm = component.getFirstSubcomponent('valarm')
    const trigger = alarm?.getFirstPropertyValue('trigger')
    if (trigger instanceof ICAL.Duration) {
      const minutes = -trigger.toSeconds() / 60
      if (Number.isInteger(minutes) && minutes >= 0 && minutes <= 40320)
        event.reminderMinutes = minutes
    }
    return event
  }
  for (const c of components.filter((c) => !c.hasProperty('recurrence-id'))) {
    if (c.getFirstPropertyValue('status') === 'CANCELLED') continue
    const uid = String(c.getFirstPropertyValue('uid') ?? '')
    if (!uid || byUid.has(uid)) throw new Error('Each event must have one unique calendar UID.')
    const event = read(c),
      item: ImportedEvent = {
        id: await importId(ownerId, uid),
        uid,
        event,
        exceptions: [],
      }
    for (const ex of c.getAllProperties('exdate'))
      for (const v of ex.getValues()) {
        const date = v as ICAL.Time
        const original = date.isDate
          ? date.toString().slice(0, 10)
          : date.toString().endsWith('Z')
            ? DateTime.fromISO(date.toString(), {
                zone: event.timezone,
              }).toISODate()!
            : date.toString().slice(0, 10)
        item.exceptions.push({ date: original, deleted: true })
      }
    result.push(item)
    byUid.set(uid, item)
  }
  for (const c of components.filter((c) => c.hasProperty('recurrence-id'))) {
    const master = byUid.get(String(c.getFirstPropertyValue('uid')))
    if (!master) throw new Error('An edited occurrence is missing its original series.')
    if (c.getFirstProperty('recurrence-id')?.getParameter('range'))
      throw new Error(
        'This file uses a range exception. Export the date range as individual events.',
      )
    const original = c.getFirstPropertyValue('recurrence-id') as ICAL.Time
    const date = original.toString().endsWith('Z')
      ? DateTime.fromISO(original.toString(), {
          zone: master.event.timezone,
        }).toISODate()!
      : original.toString().slice(0, 10)
    master.exceptions = master.exceptions.filter((e) => e.date !== date)
    master.exceptions.push({
      date,
      deleted: c.getFirstPropertyValue('status') === 'CANCELLED',
      event: c.getFirstPropertyValue('status') === 'CANCELLED' ? undefined : read(c),
    })
  }
  if (!result.length) throw new Error('There are no active events to import.')
  return result
}

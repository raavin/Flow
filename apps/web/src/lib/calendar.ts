import { DateTime } from 'luxon'
import { supabase } from './supabase'
import { optimisticWrite, editRows, insertRow, removeRows } from './optimistic'
import { dateOnlyEnd, overlaps, recurringStarts, shiftDay, validateRule } from './calendar-dates'
export { buildRRule, describeRRule, toIsoDate } from './calendar-dates'
export type { RecurrenceConfig } from './calendar-dates'
export type RecurringEditScope = 'this' | 'future' | 'all'
export type CalendarEventRow = {
  id: string
  projectId: string | null
  ownerId: string
  title: string
  startsAt: string
  endsAt: string
  notes: string | null
  rrule: string | null
  isAllDay: boolean
  color: string | null
  timezone: string
  location: string
  meetingUrl: string
  availability: 'busy' | 'free'
  reminderMinutes: number | null
  version: number
}
export type CalendarEventException = {
  id: string
  eventId: string
  originalDate: string
  exceptionType: 'deleted' | 'modified'
  newTitle: string | null
  newStartsAt: string | null
  newEndsAt: string | null
  newNotes: string | null
  overrides?: Partial<CalendarEventRow>
}
export type CalendarOccurrence = CalendarEventRow & {
  key: string
  eventId: string
  instanceDate: string
  isRecurring: boolean
  originalStartsAt: string
}
export type EventInput = Omit<CalendarEventRow, 'id' | 'version'>
function mapRow(r: Record<string, unknown>): CalendarEventRow {
  return {
    id: r.id as string,
    projectId: r.project_id as string | null,
    ownerId: r.owner_id as string,
    title: r.title as string,
    startsAt: r.starts_at as string,
    endsAt: r.ends_at as string,
    notes: r.notes as string | null,
    rrule: r.rrule as string | null,
    isAllDay: Boolean(r.is_all_day),
    color: r.color as string | null,
    timezone: (r.timezone as string) || 'UTC',
    location: (r.location as string) || '',
    meetingUrl: (r.meeting_url as string) || '',
    availability: r.availability === 'free' ? 'free' : 'busy',
    reminderMinutes: (r.reminder_minutes as number | null) ?? null,
    version: (r.version as number) || 1,
  }
}
export async function fetchCalendarEventsInRange(
  start: string,
  end: string,
  signal?: AbortSignal,
  remindersFor?: string,
): Promise<CalendarEventRow[]> {
  if (!supabase) return []
  const rows: CalendarEventRow[] = []
  for (let page = 0; ; page++) {
    let q = supabase
      .from('calendar_events')
      .select('*')
      .or(`rrule.not.is.null,and(starts_at.lt.${end},ends_at.gt.${start})`)
      .order('id')
      .range(page * 500, page * 500 + 499)
    if (remindersFor) q = q.eq('owner_id', remindersFor).not('reminder_minutes', 'is', null)
    if (signal) q = q.abortSignal(signal)
    const { data, error } = await q
    if (error) throw error
    rows.push(...(data ?? []).map(mapRow))
    if ((data?.length ?? 0) < 500) return rows
  }
}
export async function fetchAllCalendarEvents(): Promise<CalendarEventRow[]> {
  return fetchCalendarEventsInRange('1900-01-01T00:00:00Z', '2101-01-01T00:00:00Z')
}
export async function fetchCalendarEvent(id: string) {
  const { data, error } = await supabase!.from('calendar_events').select('*').eq('id', id).single()
  if (error) throw error
  return mapRow(data)
}
export async function fetchExceptionsForEvents(
  ids: string[],
  signal?: AbortSignal,
): Promise<CalendarEventException[]> {
  if (!supabase || !ids.length) return []
  const rows: CalendarEventException[] = []
  for (let i = 0; i < ids.length; i += 100)
    for (let page = 0; ; page++) {
      let q = supabase
        .from('calendar_event_exceptions')
        .select('*')
        .in('event_id', ids.slice(i, i + 100))
        .order('id')
        .range(page * 500, page * 500 + 499)
      if (signal) q = q.abortSignal(signal)
      const { data, error } = await q
      if (error) throw error
      rows.push(
        ...(data ?? []).map((r) => ({
          id: r.id,
          eventId: r.event_id,
          originalDate: r.original_date,
          exceptionType: r.exception_type,
          newTitle: r.new_title,
          newStartsAt: r.new_starts_at,
          newEndsAt: r.new_ends_at,
          newNotes: r.new_notes,
          overrides: r.overrides ?? {},
        })),
      )
      if ((data?.length ?? 0) < 500) break
    }
  return rows
}
export function expandOccurrences(
  events: CalendarEventRow[],
  exceptions: CalendarEventException[],
  from: Date,
  to: Date,
): CalendarOccurrence[] {
  const out: CalendarOccurrence[] = []
  const exByEvent = new Map<string, CalendarEventException[]>()
  for (const ex of exceptions) exByEvent.set(ex.eventId, [...(exByEvent.get(ex.eventId) ?? []), ex])
  for (const event of events) {
    const base = {
      ...event,
      endsAt: event.isAllDay ? `${dateOnlyEnd(event.endsAt)}T00:00:00.000Z` : event.endsAt,
    }
    const duration = new Date(base.endsAt).getTime() - new Date(base.startsAt).getTime()
    const zone = base.isAllDay ? 'UTC' : base.timezone
    const exs = exByEvent.get(base.id) ?? []
    const map = new Map(exs.map((ex) => [ex.originalDate, ex]))
    let dates: Date[]
    try {
      dates = base.rrule
        ? recurringStarts(
            base.rrule,
            base.startsAt,
            zone,
            new Date(from.getTime() - Math.max(0, duration) - 86400000),
            new Date(to.getTime() + 86400000),
          )
        : [new Date(base.startsAt)]
    } catch {
      dates = [new Date(base.startsAt)]
    }
    const seen = new Set<string>()
    function add(date: Date, ex?: CalendarEventException) {
      const day = DateTime.fromJSDate(date, { zone }).toISODate()!
      if (seen.has(day) || ex?.exceptionType === 'deleted') return
      seen.add(day)
      const occurrence = {
        ...base,
        ...ex?.overrides,
        title: ex?.newTitle ?? base.title,
        notes: ex?.newNotes ?? base.notes,
        startsAt: ex?.newStartsAt ?? date.toISOString(),
        endsAt: ex?.newEndsAt ?? new Date(date.getTime() + duration).toISOString(),
      }
      if (ex?.overrides) Object.assign(occurrence, ex.overrides)
      if (occurrence.isAllDay) occurrence.endsAt = `${dateOnlyEnd(occurrence.endsAt)}T00:00:00.000Z`
      if (overlaps(occurrence.startsAt, occurrence.endsAt, from, to))
        out.push({
          ...occurrence,
          key: base.rrule ? `${base.id}_${day}` : base.id,
          eventId: base.id,
          instanceDate: day,
          isRecurring: Boolean(base.rrule),
          originalStartsAt: date.toISOString(),
        })
    }
    dates.forEach((date) => add(date, map.get(DateTime.fromJSDate(date, { zone }).toISODate()!)))
    // A moved exception may enter this window from a different month/year.
    for (const ex of exs)
      if (
        ex.exceptionType === 'modified' &&
        ex.newStartsAt &&
        ex.newEndsAt &&
        overlaps(ex.newStartsAt, ex.newEndsAt, from, to)
      ) {
        const original = DateTime.fromISO(
          `${ex.originalDate}T${DateTime.fromISO(base.startsAt, { zone }).toFormat('HH:mm:ss')}`,
          { zone },
        ).toJSDate()
        add(original, ex)
      }
  }
  return out.sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.title.localeCompare(b.title))
}
export function calendarPayload(event: EventInput) {
  return {
    title: event.title.trim(),
    starts_at: event.startsAt,
    ends_at: event.endsAt,
    project_id: event.projectId,
    notes: event.notes,
    rrule: event.rrule,
    is_all_day: event.isAllDay,
    color: event.color,
    timezone: event.timezone,
    location: event.location,
    meeting_url: event.meetingUrl,
    availability: event.availability,
    reminder_minutes: event.reminderMinutes,
  }
}
export type CalendarWrite = {
  id: string
  version: number
  action: 'save' | 'delete'
  scope: RecurringEditScope
  event?: EventInput
  instanceDate?: string
  originalStartsAt?: string
  beforeRule?: string
  newId?: string
}
export async function writeCalendarEvent(input: CalendarWrite) {
  if (input.event) validateRule(input.event.rrule)
  const patch = input.event ? { ...input.event, version: input.version + 1 } : {}
  const changes =
    input.scope === 'all'
      ? input.action === 'delete'
        ? [removeRows(['calendar-events'], input.id)]
        : input.version === 0
          ? [insertRow(['calendar-events'], { id: input.id, ...patch })]
          : [editRows(['calendar-events'], input.id, patch)]
      : []
  if (input.scope === 'this' && input.instanceDate)
    changes.push({
      keys: ['calendar-exceptions'],
      apply(data) {
        const rows = Array.isArray(data) ? (data as CalendarEventException[]) : []
        return [
          ...rows.filter((r) => r.eventId !== input.id || r.originalDate !== input.instanceDate),
          {
            id: `${input.id}_${input.instanceDate}`,
            eventId: input.id,
            originalDate: input.instanceDate,
            exceptionType: input.action === 'delete' ? 'deleted' : 'modified',
            newTitle: input.event?.title ?? null,
            newStartsAt: input.event?.startsAt ?? null,
            newEndsAt: input.event?.endsAt ?? null,
            newNotes: input.event?.notes ?? null,
            overrides: input.event ?? {},
          },
        ]
      },
    })
  return optimisticWrite('event:' + input.id, changes, async () => {
    const { data, error } = await supabase!.rpc('manage_calendar_event', {
      p_id: input.id,
      p_version: input.version,
      p_action: input.action,
      p_scope: input.scope,
      p_data: input.event ? calendarPayload(input.event) : {},
      p_instance: input.instanceDate ?? null,
      p_before_rule: input.beforeRule ?? null,
      p_new_id: input.newId ?? null,
    })
    if (error) throw error
    return data as string
  })
}
// Compatibility for AI-created events; all paths use the same validated command.
export async function createCalendarEvent(
  p: Partial<EventInput> & Pick<EventInput, 'ownerId' | 'title' | 'startsAt' | 'endsAt'>,
) {
  const id = crypto.randomUUID()
  const event: EventInput = {
    projectId: null,
    notes: null,
    rrule: null,
    isAllDay: false,
    color: null,
    timezone: 'UTC',
    location: '',
    meetingUrl: '',
    availability: 'busy',
    reminderMinutes: null,
    ...p,
  }
  await writeCalendarEvent({
    id,
    version: 0,
    action: 'save',
    scope: 'all',
    event,
  })
  return { id, version: 1, ...event }
}
export function occurrenceOnDay(o: CalendarOccurrence, day: string, zone: string) {
  if (o.isAllDay) return o.startsAt.slice(0, 10) <= day && dateOnlyEnd(o.endsAt) > day
  return overlaps(
    o.startsAt,
    o.endsAt,
    DateTime.fromISO(day, { zone }).toJSDate(),
    DateTime.fromISO(shiftDay(day, 1), { zone }).toJSDate(),
  )
}

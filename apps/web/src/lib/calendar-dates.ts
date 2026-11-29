import { DateTime, IANAZone } from 'luxon'
import { RRule, rrulestr } from 'rrule'

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
export function validZone(zone: string) {
  return zone === 'UTC' || IANAZone.isValidZone(zone)
}
export function toIsoDate(date: Date) {
  return DateTime.fromJSDate(date).toISODate()!
}
export function shiftDay(day: string, days: number) {
  return DateTime.fromISO(day, { zone: 'UTC' }).plus({ days }).toISODate()!
}
export function wallValue(instant: string, zone: string) {
  const dt = DateTime.fromISO(instant, { zone })
  return dt.toFormat(dt.second || dt.millisecond ? "yyyy-MM-dd'T'HH:mm:ss" : "yyyy-MM-dd'T'HH:mm")
}
export function wallToInstant(value: string, zone: string) {
  if (!validZone(zone)) throw new Error('Choose a valid time zone.')
  const dt = DateTime.fromISO(value, { zone })
  if (!dt.isValid || dt.toFormat("yyyy-MM-dd'T'HH:mm") !== value.slice(0, 16))
    throw new Error('This time does not exist in the selected time zone. Choose another time.')
  // RFC 5545: the first occurrence of an ambiguous fall-back clock time.
  return dt
    .getPossibleOffsets()
    .sort((a, b) => a.toMillis() - b.toMillis())[0]
    .toUTC()
    .toISO()!
}
export function dateOnlyEnd(value: string) {
  // Read old inclusive 23:59:59 records as well as new exclusive midnight ends.
  const dt = DateTime.fromISO(value, { zone: 'UTC' })
  return dt.startOf('day').toMillis() === dt.toMillis()
    ? dt.toISODate()!
    : dt.plus({ days: 1 }).toISODate()!
}
export function overlaps(start: string, end: string, from: Date, to: Date) {
  return new Date(start).getTime() < to.getTime() && new Date(end).getTime() > from.getTime()
}
export type RecurrenceConfig = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly'
  interval: number
  byweekday?: number[]
  monthlyMode?: 'date' | 'weekday' | 'lastWeekday'
  endType: 'never' | 'date' | 'count'
  until?: string
  count?: number
}
const frequencies = {
  daily: RRule.DAILY,
  weekly: RRule.WEEKLY,
  monthly: RRule.MONTHLY,
  yearly: RRule.YEARLY,
}
const weekdays = [RRule.MO, RRule.TU, RRule.WE, RRule.TH, RRule.FR, RRule.SA, RRule.SU]
export function buildRRule(config: RecurrenceConfig, start: Date, zone = 'UTC'): string {
  const dt = DateTime.fromJSDate(start, { zone })
  if (!dt.isValid || config.interval < 1 || config.interval > 99)
    throw new Error('Choose a repeat interval between 1 and 99.')
  const options: Partial<ConstructorParameters<typeof RRule>[0]> = {
    freq: frequencies[config.freq],
    interval: config.interval,
    wkst: RRule.MO,
  }
  if (config.freq === 'weekly' && config.byweekday?.length)
    options.byweekday = config.byweekday.map((d) => weekdays[d])
  if (config.freq === 'monthly' && config.monthlyMode && config.monthlyMode !== 'date')
    options.byweekday = [
      weekdays[dt.weekday - 1].nth(
        config.monthlyMode === 'lastWeekday' ? -1 : Math.ceil(dt.day / 7),
      ),
    ]
  if (config.endType === 'date') {
    if (!config.until || config.until < dt.toISODate()!)
      throw new Error('The repeat end date must be on or after the start.')
    options.until = DateTime.fromISO(config.until, { zone }).endOf('day').toUTC().toJSDate()
  }
  if (config.endType === 'count') {
    if (!config.count || config.count < 1 || config.count > 1000)
      throw new Error('Choose between 1 and 1,000 occurrences.')
    options.count = config.count
  }
  return new RRule(options).toString()
}
export function recurrenceConfig(rule: string | null, zone = 'UTC'): RecurrenceConfig | null {
  if (!rule) return null
  const o = rrulestr(rule).origOptions
  const freq = Object.entries(frequencies).find(([, n]) => n === o.freq)?.[0] as
    RecurrenceConfig['freq'] | undefined
  if (!freq) throw new Error('Unsupported repeat frequency.')
  const days = o.byweekday == null ? [] : Array.isArray(o.byweekday) ? o.byweekday : [o.byweekday]
  const nth = days.find((d) => typeof d === 'object' && d.n)
  return {
    freq,
    interval: o.interval ?? 1,
    byweekday: days.map((d) =>
      typeof d === 'number'
        ? d
        : typeof d === 'string'
          ? ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'].indexOf(d)
          : d.weekday,
    ),
    monthlyMode: typeof nth === 'object' ? (nth.n === -1 ? 'lastWeekday' : 'weekday') : 'date',
    endType: o.count ? 'count' : o.until ? 'date' : 'never',
    count: o.count ?? undefined,
    until: o.until ? DateTime.fromJSDate(o.until, { zone }).toISODate()! : undefined,
  }
}
export function describeRRule(rule: string) {
  try {
    return rrulestr(rule).toText()
  } catch {
    return 'Custom repeat'
  }
}
export function validateRule(rule: string | null) {
  if (!rule) return
  if (rule.length > 2000 || /(?:RDATE|EXDATE|BYSECOND|BYMINUTE|BYHOUR)/.test(rule))
    throw new Error('This repeat rule is not supported.')
  const parsed = rrulestr(rule)
  if (
    !(parsed instanceof RRule) ||
    ![0, 1, 2, 3].includes(parsed.options.freq) ||
    parsed.options.interval < 1 ||
    parsed.options.interval > 99 ||
    (parsed.options.count !== null && (parsed.options.count < 1 || parsed.options.count > 1000)) ||
    (parsed.origOptions.count != null && parsed.origOptions.until != null)
  )
    throw new Error('Choose a daily, weekly, monthly or yearly repeat.')
}
function floating(instant: Date, zone: string) {
  return DateTime.fromJSDate(instant, { zone }).setZone('UTC', { keepLocalTime: true }).toJSDate()
}
export function recurringStarts(
  rule: string,
  start: string,
  zone: string,
  from: Date,
  to: Date,
): Date[] {
  validateRule(rule)
  const parsed = rrulestr(rule) as RRule
  const count = parsed.options.count
  const options = {
    ...parsed.origOptions,
    dtstart: floating(new Date(start), zone),
    tzid: null,
    count: null,
    until: parsed.options.until ? floating(parsed.options.until, zone) : null,
  }
  const rangeEnd = floating(to, zone)
  const rangeStart = count ? options.dtstart : floating(from, zone)
  const generated: Date[] = []
  let valid = 0
  new RRule(options).between(rangeStart, rangeEnd, true, (date) => {
    const wall = DateTime.fromJSDate(date, { zone: 'UTC' }).toFormat("yyyy-MM-dd'T'HH:mm:ss")
    let actual: string
    try {
      actual = wallToInstant(wall, zone)
    } catch {
      return true
    } // skip DST gaps, don't count them
    if (++valid > (count ?? Number.MAX_SAFE_INTEGER)) return false
    const d = new Date(actual)
    if (d >= from && d < to) generated.push(d)
    return generated.length < 5000
  })
  return generated
}
export function truncateRule(rule: string, before: string, zone: string) {
  const parsed = rrulestr(rule) as RRule
  return new RRule({
    ...parsed.origOptions,
    dtstart: undefined,
    tzid: null,
    count: null,
    until: DateTime.fromISO(before, { zone }).minus({ seconds: 1 }).toJSDate(),
  }).toString()
}

/** Preserve custom RFC patterns when a series is split without editing its repeat settings. */
export function remainingRule(
  rule: string,
  originalStart: string,
  occurrenceStart: string,
  zone: string,
) {
  const parsed = rrulestr(rule) as RRule
  const elapsed = parsed.options.count
    ? recurringStarts(rule, originalStart, zone, new Date(originalStart), new Date(occurrenceStart))
        .length
    : 0
  return new RRule({
    ...parsed.origOptions,
    dtstart: undefined,
    tzid: null,
    count: parsed.options.count ? Math.max(1, parsed.options.count - elapsed) : null,
  }).toString()
}

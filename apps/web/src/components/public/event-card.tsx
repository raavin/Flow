import { Link } from '@tanstack/react-router'
import { DateTime } from 'luxon'
import { SaveButton } from './cards'
import { publicPrice, type PublicEvent } from '@/lib/public-browse'
export function publicEventDate(event: PublicEvent) {
  if (event.is_all_day) {
    const start = DateTime.fromISO(event.starts_at, { zone: 'UTC' })
    const end = DateTime.fromISO(event.ends_at, { zone: 'UTC' }).minus({ days: 1 })
    return (
      start.toLocaleString(DateTime.DATE_MED) +
      (start.hasSame(end, 'day') ? '' : ' – ' + end.toLocaleString(DateTime.DATE_MED)) +
      ' · All day'
    )
  }
  const start = DateTime.fromISO(event.starts_at, { zone: event.timezone })
  const end = DateTime.fromISO(event.ends_at, { zone: event.timezone })
  return (
    start.toLocaleString(DateTime.DATETIME_MED) +
    ' – ' +
    end.toLocaleString(start.hasSame(end, 'day') ? DateTime.TIME_SIMPLE : DateTime.DATETIME_MED) +
    ` (${event.timezone})`
  )
}
export function eventAdmission(event: PublicEvent) {
  return event.admission === 'paid'
    ? event.listing
      ? publicPrice(event.listing)
      : 'Booking details unavailable'
    : event.admission === 'free'
      ? 'Free'
      : ''
}
export function PublicEventCard({ event }: { event: PublicEvent }) {
  return (
    <article className="public-panel flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-1">
        <p className="mb-2 text-xs text-ink/60">
          {event.event_type === 'launch' ? 'Launch · ' : ''}
          {publicEventDate(event)}
        </p>
        <h2 className="font-semibold">
          <Link to="/events/$eventId" params={{ eventId: event.id }}>
            {event.title}
          </Link>
        </h2>
        {event.location && <p className="mt-2 text-sm text-ink/70">{event.location}</p>}
        <p className="mt-2 text-sm font-semibold">{eventAdmission(event)}</p>
        <p className="mt-2 text-sm line-clamp-2">{event.description}</p>
      </div>
      <SaveButton kind="events" id={event.id} />
    </article>
  )
}

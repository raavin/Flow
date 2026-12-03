import { useState } from 'react'
import { DateTime } from 'luxon'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { publicEventRoute } from '@/public-routes'
import { useAppStore } from '@/hooks/useAppStore'
import { browseFlow, validPublicId, type PublicEvent } from '@/lib/public-browse'
import { supabase } from '@/lib/supabase'
import { QueryFeedback } from '@/components/request-feedback'
import { CalendarProgress } from '@/components/calendar-progress'
import './calendar.css'
import {
  AccountAction,
  EmptyPublic,
  MoreButton,
  SaveButton,
  ShareButton,
} from '@/components/public/cards'
import { PublicEventCard, publicEventDate, eventAdmission } from '@/components/public/event-card'
export function PublicEventsPage() {
  const [view, setView] = useState<'list' | 'month'>('list')
  const [month, setMonth] = useState(() => DateTime.local().startOf('month'))
  const [day, setDay] = useState('')
  const from = view === 'month' ? month.startOf('week') : DateTime.local().startOf('day')
  const to =
    view === 'month'
      ? month.endOf('month').endOf('week').plus({ milliseconds: 1 })
      : DateTime.local().plus({ years: 1 })
  const query = useInfiniteQuery({
    queryKey: ['public-events', view, from.toISODate(), to.toISODate()],
    initialPageParam: undefined as { before: string; beforeId: string } | undefined,
    queryFn: ({ pageParam, signal }) =>
      browseFlow<PublicEvent>('events', { from: from.toISO(), to: to.toISO(), ...pageParam }, signal),
    getNextPageParam: (rows) =>
      rows.length === 12
        ? { before: rows[rows.length - 1].starts_at, beforeId: rows[rows.length - 1].id }
        : undefined,
  })
  const events = query.data?.pages.flat() ?? []
  const days =
    view === 'month'
      ? Array.from({ length: Math.round(to.diff(from, 'days').days) }, (_, i) =>
          from.plus({ days: i }),
        )
      : []
  const onDay = (event: PublicEvent, date: DateTime) =>
    event.is_all_day
      ? event.starts_at.slice(0, 10) <= date.toISODate()! &&
        event.ends_at.slice(0, 10) > date.toISODate()!
      : DateTime.fromISO(event.starts_at) < date.plus({ days: 1 }) &&
        DateTime.fromISO(event.ends_at) > date
  const shown = day ? events.filter((e) => onDay(e, DateTime.fromISO(day))) : events
  return (
    <>
      <div className="public-page-head">
        <div>
          <h1>Events</h1>
          <p>Events people have chosen to share publicly.</p>
        </div>
        <AccountAction destination="/app/calendar" className="ui-button ui-button--secondary">
          Publish an event
        </AccountAction>
      </div>
      <div className="public-tabs" role="tablist" aria-label="Event view">
        {(['list', 'month'] as const).map((v) => (
          <button
            role="tab"
            key={v}
            aria-selected={view === v}
            onClick={() => {
              setView(v)
              setDay('')
            }}
          >
            {v === 'list' ? 'Upcoming' : 'Calendar'}
          </button>
        ))}
      </div>
      {view === 'list' && <QueryFeedback query={query} nextPageErrorHandled />}
      {view === 'month' && (
        <>
          <div className="calendar-toolbar mb-4">
            <div className="flex items-center gap-1">
            <button
              className="ui-button ui-button--ghost"
              aria-label="Previous month"
              onClick={() => {
                setMonth((m) => m.minus({ months: 1 }))
                setDay('')
              }}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              className="ui-button ui-button--ghost"
              aria-label="Next month"
              onClick={() => {
                setMonth((m) => m.plus({ months: 1 }))
                setDay('')
              }}
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            </div>
            <h2 className="calendar-period" aria-live="polite">{month.toFormat('MMMM yyyy')}</h2>
            <button
              className="ui-button ui-button--secondary"
              onClick={() => {
                setMonth(DateTime.local().startOf('month'))
                setDay('')
              }}
            >
              Today
            </button>
          </div>
          <div
            className="public-event-calendar calendar-frame"
            role="table"
            aria-label={month.toFormat('MMMM yyyy')}
            aria-busy={query.isFetching}
          >
            <CalendarProgress busy={query.isFetching} />
            <div role="row" className="contents">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div role="columnheader" key={d}>
                  {d}
                </div>
              ))}
            </div>
            {Array.from({ length: Math.ceil(days.length / 7) }, (_, week) => (
              <div key={week} role="row" className="contents">
                {days.slice(week * 7, week * 7 + 7).map((date) => {
                  const items = events.filter((e) => onDay(e, date))
                  return (
                    <div
                      role="cell"
                      key={date.toISODate()}
                      className={`public-event-cell${date.month !== month.month ? ' calendar-other-month' : ''}${day === date.toISODate() ? ' calendar-selected' : ''}${date.hasSame(DateTime.local(), 'day') ? ' calendar-today' : ''}`}
                    >
                      <button
                        aria-label={`${date.toLocaleString(DateTime.DATE_FULL)}, ${items.length} loaded events`}
                        aria-pressed={day === date.toISODate()}
                        aria-current={date.hasSame(DateTime.local(), "day") ? "date" : undefined}
                        title={date.hasSame(DateTime.local(), "day") ? "Today" : undefined}
                        onClick={() => setDay(date.toISODate()!)}
                        className="public-event-day"
                      >
                        <span className="calendar-date">{date.day}</span>
                        {!!items.length && <span className="public-event-count">{items.length}<span className="sr-only"> events</span></span>}
                      </button>
                      {items.slice(0, 2).map((e) => (
                        <Link
                          className="public-event-calendar-label"
                          key={e.id}
                          to="/events/$eventId"
                          params={{ eventId: e.id }}
                        >
                          {e.title}
                        </Link>
                      ))}
                    </div>
                  )
                })}
              </div>
            ))}
          </div>
          {!query.isPending && <QueryFeedback query={query} nextPageErrorHandled />}
          <p className="my-4 text-xs text-ink/60">
            Times in {DateTime.local().zoneName}. Calendar shows loaded events.
            {query.hasNextPage ? ' Load more below to see the rest.' : ''}
          </p>
          {day && (
            <div className="mb-4 flex justify-between text-sm">
              <h2>{DateTime.fromISO(day).toLocaleString(DateTime.DATE_FULL)}</h2>
              <button onClick={() => setDay('')} className="underline">
                Show all dates
              </button>
            </div>
          )}
        </>
      )}
      {!!shown.length && (
        <div className="grid gap-3">
          {shown.map((e) => (
            <PublicEventCard key={e.id} event={e} />
          ))}
        </div>
      )}
      {!query.isPending && !query.isError && !shown.length && (
        <EmptyPublic title="No public events found">
          Choose another date, or publish an event from your calendar.
        </EmptyPublic>
      )}
      <MoreButton query={query} resetKey={`${view}:${from.toISODate()}`} automatic={view === "list"} />
    </>
  )
}
export function PublicEventPage() {
  const { eventId } = publicEventRoute.useParams()
  const { session } = useAppStore()
  const navigate = useNavigate()
  const client = useQueryClient()
  const query = useQuery({
    queryKey: ['public-event', eventId],
    queryFn: () =>
      validPublicId(eventId)
        ? browseFlow<PublicEvent>('events', { id: eventId })
        : Promise.resolve([]),
  })
  const event = query.data?.[0]
  const add = useMutation({
    mutationFn: async () => {
      if (!supabase) throw new Error('Not connected')
      const { data, error } = await supabase.rpc('add_public_event_to_calendar', { p_id: eventId })
      if (error) throw error
      return data as string
    },
    onSuccess: (id) => {
      void client.invalidateQueries({ queryKey: ['calendar-events'] })
      void navigate({ to: '/app/calendar', search: { eventId: id } })
    },
  })
  return (
    <>
      <div className="public-page-head">
        <Link to="/events" className="text-sm underline">
          All events
        </Link>
        <ShareButton path={`/events/${eventId}`} />
      </div>
      <QueryFeedback query={query} />
      {event ? (
        <article className="public-panel public-info">
          {event.event_type === 'launch' && <p className="text-sm text-ink/60">Launch date</p>}
          <h1 className="text-2xl font-bold">{event.title}</h1>
          <p className="font-semibold">{publicEventDate(event)}</p>
          {event.location && <p>{event.location}</p>}
          {event.organizer && (
            <p>
              Organised by{' '}
              <Link to="/people/$profileId" params={{ profileId: event.organizer.id }}>
                {event.organizer.name || event.organizer.handle}
              </Link>
            </p>
          )}
          <div className="my-5 flex flex-wrap items-center gap-4">
            <SaveButton kind="events" id={event.id} />
            {session ? (
              <button
                className="ui-button ui-button--primary"
                disabled={add.isPending}
                onClick={() => add.mutate()}
              >
                {add.isPending ? 'Adding…' : 'Add to my calendar'}
              </button>
            ) : (
              <Link
                to="/signin"
                search={{ returnTo: `/events/${eventId}` }}
                className="ui-button ui-button--primary"
              >
                Sign in to add to calendar
              </Link>
            )}
          </div>
          {add.isError && <p role="alert" className="text-danger">The event could not be added. Please try again.</p>}
          <p className="whitespace-pre-wrap">{event.description}</p>
          {eventAdmission(event) && <p className="font-semibold">{eventAdmission(event)}</p>}
          {event.listing && (
            <section className="my-5 border-t border-border pt-4">
              <h2 className="font-semibold">
                {event.admission === 'paid' ? 'Tickets & booking' : 'Related listing'}
              </h2>
              <Link
                to="/marketplace/$listingId"
                params={{ listingId: event.listing.id }}
                className="mt-2 inline-block underline"
              >
                {event.listing.title}
              </Link>
              {event.admission === 'paid' && (
                <p className="text-sm text-ink/65">
                  Contact the seller through the listing to arrange booking and payment.
                </p>
              )}
            </section>
          )}
          <p className="text-xs text-ink/60">
            Adding an event creates a private calendar entry. It does not book a place or send an
            RSVP. Check this page for updates from the organiser.
          </p>
        </article>
      ) : (
        !query.isPending &&
        !query.isError && (
          <EmptyPublic title="Event unavailable">
            This event may have been unpublished or removed.
          </EmptyPublic>
        )
      )}
    </>
  )
}

export function ListingPublicEvents({ listingId }: { listingId: string }) {
  const query = useInfiniteQuery({
    queryKey: ['public-events', 'listing', listingId],
    initialPageParam: undefined as { before: string; beforeId: string } | undefined,
    queryFn: ({ pageParam, signal }) =>
      browseFlow<PublicEvent>('events', { listing: listingId, ...pageParam }, signal),
    getNextPageParam: (rows) =>
      rows.length === 12
        ? { before: rows[rows.length - 1].starts_at, beforeId: rows[rows.length - 1].id }
        : undefined,
  })
  const events = query.data?.pages.flat() ?? []
  if (!events.length && !query.isError && !query.isPending) return null
  return (
    <section className="my-5">
      <h2 className="mb-3 font-semibold">Events & launch dates</h2>
      <QueryFeedback query={query} nextPageErrorHandled />
      <div className="grid gap-3">
        {events.map((event) => (
          <PublicEventCard key={event.id} event={event} />
        ))}
      </div>
      <MoreButton query={query} automatic={false} />
    </section>
  )
}

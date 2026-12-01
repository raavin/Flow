import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { CalendarOccurrence } from '@/lib/calendar'
import { QueryFeedback } from './request-feedback'

type PublishedEvent = {
  id: string
  title: string
  description: string
  location: string
  is_published: boolean
  event_type: 'event' | 'launch'
  admission: 'free' | 'paid' | 'not_applicable'
  listing_id: string | null
}
export default function PublishCalendarEvent({ event }: { event: CalendarOccurrence }) {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <button
        type="button"
        className="ui-button ui-button--secondary"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        Public event
      </button>
      {open && <LoadPublishForm key={`${event.eventId}:${event.originalStartsAt}`} event={event} />}
    </div>
  )
}
function LoadPublishForm({ event }: { event: CalendarOccurrence }) {
  const query = useQuery({
    queryKey: ['public-event-owner', event.eventId, event.originalStartsAt],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('public_events')
        .select('id,title,description,location,is_published,event_type,admission,listing_id')
        .eq('source_event_id', event.eventId)
        .eq('source_occurrence', event.originalStartsAt)
        .maybeSingle()
      if (error) throw error
      return data as PublishedEvent | null
    },
  })
  return (
    <>
      <QueryFeedback query={query} />
      {query.isSuccess && <PublishForm event={event} saved={query.data} />}
    </>
  )
}
function PublishForm({
  event,
  saved,
}: {
  event: CalendarOccurrence
  saved: PublishedEvent | null
}) {
  const client = useQueryClient()
  const [title, setTitle] = useState(saved?.title ?? event.title)
  const [description, setDescription] = useState(saved?.description ?? '')
  const [location, setLocation] = useState(saved?.location ?? '')
  const [type, setType] = useState<PublishedEvent['event_type']>(saved?.event_type ?? 'event')
  const [admission, setAdmission] = useState<PublishedEvent['admission']>(
    saved?.admission ?? 'free',
  )
  const [listingId, setListingId] = useState(saved?.listing_id ?? '')
  const listings = useQuery({
    queryKey: ['public-event-listing-choices', event.ownerId],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('marketplace_listings')
        .select('id,title')
        .eq('owner_id', event.ownerId)
        .eq('is_published', true)
        .order('title')
        .limit(200)
      if (error) throw error
      return data
    },
  })
  const mutation = useMutation({
    mutationFn: async (publish: boolean) => {
      // Unpublishing must still work if the attached listing has since been removed.
      const result =
        !publish && saved
          ? await supabase!
              .from('public_events')
              .update({ is_published: false })
              .eq('id', saved.id)
              .select('id')
              .single()
          : await supabase!
              .from('public_events')
              .upsert(
                {
                  owner_id: event.ownerId,
                  source_event_id: event.eventId,
                  source_occurrence: event.originalStartsAt,
                  title: title.trim(),
                  description: description.trim(),
                  location: location.trim(),
                  starts_at: event.startsAt,
                  ends_at: event.endsAt,
                  is_all_day: event.isAllDay,
                  timezone: event.timezone,
                  is_published: publish,
                  event_type: type,
                  admission,
                  listing_id: listingId || null,
                },
                { onConflict: 'owner_id,source_event_id,source_occurrence' },
              )
              .select('id')
              .single()
      if (result.error) throw result.error
      return result.data.id as string
    },
    onSuccess: () => {
      void client.invalidateQueries({
        queryKey: ['public-event-owner', event.eventId, event.originalStartsAt],
      })
      void client.invalidateQueries({ queryKey: ['public-events'] })
      void client.invalidateQueries({ queryKey: ['public-event'] })
    },
  })
  return (
    <section className="mt-4 space-y-3 border-t border-border pt-4">
      <h3 className="font-semibold">Public event details</h3>
      <p className="text-sm text-ink/65">
        {event.isRecurring ? 'Publish this occurrence only. ' : ''}Anyone can see these details.
        Private notes, guests, project details and meeting links stay private.
      </p>
      <label className="block text-sm">
        Type
        <select
          className="ui-input ui-select mt-1"
          value={type}
          onChange={(e) => {
            const next = e.target.value as PublishedEvent['event_type']
            setType(next)
            setAdmission(next === 'launch' ? 'not_applicable' : 'free')
          }}
        >
          <option value="event">Event</option>
          <option value="launch">Launch date</option>
        </select>
      </label>
      <label className="block text-sm">
        Public title
        <input
          className="ui-input mt-1"
          value={title}
          maxLength={160}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="block text-sm">
        Public description
        <textarea
          className="ui-input mt-1"
          rows={4}
          value={description}
          maxLength={5000}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="What should visitors know?"
        />
      </label>
      <label className="block text-sm">
        Public location
        <input
          className="ui-input mt-1"
          value={location}
          maxLength={500}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Venue, suburb or Online"
        />
      </label>
      <label className="block text-sm">
        Admission
        <select
          className="ui-input ui-select mt-1"
          value={admission}
          onChange={(e) => setAdmission(e.target.value as PublishedEvent['admission'])}
        >
          <option value="free">Free</option>
          <option value="paid">Tickets or booking required</option>
          <option value="not_applicable">Not applicable</option>
        </select>
      </label>
      <label className="block text-sm">
        {admission === 'paid' ? 'Booking listing' : 'Related listing (optional)'}
        <select
          className="ui-input ui-select mt-1"
          value={listingId}
          onChange={(e) => setListingId(e.target.value)}
        >
          <option value="">Choose a listing</option>
          {listingId && !listings.data?.some((l) => l.id === listingId) && (
            <option value={listingId}>Listing unavailable — choose another</option>
          )}
          {listings.data?.map((l) => (
            <option key={l.id} value={l.id}>
              {l.title}
            </option>
          ))}
        </select>
      </label>
      <QueryFeedback query={listings} />
      <p className="text-xs text-ink/60">
        Use a published listing you own. Prices and booking details come from that listing.{' '}
        <Link to="/app/marketplace/manage" className="underline">
          Manage listings
        </Link>
      </p>
      <div className="flex flex-wrap gap-3">
        <button
          className="ui-button ui-button--primary"
          disabled={
            !title.trim() ||
            mutation.isPending ||
            (admission === 'paid' && !listingId) ||
            (!!listingId && !listings.data?.some((l) => l.id === listingId))
          }
          onClick={() => mutation.mutate(true)}
        >
          {mutation.isPending
            ? 'Saving…'
            : saved?.is_published
              ? 'Update public event'
              : 'Publish event'}
        </button>
        {saved?.is_published && (
          <>
            <button
              className="ui-button ui-button--secondary"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(false)}
            >
              Unpublish
            </button>
            <Link
              to="/events/$eventId"
              params={{ eventId: saved.id }}
              className="self-center text-sm underline"
            >
              View public event
            </Link>
          </>
        )}
      </div>
      <p className="text-xs text-ink/60">
        After changing the calendar occurrence, use Update public event to publish the new details.
      </p>
      {mutation.isSuccess && (
        <p role="status" className="text-sm">
          Public event saved.
        </p>
      )}
      {mutation.isError && (
        <p role="alert" className="text-sm text-danger">
          Could not save. Check the details and try again.
        </p>
      )}
    </section>
  )
}

export function PublicCalendarSource({
  calendarEventId,
  userId,
}: {
  calendarEventId: string
  userId: string
}) {
  const query = useQuery({
    queryKey: ['public-event-calendar-source', calendarEventId, userId],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('public_event_calendar_links')
        .select('public_event_id')
        .eq('user_id', userId)
        .eq('calendar_event_id', calendarEventId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
  return query.data ? (
    <p className="text-sm text-ink/65">
      Saved from a public event.{' '}
      <Link
        to="/events/$eventId"
        params={{ eventId: query.data.public_event_id }}
        className="underline"
      >
        Check event details and updates
      </Link>
    </p>
  ) : null
}

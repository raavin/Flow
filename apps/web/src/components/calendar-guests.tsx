import { useDeferredValue, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, AppSelect, FieldLabel } from '@superapp/ui'
import { supabase } from '@/lib/supabase'
export function CalendarGuests({
  eventId,
  ownerId,
  userId,
}: {
  eventId: string
  ownerId: string
  userId: string
}) {
  const client = useQueryClient()
  const [search, setSearch] = useState('')
  const term = useDeferredValue(
    search
      .trim()
      .replace(/^@/, '')
      .replace(/[^a-zA-Z0-9_.-]/g, ''),
  )
  const owned = ownerId === userId
  const guests = useQuery({
    queryKey: ['calendar-guests', eventId],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('calendar_event_guests')
        .select('id,profile_id,display_name,rsvp_state')
        .eq('event_id', eventId)
        .order('display_name')
      if (error) throw error
      return data ?? []
    },
  })
  const people = useQuery({
    queryKey: ['calendar-people', term],
    enabled: owned && term.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('social_profiles')
        .select('id,handle,display_name')
        .ilike('handle', `${term}%`)
        .neq('id', userId)
        .limit(6)
      if (error) throw error
      return data ?? []
    },
  })
  const write = useMutation({
    mutationFn: async (action: {
      type: 'add' | 'remove' | 'rsvp'
      id: string
      name?: string
      state?: string
    }) => {
      const result =
        action.type === 'add'
          ? await supabase!.from('calendar_event_guests').upsert(
              {
                event_id: eventId,
                profile_id: action.id,
                display_name: action.name,
                rsvp_state: 'invited',
              },
              { onConflict: 'event_id,profile_id', ignoreDuplicates: true },
            )
          : action.type === 'remove'
            ? await supabase!.from('calendar_event_guests').delete().eq('id', action.id)
            : await supabase!.rpc('calendar_rsvp', {
                p_guest_id: action.id,
                p_state: action.state,
              })
      if (result.error) throw result.error
    },
    onSuccess: () => {
      setSearch('')
      void client.invalidateQueries({ queryKey: ['calendar-guests', eventId] })
    },
  })
  return (
    <section className="space-y-3 border-t border-border pt-4" aria-label="Event guests">
      <h3 className="font-semibold">Guests</h3>
      {guests.data?.map((g) => (
        <div key={g.id} className="flex flex-wrap items-center justify-between gap-2">
          <span>
            {g.display_name} <span className="text-sm text-ink/60">· {g.rsvp_state}</span>
          </span>
          {g.profile_id === userId ? (
            <AppSelect
              aria-label="Your response"
              value={g.rsvp_state}
              disabled={write.isPending}
              onChange={(e) => write.mutate({ type: 'rsvp', id: g.id, state: e.target.value })}
            >
              <option value="invited" disabled>
                Choose response
              </option>
              <option value="accepted">Going</option>
              <option value="tentative">Maybe</option>
              <option value="declined">Not going</option>
            </AppSelect>
          ) : null}
          {owned ? (
            <AppButton
              variant="ghost"
              disabled={write.isPending}
              onClick={() => write.mutate({ type: 'remove', id: g.id })}
            >
              Remove
            </AppButton>
          ) : null}
        </div>
      ))}
      {owned ? (
        <>
          <FieldLabel>
            Add a Flow user
            <AppInput
              placeholder="@handle"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </FieldLabel>
          <p className="text-xs text-ink/60">
            Guests can see this event and respond in their calendar. This does not share your
            project or send email. Repeating-event invitations cover the series.
          </p>
          {term.length >= 2
            ? people.data
                ?.filter((p) => !guests.data?.some((g) => g.profile_id === p.id))
                .map((p) => (
                  <div key={p.id} className="flex items-center justify-between gap-2">
                    <span>
                      {p.display_name} · @{p.handle}
                    </span>
                    <AppButton
                      variant="secondary"
                      disabled={write.isPending}
                      onClick={() =>
                        write.mutate({
                          type: 'add',
                          id: p.id,
                          name: p.display_name || p.handle,
                        })
                      }
                    >
                      Invite
                    </AppButton>
                  </div>
                ))
            : null}
        </>
      ) : null}
      {guests.error || write.error || people.error ? (
        <p role="alert" className="text-sm text-red-700">
          Could not update guests. Try again.
        </p>
      ) : null}
    </section>
  )
}

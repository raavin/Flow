import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { DateTime } from 'luxon'
import { AppButton, AppInput, AppSelect, AppTextarea, FieldLabel } from '@superapp/ui'
import { AppDialog } from './app-dialog'
import {
  buildRRule,
  dateOnlyEnd,
  describeRRule,
  recurrenceConfig,
  remainingRule,
  shiftDay,
  wallToInstant,
  wallValue,
  type RecurrenceConfig,
} from '@/lib/calendar-dates'
import {
  writeCalendarEvent,
  type CalendarEventRow,
  type CalendarOccurrence,
  type EventInput,
  type RecurringEditScope,
} from '@/lib/calendar'

export type CalendarDraft = {
  id: string
  event: EventInput
  occurrence?: CalendarOccurrence
  master?: CalendarEventRow
}
const labels = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
export const calendarQueryKeys = [
  'calendar-guests',
  'calendar-reminders',
  'calendar-events',
  'calendar-event',
  'calendar-exceptions',
  'calendar-linked',
  'coordination-objects',
  'coordination-object',
  'project-detail',
]
export function CalendarEditor({
  draft,
  ownerId,
  projects,
  onClose,
  onSaved,
}: {
  draft: CalendarDraft
  ownerId: string
  projects: { id: string; title: string }[]
  onClose: () => void
  onSaved?: (id: string) => void
}) {
  const titleInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    titleInput.current?.focus()
  }, [])
  const client = useQueryClient()
  const [scope, setScope] = useState<RecurringEditScope>(
    draft.occurrence?.isRecurring ? 'this' : 'all',
  )
  const [event, setEvent] = useState<EventInput>(draft.event)
  const [start, setStart] = useState(
    draft.event.isAllDay
      ? draft.event.startsAt.slice(0, 10)
      : wallValue(draft.event.startsAt, draft.event.timezone),
  )
  const [end, setEnd] = useState(
    draft.event.isAllDay
      ? shiftDay(dateOnlyEnd(draft.event.endsAt), -1)
      : wallValue(draft.event.endsAt, draft.event.timezone),
  )
  const [repeat, setRepeat] = useState<RecurrenceConfig | null>(() => {
    try {
      return recurrenceConfig(event.rrule, event.isAllDay ? 'UTC' : event.timezone)
    } catch {
      return null
    }
  })
  const [repeatChanged, setRepeatChanged] = useState(false)
  const [validation, setValidation] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [splitId] = useState(() => crypto.randomUUID())
  const recurring = Boolean(draft.occurrence?.isRecurring)
  const readOnly = Boolean(draft.master && draft.master.ownerId !== ownerId)
  const set = (patch: Partial<EventInput>) => setEvent((e) => ({ ...e, ...patch }))
  function changeScope(next: RecurringEditScope) {
    setScope(next)
    setValidation('')
    const base = next === 'all' && draft.master ? draft.master : draft.event
    setEvent(base)
    setStart(base.isAllDay ? base.startsAt.slice(0, 10) : wallValue(base.startsAt, base.timezone))
    setEnd(
      base.isAllDay
        ? shiftDay(dateOnlyEnd(base.endsAt), -1)
        : wallValue(base.endsAt, base.timezone),
    )
    try {
      setRepeat(recurrenceConfig(base.rrule, base.isAllDay ? 'UTC' : base.timezone))
    } catch {
      setRepeat(null)
    }
    setRepeatChanged(false)
  }
  const save = useMutation({
    mutationFn: async (action: 'save' | 'delete') => {
      let prepared: EventInput | undefined
      if (action === 'save') {
        const startsAt = event.isAllDay
          ? `${start}T00:00:00.000Z`
          : wallToInstant(start, event.timezone)
        const endsAt = event.isAllDay
          ? `${shiftDay(end, 1)}T00:00:00.000Z`
          : wallToInstant(end, event.timezone)
        if (!event.title.trim()) throw new Error('Enter an event title.')
        if (
          !Number.isFinite(new Date(startsAt).getTime()) ||
          !Number.isFinite(new Date(endsAt).getTime()) ||
          endsAt <= startsAt
        )
          throw new Error('End must be after start.')
        if (new Date(endsAt).getTime() - new Date(startsAt).getTime() > 366 * 86400000)
          throw new Error('An event can span up to one year.')
        if (event.meetingUrl && !/^https?:\/\//i.test(event.meetingUrl))
          throw new Error('Enter a full http or https meeting link.')
        const rrule =
          scope === 'this'
            ? (draft.master?.rrule ?? null)
            : repeatChanged
              ? repeat
                ? buildRRule(repeat, new Date(startsAt), event.isAllDay ? 'UTC' : event.timezone)
                : null
              : scope === 'future' && draft.master?.rrule && draft.occurrence
                ? remainingRule(
                    draft.master.rrule,
                    draft.master.startsAt,
                    draft.occurrence.originalStartsAt,
                    draft.master.isAllDay ? 'UTC' : draft.master.timezone,
                  )
                : event.rrule
        prepared = {
          ...event,
          title: event.title.trim(),
          startsAt,
          endsAt,
          rrule,
        }
      }
      return writeCalendarEvent({
        id: draft.id,
        version: draft.master?.version ?? 0,
        action,
        scope,
        event: prepared,
        instanceDate: draft.occurrence?.instanceDate,
        newId: splitId,
      })
    },
    onSuccess: (id) => {
      for (const key of calendarQueryKeys) void client.invalidateQueries({ queryKey: [key] })
      onSaved?.(id)
      onClose()
    },
    onError: (error) =>
      setValidation(
        typeof error?.message === 'string'
          ? error.message
          : 'Could not save. Your changes are still here.',
      ),
  })
  const zones = useMemo(
    () =>
      Array.from(
        new Set([
          event.timezone,
          Intl.DateTimeFormat().resolvedOptions().timeZone,
          'UTC',
          ...Intl.supportedValuesOf('timeZone'),
        ]),
      ).sort(),
    [event.timezone],
  )
  function allDay(value: boolean) {
    set({ isAllDay: value })
    setStart(value ? start.slice(0, 10) : `${start.slice(0, 10)}T09:00`)
    setEnd(value ? end.slice(0, 10) : `${end.slice(0, 10)}T10:00`)
  }
  return (
    <AppDialog
      title={readOnly ? 'Event' : draft.master ? 'Edit event' : 'New event'}
      onClose={() => {
        if (!save.isPending) onClose()
      }}
      wide
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          setValidation('')
          save.mutate('save')
        }}
      >
        {readOnly ? (
          <p className="text-sm text-muted">Shared event. Only its organiser can edit it.</p>
        ) : null}
        {recurring && !readOnly ? (
          <FieldLabel>
            Apply changes to
            <AppSelect
              value={scope}
              onChange={(e) => changeScope(e.target.value as RecurringEditScope)}
            >
              <option value="this">This event</option>
              <option value="future">This and following events</option>
              <option value="all">Entire series</option>
            </AppSelect>
          </FieldLabel>
        ) : null}
        {scope === 'all' && recurring ? (
          <p className="text-sm text-muted">
            The dates below are the start of the series. Changing its start or repeat pattern resets
            individual changes.
          </p>
        ) : null}
        {scope === 'future' ? (
          <p className="text-sm text-muted">
            Earlier events stay unchanged. Later individual changes are replaced by this schedule.
          </p>
        ) : null}
        <fieldset disabled={readOnly || save.isPending} className="space-y-4 min-w-0">
          <FieldLabel>
            Title
            <AppInput
              ref={titleInput}
              autoFocus
              required
              maxLength={300}
              value={event.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </FieldLabel>
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={event.isAllDay}
              onChange={(e) => allDay(e.target.checked)}
            />
            All day
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel>
              Starts
              <AppInput
                required
                step={event.isAllDay ? undefined : start.length > 16 ? 1 : 60}
                type={event.isAllDay ? 'date' : 'datetime-local'}
                value={start}
                onChange={(e) => {
                  const value = e.target.value
                  const duration = new Date(end).getTime() - new Date(start).getTime()
                  setStart(value)
                  if (value && Number.isFinite(duration)) {
                    const next = DateTime.fromISO(value, { zone: 'UTC' }).plus({
                      milliseconds: duration,
                    })
                    setEnd(event.isAllDay ? next.toISODate()! : next.toFormat("yyyy-MM-dd'T'HH:mm"))
                  }
                }}
              />
            </FieldLabel>
            <FieldLabel>
              {event.isAllDay ? 'Last day' : 'Ends'}
              <AppInput
                required
                step={event.isAllDay ? undefined : end.length > 16 ? 1 : 60}
                type={event.isAllDay ? 'date' : 'datetime-local'}
                value={end}
                min={start}
                onChange={(e) => setEnd(e.target.value)}
              />
            </FieldLabel>
          </div>
          {!event.isAllDay ? (
            <FieldLabel>
              Time zone
              <AppSelect
                value={event.timezone}
                disabled={scope === 'this' && recurring}
                onChange={(e) => set({ timezone: e.target.value })}
              >
                {zones.map((z) => (
                  <option key={z} value={z}>
                    {z.replaceAll('_', ' ')}
                  </option>
                ))}
              </AppSelect>
            </FieldLabel>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel>
              Project
              <AppSelect
                disabled={scope === 'this' && recurring}
                value={event.projectId ?? ''}
                onChange={(e) => set({ projectId: e.target.value || null })}
              >
                <option value="">Personal</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </AppSelect>
            </FieldLabel>
            <FieldLabel>
              Show as
              <AppSelect
                value={event.availability}
                onChange={(e) => set({ availability: e.target.value as 'busy' | 'free' })}
              >
                <option value="busy">Busy</option>
                <option value="free">Free</option>
              </AppSelect>
            </FieldLabel>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel>
              Location
              <AppInput
                maxLength={500}
                value={event.location}
                onChange={(e) => set({ location: e.target.value })}
              />
            </FieldLabel>
            <FieldLabel>
              Meeting link
              <AppInput
                type="url"
                maxLength={2000}
                placeholder="https://"
                value={event.meetingUrl}
                onChange={(e) => set({ meetingUrl: e.target.value })}
              />
            </FieldLabel>
          </div>
          <FieldLabel>
            Notes
            <AppTextarea
              maxLength={20000}
              value={event.notes ?? ''}
              onChange={(e) => set({ notes: e.target.value })}
            />
          </FieldLabel>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel>
              Colour
              <AppSelect
                value={event.color ?? ''}
                onChange={(e) => set({ color: e.target.value || null })}
              >
                <option value="">Default</option>
                {[
                  ['#4A6FA5', 'Blue'],
                  ['#507A43', 'Green'],
                  ['#A74A30', 'Orange'],
                  ['#805297', 'Purple'],
                  ['#8F485D', 'Rose'],
                  ['#454E52', 'Grey'],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </AppSelect>
            </FieldLabel>
            <FieldLabel>
              In-app reminder
              <AppSelect
                value={event.reminderMinutes ?? ''}
                onChange={(e) =>
                  set({
                    reminderMinutes: e.target.value === '' ? null : Number(e.target.value),
                  })
                }
              >
                <option value="">None</option>
                <option value="0">At start</option>
                <option value="5">5 minutes before</option>
                <option value="15">15 minutes before</option>
                <option value="30">30 minutes before</option>
                <option value="60">1 hour before</option>
                <option value="1440">1 day before</option>
                <option value="10080">1 week before</option>
              </AppSelect>
            </FieldLabel>
          </div>
          {event.reminderMinutes !== null ? (
            <p className="text-xs text-muted">
              Reminders appear while Flow is open. Calendar exports include the reminder too.
            </p>
          ) : null}
          {scope !== 'this' || !recurring ? (
            <fieldset className="space-y-3 border-t border-border pt-4">
              <FieldLabel>
                Repeat
                <AppSelect
                  value={repeat?.freq ?? ''}
                  onChange={(e) => {
                    setRepeatChanged(true)
                    setRepeat(
                      e.target.value
                        ? {
                            freq: e.target.value as RecurrenceConfig['freq'],
                            interval: 1,
                            endType: 'never',
                          }
                        : null,
                    )
                  }}
                >
                  <option value="">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                  <option value="yearly">Yearly</option>
                </AppSelect>
              </FieldLabel>
              {repeat ? (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <FieldLabel>
                      Repeat every
                      <AppInput
                        type="number"
                        min={1}
                        max={99}
                        required
                        value={repeat.interval}
                        onChange={(e) => {
                          setRepeatChanged(true)
                          setRepeat({
                            ...repeat,
                            interval: Number(e.target.value),
                          })
                        }}
                      />
                    </FieldLabel>
                    <FieldLabel>
                      Repeat ends
                      <AppSelect
                        value={repeat.endType}
                        onChange={(e) => {
                          setRepeatChanged(true)
                          setRepeat({
                            ...repeat,
                            endType: e.target.value as RecurrenceConfig['endType'],
                            count: repeat.count ?? 10,
                            until: repeat.until ?? start.slice(0, 10),
                          })
                        }}
                      >
                        <option value="never">Never</option>
                        <option value="date">On date</option>
                        <option value="count">After a number of events</option>
                      </AppSelect>
                    </FieldLabel>
                  </div>
                  {repeat.freq === 'weekly' ? (
                    <div className="flex flex-wrap gap-2" role="group" aria-label="Repeat on days">
                      {labels.map((l, i) => (
                        <label
                          key={l}
                          className="flex min-h-11 items-center gap-1 border border-border px-2"
                        >
                          <input
                            type="checkbox"
                            aria-label={l}
                            checked={repeat.byweekday?.includes(i) ?? false}
                            onChange={(e) => {
                              setRepeatChanged(true)
                              setRepeat({
                                ...repeat,
                                byweekday: e.target.checked
                                  ? [...(repeat.byweekday ?? []), i]
                                  : (repeat.byweekday ?? []).filter((d) => d !== i),
                              })
                            }}
                          />
                          {l.slice(0, 3)}
                        </label>
                      ))}
                    </div>
                  ) : null}
                  {repeat.freq === 'monthly' ? (
                    <FieldLabel>
                      Monthly pattern
                      <AppSelect
                        value={repeat.monthlyMode ?? 'date'}
                        onChange={(e) => {
                          setRepeatChanged(true)
                          setRepeat({
                            ...repeat,
                            monthlyMode: e.target.value as RecurrenceConfig['monthlyMode'],
                          })
                        }}
                      >
                        <option value="date">Same date each month</option>
                        <option value="weekday">Same weekday and week each month</option>
                        <option value="lastWeekday">Last matching weekday each month</option>
                      </AppSelect>
                    </FieldLabel>
                  ) : null}
                  {repeat.endType === 'date' ? (
                    <FieldLabel>
                      Repeat until
                      <AppInput
                        type="date"
                        required
                        min={start.slice(0, 10)}
                        value={repeat.until ?? ''}
                        onChange={(e) => {
                          setRepeatChanged(true)
                          setRepeat({ ...repeat, until: e.target.value })
                        }}
                      />
                    </FieldLabel>
                  ) : null}
                  {repeat.endType === 'count' ? (
                    <FieldLabel>
                      Number of events
                      <AppInput
                        type="number"
                        min={1}
                        max={1000}
                        required
                        value={repeat.count ?? 10}
                        onChange={(e) => {
                          setRepeatChanged(true)
                          setRepeat({
                            ...repeat,
                            count: Number(e.target.value),
                          })
                        }}
                      />
                    </FieldLabel>
                  ) : null}
                  {!repeatChanged && event.rrule ? (
                    <p className="text-sm text-muted">{describeRRule(event.rrule)}</p>
                  ) : null}
                </>
              ) : null}
            </fieldset>
          ) : null}
        </fieldset>
        {validation ? (
          <p role="alert" className="text-sm text-red-700">
            {validation}
          </p>
        ) : null}
        {confirmDelete ? (
          <div className="space-y-3 border border-border p-3">
            <p>
              Delete{' '}
              {scope === 'all' && recurring
                ? 'the entire series'
                : scope === 'future'
                  ? 'this and all following events'
                  : 'this event'}
              ?
            </p>
            <div className="flex gap-2">
              <AppButton
                type="button"
                disabled={save.isPending}
                onClick={() => save.mutate('delete')}
              >
                Delete event
              </AppButton>
              <AppButton type="button" variant="ghost" onClick={() => setConfirmDelete(false)}>
                Keep event
              </AppButton>
            </div>
          </div>
        ) : null}
        <div className="sticky bottom-0 flex flex-wrap gap-2 border-t border-border bg-surface pt-4">
          {!readOnly ? (
            <AppButton type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : draft.master ? 'Save changes' : 'Add event'}
            </AppButton>
          ) : null}
          <AppButton type="button" variant="ghost" disabled={save.isPending} onClick={onClose}>
            Cancel
          </AppButton>
          {draft.master && !readOnly ? (
            <AppButton
              type="button"
              variant="ghost"
              disabled={save.isPending}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </AppButton>
          ) : null}
        </div>
      </form>
    </AppDialog>
  )
}

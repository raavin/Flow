import { DateTime } from 'luxon'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { AppButton } from '@superapp/ui'
import {
  expandOccurrences,
  fetchCalendarEventsInRange,
  fetchExceptionsForEvents,
} from '@/lib/calendar'

/** In-app only: no background permission, email, or unreliable closed-tab promise. */
export default function CalendarReminders({ ownerId }: { ownerId: string }) {
  const [now, setNow] = useState(Date.now())
  const [dismissed, setDismissed] = useState<string[]>([])
  useEffect(() => {
    let timer: number | undefined
    const update = () => {
      clearInterval(timer)
      if (document.visibilityState === 'hidden') return
      setNow(Date.now())
      timer = window.setInterval(() => setNow(Date.now()), 30_000)
    }
    update()
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  const day = new Date(now).toISOString().slice(0, 10)
  const range = useMemo(
    () => ({
      start: new Date(day).toISOString(),
      end: new Date(new Date(day).getTime() + 32 * 86400000).toISOString(),
    }),
    [day],
  )
  const query = useQuery({
    queryKey: ['calendar-reminders', ownerId, day],
    queryFn: async ({ signal }) => {
      const events = await fetchCalendarEventsInRange(range.start, range.end, signal, ownerId)
      const exceptions = await fetchExceptionsForEvents(
        events.filter((e) => e.rrule).map((e) => e.id),
        signal,
      )
      return expandOccurrences(events, exceptions, new Date(range.start), new Date(range.end))
    },
    // Calendar writes invalidate this key immediately; only remote changes need polling.
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    refetchIntervalInBackground: false,
  })
  const due = useMemo(
    () =>
      (query.data ?? [])
        .filter((e) => {
          const at =
            (e.isAllDay
              ? DateTime.fromISO(e.startsAt.slice(0, 10), {
                  zone: e.timezone,
                }).toMillis()
              : new Date(e.startsAt).getTime()) -
            (e.reminderMinutes ?? 0) * 60000
          const key = e.key + ':' + e.startsAt
          let dismissedBefore = false
          try {
            dismissedBefore =
              sessionStorage.getItem(`calendar-reminder:${ownerId}:${key}`) === 'dismissed'
          } catch {
            /* optional */
          }
          return (
            at <= now &&
            now <
              (e.isAllDay
                ? DateTime.fromISO(e.endsAt.slice(0, 10), {
                    zone: e.timezone,
                  }).toMillis()
                : new Date(e.endsAt).getTime()) &&
            !dismissed.includes(key) &&
            !dismissedBefore
          )
        })
        .slice(0, 3),
    [query.data, now, dismissed, ownerId],
  )
  if (!due.length) return null
  return (
    <aside
      aria-label="Calendar reminders"
      className="fixed bottom-4 right-4 z-30 grid max-w-[calc(100vw-2rem)] gap-2"
    >
      {due.map((e) => (
        <div
          key={e.key}
          role="status"
          className="flex max-w-md items-center gap-3 border border-border bg-surface p-3 shadow-lg"
        >
          <div>
            <p className="text-xs text-ink/60">Calendar reminder</p>
            <Link
              to="/app/calendar"
              search={{ eventId: e.eventId, date: e.instanceDate }}
              className="font-semibold underline"
            >
              {e.title}
            </Link>
          </div>
          <AppButton
            variant="ghost"
            onClick={() => {
              const key = e.key + ':' + e.startsAt
              setDismissed((old) => [...old, key])
              try {
                sessionStorage.setItem(`calendar-reminder:${ownerId}:${key}`, 'dismissed')
              } catch {
                /* optional */
              }
            }}
          >
            Dismiss
          </AppButton>
        </div>
      ))}
    </aside>
  )
}

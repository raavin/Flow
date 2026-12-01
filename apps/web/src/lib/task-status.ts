import { DateTime } from 'luxon'
import type { StatusTone } from '@/components/status-indicator'

/** Date-only deadlines last through the local day. Timed deadlines retain their exact instant. */
export function taskStatus({
  state, due, pending = false, now = new Date(), zone = 'local',
}: { state: string; due?: string | null; pending?: boolean; now?: Date; zone?: string }): {
  label: string; tone: StatusTone
} {
  if (pending) return { label: 'Saving…', tone: 'neutral' }
  if (['done', 'completed'].includes(state)) return { label: 'Completed', tone: 'success' }
  if (['cancelled', 'archived', 'paused'].includes(state))
    return { label: state[0].toUpperCase() + state.slice(1), tone: 'neutral' }
  const today = DateTime.fromJSDate(now, { zone })
  const deadline = due ? DateTime.fromISO(due, { zone }) : null
  if (deadline?.isValid && today.isValid) {
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(due!)
    if ((dateOnly ? deadline.endOf('day') : deadline).toMillis() < today.toMillis())
      return { label: 'Overdue', tone: 'danger' }
    if (deadline.toISODate() === today.toISODate()) return { label: 'Due today', tone: 'warning' }
    if (deadline.toMillis() <= today.plus({ days: 3 }).endOf('day').toMillis())
      return { label: 'Due soon', tone: 'warning' }
  }
  if (['doing', 'active', 'in_progress'].includes(state)) return { label: 'In progress', tone: 'info' }
  if (state === 'scheduled') return { label: 'Scheduled', tone: 'info' }
  if (state === 'blocked') return { label: 'Blocked', tone: 'warning' }
  return { label: 'To do', tone: 'neutral' }
}

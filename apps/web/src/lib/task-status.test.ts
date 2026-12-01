import { describe, expect, it } from 'vitest'
import { taskStatus } from './task-status'

describe('task deadline presentation', () => {
  const options = { state: 'pending', now: new Date('2026-12-01T13:30:00Z'), zone: 'Australia/Melbourne' }
  it('keeps date-only deadlines on their local calendar day', () => {
    expect(taskStatus({ ...options, due: '2026-12-02' })).toEqual({ label: 'Due today', tone: 'warning' })
    expect(taskStatus({ ...options, due: '2026-12-01' })).toEqual({ label: 'Overdue', tone: 'danger' })
    expect(taskStatus({ ...options, now: new Date('2026-12-02T12:59:59Z'), due: '2026-12-02' }).label).toBe('Due today')
  })
  it('uses the exact instant for timed deadlines', () => {
    expect(taskStatus({ ...options, due: '2026-12-02T00:00:00+11:00' }).label).toBe('Overdue')
    expect(taskStatus({ ...options, due: '2026-12-02T09:00:00+11:00' }).label).toBe('Due today')
  })
  it('defines due soon as the next three local dates, including a daylight-saving change', () => {
    const dst = { ...options, now: new Date('2026-10-02T13:30:00Z') }
    expect(taskStatus({ ...dst, due: '2026-10-05' }).label).toBe('Due soon')
    expect(taskStatus({ ...dst, due: '2026-10-06' }).label).toBe('To do')
  })
  it.each(['done', 'completed', 'cancelled', 'archived', 'paused'])('never marks %s work overdue', (state) => {
    expect(taskStatus({ ...options, state, due: '2020-01-01' }).tone).not.toBe('danger')
  })
  it('does not present an optimistic completion as confirmed', () => {
    expect(taskStatus({ ...options, state: 'completed', pending: true, due: '2020-01-01' })).toEqual({ label: 'Saving…', tone: 'neutral' })
  })
  it.each([null, '', 'not-a-date', '2026-02-30'])('ignores an absent or invalid deadline (%s)', (due) => {
    expect(taskStatus({ ...options, state: 'active', due })).toEqual({ label: 'In progress', tone: 'info' })
  })
})

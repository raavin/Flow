/** Overlay the calendar border so background refreshes never move its cells. */
export function CalendarProgress({ busy }: { busy: boolean }) {
  return (
    <div className="calendar-progress" data-busy={busy || undefined} role="status">
      <span className="sr-only">{busy ? 'Loading events' : ''}</span>
    </div>
  )
}

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, AppSelect, FieldLabel } from '@superapp/ui'
import { AppDialog } from './app-dialog'
import { calendarQueryKeys } from './calendar-editor'
import { parseCalendarImport, type ImportedEvent } from '@/lib/calendar-import'
import { supabase } from '@/lib/supabase'
import { calendarPayload } from '@/lib/calendar'
export default function CalendarImport({
  ownerId,
  zone,
  projects,
  onClose,
}: {
  ownerId: string
  zone: string
  projects: { id: string; title: string }[]
  onClose: () => void
}) {
  const client = useQueryClient()
  const [items, setItems] = useState<ImportedEvent[]>([])
  const [project, setProject] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  async function save() {
    setBusy(true)
    setError('')
    try {
      const { data, error } = await supabase!.rpc('import_calendar_events', {
        p_events: items.map((item) => ({
          id: item.id,
          event: calendarPayload({ ...item.event, projectId: project || null }),
          exceptions: item.exceptions.map((ex) => ({
            date: ex.date,
            deleted: ex.deleted,
            event: ex.event
              ? calendarPayload({ ...ex.event, projectId: project || null })
              : undefined,
          })),
        })),
      })
      if (error) throw error
      for (const key of calendarQueryKeys) void client.invalidateQueries({ queryKey: [key] })
      setDone(`${data.imported} imported · ${data.skipped} already in Flow`)
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : String(
              (e as { message?: string }).message ?? 'Import failed. No events were imported.',
            ),
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <AppDialog
      title="Import calendar"
      onClose={() => {
        if (!busy) onClose()
      }}
      wide
    >
      <div className="space-y-4">
        <p className="text-sm text-ink/65">
          Import an .ics file. Review the events before saving. Existing imported events are
          skipped; invitations are not sent.
        </p>
        <FieldLabel>
          Calendar file
          <AppInput
            type="file"
            accept=".ics,text/calendar"
            disabled={busy}
            onChange={async (e) => {
              setItems([])
              setError('')
              setDone(null)
              const file = e.target.files?.[0]
              if (!file) return
              setBusy(true)
              try {
                if (file.size > 1_000_000) throw new Error('Choose a file smaller than 1 MB.')
                setItems(await parseCalendarImport(await file.text(), ownerId, zone))
              } catch (error) {
                setError(error instanceof Error ? error.message : 'Could not read this calendar.')
              } finally {
                setBusy(false)
              }
            }}
          />
        </FieldLabel>
        {items.length ? (
          <>
            <FieldLabel>
              Project
              <AppSelect
                value={project}
                disabled={busy || !!done}
                onChange={(e) => setProject(e.target.value)}
              >
                <option value="">Personal</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </AppSelect>
            </FieldLabel>
            <p className="text-sm">
              {items.length} events or series · Times without a zone use {zone}.
            </p>
            <div className="max-h-72 overflow-auto">
              <table className="ui-data-table w-full text-left text-sm">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Starts</th>
                    <th>Repeats</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id} className="border-t border-border">
                      <td className="py-2 pr-3">{item.event.title}</td>
                      <td>{item.event.startsAt.slice(0, 10)}</td>
                      <td>{item.event.rrule ? 'Yes' : 'No'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}
        {done ? <p role="status">{done}</p> : null}
        <div className="flex gap-2">
          {!done ? (
            <AppButton disabled={busy || !items.length} onClick={() => void save()}>
              {busy ? 'Working…' : 'Import events'}
            </AppButton>
          ) : null}
          <AppButton variant="ghost" disabled={busy} onClick={onClose}>
            {done ? 'Done' : 'Cancel'}
          </AppButton>
        </div>
      </div>
    </AppDialog>
  )
}

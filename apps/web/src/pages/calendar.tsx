import { scheduleColour } from '@/lib/schedule-colours'
import PublishCalendarEvent, { PublicCalendarSource } from '@/components/publish-calendar-event'
import {
  lazy,
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearch } from '@tanstack/react-router'
import FullCalendar, {
  type CalendarRef,
  type DatesSetInfo,
  type EventClickInfo,
  type EventDropInfo,
  type EventInput as DisplayEvent,
  type EventResizeDoneInfo,
} from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/react/daygrid'
import timeGridPlugin from '@fullcalendar/react/timegrid'
import listPlugin from '@fullcalendar/react/list'
import interactionPlugin from '@fullcalendar/react/interaction'
import themePlugin from '@fullcalendar/react/themes/classic'
import '@fullcalendar/react/skeleton.css'
import '@fullcalendar/react/themes/classic/theme.css'
import '@fullcalendar/react/themes/classic/palette.css'
import './calendar.css'
import { CalendarProgress } from '@/components/calendar-progress'
import { DateTime } from 'luxon'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { AppButton, AppCard, AppInput, AppSelect, FieldLabel, SectionHeading } from '@superapp/ui'
import { CalendarGuests } from '@/components/calendar-guests'
import { AppDialog } from '@/components/app-dialog'
import { ScheduleViews } from '@/components/section-views'
import { CalendarEditor, calendarQueryKeys, type CalendarDraft } from '@/components/calendar-editor'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/hooks/useAppStore'
import { fetchProjects } from '@/lib/projects'
import {
  expandOccurrences,
  fetchCalendarEventsInRange,
  fetchCalendarEvent,
  fetchExceptionsForEvents,
  writeCalendarEvent,
  type CalendarOccurrence,
} from '@/lib/calendar'
import { fetchCalendarLinkedItems, type LinkedCalendarItem } from '@/lib/calendar-linked'
import { localZone, shiftDay, wallToInstant } from '@/lib/calendar-dates'
import { calendarExport, downloadCalendar } from '@/lib/calendar-export'

const CalendarImport = lazy(() => import('@/components/calendar-import'))
const plugins = [themePlugin, dayGridPlugin, timeGridPlugin, listPlugin, interactionPlugin]
const views = [
  ['dayGridMonth', 'Month'],
  ['timeGridWeek', 'Week'],
  ['timeGridDay', 'Day'],
  ['listMonth', 'Agenda'],
] as const
const clock = { hour: 'numeric', minute: '2-digit', hour12: true } as const
const defaults = () => ({
  view: window.matchMedia?.('(max-width: 639px)').matches ? 'listMonth' : 'dayGridMonth',
  zone: localZone(),
  weekends: true,
  firstDay: 1,
  weekNumbers: false,
})
function preferences() {
  const fallback = defaults()
  try {
    const saved = JSON.parse(localStorage.getItem('flow-calendar-view') ?? '{}')
    return {
      view: views.some(([v]) => v === saved.view) ? (saved.view as string) : fallback.view,
      zone:
        typeof saved.zone === 'string' && DateTime.now().setZone(saved.zone).isValid
          ? saved.zone
          : fallback.zone,
      weekends: typeof saved.weekends === 'boolean' ? saved.weekends : true,
      firstDay: saved.firstDay === 0 ? 0 : 1,
      weekNumbers: saved.weekNumbers === true,
    }
  } catch {
    return fallback
  }
}
export function CalendarPage({ linkedProjectId }: { linkedProjectId?: string | null } = {}) {
  const { session } = useAppStore()
  const owner = session?.user.id ?? ''
  const client = useQueryClient()
  const api = useRef<CalendarRef>(null)
  const search = useSearch({ strict: false }) as {
    date?: string
    eventId?: string
  }
  const [settings, setSettings] = useState(preferences)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [date, setDate] = useState(
    () => search.date ?? DateTime.now().setZone(settings.zone).toISODate()!,
  )
  const [period, setPeriod] = useState('')
  const [range, setRange] = useState(() => ({
    start: DateTime.fromISO(date, { zone: settings.zone })
      .startOf('month')
      .minus({ days: 7 })
      .toUTC()
      .toISO()!,
    end: DateTime.fromISO(date, { zone: settings.zone })
      .endOf('month')
      .plus({ days: 7 })
      .toUTC()
      .toISO()!,
  }))
  const [projectFilter, setProjectFilter] = useState(linkedProjectId ?? 'all')
  useEffect(() => {
    if (linkedProjectId) setProjectFilter(linkedProjectId)
  }, [linkedProjectId])
  const [kind, setKind] = useState('all')
  const [text, setText] = useState('')
  const deferred = useDeferredValue(text.trim().toLocaleLowerCase())
  const [showCompleted, setShowCompleted] = useState(false)
  const [draft, setDraft] = useState<CalendarDraft | null>(null)
  const [selected, setSelected] = useState<CalendarOccurrence | LinkedCalendarItem | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const events = useQuery({
    queryKey: ['calendar-events', range.start, range.end],
    queryFn: ({ signal }) => fetchCalendarEventsInRange(range.start, range.end, signal),
    enabled: !!owner,
  })
  const ids = useMemo(
    () =>
      (events.data ?? [])
        .filter((e) => e.rrule)
        .map((e) => e.id)
        .sort(),
    [events.data],
  )
  const exceptions = useQuery({
    queryKey: ['calendar-exceptions', ids],
    queryFn: ({ signal }) => fetchExceptionsForEvents(ids, signal),
    enabled: !!owner && ids.length > 0,
  })
  const linked = useQuery({
    queryKey: ['calendar-linked', range.start, range.end],
    queryFn: ({ signal }) =>
      fetchCalendarLinkedItems(range.start, range.end, signal, settings.zone),
    enabled: !!owner,
  })
  const projects = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
    enabled: !!owner,
  })
  const deepEvent = useQuery({
    queryKey: ['calendar-event', search.eventId],
    queryFn: () => fetchCalendarEvent(search.eventId!),
    enabled: !!owner && !!search.eventId,
  })
  useEffect(() => {
    if (!owner || !supabase) return
    let timer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (timer) return
      timer = setTimeout(() => {
        timer = undefined
        for (const key of calendarQueryKeys) void client.invalidateQueries({ queryKey: [key] })
      }, 350)
    }
    const channel = supabase.channel('calendar:' + owner)
    for (const table of [
      'calendar_events',
      'calendar_event_exceptions',
      'calendar_event_guests',
      'tasks',
      'milestones',
      'coordination_objects',
      'marketplace_sales',
    ])
      channel.on('postgres_changes', { event: '*', schema: 'public', table }, refresh)
    channel.subscribe()
    return () => {
      if (timer) clearTimeout(timer)
      void supabase?.removeChannel(channel)
    }
  }, [owner, client])
  const opened = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (deepEvent.data && search.eventId !== opened.current) {
      opened.current = search.eventId
      api.current?.getApi().gotoDate(search.date ?? deepEvent.data.startsAt.slice(0, 10))
      const event = deepEvent.data
      setDraft({ id: event.id, event, master: event })
    }
  }, [deepEvent.data, search.eventId, search.date])
  useEffect(() => {
    try {
      localStorage.setItem('flow-calendar-view', JSON.stringify(settings))
    } catch {
      /* storage optional */
    }
  }, [settings])
  const occurrences = useMemo(
    () =>
      expandOccurrences(
        events.data ?? [],
        exceptions.data ?? [],
        new Date(range.start),
        new Date(range.end),
      ),
    [events.data, exceptions.data, range],
  )
  const visible = useMemo(
    () =>
      (
        [...occurrences, ...(linked.data ?? [])] as (CalendarOccurrence | LinkedCalendarItem)[]
      ).filter(
        (item) =>
          (item.isAllDay
            ? DateTime.fromISO(item.startsAt.slice(0, 10), {
                zone: settings.zone,
              }).toMillis()
            : new Date(item.startsAt).getTime()) < new Date(range.end).getTime() &&
          (item.isAllDay
            ? DateTime.fromISO(item.endsAt.slice(0, 10), {
                zone: settings.zone,
              }).toMillis()
            : new Date(item.endsAt).getTime()) > new Date(range.start).getTime() &&
          (projectFilter === 'all' ||
            (projectFilter === 'personal' ? !item.projectId : item.projectId === projectFilter)) &&
          (kind === 'all' || kind === ('eventId' in item ? 'event' : item.source)) &&
          (!('completed' in item) || showCompleted || !item.completed) &&
          (!deferred ||
            [
              item.title,
              'location' in item ? item.location : '',
              projects.data?.find((p) => p.id === item.projectId)?.title,
            ]
              .join(' ')
              .toLocaleLowerCase()
              .includes(deferred)),
      ),
    [
      occurrences,
      linked.data,
      projectFilter,
      kind,
      showCompleted,
      deferred,
      projects.data,
      settings.zone,
      range,
    ],
  )
  const mapped = useMemo<DisplayEvent[]>(
    () =>
      visible.map((item) => {
        const paint = scheduleColour({
          projectId: item.projectId,
          itemId: 'eventId' in item ? item.eventId : item.sourceId,
          colour: 'color' in item ? item.color : null,
        })
        return {
          id: 'key' in item ? item.key : item.id,
          title: item.title,
          start: item.isAllDay ? item.startsAt.slice(0, 10) : item.startsAt,
          end: item.isAllDay ? item.endsAt.slice(0, 10) : item.endsAt,
          allDay: item.isAllDay,
          color: paint.background,
          contrastColor: paint.foreground,
          editable: 'eventId' in item && item.ownerId === owner,
          className: 'availability' in item && item.availability === 'free' ? 'calendar-free' : '',
          extendedProps: { item },
        }
      }),
    [visible, owner],
  )
  const datesSet = useCallback((info: DatesSetInfo) => {
    setRange((old) =>
      old.start === info.start.toISOString() && old.end === info.end.toISOString()
        ? old
        : { start: info.start.toISOString(), end: info.end.toISOString() },
    )
    const first = DateTime.fromJSDate(info.view.currentStart, { zone: info.timeZone })
    const last = DateTime.fromJSDate(info.view.currentEnd, { zone: info.timeZone }).minus({
      days: 1,
    })
    setPeriod(
      info.view.type === 'timeGridWeek'
        ? `${first.toFormat('d LLL')} – ${last.toFormat('d LLL yyyy')}`
        : info.view.type === 'timeGridDay'
          ? first.toFormat('ccc, d LLL yyyy')
          : first.toFormat('LLLL yyyy'),
    )
    // The ref is not attached during the first datesSet callback. Keep the
    // selected date (normally today), rather than replacing it with month start.
    const current = api.current?.getApi().getDate()
    if (current) setDate(DateTime.fromJSDate(current, { zone: info.timeZone }).toISODate()!)
    setSettings((old: ReturnType<typeof defaults>) =>
      old.view === info.view.type ? old : { ...old, view: info.view.type },
    )
  }, [])
  function goToDate(value: string) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && DateTime.fromISO(value).isValid) {
      setDate(value)
      api.current?.getApi().gotoDate(value)
    }
  }
  function newEvent(start?: string, end?: string, allDay = false) {
    const zone = settings.zone
    const begins = start ?? wallToInstant(`${date}T09:00`, zone)
    const finish =
      end ??
      (allDay
        ? shiftDay(begins.slice(0, 10), 1)
        : new Date(new Date(begins).getTime() + 3600000).toISOString())
    setDraft({
      id: crypto.randomUUID(),
      event: {
        ownerId: owner,
        title: '',
        startsAt: allDay ? `${begins.slice(0, 10)}T00:00:00.000Z` : new Date(begins).toISOString(),
        endsAt: allDay ? `${finish.slice(0, 10)}T00:00:00.000Z` : new Date(finish).toISOString(),
        projectId: projectFilter !== 'all' && projectFilter !== 'personal' ? projectFilter : null,
        isAllDay: allDay,
        rrule: null,
        notes: null,
        color: null,
        timezone: zone,
        location: '',
        meetingUrl: '',
        availability: 'busy',
        reminderMinutes: null,
      },
    })
  }
  const clicked = useCallback((info: EventClickInfo) => {
    info.jsEvent.preventDefault()
    setSelected(info.event.extendedProps.item)
  }, [])
  function edit(item: CalendarOccurrence) {
    setSelected(null)
    const master = events.data?.find((e) => e.id === item.eventId)
    if (master)
      setDraft({
        id: item.eventId,
        event: occurrences.find((o) => o.key === item.key) ?? item,
        occurrence: occurrences.find((o) => o.key === item.key) ?? item,
        master,
      })
  }
  const move = useMutation({
    mutationFn: (item: CalendarOccurrence) =>
      writeCalendarEvent({
        id: item.eventId,
        version: item.version,
        action: 'save',
        scope: 'all',
        event: item,
      }),
    onSuccess: () => {
      setNotice('Event updated')
      for (const key of calendarQueryKeys) void client.invalidateQueries({ queryKey: [key] })
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Could not move this event.'),
  })
  function moved(info: EventDropInfo | EventResizeDoneInfo) {
    const before = info.event.extendedProps.item as CalendarOccurrence
    const item = {
      ...before,
      isAllDay: info.event.allDay,
      startsAt: info.event.allDay
        ? `${info.event.startStr.slice(0, 10)}T00:00:00.000Z`
        : info.event.start!.toISOString(),
      endsAt: info.event.allDay
        ? `${info.event.endStr.slice(0, 10)}T00:00:00.000Z`
        : info.event.end!.toISOString(),
    }
    if (before.isRecurring) {
      info.revert()
      const master = events.data?.find((e) => e.id === before.eventId)
      setDraft({ id: before.eventId, event: item, occurrence: before, master })
    } else move.mutate(item, { onError: () => info.revert() })
  }
  const loading = events.isPending || linked.isPending || (ids.length > 0 && exceptions.isPending)
  const loadError = events.error || exceptions.error || linked.error || deepEvent.error
  return (
    <div className="space-y-4 min-w-0">
      {!linkedProjectId ? (
        <>
          <SectionHeading title="Calendar" level={1} />
          <ScheduleViews active="calendar" />
        </>
      ) : null}
      <AppCard className="space-y-4 min-w-0">
        <div className="calendar-toolbar">
          <div className="flex items-center gap-1">
            <AppButton
              aria-label="Previous period"
              variant="ghost"
              onClick={() => api.current?.getApi().prev()}
            >
              <ChevronLeft size={18} />
            </AppButton>
            <AppButton variant="ghost" onClick={() => api.current?.getApi().today()}>
              Today
            </AppButton>
            <AppButton
              aria-label="Next period"
              variant="ghost"
              onClick={() => api.current?.getApi().next()}
            >
              <ChevronRight size={18} />
            </AppButton>
          </div>
          <h2 className="calendar-period" aria-live="polite">
            {period || 'Calendar'}
          </h2>
          <AppButton disabled={!!draft} onClick={() => newEvent()}>
            New event
          </AppButton>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div
            role="group"
            aria-label="Calendar view"
            className="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto"
          >
            {views.map(([v, label]) => (
              <AppButton
                key={v}
                variant={settings.view === v ? 'primary' : 'ghost'}
                aria-pressed={settings.view === v}
                className="min-w-0 !px-3"
                onClick={() => api.current?.getApi().changeView(v)}
              >
                {label}
              </AppButton>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <AppButton
              variant="ghost"
              onClick={() => setSettingsOpen((v) => !v)}
              aria-expanded={settingsOpen}
            >
              View options
            </AppButton>
            <AppButton variant="ghost" onClick={() => setImportOpen(true)}>
              Import
            </AppButton>
            <AppButton
              variant="ghost"
              disabled={loading}
              onClick={() => downloadCalendar(calendarExport(visible))}
            >
              Export .ics
            </AppButton>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(10rem,1.2fr)_minmax(9rem,1fr)_minmax(9rem,1fr)_minmax(9rem,1fr)]">
          <FieldLabel>
            Search
            <AppInput
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Event, project or location"
            />
          </FieldLabel>
          {!linkedProjectId ? (
            <FieldLabel>
              Project
              <AppSelect value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
                <option value="all">All projects and personal</option>
                <option value="personal">Personal</option>
                {projects.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </AppSelect>
            </FieldLabel>
          ) : null}
          <FieldLabel>
            Show
            <AppSelect value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="all">Everything</option>
              <option value="event">Events</option>
              <option value="task">Tasks</option>
              <option value="block">Timeline blocks</option>
              <option value="plan">Plans</option>
              <option value="sale">Sales deadlines</option>
            </AppSelect>
          </FieldLabel>
          <FieldLabel>
            Go to date
            <AppInput
              type="date"
              value={date}
              onChange={(e) => goToDate(e.target.value)}
              onBlur={(e) => {
                if (e.target.value !== date) goToDate(e.target.value)
              }}
            />
          </FieldLabel>
        </div>
        {settingsOpen ? (
          <div className="grid gap-3 border-y border-border py-3 sm:grid-cols-2 lg:grid-cols-3">
            <FieldLabel>
              Display time zone
              <AppSelect
                value={settings.zone}
                onChange={(e) => setSettings({ ...settings, zone: e.target.value })}
              >
                {Array.from(
                  new Set([
                    settings.zone,
                    localZone(),
                    'UTC',
                    ...Intl.supportedValuesOf('timeZone'),
                  ]),
                )
                  .sort()
                  .map((z) => (
                    <option key={z} value={z}>
                      {z.replaceAll('_', ' ')}
                    </option>
                  ))}
              </AppSelect>
            </FieldLabel>
            <FieldLabel>
              Week starts on
              <AppSelect
                value={settings.firstDay}
                onChange={(e) => setSettings({ ...settings, firstDay: Number(e.target.value) })}
              >
                <option value={1}>Monday</option>
                <option value={0}>Sunday</option>
              </AppSelect>
            </FieldLabel>
            <div className="flex flex-wrap items-center gap-3">
              <label>
                <input
                  type="checkbox"
                  checked={settings.weekends}
                  onChange={(e) => setSettings({ ...settings, weekends: e.target.checked })}
                />{' '}
                Weekends
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={settings.weekNumbers}
                  onChange={(e) => setSettings({ ...settings, weekNumbers: e.target.checked })}
                />{' '}
                Week numbers
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={showCompleted}
                  onChange={(e) => setShowCompleted(e.target.checked)}
                />{' '}
                Completed work
              </label>
            </div>
            <p className="text-xs text-muted sm:col-span-2">
              Exports contain the events shown in this date range. They are a snapshot, not a
              calendar subscription.
            </p>
          </div>
        ) : null}
        <div className="flex flex-wrap justify-between gap-2 text-xs text-muted">
          <span>Times in {settings.zone.replaceAll('_', ' ')}</span>
          <span role="status" className="min-h-4">
            {!loading ? `${visible.length} entries` : ''}
            {notice ? ` · ${notice}` : ''}
          </span>
        </div>
        {error || loadError ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 border border-danger/60 p-3 text-danger">
            <span>{error || 'Some calendar entries could not be loaded.'}</span>
            <AppButton
              variant="ghost"
              onClick={() => {
                setError('')
                void events.refetch()
                void linked.refetch()
                if (ids.length) void exceptions.refetch()
              }}
            >
              Retry
            </AppButton>
          </div>
        ) : null}
        <div className="flow-calendar calendar-frame min-w-0" data-view={settings.view} aria-label="Calendar entries" aria-busy={events.isFetching || linked.isFetching || exceptions.isFetching}>
          <CalendarProgress busy={events.isFetching || linked.isFetching || exceptions.isFetching} />
          <FullCalendar
            ref={api}
            plugins={plugins}
            initialView={settings.view}
            initialDate={date}
            timeZone={settings.zone}
            locale="en-au"
            firstDay={settings.firstDay}
            weekends={settings.weekends}
            weekNumbers={settings.weekNumbers}
            weekNumberCalculation="ISO"
            headerToolbar={false}
            height={settings.view.startsWith('timeGrid') ? 'min(70vh, 48rem)' : 'auto'}
            fixedWeekCount={false}
            dayCellClass={(info) => `calendar-cell${info.isToday ? ' calendar-today' : ''}`}
            dayCellInnerClass="calendar-cell-inner"
            dayCellTopInnerClass="calendar-date"
            dayHeaderClass={(info) => info.isToday ? 'calendar-today-header' : ''}
            dayMaxEvents={3}
            eventMaxStack={3}
            nowIndicator
            allDaySlot
            slotDuration="00:30:00"
            snapDuration="00:15:00"
            scrollTime="08:00:00"
            slotMinTime="00:00:00"
            slotMaxTime="24:00:00"
            slotHeaderFormat={clock}
            eventTimeFormat={clock}
            selectable
            selectMirror
            selectLongPressDelay={400}
            eventLongPressDelay={400}
            editable
            eventResizableFromStart
            eventInteractive
            events={mapped}
            datesSet={datesSet}
            eventClick={clicked}
            eventDrop={moved}
            eventResize={moved}
            dateClick={(info) => newEvent(info.dateStr, undefined, info.allDay)}
            select={(info) => {
              newEvent(info.startStr, info.endStr, info.allDay)
              api.current?.getApi().unselect()
            }}
            navLinks
            navLinkDayClick={(day) => api.current?.getApi().changeView('timeGridDay', day)}
            noEventsContent={loading ? 'Loading…' : 'No entries in this period'}
          />
        </div>
      </AppCard>
      {importOpen ? (
        <Suspense fallback={<p>Opening import…</p>}>
          <CalendarImport
            ownerId={owner}
            zone={settings.zone}
            projects={projects.data ?? []}
            onClose={() => setImportOpen(false)}
          />
        </Suspense>
      ) : null}
      {draft ? (
        <CalendarEditor
          key={draft.id}
          draft={draft}
          ownerId={owner}
          projects={projects.data ?? []}
          onClose={() => setDraft(null)}
          onSaved={() => setNotice('Calendar updated')}
        />
      ) : null}
      {selected ? (
        <AppDialog title={selected.title} onClose={() => setSelected(null)}>
          <div className="space-y-4">
            <p>
              {selected.isAllDay
                ? `${selected.startsAt.slice(0, 10)}${shiftDay(selected.endsAt.slice(0, 10), -1) !== selected.startsAt.slice(0, 10) ? ' – ' + shiftDay(selected.endsAt.slice(0, 10), -1) : ''} · All day`
                : `${DateTime.fromISO(selected.startsAt, { zone: settings.zone }).toLocaleString(DateTime.DATETIME_MED)} – ${DateTime.fromISO(selected.endsAt, { zone: settings.zone }).toLocaleString(DateTime.DATETIME_MED)}`}
            </p>
            {'eventId' in selected ? (
              <>
                {selected.location ? <p>{selected.location}</p> : null}
                {selected.meetingUrl ? (
                  <a
                    href={selected.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline"
                  >
                    Join meeting
                  </a>
                ) : null}
                {selected.notes ? <p className="whitespace-pre-wrap">{selected.notes}</p> : null}
                <div className="flex flex-wrap gap-2">
                  {selected.ownerId === owner ? (
                    <AppButton onClick={() => edit(selected)}>Edit event</AppButton>
                  ) : null}
                  <AppButton
                    variant="secondary"
                    onClick={() => {
                      setDraft({
                        id: crypto.randomUUID(),
                        event: {
                          ...selected,
                          ownerId: owner,
                          projectId: projects.data?.some((p) => p.id === selected.projectId)
                            ? selected.projectId
                            : null,
                          rrule: null,
                          title: selected.title,
                        },
                      })
                      setSelected(null)
                    }}
                  >
                    Duplicate
                  </AppButton>
                  <AppButton
                    variant="ghost"
                    onClick={() => downloadCalendar(calendarExport([selected]))}
                  >
                    Export event
                  </AppButton>
                </div>
                {selected.ownerId === owner && (
                  <>
                    <PublicCalendarSource calendarEventId={selected.eventId} userId={owner} />
                    <PublishCalendarEvent event={selected} />
                  </>
                )}
                <CalendarGuests
                  eventId={selected.eventId}
                  ownerId={selected.ownerId}
                  userId={owner}
                />
              </>
            ) : (
              <>
                <p className="text-sm text-muted">
                  {selected.detail}. Dates are managed in the linked record.
                </p>
                <SourceLink item={selected} />
              </>
            )}
            {selected.projectId ? (
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/app/projects/$projectId/conversation"
                  params={{ projectId: selected.projectId }}
                  className="underline"
                >
                  Project
                </Link>
                <Link
                  to="/app/projects/$projectId/timeline"
                  params={{ projectId: selected.projectId }}
                  className="underline"
                >
                  Timeline
                </Link>
                <Link
                  to="/app/projects/$projectId/budget"
                  params={{ projectId: selected.projectId }}
                  className="underline"
                >
                  Budget
                </Link>
              </div>
            ) : null}
          </div>
        </AppDialog>
      ) : null}
    </div>
  )
}
function SourceLink({ item }: { item: LinkedCalendarItem }) {
  if (item.source === 'sale')
    return (
      <Link
        to="/app/marketplace/sales"
        search={{ saleId: item.sourceId }}
        className="ui-button ui-button--primary"
      >
        Open sale
      </Link>
    )
  if (item.source === 'plan')
    return (
      <Link
        to="/app/coordination/$coordinationId"
        params={{ coordinationId: item.sourceId }}
        className="ui-button ui-button--primary"
      >
        Open plan
      </Link>
    )
  if (!item.projectId) return null
  return (
    <Link
      to={
        item.source === 'task'
          ? '/app/projects/$projectId/tasks'
          : '/app/projects/$projectId/timeline'
      }
      params={{ projectId: item.projectId }}
      className="ui-button ui-button--primary"
    >
      {item.source === 'task' ? 'Open tasks' : 'Open timeline'}
    </Link>
  )
}

import { scheduleColour } from '@/lib/schedule-colours'
import { Link, useNavigate } from '@tanstack/react-router'
import { coordinationDays } from '@/lib/coordination-dates'
import { ScheduleViews } from '@/components/section-views'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2, X } from 'lucide-react'
import { AppButton, AppCard, AppInput, AppPanel, AppSelect, SectionHeading } from '@superapp/ui'

import {
  deleteCoordinationObject,
  fetchCoordinationObjects,
  updateCoordinationObjectSchedule,
  updateCoordinationObjectTitle,
} from '@/lib/coordination-objects'
import {
  createMilestone,
  createTask,
  deleteMilestone,
  deleteTask,
  fetchProjectDetail,
  fetchProjects,
  moveTaskDueDate,
  resizeMilestoneBoundary,
  shiftMilestone,
  updateMilestone,
  updateTask,
} from '@/lib/projects'

type GanttItem = {
  id: string
  title: string
  startsOn: string
  endsOn: string
  lane: string
  isTask: boolean
  source: 'milestone' | 'task' | 'coordination'
  scheduleMode: 'range' | 'due'
  calendarEventId?: string
  linkedProjectId?: string
  linkedProjectTitle?: string
  identityId?: string
}

type ZoomLevel = 'detail' | 'comfortable' | 'overview' | 'strategic'
type TimelineMode = 'project' | 'coordination'

type DragMode = 'move' | 'start' | 'end'

type DragState = {
  itemId: string
  mode: DragMode
}

const zoomConfig: Record<ZoomLevel, { label: string; cellWidth: number; labelEvery: number }> = {
  detail: { label: 'Daily', cellWidth: 54, labelEvery: 1 },
  comfortable: { label: 'Every 2 days', cellWidth: 34, labelEvery: 2 },
  overview: { label: 'Every 5 days', cellWidth: 22, labelEvery: 5 },
  strategic: { label: 'Every 10 days', cellWidth: 14, labelEvery: 10 },
}

const LABEL_WIDTH = 240
const ROW_HEIGHT = 44
const HEADER_HEIGHT = 72

export function GanttPage({ linkedProjectId }: { linkedProjectId?: string | null } = {}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
  })
  const [selectedProjectId, setSelectedProjectId] = useState<string>(linkedProjectId ?? '')
  const [timelineMode, setTimelineMode] = useState<TimelineMode>(linkedProjectId ? 'project' : 'coordination')
  const [zoom, setZoom] = useState<ZoomLevel>('comfortable')
  const [dragState, setDragState] = useState<DragState | null>(null)
  const [dragDays, setDragDays] = useState(0)
  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneStart, setMilestoneStart] = useState(defaultTimelineDay())
  const [milestoneEnd, setMilestoneEnd] = useState(defaultTimelineDay(1))
  const [milestoneLane, setMilestoneLane] = useState('Planning')
  const [taskTitle, setTaskTitle] = useState('')
  const [taskDueOn, setTaskDueOn] = useState(defaultTimelineDay())
  const [addModal, setAddModal] = useState<null | 'milestone' | 'task'>(null)
  const scrollRef = useRef<HTMLDivElement | null>(null)
  const [localOverrides, setLocalOverrides] = useState<Record<string, { startsOn: string; endsOn: string }>>(
    {},
  )
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editItemValue, setEditItemValue] = useState('')
  const [deleteConfirmItemId, setDeleteConfirmItemId] = useState<string | null>(null)
  const labelEditRef = useRef<HTMLInputElement>(null)
  const [search, setSearch] = useState('')
  const [filterProjectId, setFilterProjectId] = useState<string>('all')
  const [filterKind, setFilterKind] = useState<string>('all')

  useEffect(() => {
    if (linkedProjectId) {
      setSelectedProjectId(linkedProjectId)
      setTimelineMode('project')
      return
    }
    if (!selectedProjectId && projectsQuery.data?.[0]?.id) {
      setSelectedProjectId(projectsQuery.data[0].id)
    }
  }, [linkedProjectId, projectsQuery.data, selectedProjectId])

  const detailQuery = useQuery({
    queryKey: ['project-detail', selectedProjectId],
    queryFn: () => fetchProjectDetail(selectedProjectId!),
    enabled: timelineMode === 'project' && Boolean(selectedProjectId),
  })

  const coordinationQuery = useQuery({
    queryKey: ['coordination-objects', 'timeline'],
    queryFn: () => fetchCoordinationObjects({ onlyTimed: true }),
    enabled: timelineMode === 'coordination',
  })

  // Coordination objects linked to the selected project — shown alongside milestones in project mode
  const projectCoordinationQuery = useQuery({
    queryKey: ['coordination-objects', 'project', selectedProjectId],
    queryFn: () =>
      fetchCoordinationObjects({
        onlyTimed: true,
        linkedProjectId: selectedProjectId,
      }),
    enabled: timelineMode === 'project' && Boolean(selectedProjectId),
  })

  const allItems = useMemo<GanttItem[]>(() => {
    if (timelineMode === 'coordination') {
      const projectMap = new Map((projectsQuery.data ?? []).map((p) => [p.id, p.title]))
      return (coordinationQuery.data ?? [])
        .map((item) => {
          const startDay = coordinationDays(item).start
          const endDay = coordinationDays(item).end
          if (!startDay || !endDay) return null

          const metadata = item.metadata as Record<string, unknown> | undefined
          const lane = String((metadata?.lane as string | undefined) ?? item.displayKind).replace(
            /^\w/,
            (value) => value.toUpperCase(),
          )
          const dueOnly =
            !item.time.startsAt ||
            !item.time.endsAt ||
            item.displayKind === 'reminder' ||
            item.displayKind === 'task'
          const linkedProjectId = item.linkedProjectId ?? undefined

          return {
            id: item.id,
            identityId: item.sourceId ?? item.id,
            title: item.title,
            startsOn: startDay,
            endsOn: endDay,
            lane,
            isTask: dueOnly || startDay === endDay,
            source: 'coordination',
            calendarEventId: item.sourceTable === 'calendar_events' ? item.sourceId ?? undefined : undefined,
            scheduleMode: dueOnly ? 'due' : 'range',
            linkedProjectId,
            linkedProjectTitle: linkedProjectId ? (projectMap.get(linkedProjectId) ?? undefined) : undefined,
          } satisfies GanttItem
        })
        .filter(Boolean)
        .sort(
          (left, right) => left!.lane.localeCompare(right!.lane) || left!.id.localeCompare(right!.id),
        ) as GanttItem[]
    }

    const milestones = (detailQuery.data?.milestones ?? []).map((milestone) => ({
      id: milestone.id,
      title: milestone.title,
      startsOn: milestone.startsOn,
      endsOn: milestone.endsOn,
      lane: milestone.lane,
      isTask: false,
      source: 'milestone' as const,
      scheduleMode: 'range' as const,
    }))

    const tasks = (detailQuery.data?.tasks ?? [])
      .filter((task: { due_on: string | null }) => task.due_on)
      .map((task: { id: string; title: string; due_on: string; status: string }) => ({
        id: task.id,
        title: task.title,
        startsOn: task.due_on,
        endsOn: task.due_on,
        lane: `Task · ${task.status}`,
        isTask: true,
        source: 'task' as const,
        scheduleMode: 'due' as const,
      }))

    const coordItems = (projectCoordinationQuery.data ?? [])
      .filter(item => item.sourceTable !== 'tasks')
      .map((item) => {
        const startDay = coordinationDays(item).start
        const endDay = coordinationDays(item).end
        if (!startDay || !endDay) return null
        const metadata = item.metadata as Record<string, unknown> | undefined
        const lane = String((metadata?.lane as string | undefined) ?? item.displayKind).replace(/^\w/, (v) =>
          v.toUpperCase(),
        )
        const dueOnly =
          !item.time.startsAt ||
          !item.time.endsAt ||
          item.displayKind === 'reminder' ||
          item.displayKind === 'task'
        return {
          id: item.id,
          identityId: item.sourceId ?? item.id,
          title: item.title,
          startsOn: startDay,
          endsOn: endDay,
          lane,
          isTask: dueOnly || startDay === endDay,
          source: 'coordination' as const,
          calendarEventId: item.sourceTable === 'calendar_events' ? item.sourceId ?? undefined : undefined,
          scheduleMode: dueOnly ? 'due' : 'range',
        } satisfies GanttItem
      })
      .filter(Boolean) as GanttItem[]

    return [...milestones, ...tasks, ...coordItems].sort(
      (left, right) => left.lane.localeCompare(right.lane) || left.id.localeCompare(right.id),
    )
  }, [
    coordinationQuery.data,
    detailQuery.data,
    projectCoordinationQuery.data,
    projectsQuery.data,
    timelineMode,
  ])

  // Derived filter options (coordination mode only)
  const availableProjectsInView = useMemo(() => {
    if (timelineMode !== 'coordination') return []
    const seen = new Map<string, string>()
    for (const item of allItems) {
      if (item.linkedProjectId && item.linkedProjectTitle) {
        seen.set(item.linkedProjectId, item.linkedProjectTitle)
      }
    }
    return Array.from(seen.entries()).map(([id, title]) => ({ id, title }))
  }, [allItems, timelineMode])

  const availableKinds = useMemo(() => {
    if (timelineMode !== 'coordination') return []
    return [...new Set(allItems.map((item) => item.lane))].sort()
  }, [allItems, timelineMode])

  // Apply filters
  const items = useMemo(() => {
    if (timelineMode !== 'coordination') return allItems
    return allItems.filter((item) => {
      if (search) {
        const q = search.toLowerCase()
        if (
          !item.title.toLowerCase().includes(q) &&
          !(item.linkedProjectTitle ?? '').toLowerCase().includes(q)
        )
          return false
      }
      if (filterProjectId !== 'all' && item.linkedProjectId !== filterProjectId) return false
      if (filterKind !== 'all' && item.lane !== filterKind) return false
      return true
    })
  }, [allItems, filterKind, filterProjectId, search, timelineMode])

  // Clear optimistic overrides once items update from the server
  const prevItemsRef = useRef(allItems)
  useEffect(() => {
    if (allItems !== prevItemsRef.current) {
      prevItemsRef.current = allItems
      setLocalOverrides({})
    }
  }, [allItems])

  const timeline = useMemo(() => buildTimeline(items, zoom), [items, zoom])

  useEffect(() => {
    if (timeline.todayLeft === null || !scrollRef.current) return
    centerToday(scrollRef.current, timeline.todayLeft)
  }, [selectedProjectId, timeline.todayLeft, timelineMode])

  const invalidateTimeline = () => {
    void queryClient.invalidateQueries({
      queryKey: ['project-detail', selectedProjectId],
    })
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['coordination-objects'] })
    void queryClient.invalidateQueries({ queryKey: ['calendar-linked'] })
    void queryClient.invalidateQueries({ queryKey: ['calendar-events'] })
  }

  const shiftMutation = useMutation({
    mutationFn: ({ milestoneId, days }: { milestoneId: string; days: number }) =>
      shiftMilestone(milestoneId, days),
    onSuccess: invalidateTimeline,
  })

  const resizeMutation = useMutation({
    mutationFn: ({
      milestoneId,
      boundary,
      days,
    }: {
      milestoneId: string
      boundary: 'start' | 'end'
      days: number
    }) => resizeMilestoneBoundary(milestoneId, boundary, days),
    onSuccess: invalidateTimeline,
  })

  const moveTaskMutation = useMutation({
    mutationFn: ({ taskId, days }: { taskId: string; days: number }) => moveTaskDueDate(taskId, days),
    onSuccess: invalidateTimeline,
  })

  const moveCoordinationMutation = useMutation({
    mutationFn: ({ item, mode, days }: { item: GanttItem; mode: 'move' | 'start' | 'end'; days: number }) => {
      if (item.scheduleMode === 'due') {
        const dueOn = shiftIsoDay(item.startsOn, days)
        return updateCoordinationObjectSchedule({
          id: item.id,
          startsAt: `${dueOn}T00:00:00.000Z`,
          endsAt: `${dueOn}T23:59:59.000Z`,
          dueAt: `${dueOn}T17:00:00.000Z`,
        })
      }

      const startsOn = shiftIsoDay(item.startsOn, mode === 'move' || mode === 'start' ? days : 0)
      const endsOn = shiftIsoDay(item.endsOn, mode === 'move' || mode === 'end' ? days : 0)

      return updateCoordinationObjectSchedule({
        id: item.id,
        startsAt: `${startsOn}T00:00:00.000Z`,
        endsAt: `${endsOn}T23:59:59.000Z`,
      })
    },
    onSuccess: invalidateTimeline,
  })

  const createMilestoneMutation = useMutation({
    mutationFn: () =>
      createMilestone({
        projectId: selectedProjectId,
        title: milestoneTitle.trim(),
        startsOn: milestoneStart,
        endsOn: milestoneEnd,
        lane: milestoneLane.trim() || 'Planning',
      }),
    onSuccess: () => {
      setMilestoneTitle('')
      setMilestoneLane('Planning')
      setMilestoneStart(defaultTimelineDay())
      setMilestoneEnd(defaultTimelineDay(1))
      setAddModal(null)
      invalidateTimeline()
    },
  })

  const createTaskMutation = useMutation({
    mutationFn: () =>
      createTask({
        projectId: selectedProjectId,
        title: taskTitle.trim(),
        dueOn: taskDueOn,
      }),
    onSuccess: () => {
      setTaskTitle('')
      setTaskDueOn(defaultTimelineDay())
      setAddModal(null)
      invalidateTimeline()
    },
  })

  const updateItemMutation = useMutation({
    mutationFn: ({ item, title }: { item: GanttItem; title: string }) => {
      if (item.source === 'milestone') return updateMilestone(item.id, { title })
      if (item.source === 'coordination') return updateCoordinationObjectTitle(item.id, title)
      return updateTask(item.id, { title })
    },
    onSuccess: invalidateTimeline,
  })

  const deleteItemMutation = useMutation({
    mutationFn: (item: GanttItem) => {
      if (item.source === 'milestone') return deleteMilestone(item.id)
      if (item.source === 'coordination') return deleteCoordinationObject(item.id)
      return deleteTask(item.id)
    },
    onSuccess: () => {
      setDeleteConfirmItemId(null)
      invalidateTimeline()
    },
  })

  function beginLabelEdit(item: GanttItem) {
    if (item.calendarEventId) { void navigate({to:'/app/calendar',search:{eventId:item.calendarEventId,date:item.startsOn}}); return }
    setEditingItemId(item.id)
    setEditItemValue(item.title)
    setTimeout(() => labelEditRef.current?.select(), 0)
  }

  function commitLabelEdit(item: GanttItem) {
    if (!editItemValue.trim()) {
      cancelLabelEdit()
      return
    }
    if (editItemValue.trim() !== item.title) {
      updateItemMutation.mutate({ item, title: editItemValue.trim() })
    }
    cancelLabelEdit()
  }

  function cancelLabelEdit() {
    setEditingItemId(null)
    setEditItemValue('')
  }

  // Keep a ref to items so the pointerup closure always sees the current list
  const itemsRef = useRef(items)
  itemsRef.current = items

  // Attach window listeners synchronously inside pointerdown — no useEffect gap
  function startDrag(event: React.PointerEvent<HTMLButtonElement>, item: GanttItem, mode: DragMode) {
    if (item.calendarEventId) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)

    const startX = event.clientX
    const cellWidth = zoomConfig[zoom].cellWidth
    let liveDays = 0

    setDragState({ itemId: item.id, mode })
    setDragDays(0)

    function onMove(e: PointerEvent) {
      e.preventDefault()
      liveDays = Math.round((e.clientX - startX) / cellWidth)
      setDragDays(liveDays)
    }

    function onUp() {
      window.removeEventListener('pointermove', onMove)
      setDragState(null)
      setDragDays(0)

      if (liveDays !== 0) {
        const target = itemsRef.current.find((i) => i.id === item.id)
        if (target) {
          setLocalOverrides((prev) => ({
            ...prev,
            [item.id]: {
              startsOn: shiftIsoDay(target.startsOn, mode === 'end' ? 0 : liveDays),
              endsOn: shiftIsoDay(target.endsOn, mode === 'start' ? 0 : liveDays),
            },
          }))
          if (target.source === 'coordination') {
            moveCoordinationMutation.mutate({
              item: target,
              mode,
              days: liveDays,
            })
          } else if (target.source === 'task') {
            moveTaskMutation.mutate({ taskId: item.id, days: liveDays })
          } else if (mode === 'move') {
            shiftMutation.mutate({ milestoneId: item.id, days: liveDays })
          } else {
            resizeMutation.mutate({
              milestoneId: item.id,
              boundary: mode,
              days: liveDays,
            })
          }
        }
      }
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp, { once: true })
  }

  const totalTrackWidth = timeline.days.length * timeline.cellWidth

  return (
    <div className="space-y-4">
      {!linkedProjectId ? <ScheduleViews active="timeline" /> : null}
      <AppCard className="space-y-4">
        <SectionHeading
          level={linkedProjectId ? 2 : 1}
          title="Timeline"
          action={
            <div className="flex flex-wrap gap-2">
              <AppButton variant="ghost" onClick={() => jogTimeline(scrollRef.current, -1)}>
                Earlier
              </AppButton>
              <AppButton variant="ghost" onClick={() => centerToday(scrollRef.current, timeline.todayLeft)}>
                Today
              </AppButton>
              <AppButton variant="ghost" onClick={() => jogTimeline(scrollRef.current, 1)}>
                Later
              </AppButton>
            </div>
          }
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          {!linkedProjectId ? (
            <div
              role="group"
              aria-label="Timeline view"
              className="grid w-full grid-cols-2 gap-1 sm:flex sm:w-auto"
            >
              <AppButton
                className="min-h-11 min-w-0 !px-2"
                aria-pressed={timelineMode === 'coordination'}
                variant={timelineMode === 'coordination' ? 'primary' : 'ghost'}
                onClick={() => setTimelineMode('coordination')}
              >
                Tasks and events
              </AppButton>
              <AppButton
                className="min-h-11 min-w-0 !px-2"
                aria-pressed={timelineMode === 'project'}
                variant={timelineMode === 'project' ? 'primary' : 'ghost'}
                onClick={() => setTimelineMode('project')}
              >
                Project tasks
              </AppButton>
            </div>
          ) : (
            <div />
          )}
          <div className="flex flex-wrap gap-2 justify-end">
            {timelineMode === 'project' && Boolean(selectedProjectId) ? (
              <>
                <AppButton variant="secondary" onClick={() => setAddModal('milestone')}>
                  Add milestone
                </AppButton>
                <AppButton variant="ghost" onClick={() => setAddModal('task')}>
                  Add task
                </AppButton>
              </>
            ) : null}
            {timelineMode === 'project' && projectsQuery.data?.length && !linkedProjectId ? (
              <AppSelect
                value={selectedProjectId}
                onChange={(event) => setSelectedProjectId(event.target.value)}
                className="min-w-[220px]"
              >
                {projectsQuery.data.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.title}
                  </option>
                ))}
              </AppSelect>
            ) : null}
            <label className="flex items-center gap-2 text-sm">
              Scale
              <AppSelect
                aria-label="Timeline scale"
                value={zoom}
                onChange={(e) => setZoom(e.target.value as ZoomLevel)}
              >
                {(Object.keys(zoomConfig) as ZoomLevel[]).map((level) => (
                  <option key={level} value={level}>
                    {zoomConfig[level].label}
                  </option>
                ))}
              </AppSelect>
            </label>
          </div>
        </div>

        {timelineMode === 'coordination' ? (
          <div className="flex flex-wrap items-center gap-2">
            <AppInput
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search timeline"
              placeholder="Search items or projects…"
              className="min-w-[180px] flex-1"
            />
            {availableProjectsInView.length > 0 ? (
              <AppSelect
                aria-label="Filter by project"
                value={filterProjectId}
                onChange={(e) => setFilterProjectId(e.target.value)}
                className="min-w-[160px]"
              >
                <option value="all">All projects</option>
                {availableProjectsInView.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </AppSelect>
            ) : null}
            {availableKinds.length > 1 ? (
              <AppSelect
                aria-label="Filter by type"
                value={filterKind}
                onChange={(e) => setFilterKind(e.target.value)}
                className="min-w-[140px]"
              >
                <option value="all">All kinds</option>
                {availableKinds.map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </AppSelect>
            ) : null}
            {search || filterProjectId !== 'all' || filterKind !== 'all' ? (
              <AppButton
                variant="ghost"
                onClick={() => {
                  setSearch('')
                  setFilterProjectId('all')
                  setFilterKind('all')
                }}
              >
                Clear filters
              </AppButton>
            ) : null}
          </div>
        ) : null}

        {items.length === 0 && allItems.length > 0 ? (
          <AppPanel className="text-sm text-ink/60 flex items-center justify-between gap-3">
            <span>No items match your filters.</span>
            <AppButton
              variant="ghost"
              onClick={() => {
                setSearch('')
                setFilterProjectId('all')
                setFilterKind('all')
              }}
            >
              Clear filters
            </AppButton>
          </AppPanel>
        ) : null}
        {items.length ? (
          /* Single unified scroll container — labels are sticky left so no two-panel sync needed */
          <div
            ref={scrollRef}
            className="overflow-x-auto rounded-lg border border-ink/8"
            style={{
              cursor: dragState ? 'grabbing' : undefined,
              touchAction: dragState ? 'none' : undefined,
            }}
          >
            <div style={{ minWidth: `${LABEL_WIDTH + totalTrackWidth}px` }}>
              {/* Header row */}
              <div
                className="flex"
                style={{
                  height: HEADER_HEIGHT,
                  borderBottom: '2px solid rgb(var(--color-border))',
                }}
              >
                {/* Sticky label column header */}
                <div
                  className="sticky left-0 z-20 flex shrink-0 items-end bg-surface pb-2 pl-4 pr-3"
                  style={{
                    width: LABEL_WIDTH,
                    borderRight: '1px solid rgb(var(--color-border))',
                  }}
                >
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-ink/40">
                    {timelineMode === 'coordination' ? 'Tasks and events' : 'Tasks'}
                  </span>
                </div>

                {/* Timeline header — month + day rows */}
                <div className="relative flex-1 overflow-hidden">
                  {/* Month labels */}
                  <div
                    className="relative"
                    style={{
                      height: 28,
                      display: 'grid',
                      gridTemplateColumns: `repeat(${timeline.days.length}, ${timeline.cellWidth}px)`,
                    }}
                  >
                    {timeline.months.map((month) => (
                      <div
                        key={`${month.label}-${month.startIndex}`}
                        className="ui-timeline-month"
                        style={{
                          gridColumn: `${month.startIndex + 1} / span ${month.span}`,
                        }}
                      >
                        {month.label}
                      </div>
                    ))}
                  </div>

                  {/* Day labels + today marker */}
                  <div className="relative" style={{ height: 44 }}>
                    {timeline.todayLeft !== null ? (
                      <div
                        className="pointer-events-none absolute z-10"
                        style={{
                          top: 0,
                          bottom: 0,
                          left: timeline.todayLeft + timeline.cellWidth / 2,
                          width: 2,
                          backgroundColor: 'rgb(var(--color-interactive))',
                        }}
                      >
                        <div className="absolute -top-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-interactive bg-info-surface px-2 py-0.5 text-[9px] font-semibold text-interactive">
                          Today
                        </div>
                      </div>
                    ) : null}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: `repeat(${timeline.days.length}, ${timeline.cellWidth}px)`,
                        height: '100%',
                      }}
                    >
                      {timeline.days.map((day, index) => (
                        <div
                          key={day.iso}
                          className={`ui-timeline-day ${day.isToday ? 'ui-timeline-day--today' : 'ui-timeline-day--default'}`}
                        >
                          {shouldShowMinorLabel(index, timeline.labelEvery, day) ? (
                            <>
                              <div className="text-[11px] font-bold">{day.dayNumber}</div>
                              <div className="text-[10px] font-semibold">{day.weekday}</div>
                            </>
                          ) : (
                            <div className="text-[10px] font-semibold opacity-45">·</div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Data rows */}
              {items.map((item, index) => {
                const override = localOverrides[item.id]
                const effectiveItem = override ? { ...item, ...override } : item
                const geometry = getItemGeometry(
                  effectiveItem,
                  timeline,
                  dragState?.itemId === item.id ? dragDays : 0,
                  dragState?.mode,
                )
                const paint = scheduleColour({
                  projectId: item.linkedProjectId ?? (timelineMode === 'project' ? selectedProjectId : undefined),
                  itemId: item.identityId ?? item.id,
                })
                const isDragging = dragState?.itemId === item.id

                return (
                  <div
                    key={item.id}
                    className="group flex"
                    style={{
                      height: ROW_HEIGHT,
                      borderBottom: '1px solid rgb(var(--color-border))',
                      backgroundColor: index % 2 === 1 ? 'rgb(var(--color-cloud))' : 'rgb(var(--color-surface))',
                    }}
                  >
                    {/* Sticky label */}
                    <div
                      className="sticky left-0 z-10 flex shrink-0 items-center pl-4 pr-2"
                      style={{
                        width: LABEL_WIDTH,
                        borderRight: '1px solid rgb(var(--color-border))',
                        backgroundColor: index % 2 === 1 ? 'rgb(var(--color-cloud))' : 'rgb(var(--color-surface))',
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        {editingItemId === item.id ? (
                          <input
                            ref={labelEditRef}
                            value={editItemValue}
                            onChange={(e) => setEditItemValue(e.target.value)}
                            onBlur={() => commitLabelEdit(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') commitLabelEdit(item)
                              if (e.key === 'Escape') cancelLabelEdit()
                            }}
                            className="w-full bg-transparent text-sm font-extrabold text-ink outline-none border-b border-ink/40 focus:border-ink"
                          />
                        ) : (
                          <p
                            className="truncate text-sm font-extrabold text-ink cursor-text group/label flex items-center gap-1"
                            onDoubleClick={() => beginLabelEdit(item)}
                            title="Double-click to edit"
                          >
                            <span className="truncate">{item.title}</span>
                            <Pencil className="h-2.5 w-2.5 shrink-0 text-ink/30 opacity-0 group-hover/label:opacity-100 transition-opacity" />
                          </p>
                        )}
                        <p className="truncate text-[10px] font-bold uppercase tracking-[0.16em] text-ink/40">
                          {item.linkedProjectTitle ? (
                            <span className="text-teal/70">{item.linkedProjectTitle} · </span>
                          ) : null}
                          {item.lane}
                        </p>
                      </div>
                      <div className="ml-1 shrink-0">
                        {item.calendarEventId ? <Link to="/app/calendar" search={{eventId:item.calendarEventId,date:item.startsOn}} className="text-xs underline">Calendar</Link> : deleteConfirmItemId === item.id ? (
                          <span className="flex items-center gap-1">
                            <button
                              type="button"
                              className="text-[10px] font-bold text-berry hover:underline"
                              onClick={() => deleteItemMutation.mutate(item)}
                              disabled={deleteItemMutation.isPending}
                            >
                              Yes
                            </button>
                            <button
                              type="button"
                              className="text-[10px] text-ink/50 hover:underline"
                              onClick={() => setDeleteConfirmItemId(null)}
                            >
                              No
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="opacity-0 group-hover:opacity-100 hover:opacity-100 transition-opacity p-0.5 text-ink/30 hover:text-berry"
                            onClick={() => setDeleteConfirmItemId(item.id)}
                            aria-label={`Delete ${item.title}`}
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Track area */}
                    <div className="relative flex-1" style={{ width: totalTrackWidth }}>
                      {/* Today vertical line */}
                      {timeline.todayLeft !== null ? (
                        <div
                          className="pointer-events-none absolute inset-y-0 z-10"
                          style={{
                            left: timeline.todayLeft + timeline.cellWidth / 2,
                            width: 1,
                            backgroundColor: 'rgb(var(--color-interactive) / 0.25)',
                          }}
                        />
                      ) : null}

                      {/* Clip / bar */}
                      {geometry.visible ? (
                        <div
                          className="absolute flex items-stretch overflow-hidden"
                          style={{
                            top: 6,
                            bottom: 6,
                            left: `${geometry.left}px`,
                            width: `${geometry.width}px`,
                            backgroundColor: paint.background,
                            color: paint.foreground,
                            borderRadius: 3,
                            outline: isDragging ? '2px solid rgba(0,0,0,0.35)' : undefined,
                            boxShadow: '0 1px 3px rgba(0,0,0,0.15)',
                          }}
                        >
                          {!item.isTask && !item.calendarEventId ? (
                            <Handle
                              side="start"
                              label={`Resize start for ${item.title}`}
                              onPointerDown={(event) => startDrag(event, item, 'start')}
                            />
                          ) : null}

                          <button
                            type="button"
                            className="flex min-w-0 flex-1 cursor-grab items-center px-2 active:cursor-grabbing"
                            onPointerDown={(event) => startDrag(event, item, 'move')}
                            onClick={() => { if (item.calendarEventId) void navigate({to:"/app/calendar",search:{eventId:item.calendarEventId,date:item.startsOn}}) }}
                            aria-label={`${item.calendarEventId ? "Open" : "Move"} ${item.title}`}
                          >
                            <span className="truncate text-[11px] font-bold">{item.title}</span>
                          </button>

                          {!item.isTask && !item.calendarEventId ? (
                            <Handle
                              side="end"
                              label={`Resize end for ${item.title}`}
                              onPointerDown={(event) => startDrag(event, item, 'end')}
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : (
          <AppPanel className="text-sm text-ink/60">
            {timelineMode === 'coordination'
              ? 'No dated plans yet. Add a plan or use a template from Plans.'
              : 'Create or import a project first and the planning timeline will appear here.'}
          </AppPanel>
        )}
      </AppCard>

      {addModal ? (
        <div className="fixed inset-0 z-40 flex items-start justify-center bg-ink/35 px-4 py-10 backdrop-blur-sm">
          <AppCard className="w-full max-w-md space-y-4">
            <SectionHeading
              eyebrow="Add inside project"
              title={addModal === 'milestone' ? 'New timeline block' : 'New dated task'}
              action={
                <button type="button" className="ui-soft-icon-button" onClick={() => setAddModal(null)}>
                  <X className="h-4 w-4" />
                </button>
              }
            />
            {addModal === 'milestone' ? (
              <div className="grid gap-3">
                <AppInput
                  value={milestoneTitle}
                  onChange={(event) => setMilestoneTitle(event.target.value)}
                  placeholder="Packing sprint, venue hold..."
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <AppInput
                    type="date"
                    value={milestoneStart}
                    onChange={(event) => setMilestoneStart(event.target.value)}
                  />
                  <AppInput
                    type="date"
                    value={milestoneEnd}
                    onChange={(event) => setMilestoneEnd(event.target.value)}
                  />
                </div>
                <AppInput
                  value={milestoneLane}
                  onChange={(event) => setMilestoneLane(event.target.value)}
                  placeholder="Lane"
                />
                <div className="flex justify-end gap-2">
                  <AppButton variant="ghost" onClick={() => setAddModal(null)}>
                    Cancel
                  </AppButton>
                  <AppButton
                    disabled={
                      !selectedProjectId ||
                      !milestoneTitle.trim() ||
                      !milestoneStart ||
                      !milestoneEnd ||
                      new Date(milestoneStart).getTime() > new Date(milestoneEnd).getTime() ||
                      createMilestoneMutation.isPending
                    }
                    onClick={() => createMilestoneMutation.mutate()}
                  >
                    {createMilestoneMutation.isPending ? 'Adding...' : 'Add milestone'}
                  </AppButton>
                </div>
              </div>
            ) : (
              <div className="grid gap-3">
                <AppInput
                  value={taskTitle}
                  onChange={(event) => setTaskTitle(event.target.value)}
                  placeholder="Send invites, confirm transport..."
                />
                <AppInput
                  type="date"
                  value={taskDueOn}
                  onChange={(event) => setTaskDueOn(event.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <AppButton variant="ghost" onClick={() => setAddModal(null)}>
                    Cancel
                  </AppButton>
                  <AppButton
                    disabled={
                      !selectedProjectId || !taskTitle.trim() || !taskDueOn || createTaskMutation.isPending
                    }
                    onClick={() => createTaskMutation.mutate()}
                  >
                    {createTaskMutation.isPending ? 'Adding...' : 'Add task'}
                  </AppButton>
                </div>
              </div>
            )}
          </AppCard>
        </div>
      ) : null}
    </div>
  )
}

function Handle({
  side,
  label,
  onPointerDown,
}: {
  side: 'start' | 'end'
  label: string
  onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => void
}) {
  return (
    <button
      type="button"
      className={`h-full w-2.5 shrink-0 cursor-ew-resize bg-black/10 hover:bg-black/20 ${side === 'start' ? 'rounded-l-[3px]' : 'rounded-r-[3px]'}`}
      onPointerDown={onPointerDown}
      aria-label={label}
    />
  )
}

export function buildTimeline(items: GanttItem[], zoom: ZoomLevel) {
  const config = zoomConfig[zoom]
  const today = startOfDay(new Date())
  const earliest = items.length
    ? startOfDay(
        new Date(
          Math.min(today.getTime(), ...items.map((item) => new Date(`${item.startsOn}T00:00:00`).getTime())),
        ),
      )
    : today
  const latest = items.length
    ? startOfDay(
        new Date(
          Math.max(today.getTime(), ...items.map((item) => new Date(`${item.endsOn}T00:00:00`).getTime())),
        ),
      )
    : today

  const timelineStart = addDays(earliest, -2)
  const timelineEnd = addDays(latest, 4)
  const totalDays = Math.max(1, differenceInDays(timelineEnd, timelineStart) + 1)

  const days = Array.from({ length: totalDays }, (_, index) => {
    const date = addDays(timelineStart, index)
    const iso = toIsoDate(date)
    return {
      iso,
      dayNumber: String(date.getDate()),
      weekday: date.toLocaleDateString('en-AU', { weekday: 'short' }),
      isToday: iso === toIsoDate(today),
      dayOfMonth: date.getDate(),
      monthKey: date.toLocaleDateString('en-AU', {
        month: 'short',
        year: 'numeric',
      }),
    }
  })

  const months = days.reduce<Array<{ label: string; startIndex: number; span: number }>>(
    (accumulator, day, index) => {
      const current = accumulator[accumulator.length - 1]
      if (current && current.label === day.monthKey) {
        current.span += 1
        return accumulator
      }
      accumulator.push({ label: day.monthKey, startIndex: index, span: 1 })
      return accumulator
    },
    [],
  )

  const todayIndex = days.findIndex((day) => day.isToday)

  return {
    days,
    months,
    cellWidth: config.cellWidth,
    labelEvery: config.labelEvery,
    timelineStart,
    todayLeft: todayIndex >= 0 ? todayIndex * config.cellWidth : null,
  }
}

function getItemGeometry(
  item: GanttItem,
  timeline: ReturnType<typeof buildTimeline>,
  dragDays: number,
  dragMode?: 'move' | 'start' | 'end',
) {
  let start = differenceInDays(new Date(`${item.startsOn}T00:00:00`), timeline.timelineStart)
  let end = differenceInDays(new Date(`${item.endsOn}T00:00:00`), timeline.timelineStart)

  if (dragMode === 'move') {
    start += dragDays
    end += dragDays
  } else if (dragMode === 'start') {
    start += dragDays
  } else if (dragMode === 'end') {
    end += dragDays
  }

  if (end < 0 || start > timeline.days.length - 1) {
    return { visible: false, left: 0, width: 0 }
  }

  const clippedStart = Math.max(0, start)
  const clippedEnd = Math.min(timeline.days.length - 1, Math.max(start, end))
  const width = Math.max((clippedEnd - clippedStart + 1) * timeline.cellWidth - 8, item.isTask ? 20 : 28)

  return {
    visible: true,
    left: clippedStart * timeline.cellWidth,
    width,
  }
}

function shouldShowMinorLabel(index: number, every: number, day: { isToday: boolean; dayOfMonth: number }) {
  return day.isToday || day.dayOfMonth === 1 || index % every === 0
}

function jogTimeline(element: HTMLDivElement | null, direction: -1 | 1) {
  if (!element) return
  element.scrollBy({
    left: direction * Math.max(240, Math.round(element.clientWidth * 0.55)),
    behavior: 'smooth',
  })
}

function centerToday(element: HTMLDivElement | null, todayLeft: number | null) {
  if (!element || todayLeft === null) return
  // Account for the sticky label column so "today" centres in the visible track area
  const trackVisibleWidth = element.clientWidth - LABEL_WIDTH
  element.scrollTo({
    left: Math.max(0, todayLeft - trackVisibleWidth / 2),
    behavior: 'smooth',
  })
}

function startOfDay(input: Date) {
  const date = new Date(input)
  date.setHours(0, 0, 0, 0)
  return date
}

function addDays(input: Date, days: number) {
  const date = new Date(input)
  date.setDate(date.getDate() + days)
  return date
}

function differenceInDays(left: Date, right: Date) {
  return Math.round((startOfDay(left).getTime() - startOfDay(right).getTime()) / 86400000)
}

function toIsoDate(input: Date) {
  return `${input.getFullYear()}-${String(input.getMonth() + 1).padStart(2, '0')}-${String(input.getDate()).padStart(2, '0')}`
}

function shiftIsoDay(day: string, days: number) {
  const date = new Date(`${day}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

function defaultTimelineDay(offset = 0) {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return toIsoDate(date)
}

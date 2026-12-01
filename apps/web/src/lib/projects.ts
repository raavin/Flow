import {
  optimisticWrite,
  editRows,
  removeRows,
  insertRow,
  mapRecords,
  isObject,
  cachedRow,
} from './optimistic'
import { assertBudgetAmount } from './budget'
import type { CalendarEvent, Milestone, Project } from '@superapp/types'
import { supabase } from './supabase'
import { createActivity, createNotification } from './coordination'
import { syncProjectCoordinationObject, syncTaskCoordinationObject } from './coordination-objects'

type ProjectRow = {
  id: string
  owner_id?: string
  title: string
  category: string
  status: Project['status']
  project_kind: NonNullable<Project['projectKind']>
  target_date: string | null
}

type MilestoneRow = {
  id: string
  project_id: string
  title: string
  starts_on: string
  ends_on: string
  lane: string
  progress: number
}

type EventRow = {
  id: string
  project_id: string | null
  title: string
  starts_at: string
  ends_at: string
  notes: string | null
}

type ProjectNoteRow = {
  id: string
  project_id: string
  title: string
  body: string
  created_at: string
  updated_at: string
}

async function fetchProjectBudgetLimits(projectId?: string) {
  if (!supabase) return []
  let query = supabase.from('project_budget_limits').select('project_id,budget_cents')
  if (projectId) query = query.eq('project_id', projectId)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function fetchProjects() {
  if (!supabase) return []

  const [
    { data, error },
    {
      data: { session },
    },
    budgetLimits,
  ] = await Promise.all([
    supabase
      .from('projects')
      .select('id, owner_id, title, category, status, project_kind, target_date')
      .order('created_at', { ascending: false }),
    supabase.auth.getSession(),
    fetchProjectBudgetLimits(),
  ])
  if (error) throw error
  const limits = new Map(budgetLimits.map((row) => [row.project_id, row.budget_cents]))
  return (data as ProjectRow[]).map((project) => ({
    id: project.id,
    isOwner: project.owner_id === session?.user.id,
    title: project.title,
    category: project.category,
    status: project.status,
    projectKind: project.project_kind,
    targetDate: project.target_date,
    budgetCents: limits.get(project.id) ?? null,
  }))
}

export async function createProject(input: {
  ownerId: string
  title: string
  category: string
  targetDate: string
  budgetCents?: number | null
  projectKind?: NonNullable<Project['projectKind']>
}) {
  const id = crypto.randomUUID()

  return optimisticWrite(
    'new-project:' + id,
    [
      insertRow(['projects'], {
        id,
        ...input,
        category: input.category.trim() || 'General',
        targetDate: input.targetDate || null,
        status: 'active',
        projectKind: input.projectKind ?? 'general',
        budgetCents: input.budgetCents ?? null,
        isOwner: true,
        _pending: true,
      }),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const normalizedCategory = input.category.trim() || 'General'
      const normalizedTargetDate = input.targetDate || null

      const { data: project, error } = await supabase
        .from('projects')
        .insert({
          id,
          owner_id: input.ownerId,
          title: input.title,
          category: normalizedCategory,
          project_kind: input.projectKind ?? 'general',
          target_date: normalizedTargetDate,
        })
        .select('id, owner_id, title, category, status, project_kind, target_date')
        .single<ProjectRow>()

      if (error) throw error
      if (input.budgetCents !== undefined)
        await updateProject(project.id, { budgetCents: input.budgetCents })

      // A blank project stays lightweight; templates create intentional dated steps.

      await createNotification({
        profileId: input.ownerId,
        title: 'Project created',
        body: `${project.title} is ready for planning.`,
        kind: 'projects',
        linkUrl: `/app/projects/${project.id}`,
      })

      await syncProjectCoordinationObject({
        ownerId: input.ownerId,
        projectId: project.id,
        title: project.title,
        category: project.category,
        targetDate: project.target_date,
        status: project.status,
      })

      return {
        id: project.id,
        title: project.title,
        category: project.category,
        status: project.status,
        projectKind: project.project_kind,
        targetDate: project.target_date,
        budgetCents: input.budgetCents ?? null,
      } satisfies Project
    },
  )
}

export async function createProjectFromTemplate(input: {
  ownerId: string
  title: string
  category: string
  startDate: string
  templatePayload: {
    milestones?: Array<{
      title: string
      offsetDays: number
      durationDays: number
      lane: string
    }>
    tasks?: Array<{ title: string; offsetDays: number }>
  }
}) {
  if (!supabase) throw new Error('Supabase is not configured.')

  const milestoneRows = (input.templatePayload.milestones ?? []).map((milestone) => ({
    title: milestone.title,
    starts_on: shiftDate(input.startDate, milestone.offsetDays),
    ends_on: shiftDate(
      input.startDate,
      milestone.offsetDays + Math.max(0, milestone.durationDays - 1),
    ),
    lane: milestone.lane,
    progress: 0,
  }))

  const targetDate =
    milestoneRows.length > 0 ? milestoneRows[milestoneRows.length - 1].ends_on : input.startDate

  const { data: project, error } = await supabase
    .from('projects')
    .insert({
      owner_id: input.ownerId,
      title: input.title,
      category: input.category,
      project_kind: 'general',
      target_date: targetDate,
    })
    .select('id, owner_id, title, category, status, project_kind, target_date')
    .single<ProjectRow>()

  if (error) throw error

  if (milestoneRows.length) {
    const { error: milestonesError } = await supabase.from('milestones').insert(
      milestoneRows.map((milestone) => ({
        ...milestone,
        project_id: project.id,
      })),
    )
    if (milestonesError) throw milestonesError
  }

  const taskRows = (input.templatePayload.tasks ?? []).map((task) => ({
    project_id: project.id,
    title: task.title,
    due_on: shiftDate(input.startDate, task.offsetDays),
  }))

  if (taskRows.length) {
    const { error: tasksError } = await supabase.from('tasks').insert(taskRows)
    if (tasksError) throw tasksError
  }

  await createNotification({
    profileId: input.ownerId,
    title: 'Template imported',
    body: `${input.title} is ready in your project board.`,
    kind: 'projects',
    linkUrl: `/app/projects/${project.id}`,
  })

  await syncProjectCoordinationObject({
    ownerId: input.ownerId,
    projectId: project.id,
    title: project.title,
    category: project.category,
    targetDate: project.target_date,
    status: project.status,
  })

  return {
    id: project.id,
    title: project.title,
    category: project.category,
    status: project.status,
    projectKind: project.project_kind,
    targetDate: project.target_date,
    budgetCents: null,
  } satisfies Project
}

export async function fetchProjectHeader(projectId: string) {
  if (!supabase) return null
  const { data: project, error } = await supabase
    .from('projects')
    .select('id, owner_id, title, category, status, project_kind, target_date')
    .eq('id', projectId)
    .single<ProjectRow>()
  if (error) throw error
  return {
    ownerId: project.owner_id,
    project: {
      id: project.id,
      title: project.title,
      category: project.category,
      status: project.status,
      projectKind: project.project_kind,
      targetDate: project.target_date,
      budgetCents: null,
    } satisfies Project,
  }
}

export async function fetchProjectDetail(projectId: string) {
  if (!supabase) return null

  const [
    { data: project, error: projectError },
    { data: milestones, error: milestonesError },
    { data: events, error: eventsError },
    { data: links, error: linksError },
    { data: tasks, error: tasksError },
  ] = await Promise.all([
    supabase
      .from('projects')
      .select('id, owner_id, title, category, status, project_kind, target_date')
      .eq('id', projectId)
      .single<ProjectRow>(),
    supabase
      .from('milestones')
      .select('id, project_id, title, starts_on, ends_on, lane, progress')
      .eq('project_id', projectId)
      .order('starts_on', { ascending: true }),
    supabase
      .from('calendar_events')
      .select('id, project_id, title, starts_at, ends_at, notes')
      .eq('project_id', projectId)
      .order('starts_at', { ascending: true }),
    supabase
      .from('project_listing_links')
      .select('id, listing_id, marketplace_listings(title, kind, price_label)')
      .eq('project_id', projectId),
    supabase
      .from('tasks')
      .select('id, title, status, due_on, assignee_name')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true }),
  ])

  if (projectError) throw projectError
  if (milestonesError) throw milestonesError
  if (eventsError) throw eventsError
  if (linksError) throw linksError
  if (tasksError) throw tasksError

  const limits = await fetchProjectBudgetLimits(projectId)
  return {
    ownerId: project.owner_id,
    project: {
      id: project.id,
      title: project.title,
      category: project.category,
      status: project.status,
      projectKind: project.project_kind,
      targetDate: project.target_date,
      budgetCents: limits[0]?.budget_cents ?? null,
    } satisfies Project,
    milestones: (milestones as MilestoneRow[]).map(mapMilestone),
    events: (events as EventRow[]).map(mapEvent),
    attachments: links ?? [],
    tasks: tasks ?? [],
  }
}

export async function updateProject(
  projectId: string,
  input: {
    title?: string
    category?: string
    targetDate?: string | null
    status?: Project['status']
    budgetCents?: number | null
  },
) {
  return optimisticWrite(
    'project:' + projectId,
    [editRows(['projects', 'project-header', 'project-detail'], projectId, { ...input, _pending: true })],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const updates: Record<string, unknown> = {}
      if (input.title !== undefined) updates.title = input.title.trim() || 'Untitled'
      if (input.category !== undefined) updates.category = input.category.trim() || 'General'
      if ('targetDate' in input) updates.target_date = input.targetDate || null
      if (input.status !== undefined) updates.status = input.status
      if (input.budgetCents !== undefined) {
        if (input.budgetCents !== null) assertBudgetAmount(input.budgetCents)
        const { error } = await supabase
          .from('project_budget_limits')
          .upsert(
            { project_id: projectId, budget_cents: input.budgetCents },
            { onConflict: 'project_id' },
          )
        if (error) throw error
      }
      if (!Object.keys(updates).length) return
      const { error } = await supabase.from('projects').update(updates).eq('id', projectId)
      if (error) throw error
    },
  )
}

export async function deleteProject(projectId: string) {
  return optimisticWrite(
    'project:' + projectId,
    [removeRows(['projects'], projectId)],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('projects').delete().eq('id', projectId)
      if (error) throw error
    },
  )
}

export async function setProjectKind(
  projectId: string,
  projectKind: NonNullable<Project['projectKind']>,
) {
  return optimisticWrite(
    'project:' + projectId,
    [editRows(['projects', 'project-detail'], projectId, { projectKind })],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase
        .from('projects')
        .update({ project_kind: projectKind })
        .eq('id', projectId)
      if (error) throw error
    },
  )
}

export async function shiftMilestone(milestoneId: string, days: number) {
  const row = cachedRow(['project-detail'], milestoneId)

  return optimisticWrite(
    'milestone:' + milestoneId,
    row && typeof row.startsOn === 'string' && typeof row.endsOn === 'string'
      ? [
          editRows(['project-detail'], milestoneId, {
            startsOn: shiftDate(row.startsOn, days),
            endsOn: shiftDate(row.endsOn, days),
          }),
        ]
      : [],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('milestones')
        .select('id, project_id, title, starts_on, ends_on, lane, progress')
        .eq('id', milestoneId)
        .single<MilestoneRow>()

      if (error) throw error

      const startsOn = shiftDate(data.starts_on, days)
      const endsOn = shiftDate(data.ends_on, days)

      const { error: updateError } = await supabase
        .from('milestones')
        .update({ starts_on: startsOn, ends_on: endsOn })
        .eq('id', milestoneId)

      if (updateError) throw updateError

      const shiftOwnerId = await currentUserId()
      if (shiftOwnerId) {
        await createActivity({
          ownerId: shiftOwnerId,
          projectId: data.project_id,
          activityType: 'milestone_shifted',
          title: 'Milestone moved',
          detail: `${data.title} shifted by ${days} day${Math.abs(days) === 1 ? '' : 's'}.`,
        })
      }
    },
  )
}

export async function resizeMilestoneBoundary(
  milestoneId: string,
  boundary: 'start' | 'end',
  days: number,
) {
  const row = cachedRow(['project-detail'], milestoneId)

  return optimisticWrite(
    'milestone:' + milestoneId,
    row && typeof row.startsOn === 'string' && typeof row.endsOn === 'string'
      ? [
          editRows(['project-detail'], milestoneId, {
            startsOn: boundary === 'start' ? shiftDate(row.startsOn, days) : row.startsOn,
            endsOn: boundary === 'end' ? shiftDate(row.endsOn, days) : row.endsOn,
          }),
        ]
      : [],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('milestones')
        .select('id, project_id, title, starts_on, ends_on')
        .eq('id', milestoneId)
        .single<Pick<MilestoneRow, 'id' | 'project_id' | 'title' | 'starts_on' | 'ends_on'>>()

      if (error) throw error

      const nextStartsOn = boundary === 'start' ? shiftDate(data.starts_on, days) : data.starts_on
      const nextEndsOn = boundary === 'end' ? shiftDate(data.ends_on, days) : data.ends_on

      if (new Date(nextStartsOn).getTime() > new Date(nextEndsOn).getTime()) {
        throw new Error('A milestone needs at least one day in its range.')
      }

      const { error: updateError } = await supabase
        .from('milestones')
        .update({ starts_on: nextStartsOn, ends_on: nextEndsOn })
        .eq('id', milestoneId)

      if (updateError) throw updateError

      const resizeOwnerId = await currentUserId()
      if (resizeOwnerId) {
        await createActivity({
          ownerId: resizeOwnerId,
          projectId: data.project_id,
          activityType: 'milestone_resized',
          title: 'Milestone resized',
          detail:
            boundary === 'start'
              ? `${data.title} now starts on ${nextStartsOn}.`
              : `${data.title} now ends on ${nextEndsOn}.`,
        })
      }
    },
  )
}

export async function createCalendarEvent(input: {
  ownerId: string
  title: string
  startsAt: string
  endsAt: string
  projectId?: string | null
  notes?: string
}) {
  const calendar = await import('./calendar')
  return calendar.createCalendarEvent(input)
}

export async function fetchCalendarEvents() {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('calendar_events')
    .select('id, project_id, title, starts_at, ends_at, notes')
    .order('starts_at', { ascending: true })

  if (error) throw error
  return (data as EventRow[]).map(mapEvent)
}

export async function updateCalendarEvent(input: {
  eventId: string
  ownerId: string
  title: string
  startsAt: string
  endsAt: string
  projectId?: string | null
  notes?: string
}) {
  const calendar = await import('./calendar')
  const master = await calendar.fetchCalendarEvent(input.eventId)
  await calendar.writeCalendarEvent({
    id: master.id,
    version: master.version,
    action: 'save',
    scope: 'all',
    event: {
      ...master,
      title: input.title,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      projectId: input.projectId ?? master.projectId,
      notes: input.notes ?? master.notes,
    },
  })
}

export async function deleteCalendarEvent(eventId: string) {
  const calendar = await import('./calendar')
  const master = await calendar.fetchCalendarEvent(eventId)
  await calendar.writeCalendarEvent({
    id: eventId,
    version: master.version,
    action: 'delete',
    scope: 'all',
  })
}

export async function attachListingToProject(projectId: string, listingId: string) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase
    .from('project_listing_links')
    .insert({ project_id: projectId, listing_id: listingId })
  if (error) throw error
  const userId = await currentUserId()
  if (userId) {
    await createActivity({
      ownerId: userId,
      projectId,
      activityType: 'listing_attached',
      title: 'Marketplace item attached',
      detail: `Listing ${listingId} is now linked to this project.`,
    })
  }
}

export async function createTask(input: {
  projectId: string
  title: string
  dueOn?: string | null
  assigneeName?: string | null
}) {
  const optimisticId = crypto.randomUUID()
  const pendingRow = {
    id: optimisticId,
    project_id: input.projectId,
    title: input.title,
    status: 'todo',
    due_on: input.dueOn ?? null,
    assignee_name: input.assigneeName ?? null,
    _pending: true,
  }
  return optimisticWrite(
    'new-createTask:' + optimisticId,
    [
      {
        keys: ['project-detail'],
        apply: (data, key) => {
          if (!key.includes(input.projectId) || !isObject(data) || !Array.isArray(data.tasks))
            return data
          return {
            ...data,
            tasks: data.tasks.some((row) => isObject(row) && row.id === optimisticId)
              ? data.tasks
              : [...data.tasks, pendingRow],
          }
        },
      },
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const dueOn = input.dueOn ?? (await suggestTaskDueDate(input.projectId))
      const userId = await currentUserId()
      if (!userId) throw new Error('You need to be signed in.')
      const { data: task, error } = await supabase
        .from('tasks')
        .insert({
          id: optimisticId,
          project_id: input.projectId,
          title: input.title,
          due_on: dueOn,
          assignee_name: input.assigneeName ?? null,
        })
        .select('id, project_id, title, status, due_on, assignee_name')
        .single()
      if (error) throw error
      if (userId) {
        await createActivity({
          ownerId: userId,
          projectId: input.projectId,
          activityType: 'task_created',
          title: 'Task added',
          detail: input.title,
        })
      }

      await syncTaskCoordinationObject({
        ownerId: userId,
        taskId: task.id,
        projectId: task.project_id,
        title: task.title,
        dueOn: task.due_on,
        status: task.status,
        assigneeName: task.assignee_name,
      })
    },
  )
}

export async function createMilestone(input: {
  projectId: string
  title: string
  startsOn: string
  endsOn: string
  lane?: string
}) {
  const optimisticId = crypto.randomUUID()
  const pendingRow = {
    id: optimisticId,
    projectId: input.projectId,
    title: input.title,
    startsOn: input.startsOn,
    endsOn: input.endsOn,
    lane: input.lane ?? 'Planning',
    progress: 0,
    _pending: true,
  }
  return optimisticWrite(
    'new-createMilestone:' + optimisticId,
    [
      {
        keys: ['project-detail'],
        apply: (data, key) => {
          if (!key.includes(input.projectId) || !isObject(data) || !Array.isArray(data.milestones))
            return data
          return {
            ...data,
            milestones: data.milestones.some((row) => isObject(row) && row.id === optimisticId)
              ? data.milestones
              : [...data.milestones, pendingRow],
          }
        },
      },
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const userId = await currentUserId()
      if (!userId) throw new Error('You need to be signed in.')

      const { data, error } = await supabase
        .from('milestones')
        .insert({
          id: optimisticId,
          project_id: input.projectId,
          title: input.title,
          starts_on: input.startsOn,
          ends_on: input.endsOn,
          lane: input.lane ?? 'Planning',
          progress: 0,
        })
        .select('id, project_id, title, starts_on, ends_on, lane, progress')
        .single<MilestoneRow>()
      if (error) throw error

      await createActivity({
        ownerId: userId,
        projectId: input.projectId,
        activityType: 'milestone_created',
        title: 'Milestone added',
        detail: input.title,
      })

      return mapMilestone(data)
    },
  )
}

export async function updateTaskStatus(taskId: string, status: 'todo' | 'doing' | 'done') {
  return optimisticWrite(
    'task:' + taskId,
    [
      editRows(['project-detail'], taskId, { status, _pending: true }),
      {
        keys: ['coordination-objects', 'coordination-object'],
        apply: (data) =>
          mapRecords(data, (row) =>
            row.sourceTable === 'tasks' && row.sourceId === taskId
              ? {
                  ...row,
                  state:
                    status === 'done' ? 'completed' : status === 'doing' ? 'active' : 'pending',
                  _pending: true,
                }
              : row,
          ),
      },
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('tasks')
        .select('project_id, title')
        .eq('id', taskId)
        .single()
      if (error) throw error
      const { error: updateError } = await supabase
        .from('tasks')
        .update({ status })
        .eq('id', taskId)
      if (updateError) throw updateError
      const userId = await currentUserId()
      if (userId) {
        await createActivity({
          ownerId: userId,
          projectId: data.project_id,
          activityType: 'task_status',
          title: 'Task updated',
          detail: `${data.title} moved to ${status}.`,
        })
      }
    },
  )
}

export async function fetchProjectNotes(projectId: string) {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('project_notes')
    .select('id, project_id, title, body, created_at, updated_at')
    .eq('project_id', projectId)
    .order('updated_at', { ascending: false })
  if (error) throw error
  return (data as ProjectNoteRow[]) ?? []
}

export async function createProjectNote(input: {
  ownerId: string
  projectId: string
  title: string
  body: string
}) {
  const id = crypto.randomUUID()

  return optimisticWrite(
    'note:' + id,
    [
      insertRow(
        ['project-notes'],
        {
          id,
          project_id: input.projectId,
          title: input.title.trim() || 'Note',
          body: input.body,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          _pending: true,
        },
        (key) => key.includes(input.projectId),
      ),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('project_notes')
        .insert({
          id,
          owner_id: input.ownerId,
          project_id: input.projectId,
          title: input.title.trim() || 'Note',
          body: input.body,
        })
        .select('id, project_id, title, body, created_at, updated_at')
        .single<ProjectNoteRow>()
      if (error) throw error
      await createActivity({
        ownerId: input.ownerId,
        projectId: input.projectId,
        activityType: 'note_created',
        title: 'Note added',
        detail: input.title.trim() || 'Note',
      })
      return data
    },
  )
}

export async function updateProjectNote(input: { noteId: string; title: string; body: string }) {
  return optimisticWrite(
    'note:' + input.noteId,
    [
      editRows(['project-notes'], input.noteId, {
        title: input.title.trim() || 'Note',
        body: input.body,
      }),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('project_notes')
        .update({
          title: input.title.trim() || 'Note',
          body: input.body,
        })
        .eq('id', input.noteId)
        .select('id, project_id, title, body, created_at, updated_at')
        .single<ProjectNoteRow>()
      if (error) throw error
      return data
    },
  )
}

export async function deleteProjectNote(noteId: string) {
  return optimisticWrite('note:' + noteId, [removeRows(['project-notes'], noteId)], async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { error } = await supabase.from('project_notes').delete().eq('id', noteId)
    if (error) throw error
  })
}

export async function updateMilestone(
  milestoneId: string,
  input: { title?: string; lane?: string },
) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const payload: Record<string, unknown> = {}
  if (input.title !== undefined) payload.title = input.title.trim() || 'Milestone'
  if (input.lane !== undefined) payload.lane = input.lane.trim() || 'Planning'

  return optimisticWrite(
    'milestone:' + milestoneId,
    [editRows(['project-detail'], milestoneId, payload)],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('milestones').update(payload).eq('id', milestoneId)
      if (error) throw error
    },
  )
}

export async function deleteMilestone(milestoneId: string) {
  return optimisticWrite(
    'milestone:' + milestoneId,
    [removeRows(['project-detail'], milestoneId)],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('milestones').delete().eq('id', milestoneId)
      if (error) throw error
    },
  )
}

export async function updateTask(
  taskId: string,
  input: {
    title?: string
    dueOn?: string | null
    assigneeName?: string | null
    status?: 'todo' | 'doing' | 'done'
  },
) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const payload: Record<string, unknown> = {}
  if (input.title !== undefined) payload.title = input.title.trim() || 'Task'
  if ('dueOn' in input) payload.due_on = input.dueOn || null
  if ('assigneeName' in input) payload.assignee_name = input.assigneeName || null
  if (input.status !== undefined) payload.status = input.status

  return optimisticWrite(
    'task:' + taskId,
    [editRows(['project-detail'], taskId, payload)],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.from('tasks').update(payload).eq('id', taskId)
      if (error) throw error
    },
  )
}

export async function deleteTask(taskId: string) {
  return optimisticWrite('task:' + taskId, [removeRows(['project-detail'], taskId)], async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { error } = await supabase.from('tasks').delete().eq('id', taskId)
    if (error) throw error
  })
}

export async function moveTaskDueDate(taskId: string, days: number) {
  const row = cachedRow(['project-detail'], taskId)

  return optimisticWrite(
    'task:' + taskId,
    row && typeof row.due_on === 'string'
      ? [editRows(['project-detail'], taskId, { due_on: shiftDate(row.due_on, days) })]
      : [],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { data, error } = await supabase
        .from('tasks')
        .select('project_id, title, due_on')
        .eq('id', taskId)
        .single()
      if (error) throw error
      if (!data.due_on) throw new Error('This task does not have a scheduled date yet.')

      const dueOn = shiftDate(data.due_on, days)
      const { error: updateError } = await supabase
        .from('tasks')
        .update({ due_on: dueOn })
        .eq('id', taskId)
      if (updateError) throw updateError

      const userId = await currentUserId()
      if (userId) {
        await createActivity({
          ownerId: userId,
          projectId: data.project_id,
          activityType: 'task_rescheduled',
          title: 'Task rescheduled',
          detail: `${data.title} moved to ${dueOn}.`,
        })
      }
    },
  )
}

async function currentUserId() {
  if (!supabase) return null
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

async function suggestTaskDueDate(projectId: string) {
  if (!supabase) return null

  const [
    { data: milestones, error: milestonesError },
    { data: project, error: projectError },
    { data: tasks, error: tasksError },
  ] = await Promise.all([
    supabase
      .from('milestones')
      .select('ends_on')
      .eq('project_id', projectId)
      .order('ends_on', { ascending: true }),
    supabase.from('projects').select('target_date').eq('id', projectId).maybeSingle(),
    supabase
      .from('tasks')
      .select('due_on')
      .eq('project_id', projectId)
      .not('due_on', 'is', null)
      .order('due_on', { ascending: false })
      .limit(1),
  ])

  if (milestonesError) throw milestonesError
  if (projectError) throw projectError
  if (tasksError) throw tasksError

  const lastTaskDueOn = tasks?.[0]?.due_on as string | undefined
  if (lastTaskDueOn) {
    return shiftDate(lastTaskDueOn, 1)
  }

  const lastMilestoneEnd = milestones?.at(-1)?.ends_on as string | undefined
  if (lastMilestoneEnd) {
    return lastMilestoneEnd
  }

  const targetDate = project?.target_date as string | null | undefined
  if (targetDate) {
    return targetDate
  }

  return new Date().toISOString().slice(0, 10)
}

function mapMilestone(item: MilestoneRow): Milestone {
  return {
    id: item.id,
    projectId: item.project_id,
    title: item.title,
    startsOn: item.starts_on,
    endsOn: item.ends_on,
    lane: item.lane,
    progress: item.progress,
  }
}

function mapEvent(item: EventRow): CalendarEvent {
  return {
    id: item.id,
    projectId: item.project_id,
    title: item.title,
    startsAt: item.starts_at,
    endsAt: item.ends_at,
    notes: item.notes,
  }
}

function shiftDate(input: string, days: number) {
  // Use UTC throughout — local-time construction + toISOString() loses a day in UTC+ timezones
  const date = new Date(`${input}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

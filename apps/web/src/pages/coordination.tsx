import { ProfileAvatar } from '@/components/profile-avatar'
import { isPendingRecord } from '@/lib/optimistic'
import { WorkStatus } from '@/components/work-status'
import { AppDialog } from '@/components/app-dialog'
import { coordinationDetailRoute } from '@/route-definitions'
import { calendarDay, coordinationDays } from '@/lib/coordination-dates'
import { QueryFeedback, MutationFeedback } from '@/components/request-feedback'
import { TaskList } from '@/components/task-list'
import { SourceLinks } from '@/components/source-action'
import { groupCoordinationObjects } from '@/lib/task-groups'
import { TemplatePreview } from '@/components/template-preview'
import { templateSchedule } from '@/lib/template-planning'
import { useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  CoordinationDisplayKind,
  CoordinationMessage,
  CoordinationObject,
  CoordinationObjectIntent,
  CoordinationObjectKind,
  CoordinationObjectState,
  CoordinationTemplate,
  CoordinationTemplateBlock,
} from '@superapp/types'
import { Pencil, Trash2 } from 'lucide-react'
import {
  AppButton,
  AppCard,
  AppInput,
  AppPanel,
  AppPill,
  AppSelect,
  AppTextarea,
  FieldLabel,
  SectionHeading,
} from '@superapp/ui'

import { useAppStore } from '@/hooks/useAppStore'
import {
  addCoordinationParticipant,
  createCoordinationMessage,
  createCoordinationTemplate,
  createManualCoordinationObject,
  deleteCoordinationObject,
  deleteCoordinationTemplate,
  fetchCoordinationMessages,
  fetchCoordinationObjectById,
  fetchCoordinationObjects,
  fetchCoordinationTemplates,
  instantiateCoordinationTemplate,
  seedStarterCoordinationTemplates,
  updateCoordinationObjectState,
  updateCoordinationObjectTitle,
  updateCoordinationObjectProjectLink,
  updateCoordinationTemplate,
} from '@/lib/coordination-objects'
import { createProject, fetchProjects } from '@/lib/projects'
import { fetchPeopleDirectory, fetchPostSummary } from '@/lib/social'

const displayOptions: Array<{
  value: CoordinationDisplayKind | 'request'
  label: string
}> = [
  { value: 'task', label: 'Task' },
  { value: 'event', label: 'Event' },
  { value: 'reminder', label: 'Reminder' },
  { value: 'request', label: 'Request' },
  { value: 'booking', label: 'Booking' },
  { value: 'purchase', label: 'Purchase' },
  { value: 'plan', label: 'Plan' },
  { value: 'workflow', label: 'Workflow' },
  { value: 'project', label: 'Project' },
]

const intentOptions: Array<{ value: CoordinationObjectIntent; label: string }> = [
  { value: 'coordinate', label: 'Coordinate' },
  { value: 'remind', label: 'Remind' },
  { value: 'ask', label: 'Ask' },
  { value: 'book', label: 'Book' },
  { value: 'buy', label: 'Buy' },
  { value: 'attend', label: 'Attend' },
  { value: 'celebrate', label: 'Celebrate' },
  { value: 'health', label: 'Health' },
  { value: 'work', label: 'Work' },
  { value: 'support', label: 'Support' },
]

function CoordinationWorkspace({ editorOnly = false }: { editorOnly?: boolean }) {
  const pageTitle = editorOnly ? 'New template' : 'Plans'
  const [showNewPlan, setShowNewPlan] = useState(false)
  const { session } = useAppStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [kind, setKind] = useState<CoordinationObjectKind>('reminder')
  const [displayKind, setDisplayKind] = useState<CoordinationDisplayKind>('reminder')
  const [intent, setIntent] = useState<CoordinationObjectIntent>('coordinate')
  const [date, setDate] = useState(todayDate())
  const [endDate, setEndDate] = useState('')
  const [participants, setParticipants] = useState('')
  const [linkedProjectId, setLinkedProjectId] = useState('')
  const [templateAnchorDate, setTemplateAnchorDate] = useState(todayDate())
  const [templateTitle, setTemplateTitle] = useState('')
  const [templateSummary, setTemplateSummary] = useState('')
  const [templateDisplayKind, setTemplateDisplayKind] = useState<CoordinationDisplayKind>('plan')
  const [advancedTemplate, setAdvancedTemplate] = useState(false)
  const [templateJson, setTemplateJson] = useState('')
  const [templateSteps, setTemplateSteps] = useState([{ title: '', offsetDays: 0 }])
  const [templateError, setTemplateError] = useState<string | null>(null)

  const coordinationQuery = useQuery({
    queryKey: ['coordination-objects'],
    queryFn: () => fetchCoordinationObjects(),
    enabled: Boolean(session?.user.id) && !editorOnly,
  })
  const templatesQuery = useQuery({
    queryKey: ['coordination-templates'],
    queryFn: fetchCoordinationTemplates,
    enabled: Boolean(session?.user.id) && !editorOnly,
  })
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
    enabled: !editorOnly && showNewPlan,
  })

  const createMutation = useMutation({
    mutationFn: () =>
      createManualCoordinationObject({
        ownerId: session!.user.id,
        title,
        summary: summary || null,
        kind,
        displayKind,
        intent,
        state: displayKind === 'reminder' ? 'pending' : 'scheduled',
        startsAt: toStartIso(date),
        endsAt: toEndIso(endDate || date),
        dueAt:
          displayKind === 'task' || displayKind === 'reminder' ? toDueIso(endDate || date) : null,
        isAllDay: true,
        flexibility: displayKind === 'reminder' ? 'floating' : 'shiftable',
        linkedProjectId: linkedProjectId || null,
        participantNames: participants
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        metadata: {
          lane: displayKind,
          captureSource: 'coordination-page',
        },
      }),
    onSuccess: () => {
      setTitle('')
      setSummary('')
      setParticipants('')
      setLinkedProjectId('')
      setEndDate('')
      setShowNewPlan(false)
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      })
    },
  })

  const stateMutation = useMutation({
    mutationFn: ({ id, state }: { id: string; state: CoordinationObjectState }) =>
      updateCoordinationObjectState(id, state),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      })
    },
  })

  const saveTemplateMutation = useMutation({
    mutationFn: async () => {
      setTemplateError(null)
      let blocks: CoordinationTemplateBlock[] = []

      try {
        blocks = advancedTemplate
          ? JSON.parse(templateJson)
          : templateSteps.map((step) => ({
              title: step.title.trim(),
              kind: 'plan',
              displayKind: 'task',
              intent: 'coordinate',
              offsetDays: step.offsetDays,
              durationDays: 1,
              lane: 'Preparation',
            }))
        if (
          !Array.isArray(blocks) ||
          !blocks.every(
            (block) =>
              typeof block?.title === 'string' &&
              typeof block?.kind === 'string' &&
              typeof block?.displayKind === 'string' &&
              typeof block?.intent === 'string',
          )
        )
          throw new Error('Each step needs title, kind, displayKind and intent.')
        templateSchedule(blocks, templateAnchorDate)
      } catch (error) {
        setTemplateError(error instanceof Error ? error.message : 'Check the steps and dates.')
        throw error
      }

      return createCoordinationTemplate({
        ownerId: session!.user.id,
        title: templateTitle,
        summary: templateSummary || null,
        displayKind: templateDisplayKind,
        blocks,
      })
    },
    onSuccess: () => {
      setTemplateTitle('')
      setTemplateSummary('')
      setTemplateSteps([{ title: '', offsetDays: 0 }])
      setTemplateJson('')
      setAdvancedTemplate(false)
      setTemplateError(null)
      void navigate({ to: '/app/ai' })
      void queryClient.invalidateQueries({
        queryKey: ['coordination-templates'],
      })
    },
  })

  const starterTemplatesMutation = useMutation({
    mutationFn: () => seedStarterCoordinationTemplates(session!.user.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['coordination-templates'],
      })
    },
  })

  const applyTemplateMutation = useMutation({
    mutationFn: (templateId: string) => {
      const template = (templatesQuery.data ?? []).find((item) => item.id === templateId)
      if (!template) throw new Error('Template not found.')

      return instantiateCoordinationTemplate({
        ownerId: session!.user.id,
        template,
        anchorDate: templateAnchorDate,
      })
    },
    onSuccess: (parentId) => {
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      })
      void navigate({
        to: '/app/coordination/$coordinationId',
        params: { coordinationId: parentId },
      })
    },
  })

  const updateTitleMutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      updateCoordinationObjectTitle(id, title),
    onSuccess: () =>
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      }),
  })

  const deleteObjectMutation = useMutation({
    mutationFn: (id: string) => deleteCoordinationObject(id),
    onSuccess: () =>
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      }),
  })

  const updateTemplateTitleMutation = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      updateCoordinationTemplate(id, title),
    onSuccess: () =>
      void queryClient.invalidateQueries({
        queryKey: ['coordination-templates'],
      }),
  })

  const deleteTemplateMutation = useMutation({
    mutationFn: (id: string) => deleteCoordinationTemplate(id),
    onSuccess: () =>
      void queryClient.invalidateQueries({
        queryKey: ['coordination-templates'],
      }),
  })

  const buckets = useMemo(
    () => groupCoordinationObjects(coordinationQuery.data ?? []),
    [coordinationQuery.data],
  )

  return (
    <div className="space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading
          level={1}
          title={pageTitle}
          action={
            <Link to="/app/ai" className="text-sm underline">
              All templates
            </Link>
          }
        />
        {!editorOnly ? (
          <>
            <div className="flex flex-wrap gap-2">
              <AppButton onClick={() => setShowNewPlan(true)}>New plan</AppButton>
              <Link to="/app/template-editor" className="ui-button ui-button--ghost">
                Create template
              </Link>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <AppPanel tone="butter">
                <p className="text-xs font-bold uppercase text-ink/50">Active now</p>
                <p className="text-2xl font-extrabold text-ink">{buckets.now.length}</p>
              </AppPanel>
              <AppPanel tone="peach">
                <p className="text-xs font-bold uppercase text-ink/50">Upcoming</p>
                <p className="text-2xl font-extrabold text-ink">{buckets.next.length}</p>
              </AppPanel>
              <AppPanel tone="teal">
                <p className="text-xs font-bold uppercase text-ink/50">Templates</p>
                <p className="text-2xl font-extrabold text-ink">
                  {templatesQuery.data?.length ?? 0}
                </p>
              </AppPanel>
            </div>
          </>
        ) : (
          <p className="text-sm text-ink/70">
            Add reusable steps around a date, such as preparing for a birthday or moving home.
          </p>
        )}
      </AppCard>
      <MutationFeedback mutation={stateMutation} />
      <MutationFeedback mutation={updateTitleMutation} />
      <MutationFeedback mutation={deleteObjectMutation} />
      {!editorOnly && <QueryFeedback query={coordinationQuery} />}

      {applyTemplateMutation.error ||
      saveTemplateMutation.error ||
      starterTemplatesMutation.error ? (
        <p role="alert" className="ui-panel text-danger">
          {
            (
              applyTemplateMutation.error ||
              saveTemplateMutation.error ||
              starterTemplatesMutation.error
            )?.message
          }
        </p>
      ) : null}
      <div
        className={
          editorOnly
            ? 'mx-auto max-w-3xl'
            : 'grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]'
        }
      >
        {!editorOnly && (
          <div className="space-y-4">
            {showNewPlan && (
              <AppDialog onClose={() => setShowNewPlan(false)} title="New plan">
                <form
                  className="space-y-4"
                  onSubmit={(event) => {
                    event.preventDefault()
                    if (!createMutation.isPending && title.trim()) createMutation.mutate()
                  }}
                >
                  <MutationFeedback mutation={createMutation} />
                  <div className="grid gap-3 md:grid-cols-2">
                    <FieldLabel>
                      Title
                      <AppInput
                        required
                        autoFocus
                        value={title}
                        onChange={(event) => setTitle(event.target.value)}
                        placeholder="Doctor appointment, coffee catch-up, request leave..."
                        className="mt-2"
                      />
                    </FieldLabel>
                    <FieldLabel>
                      Intent
                      <AppSelect
                        value={intent}
                        onChange={(event) =>
                          setIntent(event.target.value as CoordinationObjectIntent)
                        }
                        className="mt-2"
                      >
                        {intentOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </AppSelect>
                    </FieldLabel>
                    <FieldLabel>
                      Type
                      <AppSelect
                        value={kind === 'request' ? 'request' : displayKind}
                        onChange={(event) => {
                          const value = event.target.value as CoordinationDisplayKind | 'request'
                          setDisplayKind(value === 'request' ? 'task' : value)
                          setKind(value === 'task' ? 'reminder' : (value as CoordinationObjectKind))
                        }}
                        className="mt-2"
                      >
                        {displayOptions.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </AppSelect>
                    </FieldLabel>
                    <FieldLabel>
                      Starts
                      <AppInput
                        type="date"
                        required
                        value={date}
                        onChange={(event) => setDate(event.target.value)}
                        className="mt-2"
                      />
                    </FieldLabel>
                    <FieldLabel>
                      Ends or due
                      <AppInput
                        type="date"
                        min={date}
                        value={endDate}
                        onChange={(event) => setEndDate(event.target.value)}
                        className="mt-2"
                      />
                    </FieldLabel>
                  </div>
                  <FieldLabel>
                    Notes
                    <AppTextarea
                      value={summary}
                      onChange={(event) => setSummary(event.target.value)}
                      className="mt-2 min-h-24"
                      placeholder="Add notes"
                    />
                  </FieldLabel>
                  <div className="grid gap-3 md:grid-cols-2">
                    <FieldLabel>
                      Participants
                      <AppInput
                        value={participants}
                        onChange={(event) => setParticipants(event.target.value)}
                        className="mt-2"
                        placeholder="Jimmy, work manager, Dr Smith"
                      />
                    </FieldLabel>
                    <FieldLabel>
                      Linked project
                      <AppSelect
                        value={linkedProjectId}
                        onChange={(event) => setLinkedProjectId(event.target.value)}
                        className="mt-2"
                      >
                        <option value="">None</option>
                        {(projectsQuery.data ?? []).map((project) => (
                          <option key={project.id} value={project.id}>
                            {project.title}
                          </option>
                        ))}
                      </AppSelect>
                    </FieldLabel>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <AppButton
                      disabled={!session || createMutation.isPending || !title.trim()}
                      type="submit"
                    >
                      Create plan
                    </AppButton>
                    <Link to="/app/gantt" className="ui-button ui-button--ghost">
                      View timeline
                    </Link>
                  </div>
                </form>
              </AppDialog>
            )}

            <BoardSection
              title="Current"
              eyebrow=""
              description="Active plans and reminders."
              items={buckets.now}
              onStateChange={(id, state) => stateMutation.mutate({ id, state })}
              onTitleChange={(id, title) => updateTitleMutation.mutate({ id, title })}
              onDelete={(id) => deleteObjectMutation.mutate(id)}
            />
            <BoardSection
              title="Upcoming"
              eyebrow="Upcoming"
              description="Scheduled for later."
              items={buckets.next}
              onStateChange={(id, state) => stateMutation.mutate({ id, state })}
              onTitleChange={(id, title) => updateTitleMutation.mutate({ id, title })}
              onDelete={(id) => deleteObjectMutation.mutate(id)}
            />
            <BoardSection
              title="Drafts & unscheduled"
              eyebrow=""
              description="Plans without a fixed date."
              items={buckets.backlog}
              onStateChange={(id, state) => stateMutation.mutate({ id, state })}
              onTitleChange={(id, title) => updateTitleMutation.mutate({ id, title })}
              onDelete={(id) => deleteObjectMutation.mutate(id)}
            />
            <BoardSection
              title="Completed"
              eyebrow="Completed"
              description="Completed plans."
              items={buckets.done}
              onStateChange={(id, state) => stateMutation.mutate({ id, state })}
              onTitleChange={(id, title) => updateTitleMutation.mutate({ id, title })}
              onDelete={(id) => deleteObjectMutation.mutate(id)}
            />
          </div>
        )}

        <div className="space-y-4">
          {!editorOnly && (
            <AppCard className="space-y-4">
              <SectionHeading
                title="Templates"
                action={
                  <AppButton
                    variant="ghost"
                    disabled={!session || starterTemplatesMutation.isPending}
                    onClick={() => starterTemplatesMutation.mutate()}
                  >
                    Add starter templates
                  </AppButton>
                }
              />
              <p className="text-sm text-ink/70">
                Choose a template and a date to schedule its steps.
              </p>
              <FieldLabel>
                Event date
                <AppInput
                  type="date"
                  value={templateAnchorDate}
                  onChange={(event) => setTemplateAnchorDate(event.target.value)}
                  className="mt-2"
                />
              </FieldLabel>
              <div className="space-y-3">
                {(templatesQuery.data ?? []).map((template) => (
                  <TemplatePanel
                    key={template.id}
                    template={template}
                    anchorDate={templateAnchorDate}
                    isApplying={applyTemplateMutation.isPending}
                    onApply={() => applyTemplateMutation.mutate(template.id)}
                    onRename={(title) =>
                      updateTemplateTitleMutation.mutate({
                        id: template.id,
                        title,
                      })
                    }
                    onDelete={() => deleteTemplateMutation.mutate(template.id)}
                    isDeleting={deleteTemplateMutation.isPending}
                  />
                ))}
                {!templatesQuery.data?.length ? (
                  <AppPanel className="space-y-3">
                    <p className="text-sm text-ink/70">
                      No templates yet. Add a starter or make your own.
                    </p>
                    <AppButton
                      variant="secondary"
                      disabled={!session || starterTemplatesMutation.isPending}
                      onClick={() => starterTemplatesMutation.mutate()}
                    >
                      Add starter templates
                    </AppButton>
                  </AppPanel>
                ) : null}
              </div>
            </AppCard>
          )}

          {editorOnly && (
            <AppCard className="space-y-4">
              <FieldLabel>
                Template title
                <AppInput
                  value={templateTitle}
                  onChange={(event) => setTemplateTitle(event.target.value)}
                  className="mt-2"
                  placeholder="Annual birthday prep, concert night, medical admin..."
                />
              </FieldLabel>
              <FieldLabel>
                Summary
                <AppTextarea
                  value={templateSummary}
                  onChange={(event) => setTemplateSummary(event.target.value)}
                  className="mt-2 min-h-20"
                  placeholder="What is this template for?"
                />
              </FieldLabel>
              <FieldLabel>
                Template type
                <AppSelect
                  value={templateDisplayKind}
                  onChange={(event) =>
                    setTemplateDisplayKind(event.target.value as CoordinationDisplayKind)
                  }
                  className="mt-2"
                >
                  {displayOptions
                    .filter((option) => ['plan', 'workflow', 'project'].includes(option.value))
                    .map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                </AppSelect>
              </FieldLabel>
              <p className="text-sm text-ink/70">
                Add the steps around your main date. Use negative days for preparation, 0 for the
                day itself, and positive days for follow-up.
              </p>
              {!advancedTemplate ? (
                templateSteps.map((step, index) => (
                  <div key={index} className="grid grid-cols-[1fr_90px_auto] items-end gap-2">
                    <FieldLabel>
                      Step {index + 1}
                      <AppInput
                        value={step.title}
                        placeholder="Buy a present"
                        onChange={(e) =>
                          setTemplateSteps((steps) =>
                            steps.map((item, i) =>
                              i === index ? { ...item, title: e.target.value } : item,
                            ),
                          )
                        }
                      />
                    </FieldLabel>
                    <FieldLabel>
                      Days +/-
                      <AppInput
                        type="number"
                        step="1"
                        min="-3650"
                        max="3650"
                        value={Number.isNaN(step.offsetDays) ? '' : step.offsetDays}
                        onChange={(e) =>
                          setTemplateSteps((steps) =>
                            steps.map((item, i) =>
                              i === index
                                ? {
                                    ...item,
                                    offsetDays:
                                      e.target.value === '' ? NaN : Number(e.target.value),
                                  }
                                : item,
                            ),
                          )
                        }
                      />
                    </FieldLabel>
                    <AppButton
                      variant="ghost"
                      disabled={templateSteps.length === 1}
                      aria-label={`Remove step ${index + 1}`}
                      onClick={() =>
                        setTemplateSteps((steps) => steps.filter((_, i) => i !== index))
                      }
                    >
                      ×
                    </AppButton>
                  </div>
                ))
              ) : (
                <FieldLabel>
                  Advanced steps JSON
                  <AppTextarea
                    className="min-h-40 font-mono text-xs"
                    value={templateJson}
                    onChange={(e) => setTemplateJson(e.target.value)}
                  />
                </FieldLabel>
              )}
              {!advancedTemplate ? (
                <AppButton
                  variant="secondary"
                  onClick={() =>
                    setTemplateSteps((steps) => [...steps, { title: '', offsetDays: 0 }])
                  }
                >
                  Add step
                </AppButton>
              ) : null}
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={advancedTemplate}
                  onChange={(e) => {
                    if (e.target.checked && !templateJson)
                      setTemplateJson(
                        JSON.stringify(
                          templateSteps.map((step) => ({
                            ...step,
                            kind: 'plan',
                            displayKind: 'task',
                            intent: 'coordinate',
                            durationDays: 1,
                            lane: 'Preparation',
                          })),
                          null,
                          2,
                        ),
                      )
                    setAdvancedTemplate(e.target.checked)
                  }}
                />
                Advanced template editor
              </label>
              {templateError ? <AppPanel tone="peach">{templateError}</AppPanel> : null}
              <AppButton
                disabled={
                  !session ||
                  saveTemplateMutation.isPending ||
                  !templateTitle.trim() ||
                  (advancedTemplate
                    ? !templateJson.trim()
                    : templateSteps.some((step) => !step.title.trim()))
                }
                onClick={() => saveTemplateMutation.mutate()}
              >
                {saveTemplateMutation.isPending ? 'Saving…' : 'Save template'}
              </AppButton>
              <Link to="/app/ai" className="ui-button ui-button--ghost">
                Cancel
              </Link>
            </AppCard>
          )}
        </div>
      </div>
    </div>
  )
}

function BoardSection({
  title,
  eyebrow,
  description,
  items,
  onStateChange,
  onTitleChange,
  onDelete,
}: {
  title: string
  eyebrow: string
  description: string
  items: CoordinationObject[]
  onStateChange: (id: string, state: CoordinationObjectState) => void
  onTitleChange: (id: string, title: string) => void
  onDelete: (id: string) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null)
  const editRef = useRef<HTMLInputElement>(null)

  function beginEdit(id: string, currentTitle: string) {
    setEditingId(id)
    setEditValue(currentTitle)
    setTimeout(() => editRef.current?.select(), 0)
  }

  function commitEdit(id: string) {
    if (editValue.trim()) onTitleChange(id, editValue.trim())
    setEditingId(null)
    setEditValue('')
  }

  function cancelEdit() {
    setEditingId(null)
    setEditValue('')
  }

  return (
    <AppCard className="space-y-4">
      <SectionHeading eyebrow={eyebrow} title={title} />
      <p className="text-sm text-ink/65">{description}</p>
      <div className="space-y-3">
        {items.map((item) => (
          <AppPanel key={item.id} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap gap-2">
                  <AppPill tone="butter">{item.displayKind}</AppPill>
                  <AppPill tone="teal">{item.intent}</AppPill>
                  <WorkStatus state={item.state} pending={isPendingRecord(item)} />
                </div>
                {editingId === item.id ? (
                  <input
                    ref={editRef}
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => commitEdit(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitEdit(item.id)
                      if (e.key === 'Escape') cancelEdit()
                    }}
                    className="mt-3 w-full bg-transparent text-lg font-extrabold text-ink outline-none border-b-2 border-ink/40 focus:border-ink"
                  />
                ) : (
                  <p
                    className="mt-3 text-lg font-extrabold text-ink cursor-text group/title flex items-center gap-1.5"
                    onDoubleClick={() => beginEdit(item.id, item.title)}
                    title="Double-click to rename"
                  >
                    <span className="truncate">{item.title}</span>
                    <Pencil className="h-3 w-3 shrink-0 text-ink/30 opacity-0 group-hover/title:opacity-100 transition-opacity" />
                  </p>
                )}
                {item.summary ? <p className="mt-1 text-sm text-ink/70">{item.summary}</p> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Link
                  to="/app/coordination/$coordinationId"
                  params={{ coordinationId: item.id }}
                  className="ui-button ui-button--ghost"
                >
                  Open plan
                </Link>
                {item.sourceTable === 'calendar_events' && item.sourceId ? (
                  <Link
                    to="/app/calendar"
                    search={{ eventId: item.sourceId }}
                    className="ui-button ui-button--secondary"
                  >
                    Open event
                  </Link>
                ) : (
                  <>
                    {item.state !== 'active' ? (
                      <AppButton variant="ghost" onClick={() => onStateChange(item.id, 'active')}>
                        Start
                      </AppButton>
                    ) : null}
                    {item.state !== 'completed' ? (
                      <AppButton
                        variant="secondary"
                        onClick={() => onStateChange(item.id, 'completed')}
                      >
                        Complete
                      </AppButton>
                    ) : null}
                    {item.state === 'completed' ? (
                      <AppButton variant="ghost" onClick={() => onStateChange(item.id, 'archived')}>
                        Archive
                      </AppButton>
                    ) : null}
                    {deleteConfirmId === item.id ? (
                      <>
                        <span className="flex items-center text-xs font-bold text-berry">
                          Delete?
                        </span>
                        <AppButton
                          variant="secondary"
                          onClick={() => {
                            onDelete(item.id)
                            setDeleteConfirmId(null)
                          }}
                        >
                          Yes
                        </AppButton>
                        <AppButton variant="ghost" onClick={() => setDeleteConfirmId(null)}>
                          No
                        </AppButton>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(item.id)}
                        className="p-1.5 text-ink/30 hover:text-berry transition-colors"
                        aria-label="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs text-ink/60">
              <span>{formatTimeWindow(item)}</span>
              {getParticipantNames(item).length ? (
                <span>Participants: {getParticipantNames(item).join(', ')}</span>
              ) : null}
              {item.linkedProjectId ? (
                <Link
                  to="/app/projects/$projectId"
                  params={{ projectId: item.linkedProjectId }}
                  className="font-bold text-teal hover:underline"
                >
                  Linked project
                </Link>
              ) : null}
            </div>
          </AppPanel>
        ))}
        {!items.length ? (
          <AppPanel className="text-sm text-ink/60">No plans in this section.</AppPanel>
        ) : null}
      </div>
    </AppCard>
  )
}

function TemplatePanel({
  template,
  anchorDate,
  isApplying,
  onApply,
  onRename,
  onDelete,
  isDeleting,
}: {
  template: CoordinationTemplate
  anchorDate: string
  isApplying: boolean
  onApply: () => void
  onRename: (title: string) => void
  onDelete: () => void
  isDeleting: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [editValue, setEditValue] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function beginEdit() {
    setEditing(true)
    setEditValue(template.title)
    setTimeout(() => inputRef.current?.select(), 0)
  }

  function commitEdit() {
    if (editValue.trim()) onRename(editValue.trim())
    setEditing(false)
  }

  return (
    <AppPanel className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {editing ? (
            <input
              ref={inputRef}
              value={editValue}
              onChange={(e) => setEditValue(e.target.value)}
              onBlur={commitEdit}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitEdit()
                if (e.key === 'Escape') setEditing(false)
              }}
              className="w-full bg-transparent font-extrabold text-ink outline-none border-b-2 border-ink/40 focus:border-ink"
            />
          ) : (
            <p
              className="font-extrabold text-ink cursor-text group/tmpl flex items-center gap-1.5"
              onDoubleClick={beginEdit}
              title="Double-click to rename"
            >
              <span>{template.title}</span>
              <Pencil className="h-2.5 w-2.5 shrink-0 text-ink/30 opacity-0 group-hover/tmpl:opacity-100 transition-opacity" />
            </p>
          )}
          <p className="mt-1 text-sm text-ink/65">{template.summary || 'No summary yet.'}</p>
        </div>
        <AppPill tone="teal">{template.blocks.length} blocks</AppPill>
      </div>
      <details>
        <summary className="cursor-pointer text-sm font-semibold">
          Preview all {template.blocks.length} steps and dates
        </summary>
        <div className="mt-3">
          <TemplatePreview blocks={template.blocks} anchorDate={anchorDate} />
        </div>
      </details>
      <div className="flex flex-wrap items-center gap-2">
        <AppButton variant="secondary" disabled={isApplying || !anchorDate} onClick={onApply}>
          Add plan to calendar & timeline
        </AppButton>
        {deleteConfirm ? (
          <>
            <span className="text-xs font-bold text-berry">Delete template?</span>
            <AppButton
              variant="secondary"
              disabled={isDeleting}
              onClick={() => {
                onDelete()
                setDeleteConfirm(false)
              }}
            >
              Yes, delete
            </AppButton>
            <AppButton variant="ghost" onClick={() => setDeleteConfirm(false)}>
              Cancel
            </AppButton>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            className="p-1.5 text-ink/30 hover:text-berry transition-colors"
            aria-label="Delete template"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </AppPanel>
  )
}

export function CoordinationDetailPage() {
  const { coordinationId } = coordinationDetailRoute.useParams()
  const { session } = useAppStore()
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const [projectTitle, setProjectTitle] = useState('')
  const [projectCategory, setProjectCategory] = useState('')
  const [participantQuery, setParticipantQuery] = useState('@')

  const flowQuery = useQuery({
    queryKey: ['coordination-object', coordinationId],
    queryFn: () => fetchCoordinationObjectById(coordinationId),
    enabled: Boolean(coordinationId),
  })
  const messagesQuery = useQuery({
    queryKey: ['coordination-messages', coordinationId],
    queryFn: () => fetchCoordinationMessages(coordinationId),
    enabled: Boolean(coordinationId),
  })
  const peopleQuery = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: Boolean(session?.user.id),
  })

  const sourcePostId =
    flowQuery.data?.metadata &&
    typeof flowQuery.data.metadata === 'object' &&
    'sourcePostId' in flowQuery.data.metadata &&
    typeof flowQuery.data.metadata.sourcePostId === 'string'
      ? flowQuery.data.metadata.sourcePostId
      : null

  const sourcePostQuery = useQuery({
    queryKey: ['coordination-source-post', sourcePostId],
    queryFn: () => fetchPostSummary(sourcePostId!),
    enabled: Boolean(sourcePostId),
  })

  const messageMutation = useMutation({
    mutationFn: () =>
      createCoordinationMessage({
        coordinationObjectId: coordinationId,
        authorId: session!.user.id,
        body,
        sourcePostId: sourcePostId ?? null,
      }),
    onSuccess: () => {
      setBody('')
      void queryClient.invalidateQueries({
        queryKey: ['coordination-messages', coordinationId],
      })
    },
  })
  const createProjectMutation = useMutation({
    mutationFn: async () => {
      const project = await createProject({
        ownerId: session!.user.id,
        title: projectTitle.trim() || flowQuery.data?.title || 'New project',
        category: projectCategory.trim() || 'Coordination',
        targetDate: normalizeDay(flowQuery.data?.time.startsAt) || todayDate(),
      })
      await updateCoordinationObjectProjectLink(coordinationId, project.id)
      return project
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['coordination-object', coordinationId],
      })
      void queryClient.invalidateQueries({
        queryKey: ['coordination-objects'],
      })
      void queryClient.invalidateQueries({ queryKey: ['projects'] })
    },
  })
  const addParticipantMutation = useMutation({
    mutationFn: ({ profileId, participantName }: { profileId: string; participantName: string }) =>
      addCoordinationParticipant({
        coordinationObjectId: coordinationId,
        profileId,
        participantName,
      }),
    onSuccess: () => {
      setParticipantQuery('@')
      void queryClient.invalidateQueries({
        queryKey: ['coordination-object', coordinationId],
      })
    },
  })

  const filteredPeople = (peopleQuery.data ?? []).filter((person) => {
    const query = participantQuery.replace(/^@/, '').trim().toLowerCase()
    if (!query) return true
    return (
      person.handle.toLowerCase().includes(query) ||
      (person.display_name || '').toLowerCase().includes(query)
    )
  })

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <AppCard className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <SectionHeading title={flowQuery.data?.title ?? 'Task details'} />
          <div className="flex flex-wrap gap-2">
            {flowQuery.data?.linkedProjectId ? (
              <>
                <Link
                  to="/app/projects/$projectId"
                  params={{ projectId: flowQuery.data.linkedProjectId }}
                  className="ui-button ui-button--secondary"
                >
                  Open project
                </Link>
                <Link
                  to="/app/projects/$projectId/conversation"
                  params={{ projectId: flowQuery.data.linkedProjectId }}
                  className="ui-button ui-button--ghost"
                >
                  Project conversation
                </Link>
              </>
            ) : null}
            <Link to="/app/coordination" className="ui-button ui-button--ghost">
              All plans
            </Link>
          </div>
        </div>
        {flowQuery.data?.summary ? (
          <p className="text-sm text-ink/70">{flowQuery.data.summary}</p>
        ) : null}
        <div className="flex flex-wrap gap-2 text-xs">
          {flowQuery.data ? (
            <>
              <AppPill tone="butter">{flowQuery.data.displayKind}</AppPill>
              <span className="self-center text-sm">{formatTimeWindow(flowQuery.data)}</span>
              <WorkStatus state={flowQuery.data.state} pending={isPendingRecord(flowQuery.data)} />
            </>
          ) : null}
        </div>
      </AppCard>

      {flowQuery.data?.sourceTable === 'calendar_events' && flowQuery.data.sourceId ? (
        <AppCard>
          <Link
            to="/app/calendar"
            search={{ eventId: flowQuery.data.sourceId }}
            className="ui-button ui-button--secondary"
          >
            Open event in Calendar
          </Link>
        </AppCard>
      ) : null}
      <QueryFeedback query={flowQuery} />
      <MutationFeedback mutation={createProjectMutation} />
      <MutationFeedback mutation={addParticipantMutation} />
      {flowQuery.data?.kind === 'workflow' && (
        <TaskList
          projectId={flowQuery.data.linkedProjectId ?? undefined}
          parentId={coordinationId}
        />
      )}
      {flowQuery.data &&
      flowQuery.data.kind !== 'workflow' &&
      flowQuery.data.ownerId === session?.user.id &&
      !flowQuery.data.linkedProjectId ? (
        <AppCard className="space-y-4">
          <details>
            <summary className="cursor-pointer min-h-11 py-3 font-semibold">Create project</summary>
            <div className="grid gap-3 md:grid-cols-2">
              <FieldLabel>
                Project title
                <AppInput
                  value={projectTitle}
                  onChange={(event) => setProjectTitle(event.target.value)}
                  className="mt-2"
                  placeholder={flowQuery.data?.title || 'Project title'}
                />
              </FieldLabel>
              <FieldLabel>
                Category
                <AppInput
                  value={projectCategory}
                  onChange={(event) => setProjectCategory(event.target.value)}
                  className="mt-2"
                  placeholder="Move, health, event, work..."
                />
              </FieldLabel>
            </div>
            <AppButton
              disabled={!session || createProjectMutation.isPending}
              onClick={() => createProjectMutation.mutate()}
            >
              {createProjectMutation.isPending ? 'Creating project…' : 'Create project'}
            </AppButton>
          </details>
        </AppCard>
      ) : null}

      {flowQuery.data?.ownerId === session?.user.id && (
        <AppCard className="space-y-4">
          <details>
            <summary className="cursor-pointer min-h-11 py-3 font-semibold">People</summary>
            <div className="space-y-3">
              <AppInput
                value={participantQuery}
                onChange={(event) =>
                  setParticipantQuery(
                    event.target.value.startsWith('@')
                      ? event.target.value
                      : `@${event.target.value}`,
                  )
                }
                aria-label="Find people to add"
                placeholder="@name"
              />
              <div className="grid gap-2">
                {filteredPeople.slice(0, 5).map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    className="ui-panel flex items-center justify-between gap-3 text-left transition hover:-translate-y-0.5"
                    onClick={() =>
                      addParticipantMutation.mutate({
                        profileId: person.id,
                        participantName: person.display_name || person.handle,
                      })
                    }
                  >
                    <div className="min-w-0">
                      <p className="truncate font-bold text-ink">
                        {person.display_name || person.handle}
                      </p>
                      <p className="truncate text-sm text-ink/55">@{person.handle}</p>
                    </div>
                    <AppPill tone="butter">Add</AppPill>
                  </button>
                ))}
                {!filteredPeople.length ? (
                  <AppPanel className="text-sm text-ink/60">No matching people yet.</AppPanel>
                ) : null}
              </div>
              {getParticipantNames(flowQuery.data ?? null).length ? (
                <div className="flex flex-wrap gap-2">
                  {getParticipantNames(flowQuery.data ?? null).map((name) => (
                    <AppPill key={name} tone="teal">
                      {name}
                    </AppPill>
                  ))}
                </div>
              ) : null}
            </div>
          </details>
        </AppCard>
      )}

      {sourcePostQuery.data ? (
        <AppCard className="space-y-3">
          <SectionHeading eyebrow="Source message" title="Original message" />
          <div className="ui-panel ui-panel--surface space-y-2">
            <div className="text-sm text-ink/55">
              <span className="font-extrabold text-ink">
                {sourcePostQuery.data.author?.displayName || 'User'}
              </span>
              <span className="ml-2">@{sourcePostQuery.data.author?.handle || 'user'}</span>
              <span className="ml-2">· {sourcePostQuery.data.createdAt.slice(0, 10)}</span>
            </div>
            <p className="whitespace-pre-wrap text-[16px] leading-7 text-ink">
              {sourcePostQuery.data.body}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                to="/app/messages/post/$postId"
                params={{ postId: sourcePostQuery.data.id }}
                className="ui-button ui-button--ghost"
              >
                Open original post
              </Link>
            </div>
          </div>
        </AppCard>
      ) : null}

      <SourceLinks objectId={coordinationId} />
      <AppCard className="space-y-4">
        <SectionHeading title="Comments" />
        <QueryFeedback query={messagesQuery} />
        <MutationFeedback mutation={messageMutation} />
        <p className="text-sm text-ink/70">
          Messages are visible to people with access to this plan.
        </p>
        <div className="space-y-3">
          {(messagesQuery.data ?? []).map((message) => (
            <FlowMessageCard key={message.id} message={message} />
          ))}
          {!messagesQuery.data?.length ? (
            <AppPanel className="text-sm text-ink/60">No messages yet.</AppPanel>
          ) : null}
        </div>
        <div className="space-y-3">
          <AppTextarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            className="min-h-24"
            aria-label="Message"
            placeholder="Write a message…"
          />
          <div className="flex justify-end">
            <AppButton
              disabled={!session || messageMutation.isPending || !body.trim()}
              onClick={() => messageMutation.mutate()}
            >
              {messageMutation.isPending ? 'Sending…' : 'Send message'}
            </AppButton>
          </div>
        </div>
      </AppCard>
    </div>
  )
}

function FlowMessageCard({ message }: { message: CoordinationMessage }) {
  return (
    <div className="ui-feed-row rounded-[28px] border border-surface/70 bg-surface/90 shadow-[var(--shadow-card)]">
      <div className="flex gap-3">
        <ProfileAvatar profileId={message.authorId} label={message.author?.displayName || message.author?.handle || 'User'} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-sm text-ink/55">
            <span className="font-extrabold text-ink">{message.author?.displayName || 'User'}</span>
            <span>@{message.author?.handle || 'user'}</span>
            <span>·</span>
            <span>{message.createdAt.slice(0, 16).replace('T', ' ')}</span>
          </div>
          <p className="mt-2 whitespace-pre-wrap text-[16px] leading-7 text-ink">{message.body}</p>
        </div>
      </div>
    </div>
  )
}

function normalizeDay(value?: string | null) {
  return calendarDay(value) ?? null
}

function formatTimeWindow(item: CoordinationObject) {
  const { start, end } = coordinationDays(item)
  const due = calendarDay(item.time.dueAt)

  if (start && end && start !== end) return `${start} to ${end}`
  if (start) return `Starts ${start}`
  if (due) return `Due ${due}`
  return 'Flexible timing'
}

function getParticipantNames(item: CoordinationObject | null) {
  if (!item) return []
  const participants = item.participants ?? []
  return participants
    .filter((participant) => participant.role !== 'owner')
    .map((participant) => participant.participantName)
}

function todayDate() {
  return calendarDay(new Date().toISOString())!
}

function toStartIso(day: string) {
  return `${day}T00:00:00.000Z`
}

function toEndIso(day: string) {
  return `${day}T23:59:59.000Z`
}

function toDueIso(day: string) {
  return `${day}T17:00:00.000Z`
}

export const CoordinationRoutePage = () => <CoordinationWorkspace />
export const TemplateEditorPage = () => <CoordinationWorkspace editorOnly />

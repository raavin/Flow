import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, AppSelect, FieldLabel } from '@superapp/ui'
import { AppDialog } from './app-dialog'
import { MutationFeedback } from './request-feedback'
import { updateTask } from '@/lib/projects'
export type ProjectTask = {
  id: string
  title: string
  status: string
  due_on: string | null
  assignee_name: string | null
}
/** Existing project tasks remain editable even when they predate plan projections. */
export function ProjectTaskEditor({
  task,
  canEdit,
  onClose,
}: {
  task: ProjectTask
  canEdit: boolean
  onClose: () => void
}) {
  const client = useQueryClient()
  const titleRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    titleRef.current?.focus()
  }, [])
  const [title, setTitle] = useState(task.title),
    [due, setDue] = useState(task.due_on ?? ''),
    [assignee, setAssignee] = useState(task.assignee_name ?? ''),
    [status, setStatus] = useState(task.status)
  const save = useMutation({
    mutationFn: () =>
      updateTask(task.id, {
        title: title.trim(),
        dueOn: due || null,
        assigneeName: assignee.trim() || null,
        status: status as 'todo' | 'doing' | 'done',
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['project-detail'] })
      void client.invalidateQueries({ queryKey: ['calendar-linked'] })
      onClose()
    },
  })
  return (
    <AppDialog
      title={canEdit ? 'Edit task' : 'Task'}
      onClose={() => {
        if (!save.isPending) onClose()
      }}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (canEdit && !save.isPending && title.trim()) save.mutate()
        }}
      >
        <fieldset disabled={!canEdit || save.isPending} className="space-y-4">
          <FieldLabel>
            Title
            <AppInput
              ref={titleRef}
              required
              maxLength={300}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </FieldLabel>
          <FieldLabel>
            Due date
            <AppInput type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </FieldLabel>
          <FieldLabel>
            Status
            <AppSelect value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="todo">To do</option>
              <option value="doing">In progress</option>
              <option value="done">Completed</option>
            </AppSelect>
          </FieldLabel>
          <FieldLabel>
            Assignee
            <AppInput
              value={assignee}
              maxLength={200}
              onChange={(e) => setAssignee(e.target.value)}
            />
          </FieldLabel>
        </fieldset>
        <MutationFeedback mutation={save} />
        <div className="flex gap-2">
          {canEdit ? (
            <AppButton disabled={save.isPending || !title.trim()} type="submit">
              {save.isPending ? 'Saving…' : 'Save changes'}
            </AppButton>
          ) : null}
          <AppButton variant="ghost" type="button" disabled={save.isPending} onClick={onClose}>
            Close
          </AppButton>
        </div>
      </form>
    </AppDialog>
  )
}

import '../test-setup'
import { it, expect, vi, afterEach } from 'vitest'
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { TaskList } from './task-list'
import { fetchProjectDetail, updateTask } from '@/lib/projects'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'alice' } } }),
}))
vi.mock('@/lib/coordination-objects', () => ({
  fetchCoordinationObjects: vi.fn(async () => []),
  createManualCoordinationObject: vi.fn(),
  updateCoordinationObjectState: vi.fn(),
}))
vi.mock('@/lib/projects', () => ({
  fetchProjectDetail: vi.fn(),
  updateTask: vi.fn(),
  updateTaskStatus: vi.fn(),
}))
HTMLDialogElement.prototype.showModal = function () {
  this.setAttribute('open', '')
}
HTMLDialogElement.prototype.close = function () {
  this.removeAttribute('open')
}
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

const task = {
  id: 'old-task',
  title: 'Book van hire',
  status: 'todo',
  due_on: '2026-03-17',
  assignee_name: null,
}
const project = {
  ownerId: 'alice',
  project: {
    id: 'project',
    title: 'Move',
    category: 'Moving',
    status: 'active' as const,
    projectKind: 'general' as const,
    targetDate: null,
    budgetCents: null,
  },
  tasks: [task],
  milestones: [],
  events: [],
  attachments: [],
}
function mount() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TaskList projectId="project" />
    </QueryClientProvider>,
  )
}

it('opens and edits a pre-existing task without requiring a plan projection', async () => {
  vi.mocked(fetchProjectDetail).mockResolvedValue(project)
  vi.mocked(updateTask).mockResolvedValue(undefined)
  mount()
  fireEvent.click(await screen.findByRole('button', { name: 'Book van hire' }))
  expect(screen.getByLabelText('Title')).toHaveFocus()
  expect(screen.getByLabelText('Due date')).toHaveValue('2026-03-17')
  fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2026-03-18' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }))
  await waitFor(() =>
    expect(updateTask).toHaveBeenCalledWith(
      'old-task',
      expect.objectContaining({ title: 'Book van hire', dueOn: '2026-03-18' }),
    ),
  )
})

it('keeps project-reader access read-only', async () => {
  vi.mocked(fetchProjectDetail).mockResolvedValue({ ...project, ownerId: 'bob' })
  mount()
  expect(await screen.findByRole('checkbox', { name: 'Complete Book van hire' })).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Book van hire' }))
  expect(screen.getByLabelText('Title')).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
})

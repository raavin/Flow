import { MoneyStatus } from './money-status'
import { StatusIndicator } from './status-indicator'
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppCard, AppInput, AppSelect, FieldLabel } from '@superapp/ui'
import { ChevronDown, ChevronRight, Pencil } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { fetchProjects, updateProject } from '@/lib/projects'
import { fetchExpenses, deleteExpense } from '@/lib/planning'
import { fetchWalletEntries } from '@/lib/wallet'
import { parseBudgetAmount } from '@/lib/budget'
import { formatCurrency } from '@/lib/commerce'
import { featureError } from '@/lib/supplier-requests'
import {
  buildBudgetTree,
  budgetPath,
  fetchBudgetPlan,
  fetchBudgetAllocations,
  saveOverallBudget,
  saveFund,
  saveAllocation,
  moveProjectToFund,
  removeFund,
  removeAllocation,
  type BudgetNode,
} from '@/lib/budget-ledger'
import type { MoneyRecord } from '@/lib/money'
import { MoneyEntryForm } from './lazy-money-entry'
import { ReceiptPanel } from './money-activity'
import { TablePagination } from './table-pagination'
import { CostPayment } from './cost-payment'
import { BudgetLineRow } from './budget-line-row'

function BudgetAmount({
  node,
  onSave,
}: {
  node: BudgetNode
  onSave: (value: number | null) => Promise<void>
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const button = useRef<HTMLButtonElement>(null)
  const save = useMutation({
    mutationFn: () =>
      onSave(value.trim() ? parseBudgetAmount(value) : node.kind === 'allocation' ? 0 : null),
    onSuccess: () => {
      setEditing(false)
      requestAnimationFrame(() => button.current?.focus())
    },
  })
  if (node.record) return <span aria-label="Individual costs do not have a separate budget">—</span>
  return editing ? (
    <form
      className="grid min-w-36 gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !save.isPending) {
          setEditing(false)
          requestAnimationFrame(() => button.current?.focus())
        }
      }}
    >
      <AppInput
        autoFocus
        aria-label={`Budget for ${node.name} (AUD)`}
        inputMode="decimal"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="!w-36 text-right"
      />
      <div className="flex gap-1 justify-end">
        <AppButton disabled={save.isPending} className="!px-2 !py-1">
          Save
        </AppButton>
        <AppButton
          type="button"
          variant="ghost"
          disabled={save.isPending}
          onClick={() => {
            setEditing(false)
            requestAnimationFrame(() => button.current?.focus())
          }}
        >
          Cancel
        </AppButton>
      </div>
      {save.error && (
        <p role="alert" className="max-w-48 whitespace-normal text-xs text-danger">
          {featureError(save.error)}
        </p>
      )}
    </form>
  ) : (
    <button
      ref={button}
      type="button"
      className="budget-edit"
      disabled={node.pending}
      aria-label={`Edit budget for ${node.name}`}
      onClick={() => {
        setValue(node.budget === null ? '' : String(node.budget / 100))
        save.reset()
        setEditing(true)
      }}
    >
      {node.budget === null ? 'Set budget' : formatCurrency(node.budget)}
      <Pencil size={12} aria-hidden="true" />
    </button>
  )
}

export function BudgetLedger({
  focus = 'overall',
  onFocus,
  projectContextId,
}: {
  focus?: string
  onFocus: (id: string) => void
  projectContextId?: string
}) {
  const { session } = useAppStore()
  const client = useQueryClient()
  const owner = session?.user.id ?? ''
  const projects = useQuery({ queryKey: ['projects'], queryFn: fetchProjects })
  const costs = useQuery({ queryKey: ['expenses', 'all'], queryFn: () => fetchExpenses() })
  const payments = useQuery({ queryKey: ['wallet'], queryFn: fetchWalletEntries })
  const plan = useQuery({
    queryKey: ['budget-plan', owner],
    queryFn: fetchBudgetPlan,
    enabled: !!owner,
  })
  const allocations = useQuery({
    queryKey: ['allocations', owner, 'all'],
    queryFn: fetchBudgetAllocations,
    enabled: !!owner,
  })
  const [form, setForm] = useState<'fund' | 'allocation' | 'rename' | null>(null)
  const [editing, setEditing] = useState<MoneyRecord | 'new' | null>(null)
  const [addingProject, setAddingProject] = useState(false)
  const [projectToAdd, setProjectToAdd] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [details, setDetails] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<MoneyRecord | null>(null)
  const [remove, setRemove] = useState<BudgetNode | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const previousFocus = useRef(focus)
  const refresh = async () => {
    await Promise.all(
      ['budget-plan', 'allocations', 'projects', 'project-detail', 'expenses', 'wallet'].map(
        (key) => client.invalidateQueries({ queryKey: [key] }),
      ),
    )
  }
  const root = useMemo(
    () =>
      buildBudgetTree(
        projects.data ?? [],
        costs.data ?? [],
        payments.data ?? [],
        allocations.data ?? [],
        plan.data ?? { budget: null, funds: [], memberships: [] },
      ),
    [projects.data, costs.data, payments.data, allocations.data, plan.data],
  )
  const path = budgetPath(root, focus)
  const node = path?.at(-1)
  const mutation = useMutation({
    mutationFn: async (fn: () => Promise<unknown>) => {
      await fn()
      await refresh()
    },
  })
  useEffect(() => {
    if (previousFocus.current !== focus) {
      setForm(null)
      setPage(0)
      setSearch('')
      setAddingProject(false)
      setProjectToAdd('')
      setEditing(null)
      setDetails(null)
      setReceipt(null)
      setRemove(null)
      heading.current?.focus()
      previousFocus.current = focus
    }
  }, [focus])
  const queries = [projects, costs, payments, plan, allocations]
  const error = queries.find((q) => q.error)?.error
  if (error)
    return (
      <AppCard>
        <p role="alert" className="text-danger">{featureError(error)}</p>
        <AppButton
          onClick={() => {
            queries.forEach((q) => void q.refetch())
          }}
        >
          Try again
        </AppButton>
      </AppCard>
    )
  if (queries.some((q) => q.isPending))
    return (
      <AppCard>
        <p role="status">Loading budget…</p>
      </AppCard>
    )
  if (!node)
    return (
      <AppCard>
        <p>This budget is unavailable.</p>
        <Link to="/app/budgets" search={{ view: undefined }} className="underline">
          All budgets
        </Link>
      </AppCard>
    )
  async function saveBudget(row: BudgetNode, value: number | null) {
    if (row.kind === 'overall') await saveOverallBudget(owner, value)
    if (row.kind === 'fund') await saveFund(owner, row.name, value, row.sourceId)
    if (row.kind === 'project') await updateProject(row.sourceId, { budgetCents: value })
    if (row.kind === 'allocation')
      await saveAllocation(owner, row.projectId!, row.name, value ?? 0, row.sourceId)
    void refresh()
  }
  function startForm(kind: 'fund' | 'allocation' | 'rename') {
    setForm(kind)
    setAddingProject(false)
    setEditing(null)
    mutation.reset()
  }
  async function saveStructure(name: string, value: number | null) {
    if (form === 'fund' || (form === 'rename' && node!.kind === 'fund'))
      await saveFund(owner, name, value, form === 'rename' ? node!.sourceId : undefined)
    else
      await saveAllocation(
        owner,
        node!.projectId!,
        name,
        value ?? 0,
        form === 'rename' ? node!.sourceId : undefined,
      )
    await refresh()
  }
  const projectId = node.projectId
  const parentFund = path?.find((n) => n.kind === 'fund')
  const activeProject = path?.find((n) => n.kind === 'project')
  const leftToAssign = node.budget === null ? null : node.budget - node.assigned
  const scopedPayments =
    payments.data?.filter(
      (p) =>
        node.kind === 'overall' ||
        (p.linkedProjectId &&
          (node.kind === 'fund'
            ? node.children.some((c) => c.projectId === p.linkedProjectId)
            : p.linkedProjectId === projectId)),
    ) ?? []
  const otherCurrencies = [
    ...new Set(scopedPayments.filter((p) => p.currencyCode !== 'AUD').map((p) => p.currencyCode)),
  ]
  const income = scopedPayments.filter(
    (p) => p.direction === 'in' && ['settled', 'paid', 'pending'].includes(p.status),
  )
  const refunds = scopedPayments.filter(
    (p) => p.saleEntryKind === 'refund' && p.status === 'settled',
  )
  const incomeCurrencies = [...new Set([...income, ...refunds].map((p) => p.currencyCode))]
  const matches = (row: BudgetNode): boolean =>
    row.name.toLowerCase().includes(search.trim().toLowerCase()) || row.children.some(matches)
  const visibleRows = node.children.filter(matches)
  const currentPage = Math.min(page, Math.max(0, Math.ceil(visibleRows.length / 25) - 1))
  const selectedProject = budgetPath(root, `project:${projectToAdd}`)?.at(-1)
  const go = (id: string) => {
    mutation.reset()
    onFocus(id)
  }
  function toggleDetails(id: string) {
    setDetails((current) => (current === id ? null : id))
    setEditing(null)
    setReceipt(null)
    setRemove(null)
  }
  function rowCells(row: BudgetNode, total = false) {
    const balance = row.budget === null ? null : row.budget - row.expected
    return (
      <>
        <th scope="row" className="budget-name-cell">
          {!total && !row.record ? (
            <button
              className="budget-drill"
              disabled={row.pending}
              onClick={() => go(row.id)}
              aria-label={`Open ${row.name} budget`}
            >
              <span className="budget-row-name" title={row.name}>
                {row.name}
              </span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ) : !total && row.record ? (
            <button
              type="button"
              className="budget-drill"
              disabled={row.pending}
              aria-expanded={details === row.id}
              aria-controls={`budget-details-${row.id}`}
              onClick={() => toggleDetails(row.id)}
            >
              <span className="flex min-w-0 items-center">
                <span className="budget-row-name" title={row.name}>
                  {row.name}
                </span>
                {!row.pending && <span className="ml-2"><MoneyStatus record={row.record} /></span>}
              </span>
              {details === row.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
            </button>
          ) : (
            <span className="budget-row-name font-semibold" title={row.name}>
              {total ? 'Budget total' : row.name}
            </span>
          )}
          {row.pending && <span className="ml-2 text-xs font-normal">Saving…</span>}
        </th>
        <td className="budget-money">
          {row.kind === 'cost' ? (
            <button
              className="budget-edit"
              disabled={row.pending}
              aria-label={`Edit cost ${row.name}`}
              onClick={() => {
                setEditing(row.record!)
                setDetails(null)
              }}
            >
              {formatCurrency(row.budget ?? 0)}
              <Pencil size={12} aria-hidden="true" />
            </button>
          ) : (
            <BudgetAmount key={row.id} node={row} onSave={(value) => saveBudget(row, value)} />
          )}
        </td>
        <td className="budget-money">
          {row.record && row.estimatedCount ? (
            <span aria-label="Actual cost not recorded">—</span>
          ) : (
            formatCurrency(row.actual)
          )}
        </td>
        <td className="budget-money">{formatCurrency(row.expected)}</td>
        <td
          className={`budget-money ${balance !== null && balance < 0 ? 'text-danger font-semibold' : ''}`}
        >
          <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
            {balance !== null && balance < 0 && <StatusIndicator tone="danger">Over budget</StatusIndicator>}
            <span>{balance === null ? '—' : formatCurrency(balance)}</span>
          </span>
        </td>
        <td className="budget-actions">
          {row.record && (
            <AppButton
              variant="ghost"
              disabled={row.pending}
              aria-label={`Details for ${row.name}`}
              aria-expanded={details === row.id}
              onClick={() => {
                setDetails(details === row.id ? null : row.id)
                setEditing(null)
                setReceipt(null)
                setRemove(null)
              }}
            >
              Details
            </AppButton>
          )}
        </td>
      </>
    )
  }
  return (
    <AppCard className="min-w-0 space-y-4">
      {path && path.length > 1 && (
        <nav aria-label="Budget location" className="flex flex-wrap gap-x-2 gap-y-1 text-sm">
          {path?.map((part, i) => (
            <Fragment key={part.id}>
              {i > 0 && <span aria-hidden="true">/</span>}
              {part.id === node.id ? (
                <span aria-current="page">{part.name}</span>
              ) : projectContextId && (part.kind === 'overall' || part.kind === 'fund') ? (
                <Link
                  to="/app/budgets"
                  search={{ view: part.kind === 'overall' ? undefined : part.id }}
                  className="underline underline-offset-4"
                >
                  {part.kind === 'overall' ? 'All budgets' : part.name}
                </Link>
              ) : (
                <button className="underline underline-offset-4" onClick={() => go(part.id)}>
                  {part.name === 'Overall budget' ? 'All budgets' : part.name}
                </button>
              )}
            </Fragment>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold outline-none">
            {node.kind === 'overall'
              ? 'Budgets'
              : projectContextId && node.kind === 'project'
                ? 'Budget'
                : node.name}
          </h2>
          <p className="mt-1 text-xs text-ink/60">AUD · All-time · Private to you</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(node.kind === 'fund' || node.kind === 'allocation') && (
            <AppButton variant="secondary" onClick={() => startForm('rename')}>
              Edit {node.kind === 'fund' ? 'group' : 'allocation'}
            </AppButton>
          )}
          {projectId && (
            <Link
              to="/app/marketplace/requests"
              search={{ projectId }}
              className="ui-button ui-button--secondary"
            >
              Request a quote
            </Link>
          )}
        </div>
      </div>
      {node.kind === 'overall' && (
        <p className="text-sm text-ink/70">
          Set your overall budget, then assign money to groups or projects. Open a row to see its
          breakdown.
        </p>
      )}
      {node.kind === 'project' && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <FieldLabel className="min-w-48 max-w-full">
            Budget group
            <AppSelect
              aria-label="Project budget group"
              className="max-w-full"
              value={parentFund?.sourceId ?? ''}
              disabled={mutation.isPending}
              onChange={(e) => {
                const id = e.target.value || null
                mutation.mutate(() => moveProjectToFund(node.sourceId, id))
              }}
            >
              <option value="">Ungrouped</option>
              {plan.data?.funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </AppSelect>
          </FieldLabel>
          {!projectContextId && (
            <Link
              to="/app/projects/$projectId"
              params={{ projectId: node.sourceId }}
              className="underline"
            >
              Open project
            </Link>
          )}
        </div>
      )}
      {mutation.error && (
        <p role="alert" className="text-sm text-danger">
          {featureError(mutation.error)}
        </p>
      )}
      <dl className="budget-summary" aria-label="Budget summary">
        {[
          ['Budget', node.budget],
          ['Allocated', node.assigned],
          [
            leftToAssign !== null && leftToAssign < 0 ? 'Overallocated' : 'Unallocated',
            leftToAssign === null ? null : Math.abs(leftToAssign),
          ],
        ].map(([label, value]) => (
          <div key={String(label)}>
            <dt>{label}</dt>
            <dd>{value === null ? 'Not set' : formatCurrency(Number(value))}</dd>
          </div>
        ))}
      </dl>
      {(node.children.length > 5 || search) && (
        <FieldLabel className="max-w-md">
          Find a project or cost
          <AppInput
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
            }}
            placeholder="Search this budget"
          />
        </FieldLabel>
      )}
      {search && (
        <p className="text-xs text-ink/65">
          Showing matching rows. Totals include the whole budget.
        </p>
      )}
      <p className="text-xs text-ink/60 sm:hidden">Swipe the table to see all amounts.</p>
      <div
        role="region"
        aria-label="Budget breakdown"
        tabIndex={0}
        className="ui-ledger-shell budget-workspace"
      >
        <table className="ui-budget-table min-w-[720px]">
          <caption className="sr-only">
            {node.name}: budget, actual costs, forecast costs and remaining budget in Australian
            dollars
          </caption>
          <thead>
            <tr>
              <th scope="col" className="budget-name-cell">
                Description
              </th>
              {[
                ['Budget', 'Spending limit. On a cost line, the original estimate.'],
                ['Actual', 'Recorded costs, including unpaid bills. Does not include estimates.'],
                ['Forecast', 'Actual costs plus estimates for costs not yet recorded.'],
                ['Remaining', 'Budget minus Forecast.'],
              ].map(([label, help]) => (
                <th scope="col" className="budget-money" key={label}>
                  <span title={help}>{label}</span>
                </th>
              ))}
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {form === 'rename' ? (
              <BudgetLineRow
                kind={node.kind === 'fund' ? 'group' : 'allocation'}
                row={node}
                onSave={saveStructure}
                onCancel={() => setForm(null)}
                onRemove={() => setRemove(node)}
              />
            ) : null}
            {visibleRows.slice(currentPage * 25, currentPage * 25 + 25).map((row) => (
              <Fragment key={row.id}>
                {editing &&
                editing !== 'new' &&
                editing.id === row.record?.id &&
                row.kind === 'cost' ? (
                  <MoneyEntryForm
                    key={editing.id}
                    layout="row"
                    record={editing}
                    projectId={projectId}
                    onSaved={() => setEditing(null)}
                    onCancel={() => setEditing(null)}
                  />
                ) : (
                  <tr
                    className={row.record ? 'cursor-pointer' : undefined}
                    onClick={(e) => {
                      if (row.record && !(e.target as Element).closest('a,button,input,select'))
                        toggleDetails(row.id)
                    }}
                  >
                    {rowCells(row)}
                  </tr>
                )}
                {details === row.id &&
                  row.record &&
                  !(
                    editing &&
                    editing !== 'new' &&
                    editing.id === row.record.id &&
                    row.kind === 'cost'
                  ) && (
                    <tr>
                      <td colSpan={6} className="!p-0">
                        <div
                          id={`budget-details-${row.id}`}
                          className="budget-inline-panel space-y-3 p-4"
                        >
                          <div className="flex flex-wrap justify-between gap-3">
                            <div>
                              <h3 className="font-semibold">{row.name}</h3>
                              <p className="text-sm text-ink/70">
                                {formatCurrency(row.paid)} paid · {formatCurrency(row.unpaid)}{' '}
                                unpaid
                                {row.record.counterparty ? ` · ${row.record.counterparty}` : ''}
                              </p>
                            </div>
                            <AppButton
                              variant="ghost"
                              onClick={() => {
                                setDetails(null)
                                setEditing(null)
                                setReceipt(null)
                              }}
                            >
                              Close details
                            </AppButton>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <CostPayment record={row.record} />
                            {row.record.editable && (
                              <AppButton
                                variant="secondary"
                                onClick={() => {
                                  setEditing(row.record!)
                                  setReceipt(null)
                                }}
                              >
                                Edit
                              </AppButton>
                            )}
                            <AppButton
                              variant="secondary"
                              onClick={() => {
                                setReceipt(row.record!)
                                setEditing(null)
                              }}
                            >
                              Receipts
                            </AppButton>
                            {row.kind === 'cost' && (
                              <AppButton
                                variant="ghost"
                                disabled={!!row.record.hasPayments || mutation.isPending}
                                onClick={() => setRemove(row)}
                              >
                                Delete cost
                              </AppButton>
                            )}
                          </div>
                          {row.estimatedCount > 0 && (
                            <p className="text-xs text-ink/65">
                              Actual cost not recorded. The estimate is included in Forecast, not
                              Unpaid.
                            </p>
                          )}
                          {row.record.hasPayments && (
                            <p className="text-xs text-ink/60">
                              Payments and their receipts are listed in Activity.
                            </p>
                          )}
                          {remove?.id === row.id && (
                            <div className="space-y-2">
                              <p>
                                Delete this cost? Attached receipts or quotes may prevent deletion.
                              </p>
                              <AppButton
                                disabled={mutation.isPending}
                                onClick={() =>
                                  mutation.mutate(async () => {
                                    await deleteExpense(row.sourceId)
                                    setRemove(null)
                                    setDetails(null)
                                  })
                                }
                              >
                                Confirm delete
                              </AppButton>
                              <AppButton variant="ghost" onClick={() => setRemove(null)}>
                                Cancel
                              </AppButton>
                            </div>
                          )}
                          {editing &&
                            editing !== 'new' &&
                            editing.id === row.record.id &&
                            row.kind !== 'cost' && (
                              <MoneyEntryForm
                                record={editing}
                                projectId={projectId}
                                onSaved={() => setEditing(null)}
                                onCancel={() => setEditing(null)}
                              />
                            )}
                          {receipt?.id === row.record.id && (
                            <ReceiptPanel record={receipt} onClose={() => setReceipt(null)} />
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
              </Fragment>
            ))}
            {addingProject && (
              <tr className="budget-draft" aria-label="Add project to group">
                <th scope="row" className="budget-name-cell">
                  <AppSelect
                    autoFocus
                    aria-label="Project to add"
                    value={projectToAdd}
                    disabled={mutation.isPending}
                    onChange={(e) => setProjectToAdd(e.target.value)}
                  >
                    <option value="">Choose a project</option>
                    {(projects.data ?? [])
                      .filter((p) => p.isOwner && !node.children.some((c) => c.sourceId === p.id))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                          {plan.data?.memberships.find((m) => m.project_id === p.id)?.fund_id
                            ? ' (move from another group)'
                            : ''}
                        </option>
                      ))}
                  </AppSelect>
                </th>
                <td className="budget-money">
                  {selectedProject?.budget == null ? '—' : formatCurrency(selectedProject.budget)}
                </td>
                <td className="budget-money">
                  {selectedProject ? formatCurrency(selectedProject.actual) : '—'}
                </td>
                <td className="budget-money">
                  {selectedProject ? formatCurrency(selectedProject.expected) : '—'}
                </td>
                <td className="budget-money">
                  {selectedProject?.budget == null
                    ? '—'
                    : formatCurrency(selectedProject.budget - selectedProject.expected)}
                </td>
                <td className="budget-actions">
                  <AppButton
                    disabled={!projectToAdd || mutation.isPending}
                    onClick={() =>
                      mutation.mutate(async () => {
                        await moveProjectToFund(projectToAdd, node.sourceId)
                        setAddingProject(false)
                        setProjectToAdd('')
                      })
                    }
                  >
                    Add project
                  </AppButton>
                  <AppButton
                    variant="ghost"
                    disabled={mutation.isPending}
                    onClick={() => setAddingProject(false)}
                  >
                    Cancel
                  </AppButton>
                </td>
              </tr>
            )}
            {form && form !== 'rename' && (
              <BudgetLineRow
                key={form}
                kind={form === 'fund' ? 'group' : 'allocation'}
                onSave={saveStructure}
                onCancel={() => setForm(null)}
              />
            )}
            {editing === 'new' &&
              (projectId ? (
                <MoneyEntryForm
                  layout="row"
                  projectId={projectId}
                  defaultAllocationId={node.kind === 'allocation' ? node.sourceId : undefined}
                  onSaved={() => setEditing(null)}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <tr>
                  <td colSpan={6}>
                    <div className="budget-inline-panel">
                      <MoneyEntryForm
                        onSaved={() => setEditing(null)}
                        onCancel={() => setEditing(null)}
                      />
                    </div>
                  </td>
                </tr>
              ))}
            <tr hidden={!remove || !!remove.record}>
              <td colSpan={6}>
                <div className="budget-inline-panel">
                  {remove && !remove.record && (
                    <div className="border border-border p-3 space-y-2 text-sm">
                      <p>
                        {remove.kind === 'fund'
                          ? 'Remove this group? Its projects and their budgets will stay in All budgets.'
                          : 'Remove this empty allocation? Allocations linked to supplier requests must be kept.'}
                      </p>
                      <AppButton
                        disabled={mutation.isPending}
                        onClick={() =>
                          mutation.mutate(async () => {
                            if (remove.kind === 'fund') await removeFund(remove.sourceId)
                            else await removeAllocation(remove.sourceId)
                            setRemove(null)
                            setForm(null)
                            onFocus(
                              remove.kind === 'fund' ? 'overall' : `project:${remove.projectId}`,
                            )
                          })
                        }
                      >
                        Confirm removal
                      </AppButton>
                      <AppButton
                        variant="ghost"
                        disabled={mutation.isPending}
                        onClick={() => setRemove(null)}
                      >
                        Cancel
                      </AppButton>
                    </div>
                  )}
                </div>
              </td>
            </tr>
            {!form && !editing && !addingProject && (
              <tr className="budget-add-row">
                <td colSpan={6}>
                  <div className="budget-inline-panel flex flex-wrap gap-2">
                    {node.kind === 'overall' && (
                      <AppButton
                        aria-label="Add group"
                        variant="ghost"
                        onClick={() => startForm('fund')}
                      >
                        + Add group
                      </AppButton>
                    )}
                    {node.kind === 'fund' && (
                      <AppButton
                        aria-label="Add project"
                        variant="ghost"
                        onClick={() => {
                          setAddingProject(true)
                          setProjectToAdd('')
                          mutation.reset()
                        }}
                      >
                        + Add project
                      </AppButton>
                    )}
                    {node.kind === 'project' && (
                      <AppButton
                        aria-label="Add allocation"
                        variant="ghost"
                        onClick={() => startForm('allocation')}
                      >
                        + Add allocation
                      </AppButton>
                    )}
                    {(projectId || node.kind === 'overall') && (
                      <AppButton
                        aria-label={projectId ? 'Add cost' : 'Record expense or income'}
                        variant="ghost"
                        onClick={() => {
                          setEditing('new')
                          setDetails(null)
                          setReceipt(null)
                        }}
                      >
                        {projectId ? '+ Add cost' : '+ Record expense or income'}
                      </AppButton>
                    )}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="budget-total">{rowCells(node, true)}</tr>
          </tfoot>
        </table>
      </div>
      <TablePagination count={visibleRows.length} page={currentPage} onPage={setPage} />
      {node.children.length > 0 && !visibleRows.length && (
        <p className="text-sm">
          No matching rows.{' '}
          <button className="underline" onClick={() => setSearch('')}>
            Clear search
          </button>
        </p>
      )}
      {!node.children.length && (
        <p className="text-sm text-ink/70">
          {node.kind === 'overall'
            ? 'No projects yet. Create a project to start allocating your budget.'
            : node.kind === 'fund'
              ? 'Choose a project to include it in this group.'
              : node.kind === 'allocation'
                ? 'Use Add cost in the table to start.'
                : 'Use Add allocation or Add cost in the table to start.'}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link
          to="/app/wallet"
          search={{
            projectId: activeProject?.sourceId,
            fundId: node.kind === 'fund' ? node.sourceId : undefined,
            scope: node.kind === 'overall' ? 'all' : undefined,
          }}
          className="underline"
        >
          {activeProject
            ? 'Project activity & receipts'
            : node.kind === 'fund'
              ? 'Group activity & receipts'
              : 'All activity & receipts'}
        </Link>
      </div>
      <p className="text-sm text-ink/70">
        {formatCurrency(node.paid)} paid · {formatCurrency(node.unpaid)} unpaid
        {node.estimatedCount
          ? ` · ${node.estimatedCount} cost${node.estimatedCount === 1 ? '' : 's'} still estimated`
          : ''}
      </p>
      <details className="text-xs text-ink/65">
        <summary className="cursor-pointer min-h-8 py-2">How these totals work</summary>
        <p className="max-w-3xl leading-relaxed">
          Budget is your spending limit; on a cost line it is the original estimate. Actual is the
          recorded cost, including unpaid bills. Forecast uses actual costs where recorded and
          estimates for the rest, and never falls below payments already recorded. Remaining is
          Budget minus Forecast. Unpaid is recorded costs minus payments, calculated for each cost;
          estimates are not bills. Unallocated is the budget not reserved for the lines below it.
          Income does not change your budget automatically. These are project planning figures, not
          a bank balance or tax report.
        </p>
      </details>
      {otherCurrencies.length > 0 && (
        <p className="text-sm">
          {otherCurrencies.join(', ')} records are kept separately in Activity and excluded from
          these AUD totals.
        </p>
      )}
      {node.kind !== 'allocation' && incomeCurrencies.length > 0 && (
        <details className="text-sm" open>
          <summary className="cursor-pointer min-h-10 py-2 font-semibold">Income</summary>
          <div className="ui-ledger-shell">
            <table className="ui-budget-table">
              <thead>
                <tr>
                  <th scope="col">Currency</th>
                  {['Received', 'Refunded', 'Net received', 'Expected'].map((label) => (
                    <th key={label} scope="col" className="budget-money">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {incomeCurrencies.map((currency) => {
                  const received = income
                    .filter(
                      (p) => p.currencyCode === currency && ['paid', 'settled'].includes(p.status),
                    )
                    .reduce((n, p) => n + p.totalCents, 0)
                  const refunded = refunds
                    .filter((p) => p.currencyCode === currency)
                    .reduce((n, p) => n + p.totalCents, 0)
                  const expected = income
                    .filter((p) => p.currencyCode === currency && p.status === 'pending')
                    .reduce((n, p) => n + p.totalCents, 0)
                  return (
                    <tr key={currency}>
                      <th scope="row">{currency}</th>
                      {[received, refunded, received - refunded, expected].map((value, i) => (
                        <td key={i} className="budget-money">
                          {formatCurrency(value, currency)}
                        </td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Link
            to="/app/marketplace/sales"
            search={{ projectId, fundId: node.kind === 'fund' ? node.sourceId : undefined }}
            className="inline-block py-2 underline"
          >
            View sales{projectId ? ' for this project' : ''}
          </Link>
        </details>
      )}
    </AppCard>
  )
}

import { StatusIndicator } from '@/components/status-indicator'
import { SaleStatus, FulfilmentStatus } from '@/components/commerce-status'
import { Fragment, lazy, Suspense, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { TablePagination } from '@/components/table-pagination'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AppButton,
  AppCard,
  AppInput,
  AppSelect,
  AppTextarea,
  FieldLabel,
  SectionHeading,
} from '@superapp/ui'
import { salesRoute } from '@/route-definitions'
import { useAppStore } from '@/hooks/useAppStore'
import { AppDialog } from '@/components/app-dialog'
import { MarketplaceViews } from '@/components/section-views'
import { QueryFeedback } from '@/components/request-feedback'
const SaleEditor = lazy(() =>
  import('@/components/sale-editor').then((m) => ({ default: m.SaleEditor })),
)
import { MoneyEntryForm } from '@/components/lazy-money-entry'
import { MoneyActivityTable } from '@/components/money-activity'
import { fetchMarketplaceProjects } from '@/lib/marketplace'
import { fetchWalletEntries } from '@/lib/wallet'
import { moneyRecords, localDay } from '@/lib/money'
import { formatCurrency } from '@/lib/commerce'
import { parseBudgetAmount } from '@/lib/budget'
import { fetchBudgetPlan } from '@/lib/budget-ledger'
import { featureError } from '@/lib/supplier-requests'
import {
  createSaleCommand,
  fetchSales,
  fetchSale,
  fetchSaleEvents,
  saleOwing,
  salePaymentLabel,
  saleSummary,
  SALES_QUERY_KEYS,
  type SaleAction,
  type SaleLine,
} from '@/lib/sales'

const dateLabel = (date: string | null) =>
  date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-AU') : '—'
export function SalesPage() {
  const search = salesRoute.useSearch(),
    navigate = salesRoute.useNavigate()
  const owner = useAppStore().session?.user.id ?? ''
  const sales = useQuery({
    queryKey: ['sales', owner],
    queryFn: () => fetchSales(owner),
    enabled: !!owner && !search.saleId,
  })
  const projects = useQuery({
    queryKey: ['marketplace-projects', owner],
    queryFn: () => fetchMarketplaceProjects(owner),
    enabled: !!owner,
  })
  const plan = useQuery({
    queryKey: ['budget-plan', owner],
    queryFn: fetchBudgetPlan,
    enabled: !!owner && !!search.fundId,
  })
  const fund = plan.data?.funds.find((f) => f.id === search.fundId)
  const fundProjects = new Set(
    plan.data?.memberships.filter((m) => m.fund_id === search.fundId).map((m) => m.project_id) ??
      [],
  )
  const [status, setStatus] = useState('all'),
    [needle, setNeedle] = useState(''),
    [page, setPage] = useState(0)
  const [expanded, setExpanded] = useState<string | null>(null)
  const toggle = (id: string) => setExpanded((current) => (current === id ? null : id))
  const selected = (sales.data ?? []).filter(
    (s) =>
      (!search.fundId || (!!s.project_id && fundProjects.has(s.project_id))) &&
      (!search.projectId || s.project_id === search.projectId) &&
      (!search.listingId ||
        s.marketplace_sale_lines.some((l) => l.listing_id === search.listingId)),
  )
  const ready = sales.isSuccess && (!search.fundId || (plan.isSuccess && !!fund))
  const summary = saleSummary(selected)
  const rows = selected.filter((s) => {
    const text =
      `S-${s.number} ${s.customer_name} ${s.marketplace_sale_lines.map((l) => l.title).join(' ')}`.toLowerCase()
    return (
      (!needle || text.includes(needle.trim().toLowerCase())) &&
      (status === 'all' ||
        (status === 'owing' && saleOwing(s) > 0) ||
        (status === 'fulfil' && s.status === 'confirmed' && s.fulfillment !== 'fulfilled') ||
        s.status === status)
    )
  })
  const rowTotals = saleSummary(rows)
  const grossTotal = rows
    .filter((s) => !['draft', 'cancelled'].includes(s.status))
    .reduce((sum, s) => sum + s.total_cents, 0)
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1))
  const projectName = projects.data?.find((p) => p.id === search.projectId)?.title
  return (
    <div className="min-w-0 space-y-4">
      {search.saleId ? (
        <>
          <MarketplaceViews active="sales" />
          <SaleDetail key={search.saleId} id={search.saleId} projects={projects.data ?? []} />
        </>
      ) : (
        <>
          <AppCard className="space-y-3">
            <SectionHeading level={1} title="Sales" />
            <p className="text-sm text-ink/65">
              Orders, payments and fulfilment. Record payments received outside Flow.
            </p>
            {search.fundId && (
              <p className="text-sm">
                <Link
                  to="/app/budgets"
                  search={{ view: `fund:${search.fundId}` }}
                  className="underline"
                >
                  {fund?.name ?? 'Budget group'}
                </Link>
              </p>
            )}
            {search.projectId && (
              <p className="text-sm">
                <Link
                  to="/app/projects/$projectId/store"
                  params={{ projectId: search.projectId }}
                  className="underline"
                >
                  {projectName ?? 'Project listings'}
                </Link>
              </p>
            )}
            {search.listingId && (
              <p className="text-sm">
                Sales containing this listing. Totals include every item in each sale.{' '}
                <Link
                  to="/app/marketplace/listings/$listingId"
                  params={{ listingId: search.listingId }}
                  className="underline"
                >
                  View listing
                </Link>
              </p>
            )}
            {(search.projectId || search.listingId || search.fundId) && (
              <Link
                to="/app/marketplace/sales"
                search={{}}
                className="inline-block py-2 text-sm underline"
              >
                All sales
              </Link>
            )}
            {ready && selected.length > 0 && (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-border pt-4 lg:grid-cols-4">
                {[
                  ['Sales less refunds', formatCurrency(summary.sales)],
                  ['Net received', formatCurrency(summary.received)],
                  ['Owing', formatCurrency(summary.owing)],
                  ['To fulfil', String(summary.toFulfil)],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-ink/65">{label}</dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </AppCard>
          <MarketplaceViews active="sales" />
          <AppCard className="min-w-0 space-y-4">
            <div className="flex flex-col gap-3 xl:flex-row xl:items-end">
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-3">
                <FieldLabel className="min-w-0">
                  Search
                  <AppInput
                    placeholder="Sale, customer or item"
                    value={needle}
                    onChange={(e) => {
                      setNeedle(e.target.value)
                      setPage(0)
                    }}
                  />
                </FieldLabel>
                <FieldLabel className="min-w-0">
                  Status
                  <AppSelect
                    value={status}
                    onChange={(e) => {
                      setStatus(e.target.value)
                      setPage(0)
                    }}
                  >
                    {[
                      ['all', 'All sales'],
                      ['draft', 'Drafts'],
                      ['confirmed', 'Open'],
                      ['owing', 'Payment owing'],
                      ['fulfil', 'To fulfil'],
                      ['completed', 'Completed'],
                      ['cancelled', 'Cancelled'],
                    ].map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </AppSelect>
                </FieldLabel>
                <FieldLabel className="min-w-0">
                  Project
                  <AppSelect
                    value={search.projectId ?? ''}
                    onChange={(e) => {
                      setPage(0)
                      void navigate({
                        search: {
                          ...search,
                          projectId: e.target.value || undefined,
                          fundId: undefined,
                        },
                      })
                    }}
                  >
                    <option value="">All projects and personal sales</option>
                    {projects.data?.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </AppSelect>
                </FieldLabel>
              </div>
              <Link
                to="/app/marketplace/sales"
                search={{ ...search, new: true }}
                className="ui-button ui-button--primary shrink-0 self-start xl:self-auto"
              >
                New sale
              </Link>
            </div>
            <QueryFeedback query={sales} />
            <QueryFeedback query={projects} />
            {search.fundId && (
              <>
                <QueryFeedback query={plan} />
                {plan.isSuccess && !fund && <p role="alert" className="text-danger">This budget group is unavailable.</p>}
              </>
            )}
            {ready && (
              <>
                <div
                  className="ui-ledger-shell"
                  role="region"
                  aria-label="Sales table"
                  tabIndex={0}
                >
                  <table className="ui-budget-table min-w-[920px]">
                    <caption className="sr-only">Sales in AUD</caption>
                    <thead>
                      <tr>
                        <th scope="col">Sale</th>
                        <th scope="col">Date</th>
                        <th scope="col">Customer</th>
                        <th scope="col" className="budget-money">
                          Total
                        </th>
                        <th scope="col" className="budget-money">
                          Net received
                        </th>
                        <th scope="col" className="budget-money">
                          Owing
                        </th>
                        <th scope="col">Status</th>
                        <th scope="col">Fulfilment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.slice(currentPage * 25, currentPage * 25 + 25).map((s) => (
                        <Fragment key={s.id}>
                          <tr
                            className="cursor-pointer"
                            onClick={(e) => {
                              if (!(e.target as Element).closest('a,button,input,select'))
                                toggle(s.id)
                            }}
                          >
                            <th scope="row">
                              <button
                                type="button"
                                className="budget-drill"
                                aria-label={`Details for sale S-${s.number}`}
                                aria-expanded={expanded === s.id}
                                aria-controls={`sale-details-${s.id}`}
                                onClick={() => toggle(s.id)}
                              >
                                S-{s.number}
                                {expanded === s.id ? (
                                  <ChevronDown size={16} />
                                ) : (
                                  <ChevronRight size={16} />
                                )}
                              </button>
                            </th>
                            <td className="whitespace-nowrap">{dateLabel(s.sale_on)}</td>
                            <td>
                              <span className="table-truncate" title={s.customer_name}>
                                {s.customer_name}
                              </span>
                            </td>
                            <td className="budget-money">{formatCurrency(s.total_cents)}</td>
                            <td className="budget-money">
                              {formatCurrency(s.received_cents - s.refunded_cents)}
                            </td>
                            <td
                              className={`budget-money ${saleOwing(s) > 0 && s.due_on && s.due_on < localDay() ? 'text-danger' : ''}`}
                              title={s.due_on ? `Due ${dateLabel(s.due_on)}` : undefined}
                            >
                              <span className="inline-flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5">
                                {saleOwing(s) > 0 && s.due_on && s.due_on < localDay() && <StatusIndicator tone="danger">Overdue</StatusIndicator>}
                                <span>{formatCurrency(saleOwing(s))}</span>
                              </span>
                            </td>
                            <td className="whitespace-nowrap"><SaleStatus state={s.status} /></td>
                            <td className="whitespace-nowrap">
                              {['draft', 'cancelled'].includes(s.status)
                                ? '—'
                                : <FulfilmentStatus state={s.fulfillment} />}
                            </td>
                          </tr>
                          {expanded === s.id && (
                            <tr>
                              <td colSpan={8} className="!p-0">
                                <SaleRowDetails id={s.id} projects={projects.data ?? []} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      ))}
                    </tbody>
                    {rows.length > 0 && (
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={3}>
                            Confirmed totals · AUD
                          </th>
                          <td className="budget-money">{formatCurrency(grossTotal)}</td>
                          <td className="budget-money">{formatCurrency(rowTotals.received)}</td>
                          <td className="budget-money">{formatCurrency(rowTotals.owing)}</td>
                          <td colSpan={2} className="text-xs font-normal">
                            Drafts and cancelled sales excluded
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                  {!rows.length && (
                    <div className="p-6">
                      <p className="font-semibold">
                        {selected.length ? 'No matching sales' : 'No sales yet'}
                      </p>
                      <p className="mt-1 text-sm text-ink/65">
                        {selected.length
                          ? 'Try another search or status.'
                          : 'Create a sale from a listing, or add a custom item or service.'}
                      </p>
                    </div>
                  )}
                </div>
                <TablePagination count={rows.length} page={currentPage} onPage={setPage} />
              </>
            )}
          </AppCard>
        </>
      )}
      {search.new && (
        <AppDialog
          title="New sale"
          wide
          onClose={() => void navigate({ search: { ...search, new: undefined } })}
        >
          <Suspense fallback={<p role="status">Loading sale editor…</p>}>
            <SaleEditor
              projectId={search.projectId}
              listingId={search.listingId}
              onCancel={() => void navigate({ search: { ...search, new: undefined } })}
              onSaved={(id) => void navigate({ search: { ...search, new: undefined, saleId: id } })}
            />
          </Suspense>
        </AppDialog>
      )}
    </div>
  )
}
export function SaleRowDetails({
  id,
  projects,
}: {
  id: string
  projects: { id: string; title: string }[]
}) {
  const search = salesRoute.useSearch()
  const detail = useQuery({
    queryKey: ['sale', id],
    queryFn: () => fetchSale(id),
    staleTime: 0,
    refetchOnMount: 'always',
  })
  const s = detail.data
  return (
    <div id={`sale-details-${id}`} className="table-row-details space-y-3 bg-cloud/40 p-4">
      <QueryFeedback query={detail} />
      {s && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">
              S-{s.number} · {s.customer_name}
            </h3>
            <Link
              to="/app/marketplace/sales"
              search={{ ...search, saleId: id }}
              className="ui-button ui-button--secondary"
            >
              Open sale
            </Link>
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {[
              ['Project', projects.find((p) => p.id === s.project_id)?.title ?? 'Personal'],
              ['Payment', salePaymentLabel(s)],
              ['Due', dateLabel(s.due_on)],
              ['Delivery', dateLabel(s.deliver_on)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-ink/65">{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <ul className="space-y-1 text-sm">
            {[...s.marketplace_sale_lines]
              .sort((a, b) => a.position - b.position)
              .map((line) => (
                <li key={line.id} className="flex justify-between gap-4">
                  <span>
                    {line.quantity} × {line.title}
                  </span>
                  <span className="tabular-nums whitespace-nowrap">
                    {formatCurrency(line.quantity * line.unit_price_cents)}
                  </span>
                </li>
              ))}
          </ul>
          {s.notes && <p className="whitespace-pre-wrap text-sm">{s.notes}</p>}
          {s.refunded_cents > 0 && (
            <p className="text-sm">Refunded: {formatCurrency(s.refunded_cents)}</p>
          )}
        </>
      )}
      {detail.isSuccess && !s && <p>This sale is unavailable.</p>}
    </div>
  )
}
function SaleDetail({ id, projects }: { id: string; projects: { id: string; title: string }[] }) {
  const client = useQueryClient(),
    navigate = salesRoute.useNavigate(),
    search = salesRoute.useSearch()
  const query = useQuery({ queryKey: ['sale', id], queryFn: () => fetchSale(id) })
  const events = useQuery({ queryKey: ['sale-events', id], queryFn: () => fetchSaleEvents(id) })
  const money = useQuery({ queryKey: ['wallet'], queryFn: fetchWalletEntries })
  const [command] = useState(createSaleCommand)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('')
  const [editor, setEditor] = useState<'edit' | 'repeat' | null>(null),
    [payment, setPayment] = useState<'payment' | 'refund' | null>(null),
    [cancel, setCancel] = useState(false)
  const [note, setNote] = useState(''),
    [existing, setExisting] = useState('')
  const s = query.data
  const refresh = async () => {
    await Promise.all(SALES_QUERY_KEYS.map((key) => client.invalidateQueries({ queryKey: [key] })))
  }
  async function act(action: SaleAction, data: Record<string, unknown> = {}) {
    if (!s || busy) return false
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await command(action, id, s.version, data)
      await refresh()
      setNotice('Sale updated.')
      return true
    } catch (e) {
      setError(featureError(e))
      return false
    } finally {
      setBusy(false)
    }
  }
  const back = (
    <Link
      to="/app/marketplace/sales"
      search={{ projectId: search.projectId, listingId: search.listingId, fundId: search.fundId }}
      className="inline-block min-h-11 py-2 text-sm underline"
    >
      Sales list
    </Link>
  )
  if (!s)
    return (
      <AppCard className="space-y-3">
        {back}
        <QueryFeedback query={query} />
        {query.isSuccess && <p>This sale is unavailable.</p>}
      </AppCard>
    )
  const lines = [...s.marketplace_sale_lines].sort((a, b) => a.position - b.position)
  const transactions = moneyRecords([], money.data ?? []).filter((r) => r.saleId === id)
  const candidates = (money.data ?? []).filter(
    (t) =>
      t.transactionRole === 'manual' &&
      t.direction === 'in' &&
      t.status === 'settled' &&
      !t.linkedSaleId &&
      !t.orderId &&
      !t.expenseId &&
      t.currencyCode === 'AUD' &&
      t.linkedProjectId === s.project_id &&
      (!t.linkedListingId || lines.some((l) => l.listing_id === t.linkedListingId)) &&
      t.totalCents <= saleOwing(s),
  )
  const active = s.status === 'confirmed' || s.status === 'completed'
  return (
    <div className="min-w-0 space-y-4">
      <AppCard className="space-y-4">
        {back}
        <SectionHeading
          level={1}
          title={`Sale S-${s.number}`}
          action={<SaleStatus state={s.status} pending={busy} />}
        />
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['Customer', s.customer_name],
            ['Sale date', dateLabel(s.sale_on)],
            ['Payment due', dateLabel(s.due_on)],
            ['Delivery date', dateLabel(s.deliver_on)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-ink/65">{label}</dt>
              <dd className="font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-3 text-sm">
          {s.project_id && (
            <Link
              to="/app/projects/$projectId/store"
              params={{ projectId: s.project_id }}
              className="underline"
            >
              {projects.find((p) => p.id === s.project_id)?.title ?? 'Project'}
            </Link>
          )}
          <Link
            to="/app/budgets"
            search={{ view: s.project_id ? `project:${s.project_id}` : undefined }}
            className="underline"
          >
            {s.project_id ? 'Project money' : 'Money overview'}
          </Link>
          <Link
            to="/app/wallet"
            search={{ saleId: id, projectId: s.project_id ?? undefined, scope: 'all' }}
            className="underline"
          >
            Sale activity
          </Link>
        </div>
        {s.notes && <p className="whitespace-pre-wrap text-sm">{s.notes}</p>}
        <div className="flex flex-wrap gap-2">
          {s.status === 'draft' && (
            <>
              <AppButton disabled={busy} onClick={() => void act('confirm')}>
                Confirm sale
              </AppButton>
              <AppButton variant="secondary" disabled={busy} onClick={() => setEditor('edit')}>
                Edit draft
              </AppButton>
            </>
          )}
          {s.status === 'confirmed' && s.fulfillment !== 'fulfilled' && (
            <>
              <AppButton
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void act('fulfil', {
                    fulfillment: s.fulfillment === 'unfulfilled' ? 'in_progress' : 'fulfilled',
                  })
                }
              >
                {s.fulfillment === 'unfulfilled' ? 'Start fulfilment' : 'Mark fulfilled'}
              </AppButton>
              {s.fulfillment === 'unfulfilled' && (
                <AppButton
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void act('fulfil', { fulfillment: 'fulfilled' })}
                >
                  Mark fulfilled
                </AppButton>
              )}
            </>
          )}
          {s.status === 'confirmed' && s.fulfillment === 'fulfilled' && !saleOwing(s) && (
            <AppButton disabled={busy} onClick={() => void act('complete')}>
              Complete sale
            </AppButton>
          )}
          <AppButton variant="ghost" disabled={busy} onClick={() => setEditor('repeat')}>
            Repeat sale
          </AppButton>
          {['draft', 'confirmed'].includes(s.status) && s.fulfillment !== 'fulfilled' && (
            <AppButton
              variant="ghost"
              disabled={busy || s.received_cents > s.refunded_cents}
              title={
                s.received_cents > s.refunded_cents
                  ? 'Record the refund before cancelling'
                  : undefined
              }
              onClick={() => setCancel(true)}
            >
              Cancel sale
            </AppButton>
          )}
        </div>
        {s.status === 'draft' ? (
          <p className="text-sm text-ink/65">
            Confirming fixes the sale details, reserves tracked stock and adds the amount owing to
            Money.
          </p>
        ) : (
          active && (
            <p className="text-sm text-ink/65">
              <FulfilmentStatus state={s.fulfillment} /> · <StatusIndicator tone={busy ? "neutral" : saleOwing(s) > 0 ? "warning" : s.refunded_cents > 0 || s.total_cents === 0 ? "neutral" : "success"}>{busy ? "Saving…" : salePaymentLabel(s)}</StatusIndicator>
            </p>
          )
        )}
        {busy && (
          <p role="status" className="text-sm">
            Saving…
          </p>
        )}
        {notice && (
          <p role="status" className="text-sm">
            {notice}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}{' '}
            <AppButton variant="ghost" onClick={() => void refresh()}>
              Reload sale
            </AppButton>
          </p>
        )}
      </AppCard>
      <AppCard className="min-w-0 space-y-3">
        <SectionHeading title="Items" />
        <div className="ui-ledger-shell" role="region" aria-label="Sale line items" tabIndex={0}>
          <table className="ui-budget-table min-w-[700px]">
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col" className="budget-money">
                  Qty
                </th>
                <th scope="col" className="budget-money">
                  Unit price
                </th>
                <th scope="col" className="budget-money">
                  Total
                </th>
                <th scope="col">Stock</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <th scope="row" className="text-left">
                    {l.listing_id ? (
                      <Link
                        to="/app/marketplace/listings/$listingId"
                        params={{ listingId: l.listing_id }}
                        className="underline"
                      >
                        {l.title}
                      </Link>
                    ) : (
                      l.title
                    )}
                  </th>
                  <td className="budget-money">{l.quantity}</td>
                  <td className="budget-money">{formatCurrency(l.unit_price_cents)}</td>
                  <td className="budget-money">
                    {formatCurrency(l.quantity * l.unit_price_cents)}
                  </td>
                  <td>
                    {l.stock_tracked ? (
                      s.status === 'cancelled' ? (
                        'Released'
                      ) : (
                        <div className="space-y-1">
                          <p className="text-sm">
                            {l.quantity - l.restocked_quantity}{' '}
                            {s.fulfillment === 'fulfilled' ? 'fulfilled' : 'reserved'}
                          </p>
                          {l.restocked_quantity > 0 && (
                            <p className="text-xs text-ink/65">
                              {l.restocked_quantity} returned to stock
                            </p>
                          )}
                          {active &&
                            s.fulfillment === 'fulfilled' &&
                            l.restocked_quantity < l.quantity && (
                              <ReturnStock
                                line={l}
                                busy={busy}
                                onReturn={(q) => act('restock', { line_id: l.id, quantity: q })}
                              />
                            )}
                        </div>
                      )
                    ) : (
                      'Not tracked'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={3}>
                  Total (AUD)
                </th>
                <td className="budget-money font-bold">{formatCurrency(s.total_cents)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
        {active && (
          <details className="text-sm">
            <summary className="cursor-pointer py-2 font-semibold">Item costs and margin</summary>
            <div className="ui-ledger-shell">
              <table className="ui-budget-table">
                <thead>
                  <tr>
                    <th scope="col">Item</th>
                    <th scope="col" className="budget-money">
                      Unit cost
                    </th>
                    <th scope="col" className="budget-money">
                      Cost of kept items
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map((l) => (
                    <tr key={l.id}>
                      <th scope="row">{l.title}</th>
                      <td className="budget-money">
                        <ItemCost
                          key={`${l.id}:${l.unit_cost_cents}`}
                          line={l}
                          busy={busy}
                          onSave={(cost) => act('cost', { line_id: l.id, unit_cost_cents: cost })}
                        />
                      </td>
                      <td className="budget-money">
                        {l.unit_cost_cents == null
                          ? '—'
                          : formatCurrency((l.quantity - l.restocked_quantity) * l.unit_cost_cents)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row" colSpan={2}>
                      Item margin
                    </th>
                    <td className="budget-money">
                      {s.cost_complete
                        ? formatCurrency(s.total_cents - s.refunded_cents - s.cost_cents)
                        : 'Costs incomplete'}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="py-2 text-xs text-ink/65">
              This margin excludes other project costs, fees and tax adjustments. Unit costs are
              estimates for sales analysis; record actual spending in Money. Returns and refunds are
              recorded separately.
            </p>
          </details>
        )}
      </AppCard>
      <AppCard className="min-w-0 space-y-4">
        <SectionHeading
          title="Payments"
          action={
            active && saleOwing(s) > 0 ? (
              <AppButton disabled={busy} onClick={() => setPayment('payment')}>
                Record payment
              </AppButton>
            ) : undefined
          }
        />
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Received', s.received_cents],
            ['Refunded', s.refunded_cents],
            ['Net received', s.received_cents - s.refunded_cents],
            ['Owing', saleOwing(s)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-sm text-ink/65">{label}</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(Number(value))}</dd>
            </div>
          ))}
        </dl>
        {s.status === 'draft' && (
          <p className="text-sm text-ink/65">Confirm the sale before recording payments.</p>
        )}
        {active && s.received_cents > s.refunded_cents && (
          <AppButton variant="secondary" disabled={busy} onClick={() => setPayment('refund')}>
            Record refund
          </AppButton>
        )}
        {active && saleOwing(s) > 0 && candidates.length > 0 && (
          <details>
            <summary className="cursor-pointer py-2 text-sm font-semibold">
              Link a payment already in Money
            </summary>
            <form
              className="flex flex-wrap items-end gap-3 py-2"
              onSubmit={(e) => {
                e.preventDefault()
                void act('link_payment', { transaction_id: existing }).then((ok) => {
                  if (ok) setExisting('')
                })
              }}
            >
              <FieldLabel>
                Received income
                <AppSelect required value={existing} onChange={(e) => setExisting(e.target.value)}>
                  <option value="">Choose an entry</option>
                  {candidates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.description} · {formatCurrency(t.totalCents)} ·{' '}
                      {new Date(t.occurredAt).toLocaleDateString('en-AU')}
                    </option>
                  ))}
                </AppSelect>
              </FieldLabel>
              <AppButton type="submit" variant="secondary" disabled={busy || !existing}>
                Link payment
              </AppButton>
            </form>
            <p className="text-xs text-ink/65">
              Links the existing entry and its receipts without recording it twice.
            </p>
          </details>
        )}
        <QueryFeedback query={money} />
        {money.isSuccess && <MoneyActivityTable rows={transactions} projects={projects} />}
      </AppCard>
      <AppCard className="space-y-3">
        <SectionHeading title="Notes and history" />
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault()
            void act('note', { note }).then((ok) => {
              if (ok) setNote('')
            })
          }}
        >
          <FieldLabel>
            Private note
            <AppTextarea
              required
              maxLength={2000}
              value={note}
              disabled={busy}
              placeholder="Delivery details, customer follow-up, return reason…"
              onChange={(e) => setNote(e.target.value)}
            />
          </FieldLabel>
          <AppButton type="submit" variant="secondary" disabled={busy || !note.trim()}>
            Add note
          </AppButton>
        </form>
        <QueryFeedback query={events} />
        <ol className="divide-y divide-border">
          {events.data?.map((e) => (
            <li key={e.id} className="py-3">
              <p className="whitespace-pre-wrap text-sm">{e.detail}</p>
              <time className="text-xs text-ink/60" dateTime={e.created_at}>
                {new Date(e.created_at).toLocaleString('en-AU')}
              </time>
            </li>
          ))}
        </ol>
        {events.data?.length === 100 && (
          <p className="text-xs text-ink/60">Showing the latest 100 changes.</p>
        )}
      </AppCard>
      {editor && (
        <AppDialog
          wide
          title={editor === 'edit' ? 'Edit draft' : 'Repeat sale'}
          onClose={() => setEditor(null)}
        >
          <Suspense fallback={<p role="status">Loading sale editor…</p>}>
            <SaleEditor
              sale={editor === 'edit' ? s : undefined}
              repeat={editor === 'repeat' ? s : undefined}
              onCancel={() => setEditor(null)}
              onSaved={(next) => {
                setEditor(null)
                void navigate({ search: { ...search, saleId: next } })
              }}
            />
          </Suspense>
        </AppDialog>
      )}
      {payment && (
        <AppDialog
          title={payment === 'refund' ? 'Record refund' : 'Record payment'}
          onClose={() => setPayment(null)}
        >
          <MoneyEntryForm
            salePayment={{
              saleId: id,
              version: s.version,
              kind: payment,
              maxAmountCents:
                payment === 'refund' ? s.received_cents - s.refunded_cents : saleOwing(s),
            }}
            onSaved={() => {
              setPayment(null)
              void refresh()
            }}
            onCancel={() => setPayment(null)}
          />
        </AppDialog>
      )}
      {cancel && (
        <AppDialog title="Cancel sale" onClose={() => setCancel(false)}>
          <p className="mb-4 text-sm">
            This removes the outstanding income and returns reserved items to available stock. The
            sale and its history remain on file.
          </p>
          <div className="flex flex-wrap gap-2">
            <AppButton
              disabled={busy}
              onClick={() =>
                void act('cancel').then((ok) => {
                  if (ok) setCancel(false)
                })
              }
            >
              Cancel sale
            </AppButton>
            <AppButton variant="secondary" disabled={busy} onClick={() => setCancel(false)}>
              Keep sale
            </AppButton>
          </div>
          {error && (
            <p role="alert" className="mt-3 text-sm text-danger">
              {error}
            </p>
          )}
        </AppDialog>
      )}
    </div>
  )
}
function ReturnStock({
  line,
  busy,
  onReturn,
}: {
  line: SaleLine
  busy: boolean
  onReturn: (quantity: number) => Promise<boolean>
}) {
  const [open, setOpen] = useState(false),
    [qty, setQty] = useState('1')
  return open ? (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        void onReturn(Number(qty)).then((ok) => {
          if (ok) setOpen(false)
        })
      }}
    >
      <FieldLabel>
        Returned quantity
        <AppInput
          type="number"
          min={1}
          max={line.quantity - line.restocked_quantity}
          step={1}
          required
          value={qty}
          disabled={busy}
          onChange={(e) => setQty(e.target.value)}
          className="w-20"
        />
      </FieldLabel>
      <AppButton type="submit" variant="secondary" disabled={busy}>
        Restock
      </AppButton>
      <AppButton type="button" variant="ghost" disabled={busy} onClick={() => setOpen(false)}>
        Cancel
      </AppButton>
    </form>
  ) : (
    <AppButton variant="ghost" disabled={busy} onClick={() => setOpen(true)}>
      Return to stock
    </AppButton>
  )
}

function ItemCost({
  line,
  busy,
  onSave,
}: {
  line: SaleLine
  busy: boolean
  onSave: (cost: number | null) => Promise<boolean>
}) {
  const [value, setValue] = useState(
      line.unit_cost_cents == null ? '' : String(line.unit_cost_cents / 100),
    ),
    [error, setError] = useState('')
  const changed = value !== (line.unit_cost_cents == null ? '' : String(line.unit_cost_cents / 100))
  return (
    <form
      className="space-y-1"
      onSubmit={(e) => {
        e.preventDefault()
        try {
          setError('')
          void onSave(value.trim() ? parseBudgetAmount(value) : null)
        } catch (err) {
          setError(featureError(err))
        }
      }}
    >
      <AppInput
        aria-label={`Unit cost for ${line.title}`}
        className="max-w-32 text-right"
        inputMode="decimal"
        placeholder="Not recorded"
        disabled={busy}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      {changed && (
        <AppButton type="submit" variant="ghost" disabled={busy}>
          Save cost
        </AppButton>
      )}
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </form>
  )
}

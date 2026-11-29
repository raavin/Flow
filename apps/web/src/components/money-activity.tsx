import { CostPayment } from './cost-payment'
import { Fragment, useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { TablePagination } from './table-pagination'
import { Link } from '@tanstack/react-router'
import { AppButton, AppCard, SectionHeading } from '@superapp/ui'
import { formatCurrency } from '@/lib/commerce'
import { cashTotals, type MoneyRecord } from '@/lib/money'
import { ExpenseReceipts } from './expense-receipts'
import { useAppStore } from '@/hooks/useAppStore'

export function ReceiptPanel({
  record,
  onClose,
  autoFocus = true,
}: {
  record: MoneyRecord
  onClose: () => void
  autoFocus?: boolean
}) {
  const { session } = useAppStore()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (autoFocus) ref.current?.focus()
  }, [record.id, autoFocus])
  return (
    <div ref={ref} tabIndex={-1} className="outline-none">
      <AppCard className="space-y-3">
        <SectionHeading
          title={`Receipts: ${record.title}`}
          action={
            <AppButton variant="ghost" onClick={onClose}>
              Close receipts
            </AppButton>
          }
        />
        {record.details ? (
          <details className="text-sm">
            <summary className="cursor-pointer font-semibold">Payment details</summary>
            <dl className="mt-2 grid gap-2 sm:grid-cols-2">
              {(record.saleId
                ? [
                    ['Reference', record.details.reference || '—'],
                    ['Amount', formatCurrency(record.amount, record.currency)],
                    [
                      'Record',
                      record.saleEntryKind === 'refund'
                        ? 'Refund'
                        : record.saleEntryKind === 'receivable'
                          ? 'Amount owing'
                          : 'Payment received',
                    ],
                  ]
                : [
                    ['Reference', record.details.reference || '—'],
                    ['Source', record.details.source],
                    ['Subtotal', formatCurrency(record.details.subtotal, record.currency)],
                    ['Tax', formatCurrency(record.details.tax, record.currency)],
                    ['Fees', formatCurrency(record.details.fee, record.currency)],
                    ['Net', formatCurrency(record.details.net, record.currency)],
                  ]
              ).map(([label, value]) => (
                <div key={label} className="flex justify-between gap-3 border-b border-border py-1">
                  <dt className="text-ink/65">{label}</dt>
                  <dd className="min-w-0 break-all tabular-nums">{value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null}
        {session ? (
          <ExpenseReceipts key={record.id} target={record.target} ownerId={session.user.id} />
        ) : null}
      </AppCard>
    </div>
  )
}
export function MoneyActivityTable({
  rows,
  projects,
  onEdit,
  onDelete,
  busy = false,
}: {
  rows: MoneyRecord[]
  projects: { id: string; title: string }[]
  onEdit?: (record: MoneyRecord) => void
  onDelete?: (record: MoneyRecord) => Promise<void>
  busy?: boolean
}) {
  const [receiptId, setReceiptId] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const currentPage = Math.min(page, Math.max(0, Math.ceil(rows.length / 25) - 1))
  const totals = cashTotals(rows)
  const toggle = (id: string) => setReceiptId((current) => (current === id ? null : id))
  return (
    <div className="space-y-3 min-w-0">
      <div
        role="region"
        aria-label="Money activity table"
        tabIndex={0}
        className="ui-ledger-shell relative"
      >
        <table className="ui-budget-table min-w-[840px]">
          <caption className="sr-only">Expenses and income</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Description</th>
              <th scope="col">Project</th>
              <th scope="col" className="budget-money">
                Money in
              </th>
              <th scope="col" className="budget-money">
                Money out
              </th>
              <th scope="col">Status</th>
              <th scope="col">Actions</th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(currentPage * 25, currentPage * 25 + 25).map((row) => (
              <Fragment key={row.id}>
                <tr
                  className="cursor-pointer"
                  onClick={(e) => {
                    if (!(e.target as Element).closest('a,button,input,select')) toggle(row.id)
                  }}
                >
                  <td className="whitespace-nowrap">
                    {row.date ? new Date(`${row.date}T12:00:00`).toLocaleDateString('en-AU') : '—'}
                  </td>
                  <th scope="row" className="text-left font-normal">
                    <button
                      type="button"
                      className="budget-drill"
                      aria-label={`Details for ${row.title || 'Untitled record'}`}
                      aria-expanded={receiptId === row.id}
                      aria-controls={`money-details-${row.id}`}
                      onClick={() => toggle(row.id)}
                    >
                      <span className="table-truncate" title={row.title}>
                        {row.title || 'Untitled record'}
                      </span>
                      {receiptId === row.id ? (
                        <ChevronDown size={16} />
                      ) : (
                        <ChevronRight size={16} />
                      )}
                    </button>
                  </th>
                  <td>
                    {row.projectId ? (
                      <Link
                        to="/app/projects/$projectId/budget"
                        params={{ projectId: row.projectId }}
                        className="table-truncate underline"
                      >
                        {projects.find((p) => p.id === row.projectId)?.title ?? 'Open project'}
                      </Link>
                    ) : (
                      <span className="text-ink/60">No project</span>
                    )}
                  </td>
                  <td className="budget-money">
                    {row.direction === 'in' ? formatCurrency(row.amount, row.currency) : '—'}
                  </td>
                  <td className="budget-money">
                    {row.direction === 'out' ? formatCurrency(row.amount, row.currency) : '—'}
                  </td>
                  <td className="whitespace-nowrap">
                    {row.status === 'pending'
                      ? row.direction === 'in'
                        ? 'Expected'
                        : 'Unpaid'
                      : row.status === 'paid' && row.direction === 'in'
                        ? 'Received'
                        : row.status.charAt(0).toUpperCase() + row.status.slice(1)}
                  </td>
                  <td className="budget-actions">
                    <CostPayment record={row} />
                    <AppButton
                      variant="ghost"
                      aria-expanded={receiptId === row.id}
                      onClick={() => toggle(row.id)}
                    >
                      Receipts
                    </AppButton>
                    {row.editable && onEdit ? (
                      <AppButton variant="ghost" disabled={busy} onClick={() => onEdit(row)}>
                        Edit
                      </AppButton>
                    ) : null}
                    {row.editable && onDelete ? (
                      deleting === row.id ? (
                        <>
                          <AppButton
                            variant="secondary"
                            disabled={busy}
                            onClick={() => {
                              void onDelete(row)
                                .then(() => setDeleting(null))
                                .catch(() => {})
                            }}
                          >
                            Confirm delete
                          </AppButton>
                          <AppButton
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setDeleting(null)}
                          >
                            Cancel
                          </AppButton>
                        </>
                      ) : (
                        <AppButton
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setDeleting(row.id)}
                        >
                          Delete
                        </AppButton>
                      )
                    ) : null}
                  </td>
                </tr>
                {receiptId === row.id && (
                  <tr>
                    <td colSpan={7} className="!p-0">
                      <div
                        id={`money-details-${row.id}`}
                        className="table-row-details space-y-3 p-4 bg-cloud/40"
                      >
                        <div className="flex flex-wrap gap-3 text-sm">
                          {row.counterparty && <span>{row.counterparty}</span>}
                          {row.saleId && (
                            <Link
                              to="/app/marketplace/sales"
                              search={{ saleId: row.saleId }}
                              className="underline"
                            >
                              View sale
                            </Link>
                          )}
                          {row.listingId && (
                            <Link
                              to="/app/marketplace/listings/$listingId"
                              params={{ listingId: row.listingId }}
                              className="underline"
                            >
                              View listing
                            </Link>
                          )}
                        </div>
                        <ReceiptPanel
                          autoFocus={false}
                          record={row}
                          onClose={() => setReceiptId(null)}
                        />
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
          {totals.length > 0 && (
            <tfoot>
              {totals.map((total) => (
                <tr key={total.currency}>
                  <th scope="row" colSpan={3}>
                    Cash totals · {total.currency}
                  </th>
                  <td className="budget-money">{formatCurrency(total.incoming, total.currency)}</td>
                  <td className="budget-money">{formatCurrency(total.outgoing, total.currency)}</td>
                  <td colSpan={2} className="text-xs font-normal">
                    Paid and received only
                  </td>
                </tr>
              ))}
            </tfoot>
          )}
        </table>
        {!rows.length ? (
          <p className="p-4 text-sm text-ink/65">No entries match these filters.</p>
        ) : null}
      </div>
      {rows.length > 0 && (
        <p className="text-xs text-ink/65">
          Cash totals cover all matching records, across every page. Unpaid entries and costs with
          separate payment records are excluded.
        </p>
      )}
      <TablePagination count={rows.length} page={currentPage} onPage={setPage} />
    </div>
  )
}

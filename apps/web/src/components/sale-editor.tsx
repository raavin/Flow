import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, AppSelect, AppTextarea, FieldLabel } from '@superapp/ui'
import { useAppStore } from '@/hooks/useAppStore'
import {
  fetchBusinessListings,
  fetchMarketplaceProjects,
  type ListingDetail,
} from '@/lib/marketplace'
import {
  createSaleCommand,
  draftTotals,
  fetchInventory,
  saleLineInput,
  SALES_QUERY_KEYS,
  type DraftLine,
  type Inventory,
  type Sale,
} from '@/lib/sales'
import { formatCurrency } from '@/lib/commerce'
import { localDay } from '@/lib/money'
import { featureError } from '@/lib/supplier-requests'
import { QueryFeedback } from './request-feedback'

const emptyLine = (): DraftLine => ({
  key: crypto.randomUUID(),
  listingId: '',
  title: '',
  quantity: '1',
  price: '',
  cost: '',
})
function fromListing(listing: ListingDetail, stock?: Inventory): DraftLine {
  return {
    key: crypto.randomUUID(),
    listingId: listing.id,
    title: listing.title,
    quantity: '1',
    price: listing.pricing_mode === 'quote' ? '' : String(listing.price_cents / 100),
    cost: stock?.unit_cost_cents == null ? '' : String(stock.unit_cost_cents / 100),
  }
}
export function SaleEditor({
  sale,
  repeat,
  projectId,
  listingId,
  onSaved,
  onCancel,
}: {
  sale?: Sale
  repeat?: Sale
  projectId?: string
  listingId?: string
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const owner = useAppStore().session?.user.id ?? ''
  const listings = useQuery({
    queryKey: ['business-listings', owner],
    queryFn: () => fetchBusinessListings(owner),
    enabled: !!owner,
  })
  const projects = useQuery({
    queryKey: ['marketplace-projects', owner],
    queryFn: () => fetchMarketplaceProjects(owner),
    enabled: !!owner,
  })
  const stock = useQuery({
    queryKey: ['inventory', owner],
    queryFn: () => fetchInventory(owner),
    enabled: !!owner,
  })
  if (!listings.isSuccess || !projects.isSuccess || !stock.isSuccess)
    return (
      <div className="space-y-3">
        <QueryFeedback query={listings} />
        <QueryFeedback query={projects} />
        <QueryFeedback query={stock} />
      </div>
    )
  return (
    <SaleDraftForm
      sale={sale}
      repeat={repeat}
      projectId={projectId}
      listingId={listingId}
      listings={listings.data}
      projects={projects.data}
      inventory={stock.data}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  )
}
export function SaleDraftForm({
  sale,
  repeat,
  projectId,
  listingId,
  listings,
  projects,
  inventory,
  onSaved,
  onCancel,
}: {
  sale?: Sale
  repeat?: Sale
  projectId?: string
  listingId?: string
  listings: ListingDetail[]
  projects: { id: string; title: string }[]
  inventory: Inventory[]
  onSaved: (id: string) => void
  onCancel: () => void
}) {
  const client = useQueryClient()
  const [command] = useState(createSaleCommand)
  const [id] = useState(() => sale?.id ?? crypto.randomUUID())
  const listing = listings.find((l) => l.id === listingId)
  const [project, setProject] = useState(
    sale?.project_id ?? repeat?.project_id ?? projectId ?? listing?.workspace_project_id ?? '',
  )
  const [customer, setCustomer] = useState(sale?.customer_name ?? repeat?.customer_name ?? '')
  const [date, setDate] = useState(sale?.sale_on ?? localDay())
  const [due, setDue] = useState(sale?.due_on ?? '')
  const [delivery, setDelivery] = useState(sale?.deliver_on ?? '')
  const [notes, setNotes] = useState(sale?.notes ?? '')
  const [lines, setLines] = useState<DraftLine[]>(() =>
    sale
      ? [...sale.marketplace_sale_lines]
          .sort((a, b) => a.position - b.position)
          .map((l) => ({
            key: l.id,
            listingId: l.listing_id ?? '',
            title: l.title,
            quantity: String(l.quantity),
            price: String(l.unit_price_cents / 100),
            cost: l.unit_cost_cents == null ? '' : String(l.unit_cost_cents / 100),
          }))
      : repeat
        ? [...repeat.marketplace_sale_lines]
            .sort((a, b) => a.position - b.position)
            .map((l) => {
              const current = listings.find((item) => item.id === l.listing_id)
              return current
                ? {
                    ...fromListing(
                      current,
                      inventory.find((i) => i.listing_id === current.id),
                    ),
                    quantity: String(l.quantity),
                  }
                : {
                    ...emptyLine(),
                    title: l.title,
                    quantity: String(l.quantity),
                    price: String(l.unit_price_cents / 100),
                  }
            })
        : listing
          ? [
              fromListing(
                listing,
                inventory.find((i) => i.listing_id === listing.id),
              ),
            ]
          : [emptyLine()],
  )
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  let totals: ReturnType<typeof draftTotals> | null = null
  try {
    totals = draftTotals(lines)
  } catch {
    /* Incomplete rows remain editable. */
  }
  function patch(key: string, values: Partial<DraftLine>) {
    setLines((old) => old.map((l) => (l.key === key ? { ...l, ...values } : l)))
  }
  async function save() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      draftTotals(lines)
      await command('save', id, sale?.version ?? 0, {
        customer_name: customer.trim(),
        project_id: project || null,
        sale_on: date,
        due_on: due || null,
        deliver_on: delivery || null,
        notes: notes.trim(),
        lines: lines.map(saleLineInput),
      })
      for (const key of SALES_QUERY_KEYS) void client.invalidateQueries({ queryKey: [key] })
      onSaved(id)
    } catch (e) {
      setError(featureError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      className="min-w-0 space-y-4"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      {repeat && (
        <p className="text-sm text-ink/65">
          This is a new draft using current listing prices. Check the quantities and agreed prices.
        </p>
      )}
      <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <FieldLabel>
          Customer
          <AppInput
            autoFocus
            required
            maxLength={200}
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
          />
        </FieldLabel>
        <FieldLabel>
          Project
          <AppSelect value={project} onChange={(e) => setProject(e.target.value)}>
            <option value="">Personal money</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </AppSelect>
        </FieldLabel>
        <FieldLabel>
          Sale date
          <AppInput required type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </FieldLabel>
        <FieldLabel>
          Payment due (optional)
          <AppInput type="date" value={due} onChange={(e) => setDue(e.target.value)} />
        </FieldLabel>
        <FieldLabel>
          Delivery date (optional)
          <AppInput type="date" value={delivery} onChange={(e) => setDelivery(e.target.value)} />
        </FieldLabel>
      </fieldset>
      <p className="text-sm text-ink/65">
        All amounts are in AUD. Enter the agreed price, including any tax. Item costs are optional
        and private.
      </p>
      <div className="ui-ledger-shell" role="region" aria-label="Sale items" tabIndex={0}>
        <table className="ui-data-table ui-budget-table min-w-[760px]">
          <thead>
            <tr>
              <th scope="col">Item</th>
              <th scope="col" className="w-24">
                Qty
              </th>
              <th scope="col" className="w-32">
                Unit price
              </th>
              <th scope="col" className="w-32">
                Unit cost
              </th>
              <th scope="col" className="budget-money">
                Total
              </th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => {
              const stock = inventory.find((i) => i.listing_id === line.listingId)
              let total: string = '—'
              try {
                const l = saleLineInput(line)
                total = formatCurrency(l.quantity * l.unit_price_cents)
              } catch {
                /* Draft */
              }
              return (
                <tr key={line.key} className="align-top">
                  <td className="min-w-[230px] space-y-2">
                    <AppSelect
                      aria-label={`Listing for item ${index + 1}`}
                      value={line.listingId}
                      disabled={busy}
                      onChange={(e) => {
                        const l = listings.find((l) => l.id === e.target.value)
                        patch(
                          line.key,
                          l
                            ? {
                                ...fromListing(
                                  l,
                                  inventory.find((i) => i.listing_id === l.id),
                                ),
                                key: line.key,
                              }
                            : { listingId: '', title: '' },
                        )
                      }}
                    >
                      <option value="">Custom item or service</option>
                      {listings.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.title}
                          {!l.is_published ? ' (draft)' : ''}
                        </option>
                      ))}
                    </AppSelect>
                    <AppInput
                      required
                      maxLength={200}
                      aria-label={`Item ${index + 1} name`}
                      value={line.title}
                      disabled={busy}
                      placeholder="Item or service"
                      onChange={(e) => patch(line.key, { title: e.target.value })}
                    />
                    {stock?.enabled && (
                      <p className="text-xs text-ink/65">{stock.available} available</p>
                    )}
                  </td>
                  <td>
                    <AppInput
                      aria-label={`Item ${index + 1} quantity`}
                      required
                      inputMode="numeric"
                      value={line.quantity}
                      disabled={busy}
                      onChange={(e) => patch(line.key, { quantity: e.target.value })}
                    />
                  </td>
                  <td>
                    <AppInput
                      aria-label={`Item ${index + 1} unit price`}
                      required
                      inputMode="decimal"
                      value={line.price}
                      disabled={busy}
                      placeholder="0.00"
                      onChange={(e) => patch(line.key, { price: e.target.value })}
                    />
                  </td>
                  <td>
                    <AppInput
                      aria-label={`Item ${index + 1} unit cost`}
                      inputMode="decimal"
                      value={line.cost}
                      disabled={busy}
                      placeholder="Optional"
                      onChange={(e) => patch(line.key, { cost: e.target.value })}
                    />
                  </td>
                  <td className="budget-money">{total}</td>
                  <td>
                    <AppButton
                      type="button"
                      variant="ghost"
                      disabled={busy || lines.length === 1}
                      aria-label={`Remove item ${index + 1}`}
                      onClick={() => setLines((old) => old.filter((l) => l.key !== line.key))}
                    >
                      Remove
                    </AppButton>
                  </td>
                </tr>
              )
            })}
            <tr>
              <td colSpan={4}>
                <AppButton
                  type="button"
                  variant="ghost"
                  disabled={busy || lines.length >= 50}
                  onClick={() => setLines((old) => [...old, emptyLine()])}
                >
                  + Add item
                </AppButton>
              </td>
              <td className="budget-money font-bold">
                {totals ? formatCurrency(totals.total) : '—'}
              </td>
              <td />
            </tr>
          </tbody>
        </table>
      </div>
      <FieldLabel>
        Notes (optional)
        <AppTextarea
          maxLength={5000}
          disabled={busy}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </FieldLabel>
      <p className="text-sm text-ink/65">
        Saving a draft does not reserve stock or record income. Confirm it when the customer agrees.
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <AppButton type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save draft'}
        </AppButton>
        <AppButton type="button" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </AppButton>
      </div>
    </form>
  )
}

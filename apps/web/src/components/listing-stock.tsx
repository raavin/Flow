import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppInput, FieldLabel } from '@superapp/ui'
import { fetchStockEvents, saveInventory, type Inventory } from '@/lib/sales'
import { parseBudgetAmount } from '@/lib/budget'
import { featureError } from '@/lib/supplier-requests'
import { QueryFeedback } from './request-feedback'
export function ListingStock({
  listingId,
  inventory,
  onSaved,
}: {
  listingId: string
  inventory?: Inventory
  onSaved: () => void
}) {
  const client = useQueryClient()
  const history = useQuery({
    queryKey: ['stock-events', listingId],
    queryFn: () => fetchStockEvents(listingId),
  })
  const [enabled, setEnabled] = useState(inventory?.enabled ?? true),
    [available, setAvailable] = useState(String(inventory?.available ?? 0)),
    [cost, setCost] = useState(
      inventory?.unit_cost_cents == null ? '' : String(inventory.unit_cost_cents / 100),
    ),
    [reason, setReason] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const [requests] = useState(() => new Map<string, string>())
  async function submit() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!/^\d+$/.test(available) || Number(available) > 1000000)
        throw new Error('Enter a whole stock count from 0 to 1,000,000.')
      const input = {
        listingId,
        version: inventory?.version ?? 0,
        enabled,
        available: Number(available),
        cost: cost.trim() ? parseBudgetAmount(cost) : null,
        reason: reason.trim(),
      }
      const key = JSON.stringify(input)
      if (!requests.has(key)) requests.set(key, crypto.randomUUID())
      await saveInventory({ ...input, request: requests.get(key)! })
      void client.invalidateQueries({ queryKey: ['inventory'] })
      void client.invalidateQueries({ queryKey: ['stock-events'] })
      onSaved()
    } catch (e) {
      setError(featureError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-5">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <fieldset disabled={busy} className="space-y-3">
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Track stock
          </label>
          <p className="text-sm text-ink/65">
            Available stock excludes items already reserved for confirmed sales. Cancelling a sale
            returns its reserved items.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <FieldLabel>
              Available quantity
              <AppInput
                inputMode="numeric"
                required
                value={available}
                onChange={(e) => setAvailable(e.target.value)}
              />
            </FieldLabel>
            <FieldLabel>
              Default unit cost (AUD)
              <AppInput
                inputMode="decimal"
                placeholder="Optional"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
              />
            </FieldLabel>
          </div>
          <FieldLabel>
            Reason for change
            <AppInput
              required
              maxLength={200}
              placeholder="Stock count, new stock, damaged item…"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FieldLabel>
        </fieldset>
        {error && <p role="alert" className="text-danger">{error}</p>}
        <AppButton type="submit" disabled={busy}>
          {busy ? 'Saving…' : 'Save stock'}
        </AppButton>
      </form>
      <details>
        <summary className="cursor-pointer py-2 font-semibold">Recent stock changes</summary>
        <QueryFeedback query={history} />
        <ul className="divide-y divide-border">
          {history.data?.map((event) => (
            <li key={event.id} className="py-3 text-sm">
              <div className="flex justify-between gap-3">
                <span>{event.reason}</span>
                <span className="tabular-nums">
                  {event.quantity_change > 0 ? '+' : ''}
                  {event.quantity_change}
                </span>
              </div>
              <p className="text-xs text-ink/65">
                {new Date(event.created_at).toLocaleString('en-AU')}
                {event.sale_id && (
                  <>
                    {' '}
                    ·{' '}
                    <Link
                      to="/app/marketplace/sales"
                      search={{ saleId: event.sale_id }}
                      className="underline"
                    >
                      View sale
                    </Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
        {history.isSuccess && !history.data.length && (
          <p className="py-2 text-sm text-ink/65">No changes yet.</p>
        )}
      </details>
    </div>
  )
}

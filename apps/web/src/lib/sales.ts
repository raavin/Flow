import { queryClient } from './query-client'
import { supabase } from './supabase'
import { assertBudgetAmount, parseBudgetAmount } from './budget'

export type SaleLine = {
  id: string
  sale_id: string
  listing_id: string | null
  title: string
  kind: string
  quantity: number
  unit_price_cents: number
  unit_cost_cents: number | null
  stock_tracked: boolean
  restocked_quantity: number
  position: number
}
export type Sale = {
  id: string
  number: number
  project_id: string | null
  customer_name: string
  status: 'draft' | 'confirmed' | 'completed' | 'cancelled'
  fulfillment: 'unfulfilled' | 'in_progress' | 'fulfilled'
  currency_code: string
  sale_on: string
  due_on: string | null
  deliver_on: string | null
  notes: string
  total_cents: number
  received_cents: number
  refunded_cents: number
  cost_cents: number
  cost_complete: boolean
  version: number
  created_at: string
  marketplace_sale_lines: SaleLine[]
}
export type Inventory = {
  listing_id: string
  enabled: boolean
  available: number
  unit_cost_cents: number | null
  version: number
}
export type SaleEvent = { id: string; action: string; detail: string; created_at: string }
export type StockEvent = {
  id: string
  sale_id: string | null
  quantity_change: number
  reason: string
  created_at: string
}
export type SaleAction =
  | 'save'
  | 'confirm'
  | 'payment'
  | 'refund'
  | 'link_payment'
  | 'fulfil'
  | 'complete'
  | 'cancel'
  | 'restock'
  | 'cost'
  | 'note'
export const SALE_STATUS = {
  draft: 'Draft',
  confirmed: 'Open',
  completed: 'Completed',
  cancelled: 'Cancelled',
}
export const FULFILLMENT = {
  unfulfilled: 'To fulfil',
  in_progress: 'In progress',
  fulfilled: 'Fulfilled',
}
export const saleOwing = (sale: Pick<Sale, 'status' | 'total_cents' | 'received_cents'>) =>
  sale.status === 'confirmed' || sale.status === 'completed'
    ? Math.max(0, sale.total_cents - sale.received_cents)
    : 0
export function salePaymentLabel(
  sale: Pick<Sale, 'status' | 'total_cents' | 'received_cents' | 'refunded_cents'>,
) {
  if (sale.status === 'draft') return 'Not confirmed'
  if (sale.total_cents === 0) return 'Free'
  if (sale.refunded_cents > 0)
    return sale.refunded_cents === sale.total_cents ? 'Refunded' : 'Part refunded'
  if (!sale.received_cents) return 'Unpaid'
  return sale.received_cents >= sale.total_cents ? 'Paid' : 'Part paid'
}
export function saleSummary(sales: SaleOverview[]) {
  return sales
    .filter((s) => s.status !== 'draft' && s.status !== 'cancelled')
    .reduce(
      (sum, s) => ({
        sales: sum.sales + s.total_cents - s.refunded_cents,
        received: sum.received + s.received_cents - s.refunded_cents,
        owing: sum.owing + saleOwing(s),
        toFulfil: sum.toFulfil + (s.fulfillment !== 'fulfilled' ? 1 : 0),
      }),
      { sales: 0, received: 0, owing: 0, toFulfil: 0 },
    )
}
export type DraftLine = {
  key: string
  listingId: string
  title: string
  quantity: string
  price: string
  cost: string
}
export function saleLineInput(line: DraftLine) {
  if (!line.title.trim()) throw new Error('Enter a name for each item.')
  if (!/^\d+$/.test(line.quantity) || Number(line.quantity) < 1 || Number(line.quantity) > 100000)
    throw new Error('Quantity must be a whole number from 1 to 100,000.')
  if (!line.price.trim()) throw new Error('Enter a price, or zero for a free item.')
  const quantity = Number(line.quantity),
    price = parseBudgetAmount(line.price),
    cost = line.cost.trim() ? parseBudgetAmount(line.cost) : null
  assertBudgetAmount(quantity * price)
  if (cost !== null) assertBudgetAmount(quantity * cost)
  return {
    listing_id: line.listingId || null,
    title: line.title.trim(),
    quantity,
    unit_price_cents: price,
    unit_cost_cents: cost,
  }
}
export function draftTotals(lines: DraftLine[]) {
  const values = lines.map(saleLineInput)
  const total = values.reduce((s, l) => s + l.quantity * l.unit_price_cents, 0)
  const cost = values.reduce((s, l) => s + l.quantity * (l.unit_cost_cents ?? 0), 0)
  assertBudgetAmount(total)
  assertBudgetAmount(cost)
  return { total, cost, complete: values.every((l) => l.unit_cost_cents !== null) }
}

export type SaleOverview = Pick<
  Sale,
  | 'id'
  | 'number'
  | 'project_id'
  | 'customer_name'
  | 'status'
  | 'fulfillment'
  | 'currency_code'
  | 'sale_on'
  | 'due_on'
  | 'total_cents'
  | 'received_cents'
  | 'refunded_cents'
> & { marketplace_sale_lines: Pick<SaleLine, 'listing_id' | 'title'>[] }

export async function fetchSales(ownerId: string): Promise<SaleOverview[]> {
  if (!supabase || !ownerId) return []
  const rows: SaleOverview[] = []
  // Page the API as well as the table so totals never silently stop at Supabase's row limit.
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase
      .from('marketplace_sales')
      .select(
        'id,number,project_id,customer_name,status,fulfillment,currency_code,sale_on,due_on,total_cents,received_cents,refunded_cents,marketplace_sale_lines(listing_id,title)',
      )
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false })
      .order('id')
      .range(start, start + 499)
    if (error) throw error
    rows.push(...(data as SaleOverview[]))
    if (data.length < 500) return rows
  }
}
export async function fetchSale(id: string): Promise<Sale | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('marketplace_sales')
    .select('*,marketplace_sale_lines(*)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data as Sale | null
}
export async function fetchInventory(ownerId: string): Promise<Inventory[]> {
  if (!supabase || !ownerId) return []
  const rows: Inventory[] = []
  for (let start = 0; ; start += 500) {
    const { data, error } = await supabase
      .from('marketplace_inventory')
      .select('listing_id,enabled,available,unit_cost_cents,version')
      .eq('owner_id', ownerId)
      .order('listing_id')
      .range(start, start + 499)
    if (error) throw error
    rows.push(...(data as Inventory[]))
    if (data.length < 500) return rows
  }
}
export async function fetchSaleEvents(id: string): Promise<SaleEvent[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('marketplace_sale_events')
    .select('id,action,detail,created_at')
    .eq('sale_id', id)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return data
}
export async function fetchStockEvents(id: string): Promise<StockEvent[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('marketplace_stock_events')
    .select('id,sale_id,quantity_change,reason,created_at')
    .eq('listing_id', id)
    .order('created_at', { ascending: false })
    .limit(100)
  if (error) throw error
  return data
}
// The same failed/unknown response can safely be retried. A changed input gets a new key.
export function createSaleCommand() {
  const requests = new Map<string, string>()
  return async (
    action: SaleAction,
    id: string,
    version: number,
    data: Record<string, unknown> = {},
  ) => {
    if (!supabase) throw new Error('Sign in to manage sales.')
    const key = JSON.stringify([action, id, version, data])
    if (!requests.has(key)) requests.set(key, crypto.randomUUID())
    const { data: result, error } = await supabase.rpc('manage_marketplace_sale', {
      p_action: action,
      p_id: id,
      p_version: version,
      p_data: data,
      p_request: requests.get(key),
    })
    if (error) throw error
    void queryClient.invalidateQueries({ queryKey: ['calendar-linked'] })
    return result as string
  }
}
export async function saveInventory(input: {
  listingId: string
  version: number
  enabled: boolean
  available: number
  cost: number | null
  reason: string
  request: string
}) {
  if (!supabase) throw new Error('Sign in to update stock.')
  const { error } = await supabase.rpc('set_marketplace_inventory', {
    p_listing: input.listingId,
    p_version: input.version,
    p_enabled: input.enabled,
    p_available: input.available,
    p_cost: input.cost,
    p_reason: input.reason,
    p_request: input.request,
  })
  if (error) throw error
}
export const SALES_QUERY_KEYS = [
  'sales',
  'sale',
  'sale-events',
  'inventory',
  'stock-events',
  'wallet',
  'expenses',
  'projects',
  'project-detail',
]

export async function fetchListingInventory(listingId: string): Promise<Inventory | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('marketplace_inventory')
    .select('listing_id,enabled,available,unit_cost_cents,version')
    .eq('listing_id', listingId)
    .maybeSingle()
  if (error) throw error
  return data ?? null
}

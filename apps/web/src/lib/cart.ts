import { queryClient } from './query-client'
import { optimisticWrite, editRows, removeRows } from './optimistic'
import type { CartItem, MarketplaceKind, PricingMode } from '@superapp/types'
import { supabase } from './supabase'

type CartItemRow = {
  id: string
  listing_id: string
  linked_project_id: string | null
  order_id: string | null
  quantity: number
  booking_note: string | null
  booking_date: string | null
  split_with: string[]
  status: 'draft' | 'ordered' | 'removed'
  marketplace_listings:
    | {
        id: string
        owner_id: string | null
        title: string
        kind: MarketplaceKind
        pricing_mode: PricingMode
        category: string
        price_label: string
        price_cents: number
        currency_code: string
        sku: string | null
        tax_rate_basis_points: number
        workspace_project_id: string | null
      }
    | {
        id: string
        owner_id: string | null
        title: string
        kind: MarketplaceKind
        pricing_mode: PricingMode
        category: string
        price_label: string
        price_cents: number
        currency_code: string
        sku: string | null
        tax_rate_basis_points: number
        workspace_project_id: string | null
      }[]
    | null
}

export async function fetchCartItems(options?: { status?: CartItem['status'] }) {
  if (!supabase) return []
  let query = supabase
    .from('cart_items')
    .select(
      'id, listing_id, linked_project_id, order_id, quantity, booking_note, booking_date, split_with, status, marketplace_listings(id, owner_id, title, kind, category, price_label, price_cents, pricing_mode, currency_code, sku, tax_rate_basis_points, workspace_project_id)',
    )
    .order('created_at', { ascending: false })

  if (options?.status) {
    query = query.eq('status', options.status)
  }

  const { data, error } = await query
  if (error) throw error

  return ((data as CartItemRow[]) ?? []).map(mapCartItem)
}

export async function fetchCartCount() {
  if (!supabase) return 0
  const { count, error } = await supabase
    .from('cart_items')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'draft')
  if (error) throw error
  return count ?? 0
}

export async function addToCart(input: {
  ownerId: string
  listingId: string
  linkedProjectId?: string | null
  bookingDate?: string | null
  bookingNote?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')

  const { error } = await supabase.rpc('save_marketplace_item', {
    p_listing_id: input.listingId,
    p_project_id: input.linkedProjectId ?? null,
    p_note: input.bookingNote ?? null,
    p_date: input.bookingDate ?? null,
  })
  if (error) throw error
  void queryClient.invalidateQueries({ queryKey: ['browsing-state'] })
}

export async function updateCartItem(input: {
  cartItemId: string
  quantity?: number
  linkedProjectId?: string | null
  bookingDate?: string | null
  bookingNote?: string | null
}) {
  return optimisticWrite(
    'cart:' + input.cartItemId,
    [
      editRows(['cart'], input.cartItemId, {
        ...input,
        quantity:
          input.quantity === undefined ? undefined : Math.max(1, Math.floor(input.quantity)),
      }),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const payload: Record<string, unknown> = {}
      if (typeof input.quantity === 'number')
        payload.quantity = Math.max(1, Math.floor(input.quantity))
      if (input.linkedProjectId !== undefined) payload.linked_project_id = input.linkedProjectId
      if (input.bookingDate !== undefined) payload.booking_date = input.bookingDate
      if (input.bookingNote !== undefined) payload.booking_note = input.bookingNote
      const { error } = await supabase.from('cart_items').update(payload).eq('id', input.cartItemId)
      if (error) throw error
      void queryClient.invalidateQueries({ queryKey: ['browsing-state'] })
    },
  )
}

export async function removeCartItem(cartItemId: string) {
  return optimisticWrite('cart:' + cartItemId, [removeRows(['cart'], cartItemId)], async () => {
    if (!supabase) throw new Error('Supabase is not configured.')
    const { error } = await supabase
      .from('cart_items')
      .update({ status: 'removed' })
      .eq('id', cartItemId)
    if (error) throw error
    void queryClient.invalidateQueries({ queryKey: ['browsing-state'] })
  })
}

function mapCartItem(item: CartItemRow): CartItem {
  const listing = Array.isArray(item.marketplace_listings)
    ? (item.marketplace_listings[0] ?? null)
    : item.marketplace_listings
  return {
    id: item.id,
    listingId: item.listing_id,
    linkedProjectId: item.linked_project_id,
    orderId: item.order_id,
    quantity: item.quantity,
    bookingNote: item.booking_note,
    bookingDate: item.booking_date,
    splitWith: item.split_with ?? [],
    status: item.status,
    listing: listing
      ? {
          id: listing.id,
          ownerId: listing.owner_id,
          title: listing.title,
          kind: listing.kind,
          category: listing.category,
          priceLabel: listing.price_label,
          priceCents: listing.price_cents,
          pricingMode: listing.pricing_mode,
          currencyCode: listing.currency_code,
          sku: listing.sku,
          taxRateBasisPoints: listing.tax_rate_basis_points,
          workspaceProjectId: listing.workspace_project_id,
        }
      : null,
  }
}

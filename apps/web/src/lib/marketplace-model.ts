import type { BrowseListing, CartItem, MarketplaceKind, PricingMode } from '@superapp/types'
import { parseBudgetAmount } from './budget'
import { formatCurrency } from './commerce'

export const OFFER_KINDS: Record<MarketplaceKind, string> = {
  product: 'Items',
  service: 'Services',
  digital: 'Digital items',
  template: 'Templates',
  experience: 'Experiences',
}
export const PRICE_MODES: Record<PricingMode, string> = {
  fixed: 'Fixed price',
  free: 'Free',
  from: 'From a price',
  quote: 'Price on request',
}
export const DELIVERY_METHODS = {
  arrange: 'Arrange with buyer',
  collection: 'Collection',
  delivery: 'Delivery',
  online: 'Online',
  in_person: 'In person',
} as const
export function offerPrice(mode: PricingMode, amount: string) {
  if (mode === 'free' || mode === 'quote') return 0
  const cents = parseBudgetAmount(amount)
  if (!cents) throw new Error('Enter a price greater than zero, or choose Free.')
  return cents
}
export function priceText(mode: PricingMode, cents: number, currency = 'AUD') {
  if (mode === 'free') return 'Free'
  if (mode === 'quote') return 'Price on request'
  return `${mode === 'from' ? 'From ' : ''}${formatCurrency(cents, currency)}`
}
export function filterOffers(
  items: BrowseListing[],
  search: string,
  freeOnly: boolean,
  sort: string,
) {
  const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return items
    .filter(
      (item) =>
        (!freeOnly || (item.pricingMode ?? (item.priceCents ? 'fixed' : 'free')) === 'free') &&
        terms.every((term) =>
          `${item.title} ${item.summary ?? ''} ${item.category} ${item.locationLabel} ${item.sellerName}`
            .toLocaleLowerCase()
            .includes(term),
        ),
    )
    .sort((a, b) => {
      // Unknown prices belong after known prices in either direction.
      if (sort.startsWith('price_')) {
        if (a.pricingMode === 'quote' && b.pricingMode !== 'quote') return 1
        if (b.pricingMode === 'quote' && a.pricingMode !== 'quote') return -1
        return sort === 'price_asc' ? a.priceCents - b.priceCents : b.priceCents - a.priceCents
      }
      if (sort === 'rating')
        return (
          (b.reviewCount ? b.ratingSum / b.reviewCount : 0) -
            (a.reviewCount ? a.ratingSum / a.reviewCount : 0) || b.reviewCount - a.reviewCount
        )
      return 0
    })
}

export function summarizeSavedItems(items: CartItem[]) {
  const totals: Record<string, number> = {}
  let quotes = 0
  let from = 0
  for (const item of items) {
    if (item.status !== 'draft' || !item.listing) continue
    const l = item.listing
    if (l.pricingMode === 'quote') {
      quotes++
      continue
    }
    if (l.pricingMode === 'from') from++
    totals[l.currencyCode] = (totals[l.currencyCode] ?? 0) + l.priceCents * item.quantity
  }
  return { totals, quotes, from }
}

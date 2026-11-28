import { expect, it } from 'vitest'
import type { BrowseListing, CartItem } from '@superapp/types'
import { filterOffers, offerPrice, summarizeSavedItems } from './marketplace-model'
it('uses exact cents, rejects ambiguous prices and keeps free distinct from quote', () => {
  expect(offerPrice('fixed', '12.30')).toBe(1230)
  expect(offerPrice('free', '100')).toBe(0)
  expect(offerPrice('quote', '')).toBe(0)
  for (const value of ['12.999', '-2', '$1,500', '1e4', '0', 'NaN'])
    expect(() => offerPrice('fixed', value)).toThrow()
})
const offer = {
  id: '1',
  title: 'Oak desk',
  summary: 'Solid wood',
  category: 'Furniture',
  sellerName: 'Sam',
  locationLabel: 'Melbourne',
  pricingMode: 'fixed',
  priceCents: 10000,
  reviewCount: 0,
  ratingSum: 0,
} as BrowseListing
it('searches meaningful fields and sorts unknown prices last', () => {
  const quotes = {
    ...offer,
    id: 'q',
    pricingMode: 'quote',
    priceCents: 0,
  } as BrowseListing
  expect(filterOffers([offer], 'wood sam', false, 'newest')).toHaveLength(1)
  expect(filterOffers([offer, quotes], '', true, 'newest')).toHaveLength(0)
  expect(filterOffers([quotes, offer], '', false, 'price_asc').map((x) => x.id)).toEqual(['1', 'q'])
  expect(filterOffers([quotes, offer], '', false, 'price_desc').map((x) => x.id)).toEqual([
    '1',
    'q',
  ])
  expect(
    filterOffers(
      [offer, { ...offer, id: 'rated', reviewCount: 3, ratingSum: 15 }],
      '',
      false,
      'rating',
    )[0].id,
  ).toBe('rated')
})
it('separates currencies and starting or unknown prices without adding assumed tax', () => {
  const items = [
    {
      status: 'draft',
      quantity: 2,
      listing: {
        priceCents: 1000,
        currencyCode: 'AUD',
        pricingMode: 'fixed',
        taxRateBasisPoints: 1000,
      },
    },
    {
      status: 'draft',
      quantity: 1,
      listing: { priceCents: 2000, currencyCode: 'USD', pricingMode: 'from' },
    },
    {
      status: 'draft',
      quantity: 1,
      listing: { priceCents: 0, currencyCode: 'AUD', pricingMode: 'quote' },
    },
  ] as CartItem[]
  expect(summarizeSavedItems(items)).toEqual({
    totals: { AUD: 2000, USD: 2000 },
    from: 1,
    quotes: 1,
  })
})

import { expect, it } from 'vitest'
import {
  draftTotals,
  saleLineInput,
  saleOwing,
  saleSummary,
  salePaymentLabel,
  type Sale,
  type DraftLine,
} from './sales'
const line: DraftLine = {
  key: 'one',
  listingId: '',
  title: 'Print',
  quantity: '3',
  price: '0.10',
  cost: '',
}
const sale = {
  id: 'one',
  status: 'confirmed',
  fulfillment: 'unfulfilled',
  total_cents: 10000,
  received_cents: 4000,
  refunded_cents: 1000,
} as Sale
it('uses exact cents and rejects fractional quantities, blank prices and oversized totals', () => {
  expect(draftTotals([line])).toEqual({ total: 30, cost: 0, complete: false })
  expect(draftTotals([{ ...line, price: '0', cost: '0' }])).toEqual({
    total: 0,
    cost: 0,
    complete: true,
  })
  expect(() => saleLineInput({ ...line, quantity: '1.5' })).toThrow('whole number')
  expect(() => saleLineInput({ ...line, price: '' })).toThrow('zero for a free item')
  expect(() => draftTotals([{ ...line, quantity: '100000', price: '999999' }])).toThrow()
})
it('separates sales, net receipts and the original amount owing after a partial refund', () => {
  expect(saleOwing(sale)).toBe(6000)
  expect(
    saleSummary([sale, { ...sale, status: 'draft' }, { ...sale, status: 'cancelled' }]),
  ).toEqual({ sales: 9000, received: 3000, owing: 6000, toFulfil: 1 })
  expect(saleOwing({ ...sale, status: 'cancelled' })).toBe(0)
  expect(salePaymentLabel(sale)).toBe('Part refunded')
  expect(salePaymentLabel({ ...sale, total_cents: 0, received_cents: 0, refunded_cents: 0 })).toBe(
    'Free',
  )
})

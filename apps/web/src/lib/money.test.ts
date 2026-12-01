import { expect, it } from 'vitest'
import { moneyRecords, filterMoneyRecords, cashTotals, type MoneyRecord } from './money'
import type { Expense } from './planning'
const base: Expense = {
  id: 'cost',
  project_id: 'party',
  title: 'Cake',
  category: 'Food',
  estimate_cents: 5000,
  actual_cents: 0,
  payment_status: 'paid',
  allocation_id: null,
  linked_listing_id: null,
  incurred_on: '2026-11-27',
}
it('preserves pending state when deriving money rows', () => {
  const cost = { ...base, _pending: true }
  expect(moneyRecords([cost], [])[0]).toMatchObject({ status: 'paid', pending: true })
  expect(moneyRecords([base], [])[0]).toMatchObject({ pending: false })
})
it('retains a paid zero cost rather than substituting its estimate', () => {
  expect(moneyRecords([base], [])[0]).toMatchObject({
    amount: 0,
    status: 'paid',
    target: { kind: 'expense', id: 'cost' },
  })
  expect(moneyRecords([{ ...base, payment_status: 'pending' }], [])[0]).toMatchObject({
    amount: 5000,
    status: 'committed',
  })
})
it('filters a selected group of projects, unpaid states and descriptions together', () => {
  const rows = moneyRecords(
    [
      base,
      {
        ...base,
        id: 'launch',
        project_id: 'business',
        title: 'Equipment',
        payment_status: 'pending',
      },
      {
        ...base,
        id: 'gifts',
        project_id: 'gifts',
        title: 'Equipment',
        payment_status: 'unpaid',
      },
    ],
    [],
  )
  expect(
    filterMoneyRecords(rows, ['party', 'business'], 'unpaid', 'equip').map((r) => r.target.id),
  ).toEqual(['launch'])
  expect(filterMoneyRecords(rows, [], 'paid', '').map((r) => r.target.id)).toEqual(['cost'])
})
it('keeps distinct financial records and currencies instead of silently treating them as one expense', () => {
  const payment = {
    id: 'cost',
    linkedProjectId: 'party',
    description: 'Cake',
    counterpartyLabel: 'Shop',
    occurredAt: '2026-11-27T12:00:00Z',
    totalCents: 5000,
    currencyCode: 'USD',
    direction: 'out',
    status: 'settled',
    transactionRole: 'manual',
  } as Parameters<typeof moneyRecords>[1][number]
  const rows: MoneyRecord[] = moneyRecords([base], [payment])
  expect(rows).toHaveLength(2)
  expect(new Set(rows.map((r) => r.id)).size).toBe(2)
  expect(rows.find((r) => r.target.kind === 'transaction')).toMatchObject({
    currency: 'USD',
    status: 'paid',
  })
})

it('shows sale refunds separately and removes the settled receivable without enabling manual edits', () => {
  const payment = {
    id: 'sale-payment',
    linkedSaleId: 'sale',
    saleEntryKind: 'payment',
    linkedProjectId: 'party',
    description: 'Sale payment',
    counterpartyLabel: 'Sam',
    occurredAt: '2026-11-29T12:00:00Z',
    totalCents: 5000,
    currencyCode: 'AUD',
    direction: 'in',
    status: 'settled',
    transactionRole: 'seller',
  } as Parameters<typeof moneyRecords>[1][number]
  const rows = moneyRecords(
    [],
    [
      payment,
      { ...payment, id: 'due', saleEntryKind: 'receivable', status: 'cancelled', totalCents: 0 },
      { ...payment, id: 'refund', saleEntryKind: 'refund', direction: 'out', totalCents: 1000 },
    ],
  )
  expect(rows).toHaveLength(2)
  expect(rows.every((r) => !r.editable)).toBe(true)
  expect(filterMoneyRecords(rows, [], 'refunded', '')).toEqual([
    expect.objectContaining({ saleId: 'sale', direction: 'out', status: 'refunded', amount: 1000 }),
  ])
})

it('keeps cash totals separate by currency and does not count a cost and its payments twice', () => {
  const row = moneyRecords([{ ...base, actual_cents: 5000 }], [])[0]
  expect(
    cashTotals([
      { ...row, id: 'parent', hasPayments: true },
      { ...row, id: 'payment', target: { kind: 'transaction', id: 'payment' }, amount: 2000 },
      { ...row, id: 'unpaid', status: 'pending', amount: 3000 },
      { ...row, id: 'legacy-paid', amount: 1000 },
      {
        ...row,
        id: 'receipt',
        target: { kind: 'transaction', id: 'receipt' },
        direction: 'in',
        amount: 8000,
      },
      {
        ...row,
        id: 'refund',
        target: { kind: 'transaction', id: 'refund' },
        status: 'refunded',
        amount: 1000,
      },
      { ...row, id: 'usd', currency: 'USD', amount: 500 },
      { ...row, id: 'receivable', saleEntryKind: 'receivable', amount: 10000 },
    ]),
  ).toEqual([
    { currency: 'AUD', incoming: 8000, outgoing: 4000 },
    { currency: 'USD', incoming: 0, outgoing: 500 },
  ])
})

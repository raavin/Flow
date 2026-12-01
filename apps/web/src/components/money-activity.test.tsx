import '../test-setup'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { MoneyActivityTable } from './money-activity'
import type { MoneyRecord } from '@/lib/money'
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
}))
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('./expense-receipts', () => ({ ExpenseReceipts: () => <p>Receipt upload</p> }))
vi.mock('./cost-payment', () => ({ CostPayment: () => null }))
afterEach(cleanup)
it('labels optimistic payments as saving until confirmation', () => {
  const row: MoneyRecord = {
    id: 'payment', target: { kind: 'transaction', id: 'payment' }, projectId: null,
    title: 'Venue deposit', counterparty: 'Venue', date: '2026-12-01', amount: 20000,
    currency: 'AUD', direction: 'out', status: 'paid', editable: false, pending: true,
  }
  const { rerender } = render(<MoneyActivityTable rows={[row]} projects={[]} />)
  expect(screen.getByText('Saving…')).toBeInTheDocument()
  expect(screen.queryByText('Paid')).not.toBeInTheDocument()
  rerender(<MoneyActivityTable rows={[{ ...row, pending: false }]} projects={[]} />)
  expect(screen.getByText('Paid')).toBeInTheDocument()
  expect(screen.queryByText('Saving…')).not.toBeInTheDocument()
})
it('keeps totals across every page and mounts receipts directly below the opened row', () => {
  const rows: MoneyRecord[] = Array.from({ length: 26 }, (_, i) => ({
    id: String(i),
    target: { kind: 'transaction', id: String(i) },
    projectId: null,
    title: `Payment ${i}`,
    counterparty: 'Shop',
    date: '2026-11-29',
    amount: 100,
    currency: 'AUD',
    direction: 'out',
    status: 'paid',
    editable: false,
  }))
  render(<MoneyActivityTable rows={rows} projects={[]} />)
  expect(screen.queryByText('Receipt upload')).not.toBeInTheDocument()
  expect(screen.queryByText('Payment 25')).not.toBeInTheDocument()
  const table = screen.getByRole('table') as HTMLTableElement
  expect(within(table.tFoot!).getByText('$26.00')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Details for Payment 0' }))
  expect(screen.getByText('Receipt upload').closest('tr')).toBe(table.tBodies[0].rows[1])
  fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('Payment 25')).toBeInTheDocument()
  expect(screen.queryByText('Receipt upload')).not.toBeInTheDocument()
  expect(within(table.tFoot!).getByText('$26.00')).toBeInTheDocument()
})

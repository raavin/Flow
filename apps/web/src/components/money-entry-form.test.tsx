import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MoneyEntryForm } from './money-entry-form'
import { createExpense } from '@/lib/planning'
import { createWalletEntry } from '@/lib/wallet'
import { uploadReceipt } from '@/lib/supplier-requests'

const saleWrite = vi.hoisted(() => vi.fn())
vi.mock('@/lib/sales', async (original) => ({
  ...(await original<typeof import('@/lib/sales')>()),
  createSaleCommand: () => saleWrite,
}))
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('@/lib/projects', () => ({
  fetchProjects: async () => [{ id: 'party', title: 'Birthday dinner' }],
}))
vi.mock('@/lib/planning', () => ({
  createExpense: vi.fn(async () => 'cost'),
  updateExpense: vi.fn(),
}))
vi.mock('@/lib/wallet', () => ({
  createWalletEntry: vi.fn(async () => 'payment'),
  updateWalletEntry: vi.fn(),
}))
vi.mock('@/lib/supplier-requests', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supplier-requests')>()),
  fetchAllocations: async () => [],
  uploadReceipt: vi.fn(async () => {}),
}))
const saved = vi.fn()
async function open(projectId?: string, defaultDirection?: 'in' | 'out') {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MoneyEntryForm projectId={projectId} defaultDirection={defaultDirection} onSaved={saved} />
    </QueryClientProvider>,
  )
  await screen.findByRole('option', { name: 'Birthday dinner' })
}
afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(uploadReceipt).mockResolvedValue(undefined)
})
it('records project spending once in the budget and attaches its receipt to that cost', async () => {
  await open('party')
  fireEvent.change(screen.getByLabelText('Cost name'), {
    target: { value: 'Cake' },
  })
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'paid' },
  })
  fireEvent.change(screen.getByLabelText('Actual cost (AUD)'), {
    target: { value: '42.50' },
  })
  const file = new File(['photo'], 'receipt.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Choose receipt'), {
    target: { files: [file] },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ kind: 'expense', id: 'cost' }))
  expect(createExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      projectId: 'party',
      actualCents: 4250,
      paymentStatus: 'paid',
    }),
  )
  expect(createWalletEntry).not.toHaveBeenCalled()
  expect(uploadReceipt).toHaveBeenCalledWith(file, { kind: 'expense', id: 'cost' }, 'owner')
})
it('retries a failed receipt without creating a second financial record', async () => {
  vi.mocked(uploadReceipt).mockRejectedValueOnce(new Error('Upload unavailable'))
  await open()
  fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'Supplies' },
  })
  fireEvent.change(screen.getByLabelText('Amount (AUD)'), {
    target: { value: '12' },
  })
  fireEvent.change(screen.getByLabelText('Choose receipt'), {
    target: { files: [new File(['r'], 'r.pdf', { type: 'application/pdf' })] },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Record saved. Receipt upload failed.')
  expect(saved).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Description')).toBeDisabled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry receipt upload' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ kind: 'transaction', id: 'payment' }))
  expect(createWalletEntry).toHaveBeenCalledTimes(1)
  expect(uploadReceipt).toHaveBeenCalledTimes(2)
})
it('records expected project income without inflating its cost budget', async () => {
  await open('party', 'in')
  fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'Guest contributions' },
  })
  fireEvent.change(screen.getByLabelText('Amount (AUD)'), {
    target: { value: '90' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() =>
    expect(createWalletEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        linkedProjectId: 'party',
        direction: 'in',
        entryKind: 'request',
        amountCents: 9000,
      }),
    ),
  )
  expect(createExpense).not.toHaveBeenCalled()
})
it('rejects an unsupported attachment before saving any money record', async () => {
  await open()
  fireEvent.change(screen.getByLabelText('Choose receipt'), {
    target: {
      files: [new File(['<script/>'], 'r.svg', { type: 'image/svg+xml' })],
    },
  })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Choose a JPEG, PNG, WebP image or PDF.',
  )
  expect(createExpense).not.toHaveBeenCalled()
  expect(createWalletEntry).not.toHaveBeenCalled()
})

it('enters a cost in aligned table cells and retries its receipt without duplicating the cost', async () => {
  vi.mocked(uploadReceipt).mockRejectedValueOnce(new Error('Upload unavailable'))
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <table>
        <tbody>
          <MoneyEntryForm layout="row" projectId="party" onSaved={saved} />
        </tbody>
      </table>
    </QueryClientProvider>,
  )
  const row = screen.getByRole('row', {
    name: 'New cost',
  }) as HTMLTableRowElement
  const title = screen.getByLabelText('Cost name') as HTMLInputElement
  const estimate = screen.getByLabelText('Estimate (AUD)') as HTMLInputElement
  const actual = screen.getByLabelText('Actual cost (AUD)') as HTMLInputElement
  expect(row.cells[0]).toContainElement(title)
  expect(row.cells[1]).toContainElement(estimate)
  expect(row.cells[2]).toContainElement(actual)
  expect(title.form).toBe(row.querySelector('form'))
  for (const control of [
    estimate,
    actual,
    screen.getByLabelText('Date'),
    screen.getByLabelText('Supplier'),
  ]) {
    expect((control as HTMLInputElement).form).toBe(title.form)
  }
  fireEvent.change(title, { target: { value: 'Cake' } })
  fireEvent.change(estimate, { target: { value: '60' } })
  fireEvent.change(actual, { target: { value: '42.50' } })
  fireEvent.change(screen.getByLabelText('Status'), {
    target: { value: 'paid' },
  })
  expect(row.cells[3]).toHaveTextContent('$42.50')
  expect(row.cells[4]).toHaveTextContent('$17.50')
  const file = new File(['photo'], 'receipt.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Choose receipt'), {
    target: { files: [file] },
  })
  expect(screen.getByLabelText('Take receipt photo')).toHaveAttribute('capture', 'environment')
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Record saved. Receipt upload failed.')
  expect(title).toBeDisabled()
  expect(actual).toBeDisabled()
  expect(saved).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry receipt upload' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith({ kind: 'expense', id: 'cost' }))
  expect(createExpense).toHaveBeenCalledTimes(1)
  expect(createExpense).toHaveBeenCalledWith(
    expect.objectContaining({
      title: 'Cake',
      projectId: 'party',
      estimateCents: 6000,
      actualCents: 4250,
      paymentStatus: 'paid',
    }),
  )
  expect(uploadReceipt).toHaveBeenCalledTimes(2)
  expect(uploadReceipt).toHaveBeenLastCalledWith(file, { kind: 'expense', id: 'cost' }, 'owner')
  expect(createWalletEntry).not.toHaveBeenCalled()
})

it('links seller income and its receipt to the listing without creating a buyer order', async () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MoneyEntryForm
        listingId="desk"
        projectId="party"
        defaultDirection="in"
        defaultTitle="Desk"
        onSaved={saved}
      />
    </QueryClientProvider>,
  )
  await screen.findByRole('option', { name: 'Birthday dinner' })
  fireEvent.change(screen.getByLabelText('Amount (AUD)'), {
    target: { value: '80' },
  })
  expect(screen.getByLabelText('Choose receipt')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() =>
    expect(createWalletEntry).toHaveBeenCalledWith(
      expect.objectContaining({
        linkedListingId: 'desk',
        linkedProjectId: 'party',
        transactionType: 'sale',
        direction: 'in',
        amountCents: 8000,
        entryKind: 'request',
      }),
    ),
  )
  expect(createExpense).not.toHaveBeenCalled()
})
it('starts a listing budget entry as an estimate and retains its source', async () => {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MoneyEntryForm
        listingId="desk"
        projectId="party"
        defaultTitle="Desk"
        defaultEstimateCents={8000}
        onSaved={saved}
      />
    </QueryClientProvider>,
  )
  await screen.findByRole('option', { name: 'Birthday dinner' })
  expect(screen.getByLabelText('Estimate (AUD)')).toHaveValue('80')
  fireEvent.click(screen.getByRole('button', { name: 'Save entry' }))
  await waitFor(() =>
    expect(createExpense).toHaveBeenCalledWith(
      expect.objectContaining({
        linkedListingId: 'desk',
        projectId: 'party',
        estimateCents: 8000,
        actualCents: 0,
        paymentStatus: 'unpaid',
      }),
    ),
  )
  expect(createWalletEntry).not.toHaveBeenCalled()
})

it('records a sale payment through its guarded command and retries only the failed receipt', async () => {
  saleWrite.mockResolvedValue('sale-payment')
  vi.mocked(uploadReceipt).mockRejectedValueOnce(new Error('Upload unavailable'))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MoneyEntryForm
        salePayment={{ saleId: 'sale', version: 3, kind: 'payment', maxAmountCents: 2500 }}
        onSaved={saved}
      />
    </QueryClientProvider>,
  )
  expect(screen.queryByLabelText('Type')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Amount (AUD)')).toHaveValue('25')
  const file = new File(['receipt'], 'paid.jpg', { type: 'image/jpeg' })
  fireEvent.change(screen.getByLabelText('Choose receipt'), { target: { files: [file] } })
  fireEvent.click(screen.getByRole('button', { name: 'Record payment' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Record saved. Receipt upload failed.')
  expect(saleWrite).toHaveBeenCalledWith(
    'payment',
    'sale',
    3,
    expect.objectContaining({ amount_cents: 2500 }),
  )
  expect(createWalletEntry).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Retry receipt upload' }))
  await waitFor(() =>
    expect(saved).toHaveBeenCalledWith({ kind: 'transaction', id: 'sale-payment' }),
  )
  expect(saleWrite).toHaveBeenCalledTimes(1)
  expect(uploadReceipt).toHaveBeenLastCalledWith(
    file,
    { kind: 'transaction', id: 'sale-payment' },
    'owner',
  )
})
it('rejects a refund above the amount still received', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MoneyEntryForm
        salePayment={{ saleId: 'sale', version: 3, kind: 'refund', maxAmountCents: 2500 }}
        onSaved={saved}
      />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText('Amount (AUD)'), { target: { value: '25.01' } })
  fireEvent.click(screen.getByRole('button', { name: 'Record refund' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('no more than $25.00')
  expect(saleWrite).not.toHaveBeenCalled()
})

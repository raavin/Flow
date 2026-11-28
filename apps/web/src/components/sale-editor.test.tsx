import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { SaleDraftForm } from './sale-editor'
const write = vi.hoisted(() => vi.fn())
vi.mock('@/lib/sales', async (original) => ({
  ...(await original<typeof import('@/lib/sales')>()),
  createSaleCommand: () => write,
}))
afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  write.mockResolvedValue('sale')
})
function open() {
  const onSaved = vi.fn()
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <SaleDraftForm
        listings={[]}
        projects={[]}
        inventory={[]}
        onSaved={onSaved}
        onCancel={() => {}}
      />
    </QueryClientProvider>,
  )
  return onSaved
}
it('adds items in the table, previews a precise total and preserves the draft after a failed save', async () => {
  write.mockRejectedValueOnce(new Error('Connection lost'))
  const done = open()
  fireEvent.change(screen.getByLabelText('Customer'), { target: { value: 'Sam' } })
  fireEvent.change(screen.getByLabelText('Item 1 name'), { target: { value: 'Print' } })
  fireEvent.change(screen.getByLabelText('Item 1 quantity'), { target: { value: '3' } })
  fireEvent.change(screen.getByLabelText('Item 1 unit price'), { target: { value: '12.50' } })
  fireEvent.click(screen.getByRole('button', { name: '+ Add item' }))
  fireEvent.change(screen.getByLabelText('Item 2 name'), { target: { value: 'Delivery' } })
  fireEvent.change(screen.getByLabelText('Item 2 unit price'), { target: { value: '5' } })
  expect(within(screen.getByRole('table')).getByText('$42.50')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Connection lost')
  expect(screen.getByLabelText('Customer')).toHaveValue('Sam')
  expect(screen.getByLabelText('Item 2 name')).toHaveValue('Delivery')
  expect(done).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(write.mock.calls[1][1]).toBe(write.mock.calls[0][1])
  expect(write.mock.calls[1][3].lines).toEqual([
    expect.objectContaining({ quantity: 3, unit_price_cents: 1250 }),
    expect.objectContaining({ quantity: 1, unit_price_cents: 500 }),
  ])
})

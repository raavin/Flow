import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MarketplaceOfferForm } from './marketplace-offer-form'
import { saveMarketplaceOffer } from '@/lib/marketplace'
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('@/lib/marketplace', () => ({
  fetchMarketplaceProjects: async () => [{ id: 'project', title: 'Furniture project' }],
  saveMarketplaceOffer: vi.fn(async () => 'listing'),
}))
const saved = vi.fn()
async function open() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MarketplaceOfferForm onSaved={saved} onCancel={() => {}} />
    </QueryClientProvider>,
  )
  await screen.findByRole('option', { name: 'Furniture project' })
}
afterEach(cleanup)
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(saveMarketplaceOffer).mockResolvedValue('listing')
})
it('offers every listing type without requiring a business or bank account', async () => {
  await open()
  expect([...screen.getByLabelText('Type').querySelectorAll('option')].map((o) => o.value)).toEqual(
    ['product', 'service', 'digital', 'template', 'experience'],
  )
  expect(screen.getByLabelText('Selling as')).toHaveValue('personal')
  expect(screen.getByLabelText('Record income under')).toHaveValue('')
  expect(screen.queryByLabelText('Price (AUD)')).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Price type'), {
    target: { value: 'fixed' },
  })
  expect(screen.getByLabelText(/Price \(AUD\)/)).toBeInTheDocument()
})
it('keeps incomplete offers as drafts and preserves the private project choice', async () => {
  await open()
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Desk' },
  })
  fireEvent.change(screen.getByLabelText('Record income under'), {
    target: { value: 'project' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() =>
    expect(saveMarketplaceOffer).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Desk',
        isPublished: false,
        projectId: 'project',
        pricingMode: 'free',
      }),
    ),
  )
  expect(saved).toHaveBeenCalledWith('listing')
})
it('does not publish an empty description and preserves edits on a failed save', async () => {
  await open()
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Desk' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Describe what you are offering')
  expect(saveMarketplaceOffer).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'Solid wood' },
  })
  vi.mocked(saveMarketplaceOffer).mockRejectedValueOnce(new Error('Network unavailable'))
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Network unavailable'))
  expect(screen.getByLabelText('Title')).toHaveValue('Desk')
  expect(saved).not.toHaveBeenCalled()
})
it('creates template steps without asking for JSON', async () => {
  await open()
  fireEvent.change(screen.getByLabelText('Type'), {
    target: { value: 'template' },
  })
  fireEvent.change(screen.getByLabelText('Title'), {
    target: { value: 'Party' },
  })
  fireEvent.change(screen.getByLabelText('Description'), {
    target: { value: 'Prepare for a party' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Add step' }))
  fireEvent.change(screen.getByLabelText('Step 1'), {
    target: { value: 'Buy a present' },
  })
  fireEvent.change(screen.getByLabelText('Days +/−'), {
    target: { value: '-7' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() =>
    expect(saveMarketplaceOffer).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'template',
        templatePayload: {
          milestones: [
            {
              title: 'Buy a present',
              offsetDays: -7,
              durationDays: 1,
              lane: 'General',
            },
          ],
        },
      }),
    ),
  )
})

import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { ListingsManagementPage } from './listing-manager'
import { fetchListingDetail, fetchListingImages } from '@/lib/marketplace'
import { fetchListingInventory } from '@/lib/sales'
vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: ReactNode }) => <a>{children}</a>,
  useSearch: () => ({}),
}))
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('@/components/section-views', () => ({ MarketplaceViews: () => null }))
vi.mock('@/lib/marketplace', () => ({
  fetchManagedListings: async () => [
    {
      id: 'desk',
      title: 'Desk',
      kind: 'product',
      price_label: '$10',
      is_published: false,
      workspace_project_id: null,
    },
  ],
  fetchMarketplaceProjects: async () => [],
  fetchListingDetail: vi.fn(async () => ({
    id: 'desk',
    title: 'Desk',
    description: 'Full desk description',
  })),
  fetchListingImages: vi.fn(async () => []),
  getListingImageUrl: (path: string) => path,
  updateListingPublished: vi.fn(),
}))
vi.mock('@/lib/sales', () => ({ fetchListingInventory: vi.fn(async () => null) }))
vi.mock('@/components/listing-stock', () => ({ ListingStock: () => null }))
afterEach(cleanup)
beforeEach(() => vi.clearAllMocks())
it('loads row details, photos and stock only on expansion, and refreshes when reopened', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ListingsManagementPage />
    </QueryClientProvider>,
  )
  const expand = await screen.findByRole('button', { name: 'Details for Desk' })
  expect(fetchListingDetail).not.toHaveBeenCalled()
  expect(fetchListingImages).not.toHaveBeenCalled()
  expect(fetchListingInventory).not.toHaveBeenCalled()
  fireEvent.click(expand)
  expect(await screen.findByText('Full desk description')).toBeInTheDocument()
  expect(expand).toHaveAttribute('aria-expanded', 'true')
  expect(fetchListingImages).toHaveBeenCalledTimes(1)
  expect(fetchListingInventory).toHaveBeenCalledTimes(1)
  expect(await screen.findByText('Stock not tracked')).toBeInTheDocument()
  fireEvent.click(expand)
  expect(screen.queryByText('Full desk description')).not.toBeInTheDocument()
  fireEvent.click(expand)
  await waitFor(() => expect(fetchListingDetail).toHaveBeenCalledTimes(2))
  expect(fetchListingImages).toHaveBeenCalledTimes(2)
  expect(fetchListingInventory).toHaveBeenCalledTimes(2)
})

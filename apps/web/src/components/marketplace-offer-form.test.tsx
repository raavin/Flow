import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MarketplaceOfferForm } from './marketplace-offer-form'
import { saveMarketplaceOffer, fetchListingImages, uploadListingImage } from '@/lib/marketplace'
vi.mock('@/hooks/useAppStore', () => ({
  useAppStore: () => ({ session: { user: { id: 'owner' } } }),
}))
vi.mock('@/lib/marketplace', () => ({
  fetchMarketplaceProjects: async () => [{ id: 'project', title: 'Furniture project' }],
  saveMarketplaceOffer: vi.fn(async () => 'listing'),
  fetchListingImages: vi.fn(async () => []),
  uploadListingImage: vi.fn(async () => 'listing/photo.jpg'),
  deleteListingImage: vi.fn(),
  getListingImageUrl: (path: string) => path,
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
  vi.stubGlobal(
    'URL',
    Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:preview'), revokeObjectURL: vi.fn() }),
  )
  vi.mocked(fetchListingImages).mockResolvedValue([])
  vi.mocked(uploadListingImage).mockReset().mockResolvedValue('listing/photo.jpg')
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

function choosePhotos(names: string[]) {
  fireEvent.change(screen.getByLabelText('Add listing photos'), {
    target: { files: names.map((name) => new File(['photo'], name, { type: 'image/jpeg' })) },
  })
}
async function fill() {
  await open()
  fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Desk' } })
  fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Solid wood' } })
}
it('previews and reorders photos before creating the draft, then uploads before publishing', async () => {
  await fill()
  choosePhotos(['front.jpg', 'side.jpg'])
  expect(screen.getByAltText('front.jpg')).toHaveAttribute('src', 'blob:preview')
  expect(saveMarketplaceOffer).not.toHaveBeenCalled()
  expect(uploadListingImage).not.toHaveBeenCalled()
  fireEvent.click(screen.getByLabelText('Use side.jpg as cover'))
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() => expect(saved).toHaveBeenCalledWith('listing'))
  expect(
    vi
      .mocked(saveMarketplaceOffer)
      .mock.calls.map(([input]) => [input.listingId, input.isPublished]),
  ).toEqual([
    [undefined, false],
    ['listing', true],
  ])
  expect(
    vi.mocked(uploadListingImage).mock.calls.map(([id, file, order]) => [id, file.name, order]),
  ).toEqual([
    ['listing', 'side.jpg', 0],
    ['listing', 'front.jpg', 1],
  ])
  expect(vi.mocked(saveMarketplaceOffer).mock.invocationCallOrder[1]).toBeGreaterThan(
    vi.mocked(uploadListingImage).mock.invocationCallOrder[1],
  )
})
it('retries a failed upload using the saved draft and skips successful photos', async () => {
  await fill()
  choosePhotos(['front.jpg', 'side.jpg'])
  vi.mocked(uploadListingImage)
    .mockResolvedValueOnce('listing/front.jpg')
    .mockRejectedValueOnce(new Error('Connection lost'))
    .mockResolvedValue('listing/side.jpg')
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() =>
    expect(screen.getByRole('alert')).toHaveTextContent('Your draft is saved. Connection lost'),
  )
  expect(saved).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() => expect(saved).toHaveBeenCalledTimes(1))
  expect(vi.mocked(uploadListingImage).mock.calls.map(([, file]) => file.name)).toEqual([
    'front.jpg',
    'side.jpg',
    'side.jpg',
  ])
  const calls = vi.mocked(uploadListingImage).mock.calls
  expect(calls[2][3]).toBe(calls[1][3])
  expect(
    vi
      .mocked(saveMarketplaceOffer)
      .mock.calls.slice(1)
      .every(([input]) => input.listingId === 'listing'),
  ).toBe(true)
})
it('retains the cover order after an unknown cover response and does not count a retried image twice', async () => {
  await fill()
  choosePhotos(['front.jpg'])
  vi.mocked(uploadListingImage).mockRejectedValueOnce(new Error('Cover response lost'))
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await screen.findByText(/Cover response lost/)
  const imageId = vi.mocked(uploadListingImage).mock.calls[0][3]!
  vi.mocked(fetchListingImages).mockResolvedValue([
    {
      id: imageId,
      listingId: 'listing',
      storagePath: 'listing/front.jpg',
      sortOrder: 0,
      altText: 'front',
      createdAt: '',
    },
  ])
  fireEvent.click(screen.getByRole('button', { name: 'Publish listing' }))
  await waitFor(() => expect(saved).toHaveBeenCalled())
  expect(vi.mocked(uploadListingImage).mock.calls.map((call) => call[2])).toEqual([0, 0])
})
it('rejects unsupported or oversized files before uploading', async () => {
  await fill()
  fireEvent.change(screen.getByLabelText('Add listing photos'), {
    target: { files: [new File(['bad'], 'image.svg', { type: 'image/svg+xml' })] },
  })
  expect(screen.getByRole('alert')).toHaveTextContent('JPG, PNG or WebP')
  const large = new File(['photo'], 'large.jpg', { type: 'image/jpeg' })
  Object.defineProperty(large, 'size', { value: 11 * 1024 * 1024 })
  fireEvent.change(screen.getByLabelText('Add listing photos'), { target: { files: [large] } })
  expect(screen.getByRole('alert')).toHaveTextContent('10 MB')
  expect(uploadListingImage).not.toHaveBeenCalled()
  expect(screen.queryByAltText('large.jpg')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Take listing photo')).toHaveAttribute('capture', 'environment')
})

import { beforeEach, expect, it, vi } from 'vitest'
import { uploadListingImage } from './marketplace'
const mocks = vi.hoisted(() => ({
  upload: vi.fn(),
  upsert: vi.fn(),
  cover: vi.fn(),
  from: vi.fn(),
}))
vi.mock('./supabase', () => ({
  supabase: {
    storage: { from: () => ({ upload: mocks.upload }) },
    from: mocks.from,
  },
}))
beforeEach(() => {
  vi.resetAllMocks()
  mocks.upload.mockResolvedValue({ error: null })
  mocks.upsert.mockResolvedValue({ error: null })
  mocks.cover.mockResolvedValue({ error: null })
  mocks.from.mockImplementation((table: string) =>
    table === 'listing_images' ? { upsert: mocks.upsert } : { update: () => ({ eq: mocks.cover }) },
  )
})
it('retries the same image and cover after a lost response, without inserting a second image', async () => {
  const file = new File(['photo'], 'desk.jpg', { type: 'image/jpeg' })
  mocks.cover.mockResolvedValueOnce({ error: new Error('Response lost') })
  await expect(uploadListingImage('listing', file, 0, 'photo-id')).rejects.toThrow('Response lost')
  mocks.upload.mockResolvedValueOnce({
    error: { statusCode: '409', message: 'The resource already exists' },
  })
  await expect(uploadListingImage('listing', file, 0, 'photo-id')).resolves.toBe(
    'listing/photo-id.jpg',
  )
  expect(mocks.upload.mock.calls.map((call) => call[0])).toEqual([
    'listing/photo-id.jpg',
    'listing/photo-id.jpg',
  ])
  expect(mocks.upsert).toHaveBeenLastCalledWith(
    expect.objectContaining({ id: 'photo-id', listing_id: 'listing', sort_order: 0 }),
    { onConflict: 'id', ignoreDuplicates: true },
  )
  expect(mocks.cover).toHaveBeenCalledTimes(2)
})
it('stops on forbidden uploads and never inserts metadata or updates a cover', async () => {
  mocks.upload.mockResolvedValue({ error: { statusCode: '403', message: 'Not allowed' } })
  await expect(
    uploadListingImage(
      'other-listing',
      new File(['x'], 'photo.png', { type: 'image/png' }),
      0,
      'id',
    ),
  ).rejects.toMatchObject({ statusCode: '403' })
  expect(mocks.upsert).not.toHaveBeenCalled()
  expect(mocks.cover).not.toHaveBeenCalled()
})

import '../test-setup'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { ListingGallery } from './listing-gallery'
import { listingPhotos } from '@/lib/listing-detail'
vi.mock('./listing-image', () => ({
  ListingImage: ({ path, alt }: { path: string; alt: string }) => <img src={path} alt={alt} />,
}))
vi.mock('./app-dialog', () => ({
  AppDialog: ({ children }: { children: React.ReactNode }) => <div role="dialog">{children}</div>,
}))
afterEach(cleanup)
const photos = [
  { id: 'a', storagePath: '/a.jpg', altText: 'Front' },
  { id: 'b', storagePath: '/b.jpg', altText: 'Back' },
]
it('uses a cover even when legacy listings have no photo rows, without duplicating it', () => {
  expect(listingPhotos([], '/cover.jpg', 'Desk')).toEqual([
    { id: '/cover.jpg', storagePath: '/cover.jpg', altText: 'Desk' },
  ])
  expect(listingPhotos(photos, '/a.jpg', 'Desk').map((p) => p.storagePath)).toEqual([
    '/a.jpg',
    '/b.jpg',
  ])
})
it('supports thumbnails, arrows, enlargement and changed listing photos', () => {
  const { rerender } = render(<ListingGallery images={photos} title="Desk" />)
  const primary = () =>
    within(screen.getByRole('button', { name: 'Enlarge photo' })).getByRole('img')
  expect(primary()).toHaveAttribute('src', '/a.jpg')
  fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
  expect(primary()).toHaveAttribute('src', '/b.jpg')
  fireEvent.keyDown(screen.getByRole('button', { name: 'Photo 2' }), { key: 'ArrowLeft' })
  expect(primary()).toHaveAttribute('src', '/a.jpg')
  fireEvent.click(screen.getByRole('button', { name: 'Photo 2' }))
  fireEvent.click(screen.getByRole('button', { name: 'Enlarge photo' }))
  expect(within(screen.getByRole('dialog')).getByRole('img')).toHaveAttribute('src', '/b.jpg')
  rerender(<ListingGallery images={[photos[0]]} title="Desk" />)
  expect(primary()).toHaveAttribute('src', '/a.jpg')
})
it('shows an honest empty state with no broken image or controls', () => {
  render(<ListingGallery images={[]} title="Desk" />)
  expect(screen.getByText('No photos added')).toBeVisible()
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

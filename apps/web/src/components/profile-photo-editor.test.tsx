import '../test-setup'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
const id = '00000000-0000-0000-0000-000000000001'
const mocks = vi.hoisted(() => ({ appearance: vi.fn(), save: vi.fn(), decode: vi.fn(), prepare: vi.fn(), dispose: vi.fn(), session: vi.fn() }))
vi.mock('@/hooks/useAppStore', () => ({ useAppStore: () => ({ session: { user: { id: '00000000-0000-0000-0000-000000000001' } }, loading: false }) }))
vi.mock('@/lib/profile-photos', () => ({ fetchProfileAppearance: mocks.appearance, saveProfileAppearance: mocks.save, loadProfilePhoto: async () => null, validProfileId: () => true }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: mocks.session } } }))
vi.mock('@/lib/prepare-profile-photo', async (original) => ({ ...await original<object>(), decodeProfilePhoto: mocks.decode, prepareProfilePhoto: mocks.prepare }))
import ProfilePhotoEditor from './profile-photo-editor'
const clients: QueryClient[] = []
beforeEach(() => {
  vi.resetAllMocks()
  mocks.appearance.mockResolvedValue({ avatar_path: null, avatar_colour: null })
  mocks.save.mockResolvedValue({ avatar_path: null, avatar_colour: 'sage' })
  mocks.session.mockResolvedValue({ data: { session: { user: { id } } } })
  mocks.decode.mockResolvedValue({ width: 1200, height: 800, url: 'blob:preview', source: new Image(), dispose: mocks.dispose })
  mocks.prepare.mockResolvedValue(new File(['resized'], 'profile.webp', { type: 'image/webp' }))
})
afterEach(() => { cleanup(); clients.splice(0).forEach((c) => c.clear()) })
async function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  clients.push(client)
  const view = render(<QueryClientProvider client={client}><ProfilePhotoEditor userId={id} name="Jason Keenan" /></QueryClientProvider>)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Add photo' })).toBeEnabled())
  return { ...view, client }
}
it('previews a chosen colour before saving, and lets the user restore automatic colour', async () => {
  await open()
  expect(screen.getByRole('button', { name: 'Automatic' })).toHaveAttribute('aria-pressed', 'true')
  fireEvent.click(screen.getByRole('button', { name: 'Sage' }))
  expect(screen.getByRole('button', { name: 'Sage' })).toHaveAttribute('aria-pressed', 'true')
  expect(mocks.save).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Save colour' }))
  await screen.findByText('Profile image saved.')
  expect(mocks.save).toHaveBeenCalledWith(id, { avatar_path: null, avatar_colour: null }, 'sage', undefined)
  fireEvent.click(screen.getByRole('button', { name: 'Automatic' }))
  expect(screen.getByRole('button', { name: 'Save colour' })).toBeEnabled()
  fireEvent.click(screen.getByRole('button', { name: 'Save colour' }))
  await waitFor(() => expect(mocks.save).toHaveBeenLastCalledWith(id, { avatar_path: null, avatar_colour: 'sage' }, null, undefined))
})
it('opens a crop preview and only uploads the prepared image after Save', async () => {
  await open()
  fireEvent.change(screen.getByLabelText('Choose profile photo'), { target: { files: [new File(['photo'], 'phone.jpg', { type: 'image/jpeg' })] } })
  await screen.findByAltText('Profile photo preview')
  expect(mocks.save).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText('Photo zoom'), { target: { value: '2' } })
  fireEvent.change(screen.getByLabelText('Horizontal photo position'), { target: { value: '.8' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save image' }))
  await screen.findByText('Profile image saved.')
  expect(mocks.prepare).toHaveBeenCalledWith(expect.objectContaining({ width: 1200 }), { zoom: 2, x: .8, y: .5 })
  expect(mocks.save).toHaveBeenCalledWith(id, expect.any(Object), null, expect.objectContaining({ name: 'profile.webp' }))
  expect(mocks.dispose).toHaveBeenCalledOnce()
  expect(screen.queryByAltText('Profile photo preview')).toBeNull()
})
it('keeps the crop and error visible after a failed save', async () => {
  mocks.save.mockRejectedValue(new Error('Upload failed'))
  await open()
  fireEvent.change(screen.getByLabelText('Choose profile photo'), { target: { files: [new File(['photo'], 'phone.jpg', { type: 'image/jpeg' })] } })
  await screen.findByAltText('Profile photo preview')
  fireEvent.click(screen.getByRole('button', { name: 'Save image' }))
  expect(await screen.findByRole('alert')).toHaveTextContent('Upload failed')
  expect(screen.getByAltText('Profile photo preview')).toBeVisible()
  expect(mocks.dispose).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(mocks.dispose).toHaveBeenCalledOnce()
})
it('keeps the colour when removing an existing photo', async () => {
  mocks.appearance.mockResolvedValue({ avatar_path: 'photo.webp', avatar_colour: 'rose' })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } }); clients.push(client)
  render(<QueryClientProvider client={client}><ProfilePhotoEditor userId={id} name="Jason" /></QueryClientProvider>)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Remove photo' })).toBeEnabled())
  fireEvent.click(screen.getByRole('button', { name: 'Remove photo' }))
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith(id, { avatar_path: 'photo.webp', avatar_colour: 'rose' }, 'rose', null))
})
it('releases a late photo decode after leaving the page', async () => {
  let resolve!: (photo: unknown) => void
  mocks.decode.mockReturnValue(new Promise((done) => { resolve = done }))
  const view = await open()
  fireEvent.change(screen.getByLabelText('Choose profile photo'), { target: { files: [new File(['photo'], 'phone.jpg', { type: 'image/jpeg' })] } })
  view.unmount()
  resolve({ width: 100, height: 100, dispose: mocks.dispose })
  await waitFor(() => expect(mocks.dispose).toHaveBeenCalledOnce())
  expect(mocks.save).not.toHaveBeenCalled()
})

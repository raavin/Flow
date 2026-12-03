import { beforeEach, expect, it, vi } from 'vitest'
const storage = vi.hoisted(() => ({ from: vi.fn(), createSignedUrls: vi.fn(), upload: vi.fn(), remove: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { storage: { from: storage.from } } }))
import { getSignedDmImageUrls, getSignedMessageImageUrls, getSignedPostImageUrls, uploadPostImages, uploadPostVideoFiles, uploadDmImages } from './message-media'

beforeEach(() => {
  vi.clearAllMocks()
  storage.from.mockReturnValue({ createSignedUrls: storage.createSignedUrls, upload: storage.upload, remove: storage.remove })
  storage.upload.mockReset().mockResolvedValue({ error: null })
  storage.remove.mockReset().mockResolvedValue({ error: null })
  storage.createSignedUrls.mockImplementation(async (paths: string[]) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://example.test/${path}?signed`, error: null })), error: null,
  }))
})

it('validates every attachment before uploading and uses trusted MIME extensions', async () => {
  const image = new File(['image'], 'misleading.html', { type: 'image/png' })
  const executable = new File(['script'], 'photo.jpg', { type: 'text/html' })
  await expect(uploadPostImages('user', [image, executable])).rejects.toThrow('Choose a JPG')
  expect(storage.upload).not.toHaveBeenCalled()
  const oversized = new File(['image'], 'large.png', { type: 'image/png' })
  Object.defineProperty(oversized, 'size', { value: 11 * 1024 * 1024 })
  await expect(uploadDmImages('user', [oversized])).rejects.toThrow('10 MB')
  expect(storage.upload).not.toHaveBeenCalled()
  await expect(uploadPostVideoFiles('user', [image])).rejects.toThrow('supported video')
  const paths = await uploadPostImages('user', [image])
  expect(paths[0]).toMatch(/^user\/[a-f0-9-]+\.png$/)
  expect(storage.upload).toHaveBeenCalledTimes(1)
})

it('removes already uploaded attachments if a later upload fails', async () => {
  storage.upload.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: new Error('Upload failed') })
  const image = new File(['image'], 'photo.jpg', { type: 'image/jpeg' })
  await expect(uploadPostImages('user', [image, image])).rejects.toThrow('Upload failed')
  expect(storage.remove).toHaveBeenCalledWith([storage.upload.mock.calls[0][0]])
})

it('signs a post’s images, video and audio in one deduplicated request', async () => {
  const result = await getSignedPostImageUrls(['user/a.jpg', 'user/a.jpg', 'vid:user/b.mp4', 'aud:user/c.mp3'])
  expect(storage.from).toHaveBeenCalledWith('post-media')
  expect(storage.createSignedUrls).toHaveBeenCalledTimes(1)
  expect(storage.createSignedUrls).toHaveBeenCalledWith(['user/a.jpg', 'user/b.mp4', 'user/c.mp3'], 300)
  expect(result).toEqual({
    'user/a.jpg': 'https://example.test/user/a.jpg?signed',
    'vid:user/b.mp4': 'https://example.test/user/b.mp4?signed',
    'aud:user/c.mp3': 'https://example.test/user/c.mp3?signed',
  })
})

it('does not make storage requests for external media or an empty post', async () => {
  expect(await getSignedPostImageUrls(['video:https://example.test/video', 'audio:https://example.test/audio'])).toEqual({
    'video:https://example.test/video': 'https://example.test/video',
    'audio:https://example.test/audio': 'https://example.test/audio',
  })
  expect(await getSignedPostImageUrls([])).toEqual({})
  expect(storage.from).not.toHaveBeenCalled()
})

it('omits missing or denied post attachments without inventing public URLs', async () => {
  storage.createSignedUrls.mockResolvedValue({ data: [
    { path: 'user/allowed.jpg', signedUrl: 'https://example.test/allowed', error: null },
    { path: 'user/denied.jpg', signedUrl: 'https://example.test/denied', error: 'Denied' },
    { path: 'user/missing.jpg', signedUrl: null, error: 'Not found' },
  ], error: null })
  expect(await getSignedPostImageUrls(['user/allowed.jpg', 'user/denied.jpg', 'user/missing.jpg'])).toEqual({
    'user/allowed.jpg': 'https://example.test/allowed',
  })
})

it('propagates request failures so the query can recover', async () => {
  storage.createSignedUrls.mockResolvedValue({ data: null, error: new Error('Offline') })
  await expect(getSignedPostImageUrls(['user/a.jpg'])).rejects.toThrow('Offline')
})

it('bounds large conversation batches and preserves the existing expiry', async () => {
  const paths = Array.from({ length: 101 }, (_, i) => `user/${i}.jpg`)
  const result = await getSignedDmImageUrls([...paths, paths[0]])
  expect(storage.createSignedUrls).toHaveBeenCalledTimes(2)
  expect(storage.createSignedUrls).toHaveBeenNthCalledWith(1, paths.slice(0, 100), 3600)
  expect(storage.createSignedUrls).toHaveBeenNthCalledWith(2, paths.slice(100), 3600)
  expect(Object.keys(result)).toHaveLength(101)
  expect(storage.from).toHaveBeenCalledWith('dm-media')
})

it('reports incomplete private-message attachments as a recoverable failure', async () => {
  storage.createSignedUrls.mockResolvedValue({ data: [{ path: 'user/a.jpg', signedUrl: null, error: 'Denied' }], error: null })
  await expect(getSignedMessageImageUrls(['user/a.jpg'])).rejects.toThrow('Attachments could not be loaded')
  expect(storage.from).toHaveBeenCalledWith('message-media')
})

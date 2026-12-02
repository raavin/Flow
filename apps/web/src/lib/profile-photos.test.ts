import { afterEach, beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), signed: vi.fn(), upload: vi.fn(), remove: vi.fn(), from: vi.fn(), session: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: {
  rpc: mocks.rpc, from: mocks.from, auth: { getSession: mocks.session },
  storage: { from: () => ({ createSignedUrls: mocks.signed, upload: mocks.upload, remove: mocks.remove }) },
} }))
import { loadProfilePhoto, saveProfileAppearance } from './profile-photos'
const alice = '00000000-0000-0000-0000-000000000001', bob = '00000000-0000-0000-0000-000000000002'
const path = `${alice}/10000000-0000-0000-0000-000000000001.webp`
const previous = { avatar_path: path, avatar_colour: 'sage' as const }
let query: ReturnType<typeof makeQuery>
function makeQuery() {
  const q = { update: vi.fn(), eq: vi.fn(), is: vi.fn(), select: vi.fn(), maybeSingle: vi.fn() }
  for (const method of ['update', 'eq', 'is', 'select'] as const) q[method].mockReturnValue(q)
  q.maybeSingle.mockResolvedValue({ data: { avatar_path: null, avatar_colour: 'sage' }, error: null })
  return q
}
beforeEach(() => {
  vi.resetAllMocks()
  query = makeQuery(); mocks.from.mockReturnValue(query)
  mocks.session.mockResolvedValue({ data: { session: { user: { id: alice } } } })
  mocks.upload.mockResolvedValue({ error: null }); mocks.remove.mockResolvedValue({ error: null })
  mocks.rpc.mockResolvedValue({ data: [{ id: alice, path, colour: 'sage' }, { id: bob, path: null, colour: 'rose' }], error: null })
  mocks.signed.mockResolvedValue({ data: [{ path, signedUrl: 'https://storage.test/signed' }], error: null })
})
afterEach(() => vi.useRealTimers())
it('batches concurrent avatars, deduplicates people and signs only photos', async () => {
  const results = await Promise.all([alice, bob, alice].map((id) => loadProfilePhoto(id, null, new AbortController().signal)))
  expect(mocks.rpc).toHaveBeenCalledTimes(1)
  expect(mocks.rpc).toHaveBeenCalledWith('get_profile_photos', { p_ids: [alice, bob], p_expected_user: null })
  expect(mocks.signed).toHaveBeenCalledWith([path], 300)
  expect(results[1]).toEqual({ path: null, url: null, colour: 'rose' })
  expect(results[0]).toEqual(results[2])
})
it('does not sign unrelated paths, external URLs or metadata from unrequested profiles', async () => {
  mocks.rpc.mockResolvedValue({ data: [{ id: alice, path: `${bob}/photo.webp`, colour: 'evil' }, { id: bob, path, colour: 'blue' }], error: null })
  expect(await loadProfilePhoto(alice, null, new AbortController().signal)).toEqual({ path: null, url: null, colour: null })
  expect(mocks.signed).not.toHaveBeenCalled()
})
it('separates viewers and replaces a batch cancelled before it started', async () => {
  const controller = new AbortController()
  const abandoned = loadProfilePhoto(alice, null, controller.signal).catch((e) => e.name)
  controller.abort()
  const result = loadProfilePhoto(alice, null, new AbortController().signal)
  const member = loadProfilePhoto(bob, bob, new AbortController().signal)
  expect(await abandoned).toBe('AbortError')
  await Promise.all([result, member])
  expect(mocks.rpc).toHaveBeenCalledTimes(2)
  expect(mocks.rpc.mock.calls.map(([, args]) => args.p_expected_user)).toEqual([null, bob])
})
it('discards a late result when the viewer signs out', async () => {
  let resolve!: (value: unknown) => void
  mocks.rpc.mockReturnValue(new Promise((done) => { resolve = done }))
  const controller = new AbortController()
  const result = loadProfilePhoto(alice, alice, controller.signal).catch((e) => e.name)
  await new Promise((r) => setTimeout(r, 5))
  controller.abort()
  resolve({ data: [{ id: alice, path, colour: null }], error: null })
  expect(await result).toBe('AbortError')
  expect(mocks.signed).not.toHaveBeenCalled()
})
it('persists colour without uploading or deleting a photo', async () => {
  await saveProfileAppearance(alice, previous, 'rose')
  expect(query.update).toHaveBeenCalledWith({ avatar_path: path, avatar_colour: 'rose' })
  expect(query.eq).toHaveBeenCalledWith('avatar_path', path)
  expect(query.eq).toHaveBeenCalledWith('avatar_colour', 'sage')
  expect(mocks.upload).not.toHaveBeenCalled()
  expect(mocks.remove).not.toHaveBeenCalled()
})
it('removes a photo after unlinking it, keeping its chosen colour', async () => {
  await saveProfileAppearance(alice, previous, 'sage', null)
  expect(query.update).toHaveBeenCalledWith({ avatar_path: null, avatar_colour: 'sage' })
  expect(mocks.remove).toHaveBeenCalledWith([path])
  expect(query.maybeSingle.mock.invocationCallOrder[0]).toBeLessThan(mocks.remove.mock.invocationCallOrder[0])
})
it('keeps the existing photo when uploading fails', async () => {
  mocks.upload.mockResolvedValue({ error: new Error('Offline') })
  await expect(saveProfileAppearance(alice, previous, 'sage', new File(['photo'], 'profile.webp', { type: 'image/webp' }))).rejects.toThrow('Offline')
  expect(query.update).not.toHaveBeenCalled()
  expect(mocks.remove).not.toHaveBeenCalled()
})
it('cleans a new upload after a conflicting save, without removing the original', async () => {
  query.maybeSingle.mockResolvedValue({ data: null, error: null })
  await expect(saveProfileAppearance(alice, previous, 'sage', new File(['photo'], 'profile.webp', { type: 'image/webp' }))).rejects.toThrow('changed elsewhere')
  const uploaded = mocks.upload.mock.calls[0][0]
  expect(uploaded).not.toBe(path)
  expect(mocks.upload.mock.calls[0][2]).toMatchObject({ upsert: false })
  expect(mocks.remove).toHaveBeenCalledExactlyOnceWith([uploaded])
})
it('refuses writes after switching accounts and rejects unprocessed or oversized images', async () => {
  mocks.session.mockResolvedValue({ data: { session: { user: { id: bob } } } })
  await expect(saveProfileAppearance(alice, previous, 'sage')).rejects.toThrow('account changed')
  mocks.session.mockResolvedValue({ data: { session: { user: { id: alice } } } })
  for (const file of [new File(['<svg/>'], 'photo.svg', { type: 'image/svg+xml' }), new File([new Uint8Array(524289)], 'large.png', { type: 'image/png' })]) {
    await expect(saveProfileAppearance(alice, previous, 'sage', file)).rejects.toThrow('valid photo')
  }
  expect(mocks.upload).not.toHaveBeenCalled()
  expect(query.update).not.toHaveBeenCalled()
})

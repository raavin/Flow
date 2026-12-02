import { supabase } from './supabase'
import { isAvatarColour, type AvatarColour } from './avatar-colours'

export type ProfileAppearance = { avatar_path: string | null; avatar_colour: AvatarColour | null }
export type ProfilePhoto = { path: string | null; url: string | null; colour: AvatarColour | null }
const bucket = 'profile-photos'
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const idPattern = new RegExp(`^${uuid}$`)
const pathPattern = new RegExp(`^${uuid}/${uuid}\\.(webp|png|jpg)$`)
export const validProfileId = (id?: string | null): id is string => !!id && idPattern.test(id)
const ownPath = (path: string, id: string) => pathPattern.test(path) && path.startsWith(`${id}/`)

type Waiting = { id: string; signal: AbortSignal; resolve: (photo: ProfilePhoto | null) => void; reject: (error: unknown) => void }
type Batch = { viewer: string | null; waiting: Waiting[]; controller: AbortController }
const batches = new Map<string | null, Batch>()

/** Concurrent visible avatars share one metadata request and one signing request per 100 people. */
export function loadProfilePhoto(id: string, viewer: string | null, signal: AbortSignal): Promise<ProfilePhoto | null> {
  if (!validProfileId(id) || signal.aborted) return Promise.resolve(null)
  return new Promise((resolve, reject) => {
    let batch = batches.get(viewer)
    if (!batch || batch.controller.signal.aborted) {
      batch = { viewer, waiting: [], controller: new AbortController() }
      batches.set(viewer, batch)
      const pending = batch
      setTimeout(() => { void flush(pending) }, 0)
    }
    const pending = batch
    const abort = () => {
      reject(new DOMException('Avatar request cancelled', 'AbortError'))
      if (pending.waiting.every((request) => request.signal.aborted)) pending.controller.abort()
    }
    signal.addEventListener('abort', abort, { once: true })
    const done = () => signal.removeEventListener('abort', abort)
    batch.waiting.push({ id, signal, resolve: (photo) => { done(); resolve(photo) }, reject: (error) => { done(); reject(error) } })
  })
}

async function flush(batch: Batch) {
  if (batches.get(batch.viewer) === batch) batches.delete(batch.viewer)
  const active = batch.waiting.filter((request) => !request.signal.aborted)
  if (!active.length) return
  try {
    const client = supabase
    if (!client) throw new Error('Profile photos are unavailable.')
    const ids = [...new Set(active.map((request) => request.id))]
    const result = new Map<string, ProfilePhoto>()
    for (let start = 0; start < ids.length; start += 100) {
      const wanted = ids.slice(start, start + 100)
      const request = client.rpc('get_profile_photos', { p_ids: wanted, p_expected_user: batch.viewer })
      const { data, error } = await (typeof request.abortSignal === 'function' ? request.abortSignal(batch.controller.signal) : request)
      if (error) throw error
      const rows = (Array.isArray(data) ? data : []) as { id: string; path: string | null; colour: string | null }[]
      const safe = rows.filter((row) => wanted.includes(row.id))
      const paths = [...new Set(safe.flatMap((row) => row.path && ownPath(row.path, row.id) ? [row.path] : []))]
      const urls = new Map<string, string>()
      if (paths.length && !batch.controller.signal.aborted) {
        const signed = await client.storage.from(bucket).createSignedUrls(paths, 300)
        if (signed.error) throw signed.error
        for (const item of signed.data ?? []) if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl)
      }
      for (const row of safe) result.set(row.id, {
        path: row.path && ownPath(row.path, row.id) ? row.path : null,
        url: row.path ? urls.get(row.path) ?? null : null,
        colour: isAvatarColour(row.colour) ? row.colour : null,
      })
    }
    for (const item of active) if (!item.signal.aborted) item.resolve(result.get(item.id) ?? null)
  } catch (error) {
    for (const item of active) if (!item.signal.aborted) item.reject(error)
  }
}

export async function fetchProfileAppearance(userId: string): Promise<ProfileAppearance> {
  if (!supabase) throw new Error('Profile photos are unavailable.')
  const { data, error } = await supabase.from('profiles').select('avatar_path,avatar_colour').eq('id', userId).single()
  if (error) throw error
  if (!data) throw new Error('Your profile could not be loaded.')
  return { avatar_path: data.avatar_path ?? null, avatar_colour: isAvatarColour(data.avatar_colour) ? data.avatar_colour : null }
}

/** Compare both previous fields so another device's changes are not silently overwritten. */
export async function saveProfileAppearance(userId: string, previous: ProfileAppearance, colour: AvatarColour | null, photo?: File | null) {
  const client = supabase
  if (!client) throw new Error('Profile photos are unavailable.')
  if (!validProfileId(userId) || (colour !== null && !isAvatarColour(colour))) throw new Error('Invalid profile settings.')
  const { data: { session } } = await client.auth.getSession()
  if (session?.user.id !== userId) throw new Error('Your account changed. Please reopen your profile.')
  let path = previous.avatar_path
  let uploaded: string | undefined
  if (photo) {
    const extension = { 'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg' }[photo.type]
    if (!extension || photo.size > 524288 || !photo.size) throw new Error('Choose a valid photo up to 512 KB after resizing.')
    path = `${userId}/${crypto.randomUUID()}.${extension}`
    const { error } = await client.storage.from(bucket).upload(path, photo, { upsert: false, contentType: photo.type, cacheControl: '300' })
    if (error) throw error
    uploaded = path
  } else if (photo === null) path = null
  const removeUnused = async (unused: string) => {
    // Server policy refuses deletion if an ambiguous save actually made this the current photo.
    try { await client.storage.from(bucket).remove([unused]) } catch { /* Not publicly readable once unlinked. */ }
  }
  try {
    let request = client.from('profiles').update({ avatar_path: path, avatar_colour: colour }).eq('id', userId)
    request = previous.avatar_path === null ? request.is('avatar_path', null) : request.eq('avatar_path', previous.avatar_path)
    request = previous.avatar_colour === null ? request.is('avatar_colour', null) : request.eq('avatar_colour', previous.avatar_colour)
    const { data, error } = await request.select('avatar_path,avatar_colour').maybeSingle()
    if (error) throw error
    if (!data) throw new Error('Your profile image changed elsewhere. Reload it before saving again.')
    if (previous.avatar_path && previous.avatar_path !== path && ownPath(previous.avatar_path, userId)) await removeUnused(previous.avatar_path)
    return data as ProfileAppearance
  } catch (error) {
    if (uploaded) await removeUnused(uploaded)
    throw error
  }
}

import { supabase } from './supabase'

type MediaBucket = 'message-media' | 'post-media' | 'dm-media'
type MediaKind = 'image' | 'video' | 'audio'
const extensions: Record<string, string> = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/ogg': 'ogg', 'audio/webm': 'webm',
  'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/aac': 'aac', 'audio/flac': 'flac',
}

async function uploadFiles(bucket: MediaBucket, userId: string, files: File[], kind: MediaKind = 'image') {
  if (!supabase) throw new Error('Supabase is not configured.')
  if (!files.length) return []
  if (!userId) throw new Error('Sign in to upload attachments.')
  if (files.length > 8) throw new Error('Attach up to 8 files at a time.')
  const maxMb = kind === 'image' ? 10 : 25
  // Validate the whole batch before creating any storage objects.
  for (const file of files) {
    if (!extensions[file.type] || !file.type.startsWith(`${kind}/`)) {
      throw new Error(kind === 'image' ? 'Choose a JPG, PNG, WebP or GIF image.' : `Choose a supported ${kind} file.`)
    }
    if (!file.size || file.size > maxMb * 1024 * 1024) throw new Error(`Each ${kind} must be between 1 byte and ${maxMb} MB.`)
  }
  const storage = supabase.storage.from(bucket)
  const uploadedPaths: string[] = []
  try {
    for (const original of files) {
      // Reuse the lazy image resizer. Keep animated GIFs intact.
      const file = kind === 'image' && original.type !== 'image/gif'
        ? await (await import('./prepare-listing-photo')).prepareListingPhoto(original)
        : original
      const path = `${userId}/${crypto.randomUUID()}.${extensions[file.type]}`
      const { error } = await storage.upload(path, file, { upsert: false, contentType: file.type })
      if (error) throw error
      uploadedPaths.push(path)
    }
    return uploadedPaths
  } catch (error) {
    // A partial failed upload must not leave billable, unattached files behind.
    if (uploadedPaths.length) await storage.remove(uploadedPaths).catch(() => undefined)
    throw error
  }
}

async function getSignedUrls(bucket: MediaBucket, paths: string[], expiresIn = 3600, partial = false) {
  const client = supabase
  if (!client || !paths.length) return {}
  const unique = [...new Set(paths)]
  const result = new Map<string, string>()
  // Bound large conversation histories; normal posts need a single request.
  for (let start = 0; start < unique.length; start += 100) {
    const batch = unique.slice(start, start + 100)
    const { data, error } = await client.storage.from(bucket).createSignedUrls(batch, expiresIn)
    if (error) throw error
    for (const item of data ?? []) {
      if (item.path && !item.error && item.signedUrl) result.set(item.path, item.signedUrl)
    }
    if (!partial && batch.some((path) => !result.has(path))) throw new Error('Attachments could not be loaded.')
  }
  return Object.fromEntries(result)
}

export function uploadMessageImages(userId: string, files: File[]) {
  return uploadFiles('message-media', userId, files)
}

export function getSignedMessageImageUrls(paths: string[]) {
  return getSignedUrls('message-media', paths)
}

export function uploadPostImages(userId: string, files: File[]) {
  return uploadFiles('post-media', userId, files)
}

export async function uploadPostVideoFiles(userId: string, files: File[]): Promise<string[]> {
  const paths = await uploadFiles('post-media', userId, files, 'video')
  return paths.map((p) => `vid:${p}`)
}

export async function uploadPostAudioFiles(userId: string, files: File[]): Promise<string[]> {
  const paths = await uploadFiles('post-media', userId, files, 'audio')
  return paths.map((p) => `aud:${p}`)
}

export async function getSignedPostImageUrls(paths: string[]): Promise<Record<string, string>> {
  if (!supabase || !paths.length) return {}
  const stored = paths.filter((path) => !/^(video|audio):/.test(path))
  const signed = await getSignedUrls('post-media', stored.map((path) => path.replace(/^(vid|aud):/, '')), 300, true)
  const result = new Map<string, string>()
  for (const path of paths) {
    if (/^(video|audio):/.test(path)) result.set(path, path.replace(/^(video|audio):/, ''))
    else {
      const url = signed[path.replace(/^(vid|aud):/, '')]
      if (url) result.set(path, url)
    }
  }
  return Object.fromEntries(result)
}

export function uploadDmImages(userId: string, files: File[]) {
  return uploadFiles('dm-media', userId, files)
}

export function getSignedDmImageUrls(paths: string[]) {
  return getSignedUrls('dm-media', paths, 300, true)
}

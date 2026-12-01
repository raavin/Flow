import { supabase } from './supabase'

type MediaBucket = 'message-media' | 'post-media' | 'dm-media'

async function uploadFiles(bucket: MediaBucket, userId: string, files: File[]) {
  if (!supabase) throw new Error('Supabase is not configured.')

  const uploadedPaths: string[] = []

  for (const file of files) {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? 'jpg'
    const path = `${userId}/${crypto.randomUUID()}.${extension}`
    const { error } = await supabase.storage.from(bucket).upload(path, file, {
      upsert: false,
      contentType: file.type || 'image/jpeg',
    })
    if (error) throw error
    uploadedPaths.push(path)
  }

  return uploadedPaths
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
  const paths = await uploadFiles('post-media', userId, files)
  return paths.map((p) => `vid:${p}`)
}

export async function uploadPostAudioFiles(userId: string, files: File[]): Promise<string[]> {
  const paths = await uploadFiles('post-media', userId, files)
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
  return getSignedUrls('dm-media', paths)
}

import { supabase } from './supabase'

export async function fetchDmThreads() {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('dm_inbox')
  if (error) throw error
  return (data ?? []) as {
    id: string
    title: string
    thread_kind: string
    linked_project_id: string | null
    created_at: string
    last_body: string | null
    last_at: string
    unread: number
  }[]
}

export async function createDmThread(input: {
  ownerId: string
  title: string
  threadKind: 'direct' | 'group'
  linkedProjectId?: string | null
  memberIds: string[]
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const memberIds = [...new Set(input.memberIds)]
  const { data, error } = await supabase.rpc('create_dm_thread', {
    p_title: input.title,
    p_thread_kind: input.threadKind,
    p_linked_project_id: input.linkedProjectId ?? null,
    p_member_ids: memberIds,
  })
  if (error) throw error
  const thread = Array.isArray(data) ? data[0] : data
  if (!thread) {
    throw new Error('Direct message thread could not be created.')
  }
  return thread
}

export const DM_PAGE_SIZE = 50
type MessageCursor = { createdAt: string; id: string }
export function dmMessageCursor(
  page: { created_at: string; id: string }[],
): MessageCursor | undefined {
  const last = page.at(-1)
  return page.length === DM_PAGE_SIZE && last
    ? { createdAt: last.created_at, id: last.id }
    : undefined
}

export async function fetchDmMessagePage(
  threadId: string,
  before?: MessageCursor,
  signal?: AbortSignal,
) {
  if (!supabase) return []
  let query = supabase
    .from('dm_messages')
    .select('id, client_id, author_id, body, metadata, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(DM_PAGE_SIZE)
  if (before) {
    // Cursor values enter a PostgREST OR expression; never interpolate arbitrary input.
    if (
      !/^[0-9a-f-]{36}$/i.test(before.id) ||
      !/^\d{4}-\d\d-\d\dT[\d:.+-]+Z?$/.test(before.createdAt) ||
      !Number.isFinite(Date.parse(before.createdAt))
    ) {
      throw new Error('Invalid message cursor')
    }
    query = query.or(
      `created_at.lt.${before.createdAt},and(created_at.eq.${before.createdAt},id.lt.${before.id})`,
    )
  }
  if (signal) query = query.abortSignal(signal)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function sendDmMessage(input: {
  threadId: string
  authorId: string
  body: string
  imagePaths?: string[]
  clientId?: string
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('dm_messages').insert({
    client_id: input.clientId,
    thread_id: input.threadId,
    author_id: input.authorId,
    body: input.body,
    metadata: { imagePaths: input.imagePaths ?? [] },
  })
  if (error && !(input.clientId && error.code === '23505')) throw error
}

import { supabase } from './supabase'

export async function fetchDmThreads() {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('conversation_inbox')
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
    muted: boolean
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
    .select(DM_MESSAGE_FIELDS)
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
  return (data ?? []) as unknown as DmMessage[]
}

export async function sendDmMessage(input: {
  threadId: string
  authorId: string
  body: string
  imagePaths?: string[]
  clientId?: string
  replyToId?: string | null
}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.from('dm_messages').insert({
    client_id: input.clientId,
    thread_id: input.threadId,
    author_id: input.authorId,
    body: input.body,
    metadata: { imagePaths: input.imagePaths ?? [] },
    reply_to_id: input.replyToId ?? null,
  })
  if (error && !(input.clientId && error.code === '23505')) throw error
}

export type DmMessage = {
  id: string
  client_id: string | null
  author_id: string
  body: string
  metadata: { imagePaths?: string[] }
  created_at: string
  reply_to_id: string | null
  edited_at: string | null
  pinned_at: string | null
  dm_reactions: { user_id: string; emoji: string }[]
}
export type Conversation = Awaited<ReturnType<typeof fetchDmThreads>>[number] & { muted: boolean }
export const DM_MESSAGE_FIELDS =
  'id,client_id,author_id,body,metadata,created_at,reply_to_id,edited_at,pinned_at,dm_reactions(user_id,emoji)'

export async function fetchConversationInbox(
  before?: { at: string; id: string },
  search = '',
  filter = 'all',
) {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('conversation_inbox', {
    p_before_at: before?.at ?? null,
    p_before_id: before?.id ?? null,
    p_search: search,
    p_kind: filter,
  })
  if (error) throw error
  return (data ?? []) as Conversation[]
}
export async function openProjectConversation(projectId: string) {
  if (!supabase) throw new Error('Not connected')
  const { data, error } = await supabase.rpc('open_project_conversation', {
    p_project_id: projectId,
  })
  if (error) throw error
  return data as string
}
export async function fetchConversation(threadId: string) {
  if (!supabase) throw new Error('Not connected')
  const { data, error } = await supabase
    .from('dm_threads')
    .select('id,title,owner_id,thread_kind,linked_project_id,dm_thread_members(user_id,muted)')
    .eq('id', threadId)
    .single()
  if (error) throw error
  return data as {
    id: string
    title: string
    owner_id: string
    thread_kind: string
    linked_project_id: string | null
    dm_thread_members: { user_id: string; muted: boolean }[]
  }
}
export async function fetchConversationPeople(threadId: string) {
  if (!supabase) return []
  const { data, error } = await supabase.rpc('conversation_people', {
    p_thread_id: threadId,
  })
  if (error) throw error
  return (data ?? []) as { id: string; display_name: string; handle: string }[]
}
export async function searchConversation(threadId: string, text: string, pinned = false) {
  if (!supabase) return []
  let query = supabase.from('dm_messages').select(DM_MESSAGE_FIELDS).eq('thread_id', threadId)
  if (pinned) query = query.not('pinned_at', 'is', null)
  else query = query.ilike('body', `%${text.replace(/[\\%_]/g, '\\$&')}%`)
  const { data, error } = await query
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(50)
  if (error) throw error
  return (data ?? []) as unknown as DmMessage[]
}
export async function changeMessage(id: string, action: 'edit' | 'delete' | 'pin', body?: string) {
  if (!supabase) throw new Error('Not connected')
  const { error } = await supabase.rpc('change_dm_message', {
    p_message_id: id,
    p_action: action,
    p_body: body ?? null,
  })
  if (error) throw error
}
export async function setConversationMuted(id: string, muted: boolean) {
  if (!supabase) throw new Error('Not connected')
  const { error } = await supabase.rpc('conversation_settings', {
    p_thread_id: id,
    p_muted: muted,
  })
  if (error) throw error
}
export async function manageConversation(
  id: string,
  action: 'save' | 'leave',
  title?: string,
  members: string[] = [],
) {
  if (!supabase) throw new Error('Not connected')
  const { error } = await supabase.rpc('manage_conversation', {
    p_thread_id: id,
    p_action: action,
    p_title: title ?? null,
    p_member_ids: members,
  })
  if (error) throw error
}
export async function setMessageReaction(
  messageId: string,
  userId: string,
  emoji: string,
  active: boolean,
) {
  if (!supabase) throw new Error('Not connected')
  const table = supabase.from('dm_reactions')
  const { error } = active
    ? await table.insert({ message_id: messageId, user_id: userId, emoji })
    : await table.delete().eq('message_id', messageId).eq('user_id', userId).eq('emoji', emoji)
  if (error && !(active && error.code === '23505')) throw error
}

export async function fetchReplyTargets(threadId: string, ids: string[]) {
  if (!supabase || !ids.length) return []
  const { data, error } = await supabase
    .from('dm_messages')
    .select('id,author_id,body')
    .eq('thread_id', threadId)
    .in('id', ids.slice(0, 100))
  if (error) throw error
  return (data ?? []) as { id: string; author_id: string; body: string }[]
}

export async function markConversationRead(threadId: string, through: string) {
  if (!supabase) return
  const { error } = await supabase.rpc('mark_conversation_read', {
    p_thread_id: threadId,
    p_through: through,
  })
  if (error) throw error
}

export async function fetchMessageActions(ids: string[]) {
  if (!supabase || !ids.length) return []
  const { data, error } = await supabase
    .from('source_actions')
    .select('id,source_message_id,project_id,object_id')
    .in('source_message_id', ids.slice(-100))
  if (error) throw error
  return (data ?? []) as {
    id: string
    source_message_id: string
    project_id: string | null
    object_id: string | null
  }[]
}

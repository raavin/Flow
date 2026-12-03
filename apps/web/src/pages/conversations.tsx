import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query'
import {
  ArrowLeft,
  BellOff,
  BriefcaseBusiness,
  ImagePlus,
  MessageCircle,
  MoreHorizontal,
  Pin,
  Plus,
  Reply,
  Search,
  Send,
  Users,
  X,
} from 'lucide-react'
import { AppButton, AppInput, AppSelect, AppTextarea } from '@superapp/ui'
import { dmThreadRoute } from '@/route-definitions'
import { useAppStore } from '@/hooks/useAppStore'
import { useDmRealtime } from '@/hooks/use-dm-realtime'
import { AppDialog } from '@/components/app-dialog'
import { ProfileAvatar } from '@/components/profile-avatar'
import { SourceAction } from '@/components/source-action'
import { QueryFeedback, MutationFeedback } from '@/components/request-feedback'
import { InfiniteLoadMore } from '@/components/infinite-load-more'
import { relativePostDate } from '@/lib/display-date'
import { fetchPeopleDirectory } from '@/lib/social'
import { getSignedDmImageUrls, uploadDmImages } from '@/lib/message-media'
import {
  createDmThread,
  fetchDmMessagePage,
  dmMessageCursor,
  sendDmMessage,
  fetchConversationInbox,
  fetchConversation,
  fetchConversationPeople,
  openProjectConversation,
  fetchMessageActions,
  changeMessage,
  markConversationRead,
  searchConversation,
  setConversationMuted,
  setMessageReaction,
  manageConversation,
  type Conversation,
  type DmMessage,
} from '@/lib/dm'

function useInbox(search: string, filter: string) {
  const [term, setTerm] = useState(search)
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search), 300)
    return () => clearTimeout(timer)
  }, [search])
  const { session } = useAppStore()
  return useInfiniteQuery({
    queryKey: ['dm-threads', 'inbox', session?.user.id, term, filter],
    initialPageParam: undefined as { at: string; id: string } | undefined,
    queryFn: ({ pageParam }) => fetchConversationInbox(pageParam, term, filter),
    getNextPageParam: (page) =>
      page.length === 50 ? { at: page[49].last_at, id: page[49].id } : undefined,
    enabled: !!session,
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  })
}

export function DmInboxPage() {
  return <MessagesWorkspace />
}
export function DmThreadPage() {
  const { threadId } = dmThreadRoute.useParams()
  return <MessagesWorkspace threadId={threadId} />
}

function MessagesWorkspace({ threadId }: { threadId?: string }) {
  const [creating, setCreating] = useState(false)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const inbox = useInbox(search, filter)
  const threads = useMemo(() => {
    const all = inbox.data?.pages.flat() ?? []
    return all.filter((thread, index) => all.findIndex((t) => t.id === thread.id) === index)
  }, [inbox.data])
  const visible = threads.filter(
    (t) =>
      t.title.toLowerCase().includes(search.toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'unread' ? t.unread > 0 && !t.muted : t.thread_kind === filter)),
  )
  return (
    <div className="conversation-workspace">
      {creating && <NewConversation onClose={() => setCreating(false)} />}
      <aside
        className={`conversation-inbox ${threadId ? 'conversation-inbox--selected' : ''}`}
        aria-label="Conversations"
      >
        <div className="space-y-3 border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-bold">Messages</h1>
            <button
              className="conversation-icon"
              aria-label="New message"
              onClick={() => setCreating(true)}
            >
              <Plus size={20} />
            </button>
          </div>
          <AppInput
            aria-label="Find a conversation"
            placeholder="Find a conversation"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <AppSelect
            aria-label="Show conversations"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="all">All conversations</option>
            <option value="unread">Unread</option>
            <option value="direct">People</option>
            <option value="group">Groups</option>
            <option value="project">Projects</option>
          </AppSelect>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="px-4">
            <QueryFeedback query={inbox} nextPageErrorHandled />
          </div>
          {visible.map((thread) => (
            <ConversationRow key={thread.id} thread={thread} selected={thread.id === threadId} />
          ))}
          {!inbox.isPending && !inbox.isError && !visible.length && (
            <p className="p-4 text-sm text-ink/65">
              {filter === 'project'
                ? 'Open a project’s Conversation tab to start its chat.'
                : search
                  ? 'No matching conversations.'
                  : filter === 'unread'
                    ? 'You’re all caught up.'
                    : 'No conversations yet. Start a message with someone.'}
            </p>
          )}
          <InfiniteLoadMore query={inbox} />
        </div>
      </aside>
      {threadId ? (
        <Chat
          key={threadId}
          threadId={threadId}
          inboxTitle={threads.find((t) => t.id === threadId)?.title}
        />
      ) : (
        <div className="conversation-welcome">
          <MessageCircle size={32} className="text-ink/50" />
          <h2 className="text-xl font-semibold">Your conversations</h2>
          <p className="max-w-xs text-sm text-ink/65">
            Message a person or start a group. Project conversations appear here too.
          </p>
          <AppButton onClick={() => setCreating(true)}>New message</AppButton>
        </div>
      )}
    </div>
  )
}

function ConversationRow({ thread, selected }: { thread: Conversation; selected: boolean }) {
  const Icon =
    thread.thread_kind === 'project'
      ? BriefcaseBusiness
      : thread.thread_kind === 'group'
        ? Users
        : MessageCircle
  return (
    <Link
      to="/app/messages/dm/$threadId"
      params={{ threadId: thread.id }}
      aria-current={selected ? 'page' : undefined}
      className={`conversation-row ${selected ? 'conversation-row--active' : ''}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cloud">
        <Icon size={19} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span
            className={`truncate ${thread.unread && !thread.muted ? 'font-bold' : 'font-medium'}`}
          >
            {thread.title}
          </span>
          {thread.muted && <BellOff size={13} aria-label="Muted" />}
        </span>
        <span className="block truncate text-sm text-ink/65">
          {thread.last_body || 'Start the conversation'}
        </span>
        <span className="block text-xs text-ink/50">{relativePostDate(thread.last_at)}</span>
      </span>
      {thread.unread > 0 && !thread.muted && (
        <span
          className="rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-on-accent"
          aria-label={`${thread.unread} unread`}
        >
          {thread.unread > 99 ? '99+' : thread.unread}
        </span>
      )}
    </Link>
  )
}

function PeoplePicker({
  selected,
  onChange,
  exclude = [],
}: {
  selected: string[]
  onChange: (ids: string[]) => void
  exclude?: string[]
}) {
  const { session } = useAppStore()
  const [search, setSearch] = useState('')
  const people = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: !!session,
    staleTime: 60_000,
  })
  const options = (people.data ?? []).filter(
    (p) =>
      p.id !== session?.user.id &&
      !exclude.includes(p.id) &&
      `${p.display_name} ${p.handle}`.toLowerCase().includes(search.toLowerCase()),
  )
  return (
    <div className="space-y-2">
      <AppInput
        aria-label="Find people"
        placeholder="Find people"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <QueryFeedback query={people} />
      <div className="max-h-64 overflow-y-auto rounded-xl border border-border">
        {options.map((person) => (
          <label
            key={person.id}
            className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2 hover:bg-cloud"
          >
            <input
              type="checkbox"
              checked={selected.includes(person.id)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...selected, person.id]
                    : selected.filter((id) => id !== person.id),
                )
              }
            />
            <ProfileAvatar
              profileId={person.id}
              label={person.display_name || person.handle}
              size={32}
            />
            <span className="min-w-0">
              <span className="block truncate">{person.display_name || person.handle}</span>
              <span className="text-xs text-ink/60">@{person.handle}</span>
            </span>
          </label>
        ))}
        {!people.isPending && !options.length && (
          <p className="p-3 text-sm text-ink/65">No matching people.</p>
        )}
      </div>
      <p className="text-sm text-ink/65">{selected.length} selected</p>
    </div>
  )
}

function NewConversation({ onClose }: { onClose: () => void }) {
  const [members, setMembers] = useState<string[]>([])
  const [title, setTitle] = useState('')
  const [group, setGroup] = useState(false)
  const { session } = useAppStore()
  const client = useQueryClient(),
    navigate = useNavigate()
  const isGroup = group || members.length > 1
  const create = useMutation({
    mutationFn: () =>
      createDmThread({
        ownerId: session!.user.id,
        title: isGroup ? title.trim() : 'Messages',
        threadKind: isGroup ? 'group' : 'direct',
        memberIds: members,
      }),
    onSuccess: (thread) => {
      void client.invalidateQueries({ queryKey: ['dm-threads'] })
      onClose()
      void navigate({
        to: '/app/messages/dm/$threadId',
        params: { threadId: thread.id },
      })
    },
  })
  return (
    <AppDialog title="New message" onClose={onClose} busy={create.isPending}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          create.mutate()
        }}
      >
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={isGroup}
            onChange={(e) => setGroup(e.target.checked)}
            disabled={members.length > 1}
          />
          Create a group
        </label>
        {isGroup && (
          <label className="grid gap-1 text-sm font-medium">
            Group name
            <AppInput
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
        )}
        <PeoplePicker selected={members} onChange={setMembers} />
        <p className="text-sm text-ink/65">Only the people in this conversation can read it.</p>
        <MutationFeedback mutation={create} />
        <div className="flex justify-end gap-2">
          <AppButton type="button" variant="ghost" onClick={onClose}>
            Cancel
          </AppButton>
          <AppButton
            type="submit"
            disabled={
              create.isPending ||
              !members.length ||
              members.length > 49 ||
              (isGroup && !title.trim())
            }
          >
            {isGroup ? 'Create group' : 'Open conversation'}
          </AppButton>
        </div>
      </form>
    </AppDialog>
  )
}

export function ProjectChat({ projectId }: { projectId: string }) {
  const client = useQueryClient()
  const thread = useQuery({
    queryKey: ['project-conversation', projectId],
    queryFn: async () => {
      const id = await openProjectConversation(projectId)
      void client.invalidateQueries({ queryKey: ['dm-threads'] })
      return id
    },
    staleTime: Infinity,
    retry: false,
  })
  return (
    <div className="conversation-project">
      <QueryFeedback query={thread} />
      {thread.data && !thread.isError && (
        <Chat key={thread.data} threadId={thread.data} projectContext={projectId} />
      )}
    </div>
  )
}

type Draft = {
  text: string
  files: File[]
  clientId: string
  replyId: string | null
  uploaded?: string[]
}
function Chat({
  threadId,
  projectContext,
  inboxTitle,
}: {
  threadId: string
  projectContext?: string
  inboxTitle?: string
}) {
  const { session } = useAppStore()
  const client = useQueryClient()
  const [body, setBody] = useState(''),
    [files, setFiles] = useState<File[]>([])
  const [reply, setReply] = useState<DmMessage | null>(null),
    [action, setAction] = useState<DmMessage | null>(null)
  const [editing, setEditing] = useState<DmMessage | null>(null),
    [editBody, setEditBody] = useState('')
  const [messageMenu, setMessageMenu] = useState<DmMessage | null>(null)
  const [deleting, setDeleting] = useState<DmMessage | null>(null)
  const [tools, setTools] = useState<'search' | 'pins' | 'people' | null>(null)
  const [search, setSearch] = useState(''),
    [searchTerm, setSearchTerm] = useState('')
  const [atBottom, setAtBottom] = useState(true),
    [newMessages, setNewMessages] = useState(false)
  const scroller = useRef<HTMLDivElement>(null),
    composer = useRef<HTMLTextAreaElement>(null)
  const initialized = useRef(false),
    earlierHeight = useRef<number | null>(null),
    latestId = useRef<string | null>(null)
  const lastDraft = useRef<Draft | null>(null)
  const detail = useQuery({
    queryKey: ['conversation', threadId],
    queryFn: () => fetchConversation(threadId),
  })
  const people = useQuery({
    queryKey: ['conversation-people', threadId],
    queryFn: () => fetchConversationPeople(threadId),
    staleTime: 60_000,
    enabled: detail.isSuccess,
  })
  const refreshInterval = useDmRealtime(threadId, false)
  const messagesQuery = useInfiniteQuery({
    queryKey: ['dm-messages', threadId],
    initialPageParam: undefined as ReturnType<typeof dmMessageCursor>,
    queryFn: ({ pageParam, signal }) => fetchDmMessagePage(threadId, pageParam, signal),
    getNextPageParam: dmMessageCursor,
    enabled: !!session,
    refetchInterval: refreshInterval,
    refetchIntervalInBackground: false,
  })
  const messages = useMemo(() => {
    const all = messagesQuery.data?.pages.flat() ?? []
    return all.filter((m, i) => all.findIndex((other) => other.id === m.id) === i).reverse()
  }, [messagesQuery.data])
  const actionIds = useMemo(() => messages.slice(-100).map((m) => m.id), [messages])
  const messageActions = useQuery({
    queryKey: ['message-actions', threadId, actionIds],
    queryFn: () => fetchMessageActions(actionIds),
    enabled: actionIds.length > 0,
    staleTime: 60_000,
  })
  const results = useQuery({
    queryKey: ['conversation-results', threadId, tools, searchTerm],
    queryFn: () => searchConversation(threadId, searchTerm, tools === 'pins'),
    enabled:
      detail.isSuccess && (tools === 'pins' || (tools === 'search' && searchTerm.length >= 2)),
  })
  const replyIds = useMemo(
    () => [
      ...new Set(
        messages
          .map((m) => m.reply_to_id)
          .filter((id): id is string => !!id && !messages.some((m) => m.id === id)),
      ),
    ],
    [messages],
  )
  const replyTargets = useQuery({
    queryKey: ['conversation-replies', threadId, replyIds],
    queryFn: async () => {
      const { fetchReplyTargets } = await import('@/lib/dm')
      return fetchReplyTargets(threadId, replyIds)
    },
    enabled: replyIds.length > 0,
    staleTime: 60_000,
  })
  const lastAt = messages.at(-1)?.created_at
  useEffect(() => {
    let active = true
    const mark = () => {
      if (!lastAt || !atBottom || document.visibilityState === 'hidden') return
      void markConversationRead(threadId, lastAt)
        .then(() => {
          if (active) void client.invalidateQueries({ queryKey: ['dm-threads'] })
        })
        .catch(() => {})
    }
    mark()
    document.addEventListener('visibilitychange', mark)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', mark)
    }
  }, [lastAt, atBottom, threadId, client])
  const imagePaths = useMemo(
    () => [
      ...new Set(
        [...messages, ...(results.data ?? [])].flatMap((m) => m.metadata?.imagePaths ?? []),
      ),
    ],
    [messages, results.data],
  )
  const images = useQuery({
    queryKey: ['dm-images', threadId, imagePaths],
    queryFn: () => getSignedDmImageUrls(imagePaths),
    enabled: imagePaths.length > 0 && !detail.isError,
    staleTime: 4 * 60_000,
  })
  const previews = useMemo(
    () => files.map((file) => ({ file, url: URL.createObjectURL(file) })),
    [files],
  )
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews])
  const muted =
    detail.data?.dm_thread_members?.find((m) => m.user_id === session?.user.id)?.muted ?? false
  const displayName = (id: string) =>
    people.data?.find((p) => p.id === id)?.display_name ||
    people.data?.find((p) => p.id === id)?.handle ||
    'Member'
  const title =
    detail.data?.thread_kind === 'direct'
      ? people.data
          ?.filter((p) => p.id !== session?.user.id)
          .map((p) => p.display_name || p.handle)
          .join(', ') ||
        inboxTitle ||
        'Messages'
      : inboxTitle || detail.data?.title || 'Conversation'
  const refresh = () => {
    for (const key of [
      ['dm-messages', threadId],
      ['dm-threads'],
      ['conversation-results', threadId],
      ['conversation-replies', threadId],
    ])
      void client.invalidateQueries({ queryKey: key })
  }
  const send = useMutation({
    mutationFn: async (draft: Draft) => {
      // Retain uploaded paths on a failed send so Retry does not upload them twice.
      draft.uploaded ??= draft.files.length
        ? await uploadDmImages(session!.user.id, draft.files)
        : []
      await sendDmMessage({
        threadId,
        authorId: session!.user.id,
        body: draft.text,
        imagePaths: draft.uploaded,
        clientId: draft.clientId,
        replyToId: draft.replyId,
      })
    },
    onSuccess: (_data, draft) => {
      setBody((current) => (current === draft.text ? '' : current))
      setFiles((current) => (current === draft.files ? [] : current))
      setReply((current) => (current?.id === draft.replyId ? null : current))
      lastDraft.current = null
      refresh()
      composer.current?.focus()
    },
  })
  const submit = () => {
    if (send.isPending || (!body.trim() && !files.length)) return
    const old = lastDraft.current
    const draft =
      old && old.text === body && old.files === files && old.replyId === (reply?.id ?? null)
        ? old
        : {
            text: body,
            files,
            clientId: crypto.randomUUID(),
            replyId: reply?.id ?? null,
          }
    lastDraft.current = draft
    setAtBottom(true)
    send.mutate(draft)
  }
  const change = useMutation({
    mutationFn: ({
      id,
      action,
      text,
    }: {
      id: string
      action: 'edit' | 'delete' | 'pin'
      text?: string
    }) => changeMessage(id, action, text),
    onSuccess: () => {
      setEditing(null)
      setDeleting(null)
      refresh()
    },
  })
  const mute = useMutation({
    mutationFn: () => setConversationMuted(threadId, !muted),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['conversation', threadId] })
      void client.invalidateQueries({ queryKey: ['dm-threads'] })
    },
  })
  const reaction = useMutation({
    mutationFn: ({
      message,
      emoji,
      active,
    }: {
      message: DmMessage
      emoji: string
      active: boolean
    }) => setMessageReaction(message.id, session!.user.id, emoji, active),
    onMutate: async ({ message, emoji, active }) => {
      await client.cancelQueries({ queryKey: ['dm-messages', threadId] })
      const old = client.getQueryData<InfiniteData<DmMessage[]>>(['dm-messages', threadId])
      client.setQueryData<InfiniteData<DmMessage[]>>(
        ['dm-messages', threadId],
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) =>
              page.map((m) =>
                m.id !== message.id
                  ? m
                  : {
                      ...m,
                      dm_reactions: active
                        ? [...m.dm_reactions, { user_id: session!.user.id, emoji }]
                        : m.dm_reactions.filter(
                            (r) => r.user_id !== session!.user.id || r.emoji !== emoji,
                          ),
                    },
              ),
            ),
          },
      )
      return { old }
    },
    onError: (_err, _vars, context) => {
      if (context?.old) client.setQueryData(['dm-messages', threadId], context.old)
    },
    onSettled: refresh,
  })
  useLayoutEffect(() => {
    const el = scroller.current
    if (!el || !messagesQuery.isSuccess) return
    const last = messages.at(-1)?.id ?? null
    if (earlierHeight.current !== null) {
      el.scrollTop += el.scrollHeight - earlierHeight.current
      earlierHeight.current = null
    } else if (!initialized.current || atBottom || send.isPending) {
      el.scrollTop = el.scrollHeight
      initialized.current = true
    } else if (latestId.current !== last) setNewMessages(true)
    latestId.current = last
  }, [messages, messagesQuery.isSuccess, atBottom, send.isPending])
  const earlier = async () => {
    if (!scroller.current || messagesQuery.isFetchingNextPage || !messagesQuery.hasNextPage) return
    earlierHeight.current = scroller.current.scrollHeight
    await messagesQuery.fetchNextPage()
  }
  const jump = () => {
    if (scroller.current) scroller.current.scrollTop = scroller.current.scrollHeight
    setAtBottom(true)
    setNewMessages(false)
  }
  if (detail.isError)
    return (
      <div className="p-5">
        <Link to="/app/messages/dm" className="underline">
          Messages
        </Link>
        <QueryFeedback query={detail} />
      </div>
    )
  const renderMessage = (message: DmMessage, compact = false) => {
    const own = message.author_id === session?.user.id
    const original = [...messages, ...(replyTargets.data ?? [])].find(
      (m) => m.id === message.reply_to_id,
    )
    const paths = message.metadata?.imagePaths ?? []
    return (
      <article
        key={message.id}
        id={compact ? undefined : `message-${message.id}`}
        className={`conversation-message ${own ? 'conversation-message--own' : ''}`}
      >
        <ProfileAvatar
          profileId={message.author_id}
          label={displayName(message.author_id)}
          size={32}
        />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-ink/55">
            <span className="text-sm font-semibold text-ink">
              {own ? 'You' : displayName(message.author_id)}
            </span>
            <time
              dateTime={message.created_at}
              title={new Date(message.created_at).toLocaleString()}
            >
              {new Date(message.created_at).toLocaleTimeString(undefined, {
                hour: 'numeric',
                minute: '2-digit',
              })}
            </time>
            {message.edited_at && <span>edited</span>}
            {message.pinned_at && <Pin size={12} aria-label="Pinned" />}
          </div>
          {message.reply_to_id && (
            <blockquote className="my-1 border-l-2 border-ink/30 pl-2 text-sm text-ink/60">
              <span className="font-medium">
                {original ? displayName(original.author_id) : 'Reply'}
              </span>
              <p className="line-clamp-2">
                {original?.body || (original ? 'Photo' : 'Original message unavailable')}
              </p>
            </blockquote>
          )}
          <p className="whitespace-pre-wrap break-words text-base leading-relaxed">
            {message.body}
          </p>
          {paths.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2">
              {paths.map((path) =>
                images.data?.[path] ? (
                  <a key={path} href={images.data[path]} target="_blank" rel="noreferrer">
                    <img
                      src={images.data[path]}
                      alt={`Photo shared by ${displayName(message.author_id)}`}
                      loading="lazy"
                      className="h-36 max-w-full rounded-lg object-cover"
                      width={192}
                      height={144}
                    />
                  </a>
                ) : (
                  <div
                    key={path}
                    className="flex h-36 w-48 items-center justify-center rounded-lg bg-cloud text-xs text-ink/60"
                  >
                    {images.isError || images.isSuccess ? 'Photo unavailable' : 'Loading photo…'}
                  </div>
                ),
              )}
            </div>
          )}
          {messageActions.data
            ?.filter((a) => a.source_message_id === message.id)
            .map((a) =>
              a.object_id ? (
                <Link
                  key={a.id}
                  to="/app/coordination/$coordinationId"
                  params={{ coordinationId: a.object_id }}
                  className="mr-3 inline-flex min-h-9 items-center text-sm text-interactive underline"
                >
                  View task or event
                </Link>
              ) : (
                a.project_id && (
                  <Link
                    key={a.id}
                    to="/app/projects/$projectId/conversation"
                    params={{ projectId: a.project_id }}
                    className="mr-3 inline-flex min-h-9 items-center text-sm text-interactive underline"
                  >
                    View project
                  </Link>
                )
              ),
            )}
          <div className="mt-1 flex flex-wrap items-center gap-1">
            {['👍', '❤️', '🎉']
              .filter((emoji) => message.dm_reactions?.some((r) => r.emoji === emoji))
              .map((emoji) => {
                const reactions = message.dm_reactions ?? []
                const count = reactions.filter((r) => r.emoji === emoji).length,
                  active = reactions.some(
                    (r) => r.emoji === emoji && r.user_id === session?.user.id,
                  )
                return (
                  <button
                    key={emoji}
                    type="button"
                    className={`conversation-reaction ${active ? 'conversation-reaction--active' : ''}`}
                    aria-label={`React ${emoji}${count ? `, ${count}` : ''}`}
                    aria-pressed={active}
                    disabled={reaction.isPending}
                    onClick={() => reaction.mutate({ message, emoji, active: !active })}
                  >
                    {emoji}
                    {count > 0 && <span>{count}</span>}
                  </button>
                )
              })}
            <button
              type="button"
              className="conversation-icon"
              aria-label="Reply to message"
              onClick={() => {
                setReply(message)
                setTools(null)
                requestAnimationFrame(() => composer.current?.focus())
              }}
            >
              <Reply size={15} />
            </button>
            <button
              type="button"
              className="conversation-icon"
              aria-label="Message actions"
              onClick={() => {
                setTools(null)
                setMessageMenu(message)
              }}
            >
              <MoreHorizontal size={17} />
            </button>
          </div>
        </div>
      </article>
    )
  }
  return (
    <section className="conversation-chat" aria-label={title}>
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border p-3 sm:p-4">
        <div className="flex min-w-0 items-center gap-2">
          {!projectContext && (
            <Link
              to="/app/messages/dm"
              className="conversation-icon md:hidden"
              aria-label="Back to messages"
            >
              <ArrowLeft size={20} />
            </Link>
          )}
          <div className="min-w-0">
            <h2 className="truncate font-bold">{title}</h2>
            <p className="text-xs text-ink/60">
              {detail.data?.thread_kind === 'project' ? 'Project members' : 'Private conversation'}
              {muted ? ' · Muted' : ''}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            className="conversation-icon"
            aria-label="Search messages"
            aria-pressed={tools === 'search'}
            onClick={() => setTools(tools === 'search' ? null : 'search')}
          >
            <Search size={18} />
          </button>
          <button
            className="conversation-icon"
            aria-label="Pinned messages"
            aria-pressed={tools === 'pins'}
            onClick={() => setTools(tools === 'pins' ? null : 'pins')}
          >
            <Pin size={18} />
          </button>
          <button
            className="conversation-icon"
            aria-label="Conversation details"
            onClick={() => setTools('people')}
          >
            <Users size={18} />
          </button>
        </div>
      </header>
      {detail.data?.linked_project_id &&
        !projectContext &&
        detail.data.thread_kind === 'project' && (
          <div className="border-b border-border px-4 py-2 text-sm">
            <Link
              to="/app/projects/$projectId/conversation"
              params={{ projectId: detail.data.linked_project_id }}
              className="inline-flex items-center gap-2 underline"
            >
              <BriefcaseBusiness size={15} />
              Open project
            </Link>
          </div>
        )}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scroller}
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4"
          onScroll={() => {
            const el = scroller.current!
            const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80
            setAtBottom(bottom)
            if (bottom) setNewMessages(false)
            if (el.scrollTop < 80 && initialized.current && !atBottom) void earlier()
          }}
        >
          <QueryFeedback query={detail} />
          <QueryFeedback query={messagesQuery} nextPageErrorHandled />
          {messagesQuery.hasNextPage && (
            <div className="mb-3 text-center">
              <AppButton
                variant="ghost"
                onClick={() => void earlier()}
                disabled={messagesQuery.isFetchingNextPage}
              >
                {messagesQuery.isFetchingNextPage ? 'Loading…' : 'Earlier messages'}
              </AppButton>
            </div>
          )}
          {messagesQuery.isSuccess && !messages.length && (
            <p className="py-8 text-center text-sm text-ink/60">
              No messages yet. Start the conversation.
            </p>
          )}
          {messages.map((message, index) => (
            <div key={message.id}>
              {(!index ||
                new Date(messages[index - 1].created_at).toDateString() !==
                  new Date(message.created_at).toDateString()) && (
                <div className="conversation-day">
                  <time dateTime={message.created_at}>
                    {new Date(message.created_at).toLocaleDateString(undefined, {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </time>
                </div>
              )}
              {renderMessage(message)}
            </div>
          ))}
          {send.isPending && !messages.some((m) => m.client_id === send.variables.clientId) && (
            <div role="status" className="conversation-pending">
              <p className="whitespace-pre-wrap break-words">{send.variables.text}</p>
              <span className="text-xs text-ink/60">
                {send.variables.files.length ? 'Uploading photos and sending…' : 'Sending…'}
              </span>
            </div>
          )}
        </div>
        {newMessages && (
          <button
            className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-sm text-on-accent shadow"
            onClick={jump}
          >
            New messages
          </button>
        )}
      </div>
      <div className="shrink-0 border-t border-border p-3">
        <MutationFeedback mutation={send} />
        <MutationFeedback mutation={change} />
        <MutationFeedback mutation={reaction} />
        {reply && (
          <div className="mb-2 flex items-start justify-between gap-2 rounded-lg bg-cloud p-2 text-sm">
            <div className="min-w-0">
              <span className="font-semibold">Replying to {displayName(reply.author_id)}</span>
              <p className="line-clamp-2 text-ink/65">{reply.body || 'Photo'}</p>
            </div>
            <button
              className="conversation-icon"
              aria-label="Cancel reply"
              onClick={() => setReply(null)}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {previews.length > 0 && (
          <div className="mb-2 flex gap-2 overflow-x-auto">
            {previews.map((preview, index) => (
              <div key={preview.url} className="relative shrink-0">
                <img
                  src={preview.url}
                  alt={preview.file.name}
                  className="h-16 w-20 rounded object-cover"
                />
                <button
                  className="absolute right-0 top-0 rounded bg-surface p-1"
                  aria-label={`Remove ${preview.file.name}`}
                  onClick={() => setFiles((current) => current.filter((_, i) => i !== index))}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
          className="flex items-end gap-2"
        >
          <label className="conversation-icon shrink-0 cursor-pointer" title="Add photos">
            <ImagePlus size={20} />
            <span className="sr-only">Add photos</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              className="sr-only"
              disabled={send.isPending}
              onChange={(e) => {
                setFiles((current) => [...current, ...Array.from(e.target.files ?? [])].slice(0, 8))
                e.target.value = ''
              }}
            />
          </label>
          <AppTextarea
            ref={composer}
            aria-label="Message"
            placeholder="Write a message…"
            maxLength={10000}
            rows={2}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                submit()
              }
            }}
            className="min-h-12 max-h-36 flex-1 resize-y"
            disabled={!detail.isSuccess}
          />
          <AppButton
            type="submit"
            aria-label={send.isError ? 'Retry message' : 'Send message'}
            disabled={!detail.isSuccess || send.isPending || (!body.trim() && !files.length)}
          >
            <Send size={18} />
          </AppButton>
        </form>
        <p className="mt-1 hidden text-right text-xs text-ink/45 sm:block">
          Enter to send · Shift + Enter for a new line
        </p>
      </div>
      {messageMenu && (
        <AppDialog title="Message actions" onClose={() => setMessageMenu(null)}>
          <p className="mb-4 line-clamp-3 text-sm text-ink/65">{messageMenu.body || 'Photo'}</p>
          <div className="mb-4 flex gap-3" aria-label="Add a reaction">
            {['👍', '❤️', '🎉'].map((emoji) => {
              const active =
                messageMenu.dm_reactions?.some(
                  (r) => r.user_id === session?.user.id && r.emoji === emoji,
                ) ?? false
              return (
                <button
                  key={emoji}
                  className="conversation-icon text-xl"
                  aria-label={`React ${emoji}`}
                  aria-pressed={active}
                  onClick={() => {
                    reaction.mutate({
                      message: messageMenu,
                      emoji,
                      active: !active,
                    })
                    setMessageMenu(null)
                  }}
                >
                  {emoji}
                </button>
              )
            })}
          </div>
          <div className="grid gap-2">
            <AppButton
              variant="secondary"
              onClick={() => {
                setAction(messageMenu)
                setMessageMenu(null)
              }}
            >
              Create task, event or project
            </AppButton>
            <AppButton
              variant="ghost"
              onClick={() => {
                change.mutate({ id: messageMenu.id, action: 'pin' })
                setMessageMenu(null)
              }}
            >
              {messageMenu.pinned_at ? 'Unpin message' : 'Pin message'}
            </AppButton>
            {messageMenu.author_id === session?.user.id && (
              <>
                <AppButton
                  variant="ghost"
                  onClick={() => {
                    setEditing(messageMenu)
                    setEditBody(messageMenu.body)
                    setMessageMenu(null)
                  }}
                >
                  Edit message
                </AppButton>
                <AppButton
                  variant="ghost"
                  onClick={() => {
                    setDeleting(messageMenu)
                    setMessageMenu(null)
                  }}
                >
                  Delete message
                </AppButton>
              </>
            )}
          </div>
        </AppDialog>
      )}
      {action && (
        <SourceAction
          messageId={action.id}
          body={action.body}
          defaultProjectId={
            detail.data?.thread_kind === 'project' && detail.data.owner_id === session?.user.id
              ? detail.data.linked_project_id
              : null
          }
          onClose={() => setAction(null)}
        />
      )}
      {editing && (
        <AppDialog title="Edit message" onClose={() => setEditing(null)} busy={change.isPending}>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault()
              change.mutate({ id: editing.id, action: 'edit', text: editBody })
            }}
          >
            <AppTextarea
              aria-label="Edit message text"
              value={editBody}
              onChange={(e) => setEditBody(e.target.value)}
              maxLength={10000}
            />
            <MutationFeedback mutation={change} />
            <AppButton type="submit" disabled={!editBody.trim() || change.isPending}>
              Save changes
            </AppButton>
          </form>
        </AppDialog>
      )}
      {deleting && (
        <AppDialog
          title="Delete message?"
          onClose={() => setDeleting(null)}
          busy={change.isPending}
        >
          <p className="mb-4 text-sm">This removes the message for everyone in the conversation.</p>
          <MutationFeedback mutation={change} />
          <div className="flex justify-end gap-2">
            <AppButton variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </AppButton>
            <AppButton
              disabled={change.isPending}
              onClick={() => change.mutate({ id: deleting.id, action: 'delete' })}
            >
              Delete message
            </AppButton>
          </div>
        </AppDialog>
      )}
      {(tools === 'search' || tools === 'pins') && (
        <AppDialog
          title={tools === 'search' ? 'Search messages' : 'Pinned messages'}
          onClose={() => setTools(null)}
        >
          {tools === 'search' && (
            <form
              className="mb-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                setSearchTerm(search.trim())
              }}
            >
              <AppInput
                autoFocus
                aria-label="Search this conversation"
                placeholder="Search this conversation"
                minLength={2}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <AppButton type="submit" disabled={search.trim().length < 2}>
                Search
              </AppButton>
            </form>
          )}
          {(tools === 'pins' || searchTerm.length >= 2) && (
            <>
              <QueryFeedback query={results} />
              {results.data?.map((m) => renderMessage(m, true))}
              {results.isSuccess && !results.data?.length && (
                <p className="py-4 text-sm text-ink/65">
                  {tools === 'pins'
                    ? 'No pinned messages. Use a message’s menu to pin it.'
                    : 'No matching messages.'}
                </p>
              )}
              {results.data?.length === 50 && (
                <p className="text-sm text-ink/65">
                  Showing the latest 50 matches. Refine your search for older messages.
                </p>
              )}
            </>
          )}
        </AppDialog>
      )}
      {tools === 'people' && detail.data && (
        <ConversationDetails
          thread={detail.data}
          people={people.data ?? []}
          muted={muted}
          onMute={() => mute.mutate()}
          mutePending={mute.isPending}
          muteError={mute.error?.message}
          onClose={() => setTools(null)}
        />
      )}
    </section>
  )
}

function ConversationDetails({
  thread,
  people,
  muted,
  onMute,
  mutePending,
  muteError,
  onClose,
}: {
  thread: Awaited<ReturnType<typeof fetchConversation>>
  people: Awaited<ReturnType<typeof fetchConversationPeople>>
  muted: boolean
  onMute: () => void
  mutePending: boolean
  muteError?: string
  onClose: () => void
}) {
  const { session } = useAppStore(),
    client = useQueryClient(),
    navigate = useNavigate()
  const [title, setTitle] = useState(thread.title),
    [adding, setAdding] = useState(false),
    [members, setMembers] = useState<string[]>([]),
    [leaving, setLeaving] = useState(false)
  const owner = thread.owner_id === session?.user.id && thread.thread_kind === 'group'
  const change = useMutation({
    mutationFn: (action: 'save' | 'leave') => manageConversation(thread.id, action, title, members),
    onSuccess: (_data, action) => {
      void client.invalidateQueries({ queryKey: ['dm-threads'] })
      void client.invalidateQueries({ queryKey: ['conversation', thread.id] })
      void client.invalidateQueries({
        queryKey: ['conversation-people', thread.id],
      })
      onClose()
      if (action === 'leave') {
        client.removeQueries({ queryKey: ['dm-messages', thread.id] })
        void navigate({ to: '/app/messages/dm' })
      }
    },
  })
  return (
    <AppDialog title="Conversation details" onClose={onClose} busy={change.isPending}>
      <div className="space-y-4">
        <label className="flex cursor-pointer items-center gap-3">
          <input type="checkbox" checked={muted} onChange={onMute} disabled={mutePending} />
          Mute unread badges
        </label>
        <p className="text-sm text-ink/65">
          Muted conversations stay in your list. They don’t appear in Unread.
        </p>
        {muteError && (
          <p role="alert" className="text-danger">
            {muteError}
          </p>
        )}
        {owner && (
          <label className="grid gap-1 text-sm font-medium">
            Group name
            <AppInput value={title} maxLength={100} onChange={(e) => setTitle(e.target.value)} />
          </label>
        )}
        <h3 className="font-semibold">People · {people.length}</h3>
        <div className="max-h-56 overflow-y-auto">
          {people.map((p) => (
            <div key={p.id} className="flex items-center gap-3 py-2">
              <ProfileAvatar profileId={p.id} label={p.display_name || p.handle} size={32} />
              <span>
                {p.display_name || p.handle}
                {p.id === thread.owner_id ? ' · Owner' : ''}
              </span>
            </div>
          ))}
        </div>
        {thread.thread_kind === 'project' && thread.linked_project_id && (
          <Link
            to="/app/projects/$projectId/people"
            params={{ projectId: thread.linked_project_id }}
            className="underline"
          >
            Manage project members
          </Link>
        )}
        {owner && (
          <>
            <AppButton variant="secondary" onClick={() => setAdding(!adding)}>
              {adding ? 'Cancel adding people' : 'Add people'}
            </AppButton>
            {adding && (
              <>
                <p className="text-sm text-ink/65">
                  New members can read the conversation’s history.
                </p>
                <PeoplePicker
                  selected={members}
                  onChange={setMembers}
                  exclude={people.map((p) => p.id)}
                />
              </>
            )}
            <AppButton
              disabled={
                change.isPending || !title.trim() || (title === thread.title && !members.length)
              }
              onClick={() => change.mutate('save')}
            >
              Save changes
            </AppButton>
          </>
        )}
        {thread.thread_kind === 'group' && (
          <div className="border-t border-border pt-4">
            {leaving ? (
              <>
                <p className="mb-2 text-sm">
                  Leave this group? You’ll lose access to its messages.
                  {owner ? ' Another member will become the owner.' : ''}
                </p>
                <div className="flex gap-2">
                  <AppButton variant="ghost" onClick={() => setLeaving(false)}>
                    Cancel
                  </AppButton>
                  <AppButton disabled={change.isPending} onClick={() => change.mutate('leave')}>
                    Leave group
                  </AppButton>
                </div>
              </>
            ) : (
              <AppButton variant="ghost" onClick={() => setLeaving(true)}>
                Leave group
              </AppButton>
            )}
          </div>
        )}
        <MutationFeedback mutation={change} />
      </div>
    </AppDialog>
  )
}

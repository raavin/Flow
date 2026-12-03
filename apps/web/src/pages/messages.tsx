import { ProfileAvatar } from '@/components/profile-avatar'
import { InfiniteLoadMore } from '@/components/infinite-load-more'
import { UnreadIndicator } from '@/components/status-indicator'
import { useFeedPreferences } from '@/hooks/useFeedPreferences'
import { ReflowButton } from '@/components/reflow-button'
import { useDmRealtime } from '@/hooks/use-dm-realtime'
import { useBrowsing } from '@/hooks/useBrowsing'
import { useNearViewport } from '@/components/deferred-section'
import { relativePostDate as timeAgo } from '@/lib/display-date'
import {
  projectMessagesRoute,
  postRoute,
  socialProfileRoute,
  topicRoute,
  dmThreadRoute,
} from '@/route-definitions'
import { ProjectShell } from '@/components/project-shell'
import { PostText, PostMedia } from '@/components/post-content'
import { PostSafety } from '@/components/post-safety'
import { SourceAction, SourceLinks } from '@/components/source-action'
import { AppDialog } from '@/components/app-dialog'
import { sanitizeHtml } from '@/lib/post-content'
import { QueryFeedback, MutationFeedback } from '@/components/request-feedback'
import {
  lazy,
  Suspense,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Bookmark,
  Globe,
  Heart,
  ImagePlus,
  MessageCircle,
  Paperclip,
  Pencil,
  Search,
  Send,
  Share2,
  Star,
  Trash2,
  Waves,
  X,
} from 'lucide-react'
import {
  AppButton,
  AppCard,
  AppInput,
  AppPanel,
  AppSelect,
  AppTextarea,
  SectionHeading,
} from '@superapp/ui'

import { useAppStore } from '@/hooks/useAppStore'
import {
  getSignedDmImageUrls,
  getSignedPostImageUrls,
  uploadDmImages,
  uploadPostImages,
  uploadPostVideoFiles,
  uploadPostAudioFiles,
} from '@/lib/message-media'
import {
  createDmThread,
  fetchDmMessagePage,
  dmMessageCursor,
  fetchDmThreads,
  sendDmMessage,
} from '@/lib/dm'
import {
  createPost,
  ensureSocialProfile,
  fetchFeed,
  fetchPeopleDirectory,
  fetchPost,
  fetchSocialProfile,
  fetchTopics,
  toggleFollow,
  flagPostLabel,
  togglePostEngagement,
  toggleTopicSubscription,
  updateOwnPostLabel,
  updateOwnPost,
  deletePost,
  promotePost,
  demotePost,
} from '@/lib/social'
import { fetchProjects } from '@/lib/projects'
import { searchSupportEntries } from '@/lib/support'

const DiscoverFeed = lazy(() =>
  import('@/components/discover-feed').then((m) => ({
    default: m.DiscoverFeed,
  })),
)

const RichPostEditor = lazy(() =>
  import('@/components/rich-post-editor').then((m) => ({
    default: m.RichPostEditor,
  })),
)


function MediaPill({
  icon,
  label,
  color,
  onRemove,
}: {
  icon: string
  label: string
  color: 'blue' | 'orange' | 'green'
  onRemove: () => void
}) {
  const colors = {
    blue: 'bg-info-surface border-info-border text-info',
    orange: 'bg-warning-surface border-warning-border text-warning',
    green: 'bg-success-surface border-success-border text-success',
  }
  return (
    <span
      className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium ${colors[color]}`}
    >
      <span>{icon}</span>
      <span className="max-w-[120px] truncate">{label}</span>
      <button type="button" onClick={onRemove} className="ml-0.5 opacity-50 hover:opacity-100">
        <X className="h-3 w-3" />
      </button>
    </span>
  )
}

type FeedMode = 'following' | 'discover' | 'bookmarks'
type ComposerKind = 'post' | 'reply' | 'dm'
type AutocompleteOption = {
  id: string
  label: string
  value: string
  trigger: '@' | '#' | '/'
  subtitle?: string
}
type AutocompleteState = {
  kind: ComposerKind
  trigger: '@' | '#' | '/'
  query: string
  start: number
  end: number
}

export function MessagesFeedPage({ linkedProjectId }: { linkedProjectId?: string | null } = {}) {
  const { session, profile } = useAppStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const sidebar = useNearViewport('0px')
  const feedPreferences = useFeedPreferences()
  const [selectedMode, setMode] = useState<FeedMode | null>(null)
  const mode = linkedProjectId
    ? 'following'
    : (selectedMode ?? feedPreferences.preferences.default_feed)
  const browsing = useBrowsing()
  const hideReviews = browsing.preferences.showReviews === false
  const setHideReviews = (fn: (current: boolean) => boolean) =>
    browsing.changePreferences({ showReviews: !fn(hideReviews) })
  const [body, setBody] = useState('')
  const [projectId, setProjectId] = useState(linkedProjectId ?? '')
  const [contentKind, setContentKind] = useState<
    'note' | 'update' | 'product' | 'opinion' | 'claim' | 'review'
  >('note')
  const [claimLinksText, setClaimLinksText] = useState('')
  const [selectedImages, setSelectedImages] = useState<File[]>([])
  const [quoteTarget, setQuoteTarget] = useState<{
    id: string
    body: string
    author: string
  } | null>(null)
  const [composerOpen, setComposerOpen] = useState(false)
  const [editingPost, setEditingPost] = useState<{
    id: string
    mediaPaths?: string[]
  } | null>(null)
  const [flowDraft, setFlowDraft] = useState<{
    postId: string
    body: string
    projectId?: string | null
  } | null>(null)
  const [dmDraft, setDmDraft] = useState<{
    profileId: string
    displayName: string
  } | null>(null)
  const [labelReviewDraft, setLabelReviewDraft] = useState<{
    postId: string
    currentKind: 'update' | 'product' | 'opinion' | 'claim'
    currentFlag?: 'update' | 'product' | 'opinion' | 'claim' | null
    isOwnPost?: boolean
    peerReasons?: string[]
  } | null>(null)
  const [composerError, setComposerError] = useState<string | null>(null)
  const [labelReason, setLabelReason] = useState('')
  const [rightSearch, setRightSearch] = useState('')
  const [autocomplete, setAutocomplete] = useState<AutocompleteState | null>(null)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0)
  const [postVisibility, setPostVisibility] = useState<
    'private' | 'public' | 'followers' | 'project'
  >(linkedProjectId ? 'project' : 'public')

  const [webPublic, setWebPublic] = useState(true)

  const [notesOnly, setNotesOnly] = useState(false)
  const [projectSearch, setProjectSearch] = useState('')
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false)
  const [selectedVideoFiles, setSelectedVideoFiles] = useState<File[]>([])
  const [selectedAudioFiles, setSelectedAudioFiles] = useState<File[]>([])
  const [videoLinkInput, setVideoLinkInput] = useState('')
  const [audioLinkInput, setAudioLinkInput] = useState('')
  const [, setShowVideoLinkInput] = useState(false)
  const [, setShowAudioLinkInput] = useState(false)
  const [editingMediaPaths, setEditingMediaPaths] = useState<string[]>([])
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: fetchProjects,
    enabled: composerOpen || !!flowDraft,
  })
  const dmThreadsQuery = useQuery({
    queryKey: ['dm-threads'],
    queryFn: fetchDmThreads,
    enabled: Boolean(session?.user.id) && (sidebar.visible || composerOpen),
  })
  const topicsQuery = useQuery({
    queryKey: ['topics', session?.user.id],
    queryFn: () => fetchTopics(session?.user.id),
    enabled: Boolean(session?.user.id) && (sidebar.visible || composerOpen),
  })
  const peopleQuery = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: Boolean(session?.user.id) && (sidebar.visible || composerOpen),
  })
  const feedQuery = useInfiniteQuery({
    initialPageParam: undefined as { sort_at: string; id: string } | undefined,
    getNextPageParam: (lastPage: Awaited<ReturnType<typeof fetchFeed>>) => lastPage[0]?._nextCursor,
    queryKey: ['social-feed', session?.user.id, mode, linkedProjectId ?? 'all'],
    queryFn: ({ pageParam }) =>
      fetchFeed(session!.user.id, mode, { linkedProjectId, before: pageParam }),
    enabled:
      Boolean(session?.user.id) &&
      mode !== 'discover' &&
      (Boolean(linkedProjectId) || (feedPreferences.ready && !feedPreferences.pending)),
  })

  const imagePaths = useMemo(() => editingPost?.mediaPaths ?? [], [editingPost])
  const signedImagesQuery = useQuery({
    queryKey: ['post-images', imagePaths],
    queryFn: () => getSignedPostImageUrls(imagePaths),
    enabled: composerOpen && imagePaths.length > 0,
  })

  const createPostMutation = useMutation({
    mutationFn: async (vis: 'private' | 'public' | 'followers' | 'project') => {
      const supportingLinks = parseSupportingLinks(claimLinksText)
      await ensureSocialProfile(session!.user.id, profile?.first_name)
      const [uploadedImages, uploadedVideos, uploadedAudio] = await Promise.all([
        selectedImages.length
          ? uploadPostImages(session!.user.id, selectedImages)
          : Promise.resolve([]),
        selectedVideoFiles.length
          ? uploadPostVideoFiles(session!.user.id, selectedVideoFiles)
          : Promise.resolve([]),
        selectedAudioFiles.length
          ? uploadPostAudioFiles(session!.user.id, selectedAudioFiles)
          : Promise.resolve([]),
      ])
      const videoLinks = videoLinkInput.trim() ? [`video:${videoLinkInput.trim()}`] : []
      const audioLinks = audioLinkInput.trim() ? [`audio:${audioLinkInput.trim()}`] : []
      const mediaPaths = [
        ...uploadedImages,
        ...uploadedVideos,
        ...videoLinks,
        ...uploadedAudio,
        ...audioLinks,
      ]
      return createPost({
        authorId: session!.user.id,
        body: sanitizeHtml(body),
        contentKind,
        visibility: vis,
        webPublic,
        linkedProjectId: projectId || linkedProjectId || null,
        mediaPaths,
        supportingLinks,
        quotePostId: quoteTarget?.id ?? null,
      })
    },
    onSuccess: () => {
      resetComposer()
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
    },
    onError: (error) => {
      setComposerError(describeError(error, 'Could not publish this post.'))
    },
  })

  const updatePostMutation = useMutation({
    mutationFn: async (vis: 'private' | 'public' | 'followers' | 'project') => {
      const [uploadedImages, uploadedVideos, uploadedAudio] = await Promise.all([
        selectedImages.length
          ? uploadPostImages(session!.user.id, selectedImages)
          : Promise.resolve([]),
        selectedVideoFiles.length
          ? uploadPostVideoFiles(session!.user.id, selectedVideoFiles)
          : Promise.resolve([]),
        selectedAudioFiles.length
          ? uploadPostAudioFiles(session!.user.id, selectedAudioFiles)
          : Promise.resolve([]),
      ])
      const videoLinks = videoLinkInput.trim() ? [`video:${videoLinkInput.trim()}`] : []
      const audioLinks = audioLinkInput.trim() ? [`audio:${audioLinkInput.trim()}`] : []
      const mediaPaths = [
        ...editingMediaPaths,
        ...uploadedImages,
        ...uploadedVideos,
        ...videoLinks,
        ...uploadedAudio,
        ...audioLinks,
      ]
      return updateOwnPost({
        postId: editingPost!.id,
        userId: session!.user.id,
        body: sanitizeHtml(body),
        contentKind,
        visibility: vis,
        webPublic,
        linkedProjectId: projectId || linkedProjectId || null,
        supportingLinks: parseSupportingLinks(claimLinksText),
        mediaPaths,
      })
    },
    onSuccess: () => {
      resetComposer()
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
      void queryClient.invalidateQueries({ queryKey: ['post'] })
    },
    onError: (error) => {
      setComposerError(describeError(error, 'Could not update this post.'))
    },
  })

  const [deleteConfirmPostId, setDeleteConfirmPostId] = useState<string | null>(null)
  const deletePostMutation = useMutation({
    mutationFn: (postId: string) => deletePost(postId),
    onSuccess: () => {
      setDeleteConfirmPostId(null)
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
    },
  })

  const promoteMutation = useMutation({
    mutationFn: ({ postId, promoted }: { postId: string; promoted: boolean }) =>
      promoted ? promotePost(postId, session!.user.id) : demotePost(postId, session!.user.id),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['social-feed'] }),
  })

  const engagementMutation = useMutation({
    mutationFn: ({
      postId,
      field,
    }: {
      postId: string
      field: 'liked' | 'reposted' | 'bookmarked'
    }) => togglePostEngagement({ postId, userId: session!.user.id, field }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['browsing-state', session?.user.id],
      })
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
    },
  })

  const labelFlagMutation = useMutation({
    mutationFn: ({
      postId,
      suggestedKind,
    }: {
      postId: string
      suggestedKind: 'update' | 'product' | 'opinion' | 'claim'
    }) =>
      flagPostLabel({
        postId,
        userId: session!.user.id,
        suggestedKind,
        reason: labelReason,
      }),
    onSuccess: () => {
      setLabelReviewDraft(null)
      setLabelReason('')
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
      void queryClient.invalidateQueries({ queryKey: ['post'] })
      void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    },
  })

  const ownLabelMutation = useMutation({
    mutationFn: ({
      postId,
      contentKind,
    }: {
      postId: string
      contentKind: 'update' | 'product' | 'opinion' | 'claim'
    }) => updateOwnPostLabel({ postId, userId: session!.user.id, contentKind }),
    onSuccess: () => {
      setLabelReviewDraft(null)
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
      void queryClient.invalidateQueries({ queryKey: ['post'] })
    },
  })

  const filteredPeople = (peopleQuery.data ?? []).filter((person) => {
    if (!rightSearch.trim()) return true
    const query = rightSearch.toLowerCase()
    return (
      (person.display_name || person.handle).toLowerCase().includes(query) ||
      person.handle.toLowerCase().includes(query)
    )
  })

  const sidebarTopics = (topicsQuery.data ?? []).filter((topic) => {
    if (!rightSearch.trim()) return true
    return topic.label.toLowerCase().includes(rightSearch.toLowerCase())
  })

  const filteredFeed = (feedQuery.data?.pages.flat() ?? []).filter((post) => {
    if (hideReviews && post.content_kind === 'review') return false
    if (notesOnly && post.content_kind !== 'note' && post.visibility !== 'private') return false
    if (!rightSearch.trim()) return true
    const query = rightSearch.toLowerCase()
    return (
      post.body.toLowerCase().includes(query) ||
      (post.author?.display_name || '').toLowerCase().includes(query) ||
      (post.author?.handle || '').toLowerCase().includes(query) ||
      (post.topics ?? []).some((topic: { label: string }) =>
        topic.label.toLowerCase().includes(query),
      )
    )
  })

  const autocompleteOptions = useMemo(() => {
    if (!autocomplete) return []
    const query = autocomplete.query.toLowerCase()

    if (autocomplete.trigger === '@') {
      return (peopleQuery.data ?? [])
        .filter((person) => {
          if (!query) return true
          return (
            person.handle.toLowerCase().includes(query) ||
            (person.display_name || '').toLowerCase().includes(query)
          )
        })
        .slice(0, 6)
        .map((person) => ({
          id: person.id,
          label: `@${person.handle}`,
          value: person.handle,
          trigger: '@' as const,
          subtitle: person.display_name || undefined,
        }))
    }

    return (topicsQuery.data ?? [])
      .filter((topic) => {
        if (!query) return true
        return topic.slug.toLowerCase().includes(query) || topic.label.toLowerCase().includes(query)
      })
      .slice(0, 6)
      .map((topic) => ({
        id: topic.id,
        label: `#${topic.slug}`,
        value: topic.slug,
        trigger: '#' as const,
        subtitle: topic.label,
      }))
  }, [autocomplete, peopleQuery.data, topicsQuery.data])

  const dmShortcutMutation = useMutation({
    mutationFn: async () => {
      if (!dmDraft) throw new Error('No direct message target selected.')
      return createDmThread({
        ownerId: session!.user.id,
        title: dmDraft.displayName,
        threadKind: 'direct',
        memberIds: [dmDraft.profileId],
      })
    },
    onSuccess: (thread) => {
      setDmDraft(null)
      void queryClient.invalidateQueries({ queryKey: ['dm-threads'] })
      void navigate({
        to: '/app/messages/dm/$threadId',
        params: { threadId: thread.id },
      })
    },
  })

  function resetComposer() {
    setBody('')
    setProjectId(linkedProjectId ?? '')
    setContentKind('note')
    setClaimLinksText('')
    setComposerError(null)
    setSelectedImages([])
    setQuoteTarget(null)
    setEditingPost(null)
    setComposerOpen(false)
    setPostVisibility(linkedProjectId ? 'project' : 'public')
    setWebPublic(true)
    setProjectSearch('')
    setProjectDropdownOpen(false)
    setSelectedVideoFiles([])
    setSelectedAudioFiles([])
    setVideoLinkInput('')
    setAudioLinkInput('')
    setShowVideoLinkInput(false)
    setShowAudioLinkInput(false)
    setEditingMediaPaths([])
  }

  return (
    <>
      <div
        className={linkedProjectId ? 'grid gap-3' : 'grid gap-3 xl:grid-cols-[minmax(0,1fr)_248px]'}
      >
        <div className="relative z-20 min-w-0 space-y-3">
          <AppCard className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {linkedProjectId ? (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="font-bold">Project conversation</p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {(['following', 'discover', 'bookmarks'] as FeedMode[]).map((item) => (
                    <AppButton
                      key={item}
                      aria-pressed={mode === item}
                      variant={mode === item ? 'primary' : 'ghost'}
                      disabled={feedPreferences.pending || !feedPreferences.ready}
                      onClick={() => {
                        setMode(item)
                        if (item !== 'bookmarks')
                          void feedPreferences
                            .change({
                              ...feedPreferences.preferences,
                              default_feed: item,
                            })
                            .catch(() => {})
                      }}
                    >
                      {item === 'following'
                        ? 'Following'
                        : item === 'discover'
                          ? 'Discover'
                          : 'Saved'}
                    </AppButton>
                  ))}
                  {mode !== 'discover' && (
                    <>
                      {' '}
                      <button
                        type="button"
                        className={`ui-chip-toggle ${hideReviews ? 'ui-chip-toggle--active' : ''} flex items-center gap-1.5`}
                        onClick={() => setHideReviews((v) => !v)}
                        title={hideReviews ? 'Show reviews' : 'Hide reviews'}
                      >
                        <Star className="h-3.5 w-3.5" />
                        Reviews
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotesOnly((v) => !v)}
                        className={
                          notesOnly
                            ? 'ui-chip-toggle ui-chip-toggle--active'
                            : 'ui-chip-toggle ui-chip-toggle--inactive'
                        }
                      >
                        Notes
                      </button>
                    </>
                  )}
                </div>
              )}
              <Link to="/app/messages/dm" className="ui-button ui-button--secondary">
                Messages
              </Link>
            </div>
            <button
              type="button"
              className="ui-panel ui-panel--surface flex w-full items-center gap-3 text-left transition hover:-translate-y-0.5"
              onClick={() => setComposerOpen(true)}
            >
              <ProfileAvatar profileId={session?.user.id} label={`${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || 'You'} eager />
              <div className="min-w-0 flex-1">
                <p className="text-base font-bold text-ink/65">Write a post…</p>
              </div>
              <Pencil className="h-5 w-5 text-ink/60" />
            </button>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <AppButton
                variant="ghost"
                onClick={() => {
                  setPostVisibility('private')
                  setContentKind('note')
                  setComposerOpen(true)
                }}
              >
                Private note
              </AppButton>
            </div>
          </AppCard>
          {mode !== 'discover' && !linkedProjectId && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Link to="/app/settings/feed" className="inline-flex min-h-10 items-center underline">
                Feed settings
              </Link>
              {feedPreferences.canUndo && (
                <button
                  className="min-h-10 underline"
                  disabled={feedPreferences.pending}
                  onClick={() => void feedPreferences.undo().catch(() => {})}
                >
                  Undo last feed preference change
                </button>
              )}
              {feedPreferences.error && <p role="alert" className="text-danger">{feedPreferences.error}</p>}
            </div>
          )}
          {mode === 'discover' && !linkedProjectId ? (
            <Suspense fallback={<p>Loading Discover…</p>}>
              <DiscoverFeed />
            </Suspense>
          ) : (
            <>
              <QueryFeedback query={feedQuery} nextPageErrorHandled />
              <div className="ui-feed-shell space-y-0">
                {filteredFeed.map((post, index) => (
                  <article
                    key={post.id}
                    className={`ui-feed-row ${index >= 3 ? 'flow-deferred-row' : ''}`}
                  >
                    <div className="flex gap-3">
                      <ProfileAvatar profileId={post.author_id} label={post.author?.display_name || post.author?.handle || 'User'} />
                      <div className="relative min-w-0 flex-1">
                        <div className="absolute right-0 top-0">
                          {post.content_kind !== 'note' && post.content_kind !== 'update' && (
                            <LabelBadge
                              kind={post.content_kind}
                              reviewState={post.review_state}
                              flagCount={post.mislabel_flag_count}
                              interactive
                              viewerFlagged={Boolean(post.viewerLabelFlag)}
                              isOwnPost={post.author_id === session?.user.id}
                              onClick={() => {
                                setLabelReviewDraft({
                                  postId: post.id,
                                  currentKind: post.content_kind,
                                  currentFlag: post.viewerLabelFlag,
                                  isOwnPost: post.author_id === session?.user.id,
                                  peerReasons: post.labelReasons ?? [],
                                })
                                setLabelReason('')
                              }}
                            />
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pr-6 text-sm text-ink/55">
                          {post.repostedBy?.handle && post.repostedBy.id !== post.author_id ? (
                            <>
                              <Link
                                to="/app/messages/profile/$profileId"
                                params={{ profileId: post.repostedBy.id }}
                                className="font-bold text-teal"
                              >
                                @{post.repostedBy.handle}
                              </Link>
                              <span>reflowed</span>
                              <span>·</span>
                            </>
                          ) : null}
                          <Link
                            to="/app/messages/profile/$profileId"
                            params={{ profileId: post.author_id }}
                            className="font-extrabold text-ink"
                          >
                            {post.author?.display_name || 'User'}
                          </Link>
                          <span>@{post.author?.handle || 'user'}</span>
                          <span>·</span>
                          <time
                            dateTime={post.feedSortAt ?? post.created_at}
                            title={new Date(post.feedSortAt ?? post.created_at).toLocaleString()}
                          >
                            {timeAgo(post.feedSortAt ?? post.created_at)}
                          </time>
                          {isEditedPost(post.metadata) ? (
                            <span className="group relative inline-flex items-center">
                              <span>·</span>
                              <span className="ml-2 font-bold text-ink/65">edited</span>
                              <span className="pointer-events-none absolute left-1/2 top-[calc(100%+0.55rem)] z-[70] w-max max-w-[220px] -translate-x-1/2 rounded-[16px] border border-ink/10 bg-surface px-3 py-2 text-xs font-medium text-ink/80 opacity-0 shadow-xl transition duration-150 ease-out group-hover:translate-y-1 group-hover:opacity-100">
                                Edited {formatEditedAt(post.metadata)}
                                <span className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-l border-t border-ink/10 bg-surface" />
                              </span>
                            </span>
                          ) : null}
                        </div>
                        {post.linked_project_id && post.linkedProjectTitle ? (
                          <div className="mt-2 flex items-center gap-2">
                            <Link
                              to="/app/projects/$projectId/conversation"
                              params={{ projectId: post.linked_project_id }}
                              className="ui-pill ui-pill--teal text-xs font-black uppercase tracking-[0.18em]"
                            >
                              Project · {post.linkedProjectTitle}
                            </Link>
                            {(post as { is_promoted?: boolean }).is_promoted ? (
                              <span className="ui-pill ui-pill--butter text-xs font-black uppercase tracking-[0.18em] flex items-center gap-1">
                                <Globe className="h-3 w-3" />{' '}
                                {post.web_public ? 'Public' : 'Flow members'}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                        {post.visibility === 'private' ? (
                          <span className="ui-pill text-xs font-semibold flex items-center gap-1">
                            🔒 Private
                          </span>
                        ) : null}
                        {post.content_kind === 'note' && post.visibility !== 'private' ? (
                          <span className="ui-pill text-xs font-semibold">📝 Note</span>
                        ) : null}
                        <div className="mt-2 space-y-3">
                          {post.content_kind === 'review' && extractReviewMeta(post.metadata) ? (
                            (() => {
                              const rm = extractReviewMeta(post.metadata)!
                              const lines = post.body.split('\n').filter(Boolean)
                              const reviewText = lines.slice(1).join('\n').trim() || lines[0] || ''
                              return (
                                <div className="ui-panel ui-panel--surface mt-2 space-y-2">
                                  <div className="flex items-center justify-between gap-3">
                                    <ReviewStars rating={rm.rating} />
                                    <Link
                                      to="/app/marketplace/listings/$listingId"
                                      params={{ listingId: rm.listingId }}
                                      className="ui-pill ui-pill--teal text-xs font-black uppercase tracking-[0.18em]"
                                    >
                                      {rm.listingTitle ?? 'View listing'}
                                    </Link>
                                  </div>
                                  {reviewText ? (
                                    <p className="text-[15px] leading-7 text-ink">{reviewText}</p>
                                  ) : null}
                                </div>
                              )
                            })()
                          ) : post.content_kind === 'note' ? (
                            <div
                              className="rich-content mt-2 text-sm text-ink/85 leading-relaxed space-y-1"
                              dangerouslySetInnerHTML={{
                                __html: sanitizeHtml(post.body),
                              }}
                            />
                          ) : post.body.includes('<') ? (
                            <div
                              className="rich-content mt-2 text-[17px] leading-8 text-ink"
                              dangerouslySetInnerHTML={{
                                __html: sanitizeHtml(post.body),
                              }}
                            />
                          ) : (
                            <div className="mt-2 text-[17px] leading-8 text-ink">
                              <PostText body={post.body} mentionMap={post.mentionMap} />
                            </div>
                          )}
                          {post.quotePost ? (
                            <div className="ui-quote-card mt-3">
                              <p className="text-sm font-bold text-ink">
                                @{post.quotePost.author?.handle || 'user'}
                              </p>
                              <div className="mt-2 line-clamp-4 text-sm text-ink/75">
                                <PostText
                                  body={post.quotePost.body}
                                  mentionMap={post.quoteMentionMap}
                                />
                              </div>
                            </div>
                          ) : null}
                          {extractSupportingLinks(post.metadata).length ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              {extractSupportingLinks(post.metadata).map((link, index) => (
                                <a
                                  key={`${post.id}-source-${index}`}
                                  href={link}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="ui-pill ui-pill--teal text-xs hover:underline"
                                >
                                  Source {index + 1}
                                </a>
                              ))}
                            </div>
                          ) : null}
                          <PostMedia paths={post.mediaPaths ?? []} eager={index < 3} />
                        </div>
                        {post.topics?.length ? (
                          <div className="mt-3 flex flex-wrap gap-2">
                            {post.topics.map(
                              (topic: { id: string; slug: string; label: string }) => (
                                <Link
                                  key={topic.id}
                                  to="/app/messages/topics/$slug"
                                  params={{ slug: topic.slug }}
                                  className="text-xs font-bold text-sky"
                                >
                                  #{topic.label}
                                </Link>
                              ),
                            )}
                          </div>
                        ) : null}
                        <div className="mt-3 flex flex-wrap items-center gap-1 text-ink/60">
                          <ActionButton
                            icon={<MessageCircle className="h-5 w-5" />}
                            label="Reply"
                            count={post.replyCount}
                            onClick={() =>
                              navigate({
                                to: '/app/messages/post/$postId',
                                params: { postId: post.id },
                              })
                            }
                          />
                          <ReflowButton post={post} />
                          <ActionButton
                            icon={
                              <Heart
                                className={`h-5 w-5 ${post.viewerLiked ? 'fill-current' : ''}`}
                              />
                            }
                            label={post.viewerLiked ? 'Unlike' : 'Like'}
                            pressed={!!post.viewerLiked}
                            count={post.likeCount}
                            onClick={() =>
                              engagementMutation.mutate({
                                postId: post.id,
                                field: 'liked',
                              })
                            }
                          />
                          <details className="relative ml-auto">
                            <summary
                              className="cursor-pointer min-h-11 min-w-11 px-3 py-2"
                              aria-label="More post actions"
                            >
                              •••
                            </summary>
                            <div className="absolute right-0 bottom-full z-30 flex w-64 flex-wrap gap-2 border border-border bg-surface p-3 shadow-lg">
                              <ActionButton
                                icon={
                                  <Bookmark
                                    className={`h-5 w-5 ${post.viewerBookmarked ? 'fill-current' : ''}`}
                                  />
                                }
                                label={post.viewerBookmarked ? 'Unsave' : 'Save'}
                                pressed={!!post.viewerBookmarked}
                                onClick={() =>
                                  engagementMutation.mutate({
                                    postId: post.id,
                                    field: 'bookmarked',
                                  })
                                }
                              />
                              {post.author_id !== session?.user.id ? (
                                <ActionButton
                                  icon={<Send className="h-5 w-5" />}
                                  label="Direct message"
                                  onClick={() =>
                                    setDmDraft({
                                      profileId: post.author_id,
                                      displayName:
                                        post.author?.display_name ||
                                        post.author?.handle ||
                                        'Direct message',
                                    })
                                  }
                                />
                              ) : null}
                              <ActionButton
                                icon={<Waves className="h-5 w-5" />}
                                label="Create task, event or project"
                                onClick={() =>
                                  setFlowDraft({
                                    postId: post.id,
                                    body: post.body,
                                  })
                                }
                              />
                              <ActionButton
                                icon={<Share2 className="h-5 w-5" />}
                                label="Copy link"
                                onClick={() =>
                                  navigator.clipboard.writeText(
                                    `${window.location.origin}${post.web_public ? '/post/' : '/app/messages/post/'}${post.id}`,
                                  )
                                }
                              />
                              {post.author_id === session?.user.id ? (
                                <>
                                  <ActionButton
                                    icon={<Pencil className="h-5 w-5" />}
                                    label="Edit post"
                                    onClick={() => {
                                      setEditingPost({
                                        id: post.id,
                                        mediaPaths: post.mediaPaths ?? [],
                                      })
                                      setEditingMediaPaths(post.mediaPaths ?? [])
                                      setBody(post.body)
                                      setProjectId(post.linked_project_id ?? '')
                                      setContentKind(post.content_kind)
                                      setClaimLinksText(
                                        extractSupportingLinks(post.metadata).join('\n'),
                                      )
                                      setSelectedImages([])
                                      setSelectedVideoFiles([])
                                      setSelectedAudioFiles([])
                                      setVideoLinkInput('')
                                      setAudioLinkInput('')
                                      setPostVisibility(
                                        (post.visibility as
                                          'private' | 'public' | 'followers' | 'project') ??
                                          'followers',
                                      )
                                      setWebPublic(post.web_public === true)
                                      setQuoteTarget(null)
                                      setComposerError(null)
                                      setComposerOpen(true)
                                    }}
                                  />
                                  {deleteConfirmPostId === post.id ? (
                                    <span className="flex items-center gap-1">
                                      <span className="text-xs font-bold text-berry">Delete?</span>
                                      <button
                                        type="button"
                                        className="text-xs font-bold text-berry hover:underline"
                                        onClick={() => deletePostMutation.mutate(post.id)}
                                        disabled={deletePostMutation.isPending}
                                      >
                                        Yes
                                      </button>
                                      <button
                                        type="button"
                                        className="text-xs text-ink/60 hover:underline"
                                        onClick={() => setDeleteConfirmPostId(null)}
                                      >
                                        No
                                      </button>
                                    </span>
                                  ) : (
                                    <ActionButton
                                      icon={<Trash2 className="h-5 w-5" />}
                                      label="Delete post"
                                      onClick={() => setDeleteConfirmPostId(post.id)}
                                    />
                                  )}
                                  {post.linked_project_id ? (
                                    <ActionButton
                                      icon={<Globe className="h-5 w-5" />}
                                      label={
                                        (post as { is_promoted?: boolean }).is_promoted
                                          ? 'Remove from feed'
                                          : 'Promote to feed'
                                      }
                                      onClick={() =>
                                        promoteMutation.mutate({
                                          postId: post.id,
                                          promoted: !(post as { is_promoted?: boolean })
                                            .is_promoted,
                                        })
                                      }
                                    />
                                  ) : null}
                                </>
                              ) : null}
                              <button
                                type="button"
                                className="group relative ui-action-button text-xs font-bold"
                                onClick={() => {
                                  setQuoteTarget({
                                    id: post.id,
                                    body: post.body,
                                    author: post.author?.handle || 'user',
                                  })
                                  setComposerOpen(true)
                                }}
                              >
                                Quote
                                <span className="pointer-events-none absolute left-1/2 top-[calc(100%+0.55rem)] z-[70] w-max -translate-x-1/2 rounded-[16px] border border-ink/10 bg-surface px-3 py-2 text-xs font-medium text-ink/80 opacity-0 shadow-xl transition-all duration-150 ease-out delay-500 group-hover:translate-y-1 group-hover:opacity-100 group-hover:delay-500 group-focus-visible:opacity-100">
                                  Quote post
                                  <span className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-l border-t border-ink/10 bg-surface" />
                                </span>
                              </button>
                              {post.repostedBy && (
                                <button
                                  type="button"
                                  disabled={feedPreferences.pending}
                                  onClick={() =>
                                    void feedPreferences
                                      .change({
                                        ...feedPreferences.preferences,
                                        hidden_reflows: [
                                          ...feedPreferences.preferences.hidden_reflows,
                                          post.repostedBy!.id,
                                        ].slice(-200),
                                      })
                                      .catch(() => {})
                                  }
                                >
                                  Hide Reflows from @{post.repostedBy.handle}
                                </button>
                              )}
                              <PostSafety postId={post.id} authorId={post.author_id} />
                            </div>
                          </details>
                        </div>
                      </div>
                    </div>
                  </article>
                ))}
                <InfiniteLoadMore
                  query={feedQuery}
                  resetKey={JSON.stringify([session?.user.id, mode, linkedProjectId])}
                  label="Load more posts"
                />
                {!feedQuery.isPending && !feedQuery.isError && !filteredFeed.length ? (
                  <div className="px-5 py-6 text-sm text-ink/60">
                    {linkedProjectId
                      ? 'No project conversation yet.'
                      : 'No posts match that search yet.'}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>

        {!linkedProjectId && (
          <div
            ref={sidebar.ref}
            className="relative z-0 hidden space-y-3 xl:block xl:sticky xl:top-3 xl:self-start"
          >
            <AppCard className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink/40" />
                <AppInput
                  value={rightSearch}
                  onChange={(event) => setRightSearch(event.target.value)}
                  className="pl-10"
                  style={{ paddingLeft: '2.5rem' }}
                  aria-label={
                    mode === 'discover'
                      ? 'Find people or topics'
                      : 'Search posts, people, or topics'
                  }
                  placeholder={
                    mode === 'discover'
                      ? 'Find people or topics'
                      : 'Search posts, people, or topics'
                  }
                />
              </div>
            </AppCard>
            <AppCard className="space-y-3">
              <SectionHeading title="Topics" />
              <div className="grid gap-2">
                {sidebarTopics.slice(0, 6).map((topic) => (
                  <Link
                    key={topic.id}
                    to="/app/messages/topics/$slug"
                    params={{ slug: topic.slug }}
                    className="ui-button ui-button--ghost w-full justify-start"
                  >
                    #{topic.label}
                  </Link>
                ))}
                {!sidebarTopics.length ? (
                  <p className="text-sm text-ink/60">No matching topics.</p>
                ) : null}
              </div>
            </AppCard>
            <AppCard className="space-y-3">
              <SectionHeading title="Suggested follows" />
              {filteredPeople.slice(0, 5).map((person) => (
                <div key={person.id} className="ui-panel flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to="/app/messages/profile/$profileId"
                      params={{ profileId: person.id }}
                      className="block truncate font-bold text-ink"
                    >
                      {person.display_name || person.handle}
                    </Link>
                    <p className="truncate text-sm text-ink/55">@{person.handle}</p>
                  </div>
                  <AppButton
                    variant="ghost"
                    onClick={() =>
                      navigate({
                        to: '/app/messages/profile/$profileId',
                        params: { profileId: person.id },
                      })
                    }
                  >
                    View
                  </AppButton>
                </div>
              ))}
              {!filteredPeople.length ? (
                <p className="text-sm text-ink/60">No matching people.</p>
              ) : null}
            </AppCard>
            <AppCard className="space-y-3">
              <SectionHeading title="Messages" />
              <div className="space-y-2">
                {(dmThreadsQuery.data ?? []).slice(0, 4).map((thread) => (
                  <Link
                    key={thread.id}
                    to="/app/messages/dm/$threadId"
                    params={{ threadId: thread.id }}
                    className="ui-panel block"
                  >
                    <p className={thread.unread > 0 ? "font-semibold text-ink" : "font-normal text-ink"}>{thread.title || 'Direct message'}</p>
                    <p className="line-clamp-1 text-sm text-ink/65">
                      {thread.last_body || 'No messages yet'}
                    </p>
                    <p className="text-xs text-ink/55">
                      {timeAgo(thread.last_at || thread.created_at)}
                      {thread.unread > 0 ? <span className="ml-2"><UnreadIndicator label={`${thread.unread} unread`} /></span> : null}
                    </p>
                  </Link>
                ))}
                {!dmThreadsQuery.data?.length ? (
                  <p className="text-sm text-ink/60">No direct messages yet.</p>
                ) : null}
              </div>
            </AppCard>
          </div>
        )}
      </div>

      {composerOpen && (
        <AppDialog
          title={editingPost ? 'Edit post' : 'New post'}
          onClose={resetComposer}
          wide
          flush
        >
          <div className="overflow-hidden">
            <Suspense
              fallback={
                <p role="status" className="p-6 text-sm text-ink/65">
                  Loading editor…
                </p>
              }
            >
              <RichPostEditor
                initialContent={body}
                onChange={(html, beforeCursor) => {
                  setBody(html)
                  updateAutocomplete(
                    'post',
                    beforeCursor,
                    beforeCursor.length,
                    setAutocomplete,
                    setActiveSuggestionIndex,
                  )
                }}
                onKeyDown={(event, insert) =>
                  handleAutocompleteKeyDown({
                    event: event as unknown as KeyboardEvent<HTMLTextAreaElement>,
                    autocomplete,
                    options: autocompleteOptions,
                    activeSuggestionIndex,
                    setActiveSuggestionIndex,
                    applyOption: (option) => {
                      if (!autocomplete) return
                      insert(
                        `${option.trigger}${option.value} `,
                        autocomplete.end - autocomplete.start,
                      )
                      setAutocomplete(null)
                    },
                    clearAutocomplete: () => setAutocomplete(null),
                  })
                }
                renderSuggestions={(insert) =>
                  autocomplete?.kind === 'post' ? (
                    <AutocompleteMenu
                      options={autocompleteOptions}
                      activeIndex={activeSuggestionIndex}
                      onSelect={(option) => {
                        insert(
                          `${option.trigger}${option.value} `,
                          autocomplete.end - autocomplete.start,
                        )
                        setAutocomplete(null)
                      }}
                    />
                  ) : null
                }
              />
            </Suspense>

            {/* Quote target */}
            {quoteTarget ? (
              <div className="mx-6 mb-3 ui-quote-card">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-[0.18em] text-ink/50">
                      Quoting @{quoteTarget.author}
                    </p>
                    <p className="mt-2 line-clamp-3 whitespace-pre-wrap text-sm text-ink/75">
                      {quoteTarget.body}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="ui-soft-icon-button"
                    onClick={() => setQuoteTarget(null)}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ) : null}

            {composerError ? (
              <div className="mx-6 mb-3">
                <AppPanel tone="peach" className="text-sm">
                  {composerError}
                </AppPanel>
              </div>
            ) : null}

            {/* Project live search */}
            <div className="relative border-t border-border px-6 py-3">
              <div className="flex items-center gap-2 rounded border border-border bg-surface px-3 py-2">
                <span className="text-ink/40 text-sm">⌕</span>
                <input
                  type="text"
                  className="flex-1 bg-transparent text-sm outline-none placeholder:text-ink/30"
                  placeholder="Search or link a project…"
                  value={projectSearch}
                  onChange={(e) => {
                    setProjectSearch(e.target.value)
                    setProjectDropdownOpen(true)
                  }}
                  onFocus={() => setProjectDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setProjectDropdownOpen(false), 150)}
                />
                {projectId ? (
                  <button
                    type="button"
                    className="text-xs text-ink/50 hover:text-ink"
                    onClick={() => {
                      setProjectId('')
                      setProjectSearch('')
                    }}
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
              {projectDropdownOpen && (
                <div className="absolute left-6 right-6 top-full z-10 mt-1 max-h-48 overflow-y-auto rounded border border-border bg-surface shadow-lg">
                  {(projectsQuery.data ?? [])
                    .filter(
                      (p) =>
                        !projectSearch ||
                        p.title.toLowerCase().includes(projectSearch.toLowerCase()),
                    )
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`w-full px-4 py-2 text-left text-sm hover:bg-cloud/60 ${projectId === p.id ? 'font-semibold text-ink' : 'text-ink/70'}`}
                        onMouseDown={(e) => {
                          e.preventDefault()
                          setProjectId(p.id)
                          setProjectSearch(p.title)
                          setProjectDropdownOpen(false)
                        }}
                      >
                        {p.title}
                      </button>
                    ))}
                  {(projectsQuery.data ?? []).filter(
                    (p) =>
                      !projectSearch || p.title.toLowerCase().includes(projectSearch.toLowerCase()),
                  ).length === 0 ? (
                    <p className="px-4 py-3 text-sm text-ink/40">No projects match</p>
                  ) : null}
                </div>
              )}
            </div>

            {/* Attach row */}
            <div className="border-t border-border bg-cloud/30 px-6 py-3 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink/70 hover:border-ink/40 hover:text-ink transition">
                  <Paperclip className="h-3.5 w-3.5" />
                  Attach
                  <input
                    type="file"
                    accept="image/*,video/*,audio/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      const files = Array.from(e.target.files ?? [])
                      const imgs = files.filter((f) => f.type.startsWith('image/'))
                      const vids = files.filter((f) => f.type.startsWith('video/'))
                      const auds = files.filter((f) => f.type.startsWith('audio/'))
                      if (imgs.length) setSelectedImages((v) => [...v, ...imgs])
                      if (vids.length) setSelectedVideoFiles((v) => [...v, ...vids])
                      if (auds.length) setSelectedAudioFiles((v) => [...v, ...auds])
                      e.target.value = ''
                    }}
                  />
                </label>
                <input
                  type="url"
                  className="flex-1 min-w-[180px] rounded border border-border bg-surface px-3 py-1.5 text-xs outline-none placeholder:text-ink/30 focus:border-ink/40"
                  placeholder="Or paste a video / audio URL…"
                  value={videoLinkInput || audioLinkInput}
                  onChange={(e) => {
                    const v = e.target.value
                    if (
                      v.includes('soundcloud') ||
                      v.includes('.mp3') ||
                      v.includes('.wav') ||
                      v.includes('.ogg')
                    ) {
                      setAudioLinkInput(v)
                      setVideoLinkInput('')
                    } else {
                      setVideoLinkInput(v)
                      setAudioLinkInput('')
                    }
                  }}
                />
                {/* Video/audio pills */}
                {selectedVideoFiles.map((file, i) => (
                  <MediaPill
                    key={`vid-${i}`}
                    icon="▶"
                    label={file.name}
                    color="orange"
                    onRemove={() => setSelectedVideoFiles((v) => v.filter((_, j) => j !== i))}
                  />
                ))}
                {videoLinkInput ? (
                  <MediaPill
                    icon="▶"
                    label={videoLinkInput}
                    color="orange"
                    onRemove={() => setVideoLinkInput('')}
                  />
                ) : null}
                {selectedAudioFiles.map((file, i) => (
                  <MediaPill
                    key={`aud-${i}`}
                    icon="♪"
                    label={file.name}
                    color="green"
                    onRemove={() => setSelectedAudioFiles((v) => v.filter((_, j) => j !== i))}
                  />
                ))}
                {audioLinkInput ? (
                  <MediaPill
                    icon="♪"
                    label={audioLinkInput}
                    color="green"
                    onRemove={() => setAudioLinkInput('')}
                  />
                ) : null}
                {/* Existing video/audio pills from editing */}
                {editingMediaPaths
                  .filter(
                    (p) =>
                      p.startsWith('vid:') ||
                      p.startsWith('video:') ||
                      p.startsWith('aud:') ||
                      p.startsWith('audio:'),
                  )
                  .map((path) => {
                    const isAudio = path.startsWith('aud:') || path.startsWith('audio:')
                    return (
                      <MediaPill
                        key={path}
                        icon={isAudio ? '♪' : '▶'}
                        label={path.split('/').pop()?.slice(0, 24) ?? path}
                        color={isAudio ? 'green' : 'orange'}
                        onRemove={() => setEditingMediaPaths((m) => m.filter((p) => p !== path))}
                      />
                    )
                  })}
              </div>

              {/* Image thumbnails */}
              {(() => {
                const existingImages = editingMediaPaths.filter(
                  (p) =>
                    !p.startsWith('vid:') &&
                    !p.startsWith('video:') &&
                    !p.startsWith('aud:') &&
                    !p.startsWith('audio:'),
                )
                const hasImages = existingImages.length > 0 || selectedImages.length > 0
                if (!hasImages) return null
                return (
                  <div className="flex flex-wrap gap-2">
                    {existingImages.map((path) => (
                      <div key={path} className="relative h-20 w-20 shrink-0">
                        <img
                          src={signedImagesQuery.data?.[path]}
                          alt=""
                          className="h-20 w-20 rounded-lg object-cover border border-border"
                        />
                        <button
                          type="button"
                          onClick={() => setEditingMediaPaths((m) => m.filter((p) => p !== path))}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-on-accent shadow"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {selectedImages.map((file, i) => (
                      <div key={`new-${i}`} className="relative h-20 w-20 shrink-0">
                        <img
                          src={URL.createObjectURL(file)}
                          alt={file.name}
                          className="h-20 w-20 rounded-lg object-cover border border-border"
                        />
                        <button
                          type="button"
                          onClick={() => setSelectedImages((v) => v.filter((_, j) => j !== i))}
                          className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-ink text-on-accent shadow"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )
              })()}
            </div>

            {/* Footer */}
            <div className="border-t border-border px-6 py-4 space-y-3">
              {/* Claim links (only when kind = claim) */}
              {contentKind === 'claim' ? (
                <div className="space-y-2">
                  <AppTextarea
                    value={claimLinksText}
                    onChange={(e) => setClaimLinksText(e.target.value)}
                    className="min-h-20"
                    placeholder="Add 1 or 2 supporting links, one per line"
                  />
                  <p className="text-xs text-ink/55">
                    Fact claims need one or two supporting links.
                  </p>
                </div>
              ) : null}

              {postVisibility === 'public' && webPublic && (
                <p className="text-xs text-ink/65">
                  Anyone can read this post without signing in.
                  {projectId || linkedProjectId
                    ? ' Only this post is shared; the project stays private.'
                    : ''}
                </p>
              )}
              {/* Action row: kind chips left, buttons right */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <details>
                  <summary className="cursor-pointer min-h-11 py-2 text-sm">Post type</summary>
                  <div className="flex flex-wrap gap-1.5">
                    {(['note', 'product', 'opinion', 'claim'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setContentKind(item)}
                        className={
                          contentKind === item
                            ? 'ui-chip-toggle ui-chip-toggle--active'
                            : 'ui-chip-toggle ui-chip-toggle--inactive'
                        }
                      >
                        {labelForKind(item)}
                      </button>
                    ))}
                  </div>
                </details>
                <div className="flex flex-wrap items-center rounded-lg border border-border overflow-hidden">
                  <label className="px-2 text-xs text-ink/70">
                    Audience
                    <select
                      aria-label="Post audience"
                      className="ml-2 bg-transparent py-2 text-sm text-ink"
                      value={postVisibility === 'public' && !webPublic ? 'members' : postVisibility}
                      onChange={(e) => {
                        setPostVisibility(
                          e.target.value === 'members'
                            ? 'public'
                            : (e.target.value as typeof postVisibility),
                        )
                        setWebPublic(e.target.value === 'public')
                      }}
                    >
                      <option value="private">Only me</option>
                      <option value="followers">Followers</option>
                      <option value="members">Flow members</option>
                      <option value="public">Public — anyone</option>
                      {projectId || linkedProjectId ? (
                        <option value="project">Project members</option>
                      ) : null}
                    </select>
                  </label>
                  <AppButton
                    disabled={
                      createPostMutation.isPending ||
                      updatePostMutation.isPending ||
                      !(
                        body.replace(/<[^>]*>/g, '').trim() ||
                        selectedImages.length ||
                        selectedVideoFiles.length ||
                        selectedAudioFiles.length ||
                        editingMediaPaths.length ||
                        videoLinkInput.trim() ||
                        audioLinkInput.trim()
                      )
                    }
                    onClick={() => {
                      if (postVisibility === 'project' && !projectId && !linkedProjectId) return
                      if (editingPost) updatePostMutation.mutate(postVisibility)
                      else createPostMutation.mutate(postVisibility)
                    }}
                  >
                    {createPostMutation.isPending || updatePostMutation.isPending
                      ? 'Saving…'
                      : postVisibility === 'private'
                        ? 'Save privately'
                        : editingPost
                          ? 'Save changes'
                          : 'Post'}
                  </AppButton>
                </div>
              </div>
            </div>
          </div>
        </AppDialog>
      )}

      {flowDraft && (
        <SourceAction
          postId={flowDraft.postId}
          body={flowDraft.body}
          onClose={() => setFlowDraft(null)}
        />
      )}

      {dmDraft ? (
        <AppDialog title={`Message ${dmDraft.displayName}`} onClose={() => setDmDraft(null)}>
          <div className="space-y-4">
            <AppPanel className="text-sm text-ink/70">Start a private conversation.</AppPanel>
            <div className="flex justify-end gap-2">
              <AppButton variant="ghost" onClick={() => setDmDraft(null)}>
                Cancel
              </AppButton>
              <AppButton
                disabled={!session || dmShortcutMutation.isPending}
                onClick={() => dmShortcutMutation.mutate()}
              >
                Message
              </AppButton>
            </div>
          </div>
        </AppDialog>
      ) : null}

      {labelReviewDraft ? (
        <AppDialog title={'Report an incorrect label'} onClose={() => setLabelReviewDraft(null)}>
          <div className="space-y-4">
            <AppPanel className="text-sm text-ink/75">
              Current label:{' '}
              <span className="font-bold">{labelForKind(labelReviewDraft.currentKind)}</span>. If it
              looks off, suggest a better fit below.
            </AppPanel>
            {labelReviewDraft.isOwnPost ? (
              <div className="grid gap-2">
                {labelReviewDraft.peerReasons?.length ? (
                  <AppPanel tone="butter" className="space-y-2 text-sm text-ink/75">
                    <p className="font-bold text-ink">Why people flagged it</p>
                    <div className="space-y-1">
                      {labelReviewDraft.peerReasons.map((reason) => (
                        <p key={reason} className="rounded-2xl bg-surface/70 px-3 py-2 text-sm">
                          “{reason}”
                        </p>
                      ))}
                    </div>
                  </AppPanel>
                ) : null}
                {(['update', 'product', 'opinion', 'claim'] as const).map((item) => (
                  <AppButton
                    key={item}
                    variant={labelReviewDraft.currentKind === item ? 'primary' : 'ghost'}
                    disabled={labelReviewDraft.currentKind === item || ownLabelMutation.isPending}
                    onClick={() =>
                      ownLabelMutation.mutate({
                        postId: labelReviewDraft.postId,
                        contentKind: item,
                      })
                    }
                  >
                    Change to {labelForKind(item)}
                  </AppButton>
                ))}
                <AppPanel tone="surface" className="text-sm text-ink/70">
                  You can fix the label on your own post here. To switch a post to a fact claim, it
                  needs supporting links first.
                </AppPanel>
                {ownLabelMutation.error ? (
                  <AppPanel tone="peach" className="text-sm">
                    {describeError(ownLabelMutation.error, 'Could not update the label.')}
                  </AppPanel>
                ) : null}
              </div>
            ) : (
              <div className="grid gap-2">
                <AppInput
                  value={labelReason}
                  onChange={(event) => setLabelReason(event.target.value.slice(0, 40))}
                  placeholder="Optional short reason"
                />
                <p className="text-right text-xs text-ink/45">{labelReason.length}/40</p>
                {(['update', 'product', 'opinion', 'claim'] as const).map((item) => (
                  <AppButton
                    key={item}
                    variant={labelReviewDraft.currentFlag === item ? 'primary' : 'ghost'}
                    disabled={item === labelReviewDraft.currentKind || labelFlagMutation.isPending}
                    onClick={() =>
                      labelFlagMutation.mutate({
                        postId: labelReviewDraft.postId,
                        suggestedKind: item,
                      })
                    }
                  >
                    Flag as {labelForKind(item)}
                  </AppButton>
                ))}
              </div>
            )}
            <AppPanel tone="butter" className="text-xs text-ink/70">
              Repeated reports flag the label for review and notify the author.
            </AppPanel>
          </div>
        </AppDialog>
      ) : null}
    </>
  )
}

export function ProjectMessagesPage() {
  const { projectId } = projectMessagesRoute.useParams()
  return (
    <ProjectShell projectId={projectId} activeTab="conversation">
      <MessagesFeedPage linkedProjectId={projectId} />
    </ProjectShell>
  )
}

export function PostDetailPage() {
  const { session } = useAppStore()
  const { postId } = postRoute.useParams()
  const [action, setAction] = useState<{ id: string; body: string } | null>(null)
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const [autocomplete, setAutocomplete] = useState<AutocompleteState | null>(null)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0)
  const replyComposerRef = useRef<HTMLTextAreaElement>(null)
  const peopleQuery = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const topicsQuery = useQuery({
    queryKey: ['topics', session?.user.id],
    queryFn: () => fetchTopics(session?.user.id),
    enabled: Boolean(session?.user.id),
  })
  const postQuery = useQuery({
    queryKey: ['post', postId, session?.user.id],
    queryFn: () => fetchPost(postId, session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const replyMutation = useMutation({
    mutationFn: (text: string) =>
      createPost({
        authorId: session!.user.id,
        body: text,
        replyToPostId: postId,
      }),
    onSuccess: async (_data, text) => {
      setBody((current) => (current === text ? '' : current))
      await queryClient.invalidateQueries({
        queryKey: ['post', postId, session?.user.id],
      })
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
    },
  })

  const autocompleteOptions = useMemo(() => {
    if (!autocomplete) return []
    return buildAutocompleteOptions(autocomplete, peopleQuery.data ?? [], topicsQuery.data ?? [])
  }, [autocomplete, peopleQuery.data, topicsQuery.data])

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {action && (
        <SourceAction postId={action.id} body={action.body} onClose={() => setAction(null)} />
      )}
      <QueryFeedback query={postQuery} />
      <MutationFeedback mutation={replyMutation} />
      {!postQuery.isPending && !postQuery.isError && !postQuery.data && (
        <AppCard>This post is unavailable.</AppCard>
      )}
      {postQuery.data?.post ? (
        <AppCard className="space-y-4">
          <div className="flex items-center gap-3">
            <ProfileAvatar profileId={postQuery.data.post.author_id} label={postQuery.data.post.author?.display_name || postQuery.data.post.author?.handle || 'User'} eager />
            <div>
              <p className="text-xl font-extrabold text-ink">
                {postQuery.data.post.author?.display_name || 'User'}
              </p>
              <p className="text-sm text-ink/55">@{postQuery.data.post.author?.handle || 'user'}</p>
            </div>
          </div>
          <div className="text-[17px] leading-8 text-ink">
            <PostText body={postQuery.data.post.body} mentionMap={postQuery.data.post.mentionMap} />
            <PostMedia paths={postQuery.data.post.mediaPaths ?? []} />
            <SourceLinks postId={postId} />
            <ReflowButton post={postQuery.data.post} />
            <AppButton
              variant="ghost"
              onClick={() => setAction({ id: postId, body: postQuery.data!.post.body })}
            >
              Create…
            </AppButton>
          </div>
        </AppCard>
      ) : null}
      {postQuery.data?.post && (
        <AppCard className="space-y-4">
          <div className="relative">
            <AppTextarea
              ref={replyComposerRef}
              value={body}
              onChange={(event) => {
                setBody(event.target.value)
                updateAutocomplete(
                  'reply',
                  event.target.value,
                  event.target.selectionStart ?? event.target.value.length,
                  setAutocomplete,
                  setActiveSuggestionIndex,
                )
              }}
              onKeyDown={(event) =>
                handleAutocompleteKeyDown({
                  event,
                  autocomplete,
                  options: autocompleteOptions,
                  activeSuggestionIndex,
                  setActiveSuggestionIndex,
                  applyOption: (option) =>
                    applyAutocompleteOption({
                      kind: 'reply',
                      option,
                      autocomplete,
                      refs: { post: null, reply: replyComposerRef, dm: null },
                      values: { post: '', reply: body, dm: '' },
                      setters: {
                        post: () => undefined,
                        reply: setBody,
                        dm: () => undefined,
                      },
                      clearAutocomplete: () => setAutocomplete(null),
                    }),
                  clearAutocomplete: () => setAutocomplete(null),
                })
              }
              onClick={(event) =>
                updateAutocomplete(
                  'reply',
                  event.currentTarget.value,
                  event.currentTarget.selectionStart ?? event.currentTarget.value.length,
                  setAutocomplete,
                  setActiveSuggestionIndex,
                )
              }
              onKeyUp={(event) =>
                updateAutocomplete(
                  'reply',
                  event.currentTarget.value,
                  event.currentTarget.selectionStart ?? event.currentTarget.value.length,
                  setAutocomplete,
                  setActiveSuggestionIndex,
                )
              }
              className="min-h-28"
              aria-label="Reply"
              placeholder="Write a reply..."
            />
            {autocomplete?.kind === 'reply' ? (
              <AutocompleteMenu
                options={autocompleteOptions}
                activeIndex={activeSuggestionIndex}
                onSelect={(option) =>
                  applyAutocompleteOption({
                    kind: 'reply',
                    option,
                    autocomplete,
                    refs: { post: null, reply: replyComposerRef, dm: null },
                    values: { post: '', reply: body, dm: '' },
                    setters: {
                      post: () => undefined,
                      reply: setBody,
                      dm: () => undefined,
                    },
                    clearAutocomplete: () => setAutocomplete(null),
                  })
                }
              />
            ) : null}
          </div>
          <div className="flex justify-end">
            <AppButton
              disabled={
                !session || !postQuery.data?.post || replyMutation.isPending || !body.trim()
              }
              onClick={() => replyMutation.mutate(body)}
            >
              Reply
            </AppButton>
          </div>
        </AppCard>
      )}
      <div className="space-y-3">
        {replyMutation.isPending && (
          <div role="status" className="ui-card space-y-2 opacity-70">
            <PostText body={replyMutation.variables ?? ''} />
            <p className="text-xs">Sending reply…</p>
          </div>
        )}
        {(postQuery.data?.replies ?? []).map((reply) => (
          <AppPanel key={reply.id} className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-bold text-ink/60">
              <ProfileAvatar profileId={reply.author_id} label={reply.author?.display_name || reply.author?.handle || 'User'} size={32} />
              {reply.author?.display_name || reply.author?.handle || 'User'} ·{' '}
              {timeAgo(reply.created_at)}
            </p>
            <div className="text-ink">
              <PostText body={reply.body} mentionMap={reply.mentionMap} />
              <PostMedia paths={reply.mediaPaths ?? []} />
              <ReflowButton post={reply} />
              <AppButton
                variant="ghost"
                onClick={() => setAction({ id: reply.id, body: reply.body })}
              >
                Create…
              </AppButton>
            </div>
          </AppPanel>
        ))}
      </div>
    </div>
  )
}

export function SocialProfilePage() {
  const { session } = useAppStore()
  const { profileId } = socialProfileRoute.useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const profileQuery = useQuery({
    queryKey: ['social-profile', profileId, session?.user.id],
    queryFn: () => fetchSocialProfile(profileId, session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const feedQuery = useInfiniteQuery({
    queryKey: ['profile-posts', session?.user.id, profileId],
    initialPageParam: undefined as { sort_at: string; id: string } | undefined,
    getNextPageParam: (page: Awaited<ReturnType<typeof fetchFeed>>) => page[0]?._nextCursor,
    queryFn: ({ pageParam }) =>
      fetchFeed(session!.user.id, 'discover', {
        authorId: profileId,
        before: pageParam,
      }),
    enabled: Boolean(session?.user.id),
  })
  const followMutation = useMutation({
    mutationFn: () => toggleFollow({ followerId: session!.user.id, followeeId: profileId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: ['social-profile', profileId, session?.user.id],
      })
      void queryClient.invalidateQueries({ queryKey: ['social-feed'] })
      void queryClient.invalidateQueries({ queryKey: ['profile-posts'] })
    },
  })
  const dmMutation = useMutation({
    mutationFn: async () => {
      return createDmThread({
        ownerId: session!.user.id,
        title: profileQuery.data?.profile?.display_name || 'Direct message',
        threadKind: 'direct',
        memberIds: [profileId],
      })
    },
    onSuccess: (thread) => {
      void queryClient.invalidateQueries({ queryKey: ['dm-threads'] })
      void queryClient.invalidateQueries({
        queryKey: ['social-profile', profileId, session?.user.id],
      })
      void navigate({
        to: '/app/messages/dm/$threadId',
        params: { threadId: thread.id },
      })
    },
  })

  const posts = feedQuery.data?.pages.flat() ?? []

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link
        to="/app/messages"
        className="inline-flex items-center gap-1 text-sm font-bold text-ink/60 hover:text-ink"
      >
        ← Home
      </Link>
      <AppCard className="space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex gap-3">
            <ProfileAvatar profileId={profileId} label={profileQuery.data?.profile?.display_name || profileQuery.data?.profile?.handle || 'User'} size={64} eager />
            <div>
              <h2 className="ui-section-title text-2xl">
                {profileQuery.data?.profile?.display_name || 'User'}
              </h2>
              <p className="text-sm text-ink/55">@{profileQuery.data?.profile?.handle || 'user'}</p>
              <p className="mt-2 text-sm text-ink/70">
                {profileQuery.data?.profile?.bio || 'No bio yet.'}
              </p>
            </div>
          </div>
          {session?.user.id === profileId && (
            <Link to="/app/settings" className="ui-button ui-button--secondary">
              Edit profile
            </Link>
          )}
          {session?.user.id !== profileId ? (
            <div className="flex gap-2">
              <AppButton aria-pressed={!!profileQuery.data?.viewerFollows} disabled={followMutation.isPending} onClick={() => followMutation.mutate()}>
                {profileQuery.data?.viewerFollows ? 'Following' : 'Follow'}
              </AppButton>
              <AppButton
                variant="ghost"
                onClick={() => dmMutation.mutate()}
                disabled={dmMutation.isPending}
              >
                Message
              </AppButton>
            </div>
          ) : null}
        </div>
        <p className="text-sm text-ink/60">
          {profileQuery.data?.followerCount ?? 0} followers ·{' '}
          {profileQuery.data?.followingCount ?? 0} following
        </p>
      </AppCard>
      <QueryFeedback query={profileQuery} />
      <QueryFeedback query={feedQuery} nextPageErrorHandled />
      <MutationFeedback mutation={followMutation} />
      <MutationFeedback mutation={dmMutation} />
      {posts.map((post, index) => (
        <AppCard key={post.id} className={index >= 3 ? "flow-deferred-row" : undefined}>
          {post.repostedBy && post.repostedBy.id !== post.author_id && (
            <p className="mb-2 text-xs text-ink/60">@{post.repostedBy.handle} reflowed</p>
          )}
          <Link
            to="/app/messages/profile/$profileId"
            params={{ profileId: post.author_id }}
            className="mb-2 block text-sm font-semibold"
          >
            {post.author?.display_name || post.author?.handle || 'User'}
          </Link>
          <PostText body={post.body} mentionMap={post.mentionMap} />
          <PostMedia paths={post.mediaPaths ?? []} />
          <ReflowButton post={post} />
          <Link
            to="/app/messages/post/$postId"
            params={{ postId: post.id }}
            className="mt-3 inline-flex min-h-11 items-center text-sm underline"
          >
            Open conversation
          </Link>
        </AppCard>
      ))}
      <InfiniteLoadMore query={feedQuery} resetKey={profileId} label="Load more posts" />
    </div>
  )
}

export function TopicFeedPage() {
  const { session } = useAppStore()
  const { slug } = topicRoute.useParams()
  const queryClient = useQueryClient()
  const topicsQuery = useQuery({
    queryKey: ['topics', session?.user.id],
    queryFn: () => fetchTopics(session?.user.id),
    enabled: Boolean(session?.user.id),
  })
  const topicFeedQuery = useInfiniteQuery({
    queryKey: ['topic-feed', slug, session?.user.id],
    initialPageParam: undefined as { sort_at: string; id: string } | undefined,
    getNextPageParam: (page: Awaited<ReturnType<typeof fetchFeed>>) => page[0]?._nextCursor,
    queryFn: ({ pageParam }) =>
      fetchFeed(session!.user.id, 'discover', {
        topic: slug,
        before: pageParam,
      }),
    enabled: Boolean(session?.user.id),
  })
  const topic = (topicsQuery.data ?? []).find((item) => item.slug === slug)
  const subscriptionMutation = useMutation({
    mutationFn: () => toggleTopicSubscription({ topicId: topic!.id, userId: session!.user.id }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['topics'] })
    },
  })

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading
          eyebrow="Topic"
          title={topic?.label || slug}
          action={
            topic ? (
              <AppButton aria-pressed={!!topic.viewerSubscribed} disabled={subscriptionMutation.isPending} onClick={() => subscriptionMutation.mutate()}>
                {topic.viewerSubscribed ? 'Following topic' : 'Follow topic'}
              </AppButton>
            ) : null
          }
        />
        <p className="text-sm text-ink/60">Posts about this topic.</p>
      </AppCard>
      <QueryFeedback query={topicFeedQuery} nextPageErrorHandled />
      <MutationFeedback mutation={subscriptionMutation} />
      {(topicFeedQuery.data?.pages.flat() ?? []).map((post, index) => (
        <AppCard key={post.id} className={index >= 3 ? 'flow-deferred-row' : undefined}>
          {post.repostedBy && post.repostedBy.id !== post.author_id && (
            <p className="mb-2 text-xs text-ink/60">@{post.repostedBy.handle} reflowed</p>
          )}
          <Link
            to="/app/messages/profile/$profileId"
            params={{ profileId: post.author_id }}
            className="mb-2 block text-sm font-semibold"
          >
            {post.author?.display_name || post.author?.handle || 'User'}
          </Link>
          <PostText body={post.body} mentionMap={post.mentionMap} />
          <PostMedia paths={post.mediaPaths ?? []} />
          <ReflowButton post={post} />
          <Link
            to="/app/messages/post/$postId"
            params={{ postId: post.id }}
            className="mt-3 inline-flex min-h-11 items-center text-sm underline"
          >
            Open conversation
          </Link>
        </AppCard>
      ))}
      <InfiniteLoadMore query={topicFeedQuery} resetKey={slug} label="Load more posts" />
    </div>
  )
}

export function DmInboxPage() {
  const { session } = useAppStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const threadsQuery = useQuery({
    queryKey: ['dm-threads'],
    queryFn: fetchDmThreads,
  })
  const peopleQuery = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const [memberId, setMemberId] = useState('')
  const createMutation = useMutation({
    mutationFn: () =>
      createDmThread({
        ownerId: session!.user.id,
        title:
          peopleQuery.data?.find((person) => person.id === memberId)?.display_name ||
          peopleQuery.data?.find((person) => person.id === memberId)?.handle ||
          'Messages',
        threadKind: 'direct',
        memberIds: memberId ? [memberId] : [],
      }),
    onSuccess: (thread) => {
      setMemberId('')
      void queryClient.invalidateQueries({ queryKey: ['dm-threads'] })
      void navigate({
        to: '/app/messages/dm/$threadId',
        params: { threadId: thread.id },
      })
    },
  })

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <AppCard className="space-y-4">
        <SectionHeading
          title="Messages"
          action={
            <Link to="/app/messages" className="ui-button ui-button--ghost">
              Back to feed
            </Link>
          }
        />
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <AppSelect
            aria-label="Recipient"
            value={memberId}
            onChange={(event) => setMemberId(event.target.value)}
          >
            <option value="">Choose a person</option>
            {(peopleQuery.data ?? []).map((person) => (
              <option key={person.id} value={person.id}>
                {person.display_name || person.handle}
              </option>
            ))}
          </AppSelect>
          <AppButton
            disabled={!session || createMutation.isPending || !memberId}
            onClick={() => createMutation.mutate()}
          >
            Start
          </AppButton>
        </div>
      </AppCard>
      <QueryFeedback query={threadsQuery} />
      <MutationFeedback mutation={createMutation} />
      {!threadsQuery.isPending && !threadsQuery.isError && !threadsQuery.data?.length && (
        <AppCard>No messages yet. Choose a person to start a conversation.</AppCard>
      )}
      {(threadsQuery.data ?? []).map((thread) => (
        <AppCard key={thread.id}>
          <Link
            to="/app/messages/dm/$threadId"
            params={{ threadId: thread.id }}
            className="flex items-center gap-3"
          >
            <ProfileAvatar label={thread.title || 'Direct message'} />
            <div>
              <p className={thread.unread > 0 ? "font-semibold text-ink" : "font-normal text-ink"}>{thread.title || 'Direct message'}</p>
              <p className="line-clamp-1 text-sm text-ink/65">
                {thread.last_body || 'No messages yet'}
              </p>
              <p className="text-xs text-ink/55">
                {timeAgo(thread.last_at || thread.created_at)}
                {thread.unread > 0 ? <span className="ml-2"><UnreadIndicator label={`${thread.unread} unread`} /></span> : null}
              </p>
            </div>
          </Link>
        </AppCard>
      ))}
    </div>
  )
}

export function DmThreadPage() {
  const { session } = useAppStore()
  const { threadId } = dmThreadRoute.useParams()
  const [action, setAction] = useState<{ id: string; body: string } | null>(null)
  const sendId = useRef(crypto.randomUUID())
  const queryClient = useQueryClient()
  const [body, setBody] = useState('')
  const [selectedImages, setSelectedImages] = useState<File[]>([])
  const [autocomplete, setAutocomplete] = useState<AutocompleteState | null>(null)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(0)
  const composerRef = useRef<HTMLTextAreaElement>(null)
  const peopleQuery = useQuery({
    queryKey: ['people-directory', session?.user.id],
    queryFn: () => fetchPeopleDirectory(session!.user.id),
    enabled: Boolean(session?.user.id),
  })
  const topicsQuery = useQuery({
    queryKey: ['topics', session?.user.id],
    queryFn: () => fetchTopics(session?.user.id),
    enabled: Boolean(session?.user.id),
  })
  const threadsQuery = useQuery({
    queryKey: ['dm-threads'],
    queryFn: fetchDmThreads,
  })
  const refreshInterval = useDmRealtime(threadId)
  const messagesQuery = useInfiniteQuery({
    queryKey: ['dm-messages', threadId],
    initialPageParam: undefined as ReturnType<typeof dmMessageCursor>,
    queryFn: ({ pageParam, signal }) => fetchDmMessagePage(threadId, pageParam, signal),
    getNextPageParam: dmMessageCursor,
    refetchInterval: refreshInterval,
    refetchIntervalInBackground: false,
  })
  const messages = useMemo(
    () => (messagesQuery.data?.pages.flat() ?? []).slice().reverse(),
    [messagesQuery.data],
  )
  const imagePaths = useMemo(
    () =>
      messages.flatMap((message) =>
        Array.isArray(message.metadata?.imagePaths)
          ? (message.metadata.imagePaths as string[])
          : [],
      ),
    [messages],
  )
  const signedImagesQuery = useQuery({
    queryKey: ['dm-images', threadId, imagePaths],
    queryFn: () => getSignedDmImageUrls(imagePaths),
    enabled: imagePaths.length > 0,
  })
  const sendMutation = useMutation({
    mutationFn: async (draft: { text: string; files: File[]; clientId: string }) => {
      const imagePaths = draft.files.length
        ? await uploadDmImages(session!.user.id, draft.files)
        : []
      return sendDmMessage({
        threadId,
        authorId: session!.user.id,
        body: draft.text,
        imagePaths,
        clientId: draft.clientId,
      })
    },
    onSuccess: async (_data, draft) => {
      sendId.current = crypto.randomUUID()
      setBody((current) => (current === draft.text ? '' : current))
      setSelectedImages((current) => (current === draft.files ? [] : current))
      await queryClient.invalidateQueries({
        queryKey: ['dm-messages', threadId],
      })
    },
  })

  const autocompleteOptions = useMemo(() => {
    if (!autocomplete) return []
    return buildAutocompleteOptions(autocomplete, peopleQuery.data ?? [], topicsQuery.data ?? [])
  }, [autocomplete, peopleQuery.data, topicsQuery.data])

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {action && (
        <SourceAction messageId={action.id} body={action.body} onClose={() => setAction(null)} />
      )}
      <AppCard className="space-y-4">
        <SectionHeading
          title={threadsQuery.data?.find((thread) => thread.id === threadId)?.title || 'Messages'}
          action={
            <Link to="/app/messages/dm" className="ui-button ui-button--ghost">
              Inbox
            </Link>
          }
        />
      </AppCard>
      <AppCard className="space-y-3">
        <QueryFeedback query={messagesQuery} />
        <MutationFeedback mutation={sendMutation} />
        {messagesQuery.hasNextPage && (
          <AppButton
            variant="secondary"
            disabled={messagesQuery.isFetchingNextPage}
            onClick={() => void messagesQuery.fetchNextPage()}
          >
            {messagesQuery.isFetchingNextPage ? 'Loading…' : 'Load earlier messages'}
          </AppButton>
        )}
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.author_id === session?.user.id ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-[24px] px-4 py-3 ${message.author_id === session?.user.id ? 'bg-ink text-on-accent' : 'bg-cloud text-ink'}`}
            >
              <p className="whitespace-pre-wrap break-words text-sm">{message.body}</p>
              <time dateTime={message.created_at} className="mt-1 block text-xs opacity-70">
                {new Date(message.created_at).toLocaleString(undefined, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                })}
              </time>
              <button
                type="button"
                className="mt-1 min-h-11 text-xs underline"
                onClick={() => setAction({ id: message.id, body: message.body })}
              >
                Create task, event or project
              </button>
              {Array.isArray(message.metadata?.imagePaths) && message.metadata.imagePaths.length ? (
                <div className="mt-2 grid gap-2">
                  {(message.metadata.imagePaths as string[]).map((path) => (
                    <img
                      key={path}
                      src={signedImagesQuery.data?.[path]}
                      alt=""
                      className="h-56 w-full rounded-[18px] object-cover"
                    />
                  ))}
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {sendMutation.isPending &&
          !messages.some((message) => message.client_id === sendMutation.variables.clientId) && (
            <div role="status" className="flex justify-end">
              <div className="max-w-[80%] rounded-[24px] bg-ink/70 px-4 py-3 text-on-accent">
                <p className="whitespace-pre-wrap break-words text-sm">
                  {sendMutation.variables.text}
                </p>
                <p className="mt-1 text-xs">
                  {sendMutation.variables.files.length
                    ? 'Uploading attachments and sending…'
                    : 'Sending…'}
                </p>
              </div>
            </div>
          )}
        <div className="relative">
          <AppTextarea
            ref={composerRef}
            value={body}
            onChange={(event) => {
              setBody(event.target.value)
              updateAutocomplete(
                'dm',
                event.target.value,
                event.target.selectionStart ?? event.target.value.length,
                setAutocomplete,
                setActiveSuggestionIndex,
              )
            }}
            onKeyDown={(event) =>
              handleAutocompleteKeyDown({
                event,
                autocomplete,
                options: autocompleteOptions,
                activeSuggestionIndex,
                setActiveSuggestionIndex,
                applyOption: (option) =>
                  applyAutocompleteOption({
                    kind: 'dm',
                    option,
                    autocomplete,
                    refs: { post: null, reply: null, dm: composerRef },
                    values: { post: '', reply: '', dm: body },
                    setters: {
                      post: () => undefined,
                      reply: () => undefined,
                      dm: setBody,
                    },
                    clearAutocomplete: () => setAutocomplete(null),
                  }),
                clearAutocomplete: () => setAutocomplete(null),
              })
            }
            onClick={(event) =>
              updateAutocomplete(
                'dm',
                event.currentTarget.value,
                event.currentTarget.selectionStart ?? event.currentTarget.value.length,
                setAutocomplete,
                setActiveSuggestionIndex,
              )
            }
            onKeyUp={(event) =>
              updateAutocomplete(
                'dm',
                event.currentTarget.value,
                event.currentTarget.selectionStart ?? event.currentTarget.value.length,
                setAutocomplete,
                setActiveSuggestionIndex,
              )
            }
            className="min-h-24 bg-surface"
            aria-label="Message"
            placeholder="Write a message..."
          />
          {autocomplete?.kind === 'dm' ? (
            <AutocompleteMenu
              options={autocompleteOptions}
              activeIndex={activeSuggestionIndex}
              onSelect={(option) =>
                applyAutocompleteOption({
                  kind: 'dm',
                  option,
                  autocomplete,
                  refs: { post: null, reply: null, dm: composerRef },
                  values: { post: '', reply: '', dm: body },
                  setters: {
                    post: () => undefined,
                    reply: () => undefined,
                    dm: setBody,
                  },
                  clearAutocomplete: () => setAutocomplete(null),
                })
              }
            />
          ) : null}
        </div>
        {selectedImages.length ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {selectedImages.map((file, index) => (
              <div key={`${file.name}-${index}`} className="ui-media-frame">
                <img src={URL.createObjectURL(file)} alt="" className="h-40 w-full object-cover" />
                <button
                  type="button"
                  className="ui-soft-icon-button absolute right-2 top-2"
                  onClick={() =>
                    setSelectedImages((current) =>
                      current.filter((_, currentIndex) => currentIndex !== index),
                    )
                  }
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        ) : null}
        <div className="flex items-center justify-between">
          <label className="ui-upload-chip">
            <ImagePlus className="mr-1 inline h-3 w-3" />
            Add image
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(event) =>
                setSelectedImages((current) => [
                  ...current,
                  ...Array.from(event.target.files ?? []),
                ])
              }
            />
          </label>
          <AppButton
            disabled={
              !session || sendMutation.isPending || (!body.trim() && !selectedImages.length)
            }
            onClick={() =>
              sendMutation.mutate({
                text: body,
                files: selectedImages,
                clientId: sendId.current,
              })
            }
          >
            <Send className="mr-2 h-4 w-4" />
            Send
          </AppButton>
        </div>
      </AppCard>
    </div>
  )
}


function ActionButton({
  icon,
  label,
  count,
  onClick,
  pressed,
}: {
  icon: ReactNode
  label: string
  count?: number
  pressed?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      className="group relative ui-action-button ui-reaction"
      aria-pressed={pressed}
      onClick={onClick}
      aria-label={label}
    >
      {icon}
      {typeof count === 'number' ? <span>{count}</span> : null}
      <span className="pointer-events-none absolute left-1/2 top-[calc(100%+0.55rem)] z-[70] w-max max-w-[220px] -translate-x-1/2 rounded-[16px] border border-ink/10 bg-surface px-3 py-2 text-xs font-medium text-ink/80 opacity-0 shadow-xl transition-all duration-150 ease-out delay-500 group-hover:translate-y-1 group-hover:opacity-100 group-hover:delay-500 group-focus-visible:opacity-100">
        {label}
        <span className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-l border-t border-ink/10 bg-surface" />
      </span>
    </button>
  )
}

function LabelBadge({
  kind,
  reviewState,
  flagCount = 0,
  interactive = false,
  viewerFlagged = false,
  isOwnPost = false,
  onClick,
}: {
  kind: 'update' | 'product' | 'opinion' | 'claim' | 'review'
  reviewState?: 'clear' | 'peer_review' | 'under_review' | 'resolved'
  flagCount?: number
  interactive?: boolean
  viewerFlagged?: boolean
  isOwnPost?: boolean
  onClick?: () => void
}) {
  const className =
    kind === 'product'
      ? 'bg-amber-300 text-amber-950'
      : kind === 'opinion'
        ? 'bg-fuchsia-200 text-fuchsia-950'
        : kind === 'claim'
          ? 'bg-cyan-500 text-white'
          : kind === 'review'
            ? 'bg-zinc-200 text-zinc-900'
            : 'bg-slate-300 text-slate-900'
  const statusText =
    reviewState === 'under_review'
      ? `${labelNarration(kind)} It has been flagged for review.`
      : reviewState === 'peer_review'
        ? `${labelNarration(kind)} It has been flagged by peers for a label review.`
        : viewerFlagged
          ? `${labelNarration(kind)} You have flagged it as possibly mislabeled.`
          : isOwnPost
            ? `${labelNarration(kind)} Click to review how it reads to other people.`
            : interactive
              ? `${labelNarration(kind)} Click to review or flag the label.`
              : labelNarration(kind)
  const title = `${labelForKind(kind)} (${kindLetter(kind)})${flagCount ? ` • ${flagCount} label flag${flagCount === 1 ? '' : 's'}` : ''}. ${statusText}`

  return (
    <div className="group relative z-20 inline-flex group-hover:z-50">
      <button
        type="button"
        aria-label={title}
        onClick={(event) => {
          event.stopPropagation()
          if (interactive) onClick?.()
        }}
        className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full border border-surface/80 px-2 text-[11px] font-black uppercase tracking-[0.12em] shadow-sm transition ${className} ${interactive ? 'cursor-pointer hover:-translate-y-0.5' : 'cursor-default'} ${viewerFlagged || (reviewState && reviewState !== 'clear') ? 'ring-2 ring-berry/35' : ''}`}
      >
        <span>{kindLetter(kind)}</span>
        {reviewState && reviewState !== 'clear' ? (
          <span className="ml-1 text-[10px]">!</span>
        ) : null}
        {flagCount > 0 ? <span className="ml-1 text-[10px]">{flagCount}</span> : null}
      </button>
      <div className="pointer-events-none invisible absolute right-0 top-[calc(100%+0.65rem)] z-[80] w-64 max-w-[calc(100vw-3rem)] translate-y-0 opacity-0 transition duration-150 ease-out group-hover:visible group-hover:translate-y-1 group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100">
        <div className="relative origin-top scale-95 rounded-[18px] border border-ink/10 bg-surface px-3 py-2 text-left shadow-xl transition duration-150 ease-out group-hover:scale-100 group-hover:shadow-2xl">
          <div className="absolute right-2 top-0 h-3 w-3 -translate-y-1/2 rotate-45 border-l border-t border-ink/10 bg-surface" />
          <p className="text-xs font-black uppercase tracking-[0.18em] text-ink/45">
            {labelForKind(kind)}
          </p>
          <p className="mt-1 text-sm leading-6 text-ink/80">{statusText}</p>
          {flagCount ? (
            <p className="mt-1 text-xs font-bold text-berry/80">
              {flagCount} peer flag{flagCount === 1 ? '' : 's'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function labelNarration(kind: 'update' | 'product' | 'opinion' | 'claim' | 'review') {
  return kind === 'product'
    ? 'The author says this post promotes a product, service, or offer.'
    : kind === 'opinion'
      ? 'The author says this post is opinion only.'
      : kind === 'claim'
        ? 'The author says this post makes a factual claim.'
        : kind === 'review'
          ? 'This post is a verified purchase review.'
          : 'The author says this post is an update.'
}

function kindLetter(kind: 'update' | 'product' | 'opinion' | 'claim' | 'review') {
  return kind === 'product'
    ? 'P'
    : kind === 'opinion'
      ? 'O'
      : kind === 'claim'
        ? 'F'
        : kind === 'review'
          ? 'R'
          : 'U'
}

function labelForKind(kind: 'note' | 'update' | 'product' | 'opinion' | 'claim' | 'review') {
  return kind === 'product'
    ? 'Product'
    : kind === 'opinion'
      ? 'Opinion'
      : kind === 'claim'
        ? 'Fact claim'
        : kind === 'review'
          ? 'Review'
          : kind === 'note'
            ? 'Note'
            : 'Update'
}

function AutocompleteMenu({
  options,
  activeIndex,
  onSelect,
}: {
  options: AutocompleteOption[]
  activeIndex: number
  onSelect: (option: AutocompleteOption) => void
}) {
  if (!options.length) return null

  return (
    <div className="ui-card absolute left-0 right-0 top-[calc(100%+0.5rem)] z-20 p-2">
      <div className="space-y-1">
        {options.map((option, index) => (
          <button
            key={`${option.trigger}-${option.id}`}
            type="button"
            className={`ui-panel flex w-full items-center justify-between gap-3 px-3 py-2 text-left ${index === activeIndex ? 'ring-2 ring-sky/40' : ''}`}
            onMouseDown={(event) => {
              event.preventDefault()
              onSelect(option)
            }}
          >
            <div className="min-w-0">
              <p className="font-bold text-ink">{option.label}</p>
              {option.subtitle ? (
                <p className="truncate text-sm text-ink/55">{option.subtitle}</p>
              ) : null}
            </div>
            <span className="text-xs font-bold uppercase tracking-[0.18em] text-ink/40">
              {option.trigger === '@' ? 'Person' : option.trigger === '#' ? 'Topic' : 'Support'}
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

function buildAutocompleteOptions(
  autocomplete: AutocompleteState,
  people: Array<{ id: string; handle: string; display_name: string }>,
  topics: Array<{ id: string; slug: string; label: string }>,
) {
  const query = autocomplete.query.toLowerCase()

  if (autocomplete.trigger === '@') {
    return people
      .filter(
        (person) =>
          !query ||
          person.handle.toLowerCase().includes(query) ||
          (person.display_name || '').toLowerCase().includes(query),
      )
      .slice(0, 6)
      .map((person) => ({
        id: person.id,
        label: `@${person.handle}`,
        value: person.handle,
        trigger: '@' as const,
        subtitle: person.display_name || undefined,
      }))
  }

  if (autocomplete.trigger === '/') {
    return searchSupportEntries(query)
      .slice(0, 6)
      .map((entry) => ({
        id: entry.id,
        label: entry.shortcut || `/${entry.slug}`,
        value: (entry.shortcut || `/${entry.slug}`).replace(/^\//, ''),
        trigger: '/' as const,
        subtitle: entry.summary,
      }))
  }

  return topics
    .filter(
      (topic) =>
        !query ||
        topic.slug.toLowerCase().includes(query) ||
        topic.label.toLowerCase().includes(query),
    )
    .slice(0, 6)
    .map((topic) => ({
      id: topic.id,
      label: `#${topic.slug}`,
      value: topic.slug,
      trigger: '#' as const,
      subtitle: topic.label,
    }))
}

function updateAutocomplete(
  kind: ComposerKind,
  value: string,
  caret: number,
  setAutocomplete: (state: AutocompleteState | null) => void,
  setActiveSuggestionIndex: (index: number) => void,
) {
  const next = detectAutocomplete(value, caret, kind)
  setAutocomplete(next)
  setActiveSuggestionIndex(0)
}

function detectAutocomplete(
  value: string,
  caret: number,
  kind: ComposerKind,
): AutocompleteState | null {
  const beforeCaret = value.slice(0, caret)
  const slashMatch = beforeCaret.match(/(^|\s)(\/)([^\s]*)$/)
  if (slashMatch) {
    const query = slashMatch[3] ?? ''
    const tokenStart = caret - query.length - 1
    return {
      kind,
      trigger: '/',
      query,
      start: tokenStart,
      end: caret,
    }
  }

  const match = beforeCaret.match(/(^|\s)([@#])([a-z0-9_-]*)$/i)
  if (!match) return null
  const trigger = match[2] as '@' | '#'
  const query = match[3] ?? ''
  const tokenStart = caret - query.length - 1
  return {
    kind,
    trigger,
    query,
    start: tokenStart,
    end: caret,
  }
}

function handleAutocompleteKeyDown({
  event,
  autocomplete,
  options,
  activeSuggestionIndex,
  setActiveSuggestionIndex,
  applyOption,
  clearAutocomplete,
}: {
  event: KeyboardEvent<HTMLTextAreaElement>
  autocomplete: AutocompleteState | null
  options: AutocompleteOption[]
  activeSuggestionIndex: number
  setActiveSuggestionIndex: (index: number | ((value: number) => number)) => void
  applyOption: (option: AutocompleteOption) => void
  clearAutocomplete: () => void
}) {
  if (!autocomplete || !options.length) return

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    setActiveSuggestionIndex((current) => (current + 1) % options.length)
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    setActiveSuggestionIndex((current) => (current - 1 + options.length) % options.length)
    return
  }

  if (event.key === 'Enter' || event.key === 'Tab') {
    event.preventDefault()
    applyOption(options[activeSuggestionIndex] ?? options[0])
    return
  }

  if (event.key === 'Escape') {
    event.preventDefault()
    clearAutocomplete()
  }
}

function applyAutocompleteOption({
  kind,
  option,
  autocomplete,
  refs,
  values,
  setters,
  clearAutocomplete,
}: {
  kind: ComposerKind
  option: AutocompleteOption
  autocomplete: AutocompleteState | null
  refs: {
    post: RefObject<HTMLDivElement | null> | RefObject<HTMLTextAreaElement | null> | null
    reply: RefObject<HTMLTextAreaElement | null> | null
    dm: RefObject<HTMLTextAreaElement | null> | null
  }
  values: {
    post: string
    reply: string
    dm: string
  }
  setters: {
    post: (value: string) => void
    reply: (value: string) => void
    dm: (value: string) => void
  }
  clearAutocomplete: () => void
}) {
  if (!autocomplete) return
  const value = values[kind]
  const nextValue = `${value.slice(0, autocomplete.start)}${option.trigger}${option.value} ${value.slice(autocomplete.end)}`
  setters[kind](nextValue)
  clearAutocomplete()

  const ref = refs[kind]
  if (!ref?.current) return
  const nextCaret = autocomplete.start + option.value.length + 2
  requestAnimationFrame(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    if (
      'setSelectionRange' in el &&
      typeof (el as HTMLTextAreaElement).setSelectionRange === 'function'
    ) {
      ;(el as HTMLTextAreaElement).setSelectionRange(nextCaret, nextCaret)
    }
  })
}

function parseSupportingLinks(value: string) {
  const candidates = value
    .split(/\n|,/)
    .map((item) => item.trim())
    .filter(Boolean)

  const unique = [...new Set(candidates)]
  for (const candidate of unique) {
    try {
      const url = new URL(candidate)
      if (!['http:', 'https:'].includes(url.protocol)) {
        throw new Error('invalid protocol')
      }
    } catch {
      throw new Error('Supporting links must be valid http or https URLs.')
    }
  }
  return unique
}

function extractReviewMeta(metadata: unknown): {
  rating: number
  listingId: string
  listingTitle: string | null
  reviewId: string
} | null {
  if (!metadata || typeof metadata !== 'object') return null
  const m = metadata as Record<string, unknown>
  if (!m.review_id || typeof m.rating !== 'number' || typeof m.listing_id !== 'string') return null
  return {
    rating: m.rating,
    listingId: m.listing_id,
    listingTitle: typeof m.listing_title === 'string' ? m.listing_title : null,
    reviewId: m.review_id as string,
  }
}

function ReviewStars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: 5 }, (_, i) => (
        <Star
          key={i}
          className={`h-3.5 w-3.5 ${i < rating ? 'fill-current text-ink' : 'text-ink/25'}`}
        />
      ))}
    </span>
  )
}

function extractSupportingLinks(metadata: unknown) {
  if (!metadata || typeof metadata !== 'object' || !('supportingLinks' in metadata)) return []
  const links = metadata.supportingLinks
  if (!Array.isArray(links)) return []
  return links
    .filter((item): item is string => typeof item === 'string' && item.length > 0)
    .slice(0, 2)
}

function isEditedPost(metadata: unknown) {
  return Boolean(
    metadata &&
    typeof metadata === 'object' &&
    'editedAt' in metadata &&
    typeof metadata.editedAt === 'string',
  )
}

function formatEditedAt(metadata: unknown) {
  if (
    !metadata ||
    typeof metadata !== 'object' ||
    !('editedAt' in metadata) ||
    typeof metadata.editedAt !== 'string'
  ) {
    return 'recently'
  }
  const value = new Date(metadata.editedAt)
  if (Number.isNaN(value.getTime())) return 'recently'
  return new Intl.DateTimeFormat(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(value)
}

function describeError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message
  if (
    typeof error === 'object' &&
    error &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  return fallback
}

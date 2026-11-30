import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAppStore } from './useAppStore'
import { supabase } from '@/lib/supabase'
import { useTheme } from './useTheme'
import {
  claimVisitorState,
  cleanPreferences,
  finishVisitorImport,
  getVisitorState,
  hasVisitorState,
  setVisitorPreferences,
  subscribeVisitorState,
  toggleVisitorSave,
  visitorStorageAvailable,
  type BrowsePreferences,
} from '@/lib/visitor-state'

type SaveKind = 'posts' | 'listings' | 'events'
type AccountState = {
  posts: string[]
  listings: string[]
  events: string[]
  preferences: BrowsePreferences
}
type BrowseContext = AccountState & {
  save: (kind: SaveKind, id: string) => Promise<void>
  changePreferences: (p: BrowsePreferences) => void
  pending: boolean
  notice: string
  error: string
  retryImport: () => void
  theme: ReturnType<typeof useTheme>
}
const Context = createContext<BrowseContext | null>(null)
export function BrowsingProvider({ children }: PropsWithChildren) {
  const { session, profile, loading } = useAppStore()
  const uid = session?.user.id,
    profileReady = !!profile
  const client = useQueryClient(),
    theme = useTheme()
  const setTheme = theme.setTheme
  const applied = useRef<string | undefined>(undefined)
  const visitor = useSyncExternalStore(subscribeVisitorState, getVisitorState, getVisitorState)
  const [error, setError] = useState(''),
    [notice, setNotice] = useState(''),
    [importVersion, setImportVersion] = useState(0)
  const [importingUid, setImportingUid] = useState<string>()
  const inFlight = useRef(new Set<string>()),
    accountRef = useRef(uid),
    saveCount = useRef(0),
    saving = useRef(new Set<string>())
  const preferenceQueue = useRef(Promise.resolve())
  accountRef.current = uid
  const pending = !!uid && importingUid === uid
  const state = useQuery({
    queryKey: ['browsing-state', uid],
    enabled: !!uid && !!profileReady,
    queryFn: async (): Promise<AccountState> => {
      if (!supabase) return { posts: [], listings: [], events: [], preferences: {} }
      const [posts, items, prefs, events] = await Promise.all([
        supabase.from('post_bookmarks').select('post_id').eq('user_id', uid!).limit(2000),
        supabase
          .from('cart_items')
          .select('listing_id')
          .eq('owner_id', uid!)
          .eq('status', 'draft')
          .is('linked_project_id', null)
          .limit(2000),
        supabase
          .from('browsing_preferences')
          .select('preferences')
          .eq('user_id', uid!)
          .maybeSingle(),
        supabase.from('event_bookmarks').select('event_id').eq('user_id', uid!).limit(2000),
      ])
      for (const result of [posts, items, prefs, events]) if (result.error) throw result.error
      return {
        posts: posts.data?.map((p) => p.post_id as string) ?? [],
        listings: items.data?.map((p) => p.listing_id as string) ?? [],
        events: events.data?.map((e) => e.event_id as string) ?? [],
        preferences: cleanPreferences(prefs.data?.preferences),
      }
    },
  })
  useEffect(() => {
    setError('')
    setNotice('')
  }, [uid])
  useEffect(() => {
    if (!uid || !profileReady || loading || !supabase || inFlight.current.has(uid)) return
    const snapshot = claimVisitorState(uid)
    if (!snapshot) {
      if (getVisitorState().claimedBy && getVisitorState().claimedBy !== uid)
        setError('Browser saves are waiting for a different account. They have not been imported.')
      return
    }
    inFlight.current.add(uid)
    setImportingUid(uid)
    setError('')
    void (async () => {
      try {
        // The database checks the captured account, including token changes in flight.
        const { data, error: failure } = await supabase!.rpc('merge_visitor_state', {
          p_posts: snapshot.posts,
          p_listings: snapshot.listings,
          p_events: snapshot.events,
          p_preferences: snapshot.preferences,
          p_expected_user: uid,
        })
        if (failure) throw failure
        if (accountRef.current === uid) {
          client.setQueryData<AccountState>(['browsing-state', uid], (current) =>
            current
              ? { ...current, preferences: { ...current.preferences, ...snapshot.preferences } }
              : current,
          )
          if (snapshot.preferences.theme) {
            applied.current = uid
            setTheme(snapshot.preferences.theme)
          }
        }
        finishVisitorImport(snapshot)
        if (accountRef.current === uid) {
          setNotice(
            `${Number(data?.posts ?? 0) + Number(data?.listings ?? 0) + Number(data?.events ?? 0)} browser saves added to your account. Unavailable items were skipped.`,
          )
          await client.invalidateQueries({ queryKey: ['browsing-state', uid] })
          void client.invalidateQueries({ queryKey: ['social-feed'] })
          void client.invalidateQueries({ queryKey: ['cart'] })
        }
      } catch {
        if (accountRef.current === uid)
          setError('Your browser saves are still here. Retry to add them to your account.')
      } finally {
        inFlight.current.delete(uid)
        setImportingUid((current) => (current === uid ? undefined : current))
      }
    })()
  }, [uid, profileReady, loading, client, importVersion, setTheme])
  useEffect(() => {
    if (uid && state.data && applied.current !== uid && !hasVisitorState(getVisitorState())) {
      applied.current = uid
      if (state.data.preferences.theme) theme.setTheme(state.data.preferences.theme)
    }
    if (!uid) applied.current = undefined
  }, [uid, state.data, theme])
  const guestPreferences =
    !visitor.claimedBy || visitor.claimedBy === uid ? visitor.preferences : {}
  const preferences = uid ? { ...state.data?.preferences, ...guestPreferences } : guestPreferences
  async function save(kind: SaveKind, id: string) {
    setError('')
    if (!uid) {
      try {
        toggleVisitorSave(kind, id)
        if (!visitorStorageAvailable())
          setNotice('Saved for this visit. Your browser is not allowing permanent storage.')
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not save.')
      }
      return
    }
    const key = ['browsing-state', uid],
      lock = `${uid}:${kind}:${id}`
    const old = client.getQueryData<AccountState>(key)
    if (!profileReady || pending || !old) {
      setError('Wait for your account to finish loading.')
      return
    }
    if (saving.current.has(lock)) return
    saving.current.add(lock)
    saveCount.current++
    await client.cancelQueries({ queryKey: key })
    const selected = old[kind].includes(id)
    client.setQueryData<AccountState>(key, (current) =>
      current
        ? {
            ...current,
            [kind]: selected
              ? current[kind].filter((x) => x !== id)
              : [...new Set([...current[kind], id])],
          }
        : current,
    )
    try {
      if (!supabase) throw new Error()
      if (selected) {
        const result =
          kind === 'events'
            ? await supabase.from('event_bookmarks').delete().eq('user_id', uid).eq('event_id', id)
            : kind === 'posts'
              ? await supabase.from('post_bookmarks').delete().eq('user_id', uid).eq('post_id', id)
              : await supabase
                  .from('cart_items')
                  .update({ status: 'removed' })
                  .eq('owner_id', uid)
                  .eq('listing_id', id)
                  .is('linked_project_id', null)
                  .eq('status', 'draft')
        if (result.error) throw result.error
      } else {
        const { error: failure } = await supabase.rpc('merge_visitor_state', {
          p_posts: kind === 'posts' ? [id] : [],
          p_listings: kind === 'listings' ? [id] : [],
          p_events: kind === 'events' ? [id] : [],
          p_preferences: {},
          p_expected_user: uid,
        })
        if (failure) throw failure
      }
    } catch {
      if (accountRef.current === uid) {
        client.setQueryData<AccountState>(key, (current) =>
          current
            ? {
                ...current,
                [kind]: selected
                  ? [...new Set([...current[kind], id])]
                  : current[kind].filter((x) => x !== id),
              }
            : current,
        )
        setError('Could not save that change. Please try again.')
      }
    } finally {
      saving.current.delete(lock)
      saveCount.current--
      if (!saveCount.current && accountRef.current === uid) {
        void client.invalidateQueries({ queryKey: key })
        void client.invalidateQueries({ queryKey: ['social-feed'] })
        void client.invalidateQueries({ queryKey: ['cart'] })
      }
    }
  }
  function changePreferences(input: BrowsePreferences) {
    const p = cleanPreferences(input)
    if (p.theme) theme.setTheme(p.theme)
    if (!uid) {
      setVisitorPreferences(p)
      return
    }
    const key = ['browsing-state', uid],
      old = client.getQueryData<AccountState>(key)
    if (!old || !supabase) {
      setError('Wait for your account to finish loading.')
      return
    }
    client.setQueryData<AccountState>(key, (current) =>
      current ? { ...current, preferences: { ...current.preferences, ...p } } : current,
    )
    preferenceQueue.current = preferenceQueue.current
      .then(async () => {
        const { error: failure } = await supabase!.rpc('merge_visitor_state', {
          p_preferences: p,
          p_expected_user: uid,
        })
        if (failure) throw failure
      })
      .catch(() => {
        if (accountRef.current === uid)
          setError('Could not save your preferences. Choose them again to retry.')
      })
  }
  return (
    <Context.Provider
      value={{
        posts: uid ? (state.data?.posts ?? []) : visitor.posts,
        listings: uid ? (state.data?.listings ?? []) : visitor.listings,
        events: uid ? (state.data?.events ?? []) : visitor.events,
        preferences,
        save,
        changePreferences,
        pending,
        notice,
        error: error || (state.isError ? 'Could not load your saved items.' : ''),
        retryImport: () => {
          setImportVersion((v) => v + 1)
          void state.refetch()
        },
        theme,
      }}
    >
      {children}
    </Context.Provider>
  )
}
export function useBrowsing() {
  const value = useContext(Context)
  if (!value) throw new Error('BrowsingProvider is required')
  return value
}

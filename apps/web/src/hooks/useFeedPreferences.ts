import { useRef, useSyncExternalStore } from 'react'
import { useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAppStore } from './useAppStore'
import { supabase } from '@/lib/supabase'
import {
  cleanFeedPreferences,
  defaultFeedPreferences,
  type FeedPreferences,
} from '@/lib/discovery-model'
import {
  getLocalFeedPreferences,
  loadFeedPreferences,
  subscribeFeedPreferences,
  writeLocalFeedPreferences,
  type FeedPreferenceState,
} from '@/lib/feed-preferences'
export function useFeedPreferences() {
  const { session, profile } = useAppStore(),
    uid = session?.user.id
  const account = useRef(uid)
  account.current = uid
  const client = useQueryClient(),
    key = ['feed-preferences', uid],
    undoKey = ['feed-preference-undo', uid ?? 'visitor'],
    errorKey = ['feed-preference-error', uid ?? 'visitor']
  const local = useSyncExternalStore(
    subscribeFeedPreferences,
    getLocalFeedPreferences,
    getLocalFeedPreferences,
  )
  const query = useQuery({
    queryKey: key,
    queryFn: () => loadFeedPreferences(uid!),
    enabled: !!uid && !!profile,
    staleTime: 120000,
  })
  const sharedError = useQuery<string>({
    queryKey: errorKey,
    queryFn: () => '',
    enabled: false,
    initialData: '',
  })
  const originalQuery = client.getQueryCache().find({ queryKey: key, exact: true })
  const sameAccount = () =>
    account.current === uid &&
    client.getQueryCache().find({ queryKey: key, exact: true }) === originalQuery
  const undoState = useQuery<FeedPreferences | null>({
    queryKey: undoKey,
    queryFn: () => null,
    enabled: false,
    initialData: null,
  })
  const preferences = uid
    ? (query.data?.preferences ?? defaultFeedPreferences)
    : local.claimedBy
      ? defaultFeedPreferences
      : local.preferences
  const pending = useIsMutating({ mutationKey: ['feed-preference-write', uid] }) > 0
  const mutation = useMutation({
    mutationKey: ['feed-preference-write', uid],
    mutationFn: async ({
      preferences,
      reset = false,
    }: {
      preferences: FeedPreferences
      reset?: boolean
      undo?: boolean
    }) => {
      if (!sameAccount()) throw new Error('Account changed. Reload preferences.')
      if (!uid) {
        if (getLocalFeedPreferences().claimedBy)
          throw new Error(
            'These browser preferences belong to another account. Sign back into that account first.',
          )
        writeLocalFeedPreferences({
          preferences: cleanFeedPreferences(preferences),
          edited: true,
        })
        return undefined
      }
      const current = client.getQueryData<FeedPreferenceState>(key)
      if (!current || !supabase) throw new Error('Wait for your preferences to load.')
      const { data, error } = await supabase.rpc('discovery_preferences', {
        p_action: reset ? 'reset_learning' : 'save',
        p_expected_user: uid,
        p_version: current.version,
        p_preferences: preferences,
      })
      if (error) throw error
      return data as FeedPreferenceState
    },
    onMutate: async ({ preferences: next, reset, undo }) => {
      await client.cancelQueries({ queryKey: key })
      if (!sameAccount()) return undefined
      const previous = client.getQueryData<FeedPreferenceState>(key)
      client.setQueryData(errorKey, '')
      const oldUndo = client.getQueryData<FeedPreferences | null>(undoKey)
      client.setQueryData(undoKey, reset || undo ? null : preferences)
      if (uid && previous)
        client.setQueryData(key, {
          ...previous,
          preferences: next,
          learned: reset ? [] : previous.learned,
        })
      return { previous, oldUndo }
    },
    onError: (_error, _variables, context) => {
      if (!sameAccount() || !context) return
      client.setQueryData(errorKey, _error.message || 'Could not save feed preferences.')
      if (uid && context.previous) client.setQueryData(key, context.previous)
      client.setQueryData(undoKey, context.oldUndo ?? null)
    },
    onSuccess: (data) => {
      if (!sameAccount()) return
      if (uid && data) client.setQueryData(key, data)
      void client.invalidateQueries({ queryKey: ['social-feed'] })
    },
  })
  return {
    preferences,
    learned: uid ? (query.data?.learned ?? []) : [],
    learningSince: query.data?.learning_since,
    ready: !uid || query.isSuccess,
    pending: pending || mutation.isPending,
    canUndo: !!undoState.data,
    error: sharedError.data || query.error?.message || '',
    retry: () => {
      client.setQueryData(errorKey, '')
      void query.refetch()
    },
    change: (next: FeedPreferences) =>
      mutation.mutateAsync({ preferences: cleanFeedPreferences(next) }),
    undo: () =>
      undoState.data
        ? mutation.mutateAsync({ preferences: undoState.data, undo: true })
        : Promise.resolve(),
    resetLearning: () => mutation.mutateAsync({ preferences, reset: true }),
  }
}

import { Link } from '@tanstack/react-router'
import { ensureSocialProfile } from '@/lib/social'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AppButton, AppCard, SectionHeading } from '@superapp/ui'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/hooks/useAppStore'
import { QueryFeedback, MutationFeedback } from './request-feedback'
export function PrivacySettings() {
  const { session, profile } = useAppStore()
  const client = useQueryClient()
  const visibility = useQuery({
    queryKey: ['profile-visibility', session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('social_profiles')
        .select('is_private,recommend_posts')
        .eq('id', session!.user.id)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
  const changeVisibility = useMutation({
    mutationFn: async (patch: { is_private?: boolean; recommend_posts?: boolean }) => {
      await ensureSocialProfile(session!.user.id, profile?.first_name)
      const { error } = await supabase!
        .from('social_profiles')
        .update(patch)
        .eq('id', session!.user.id)
      if (error) throw error
    },
    onMutate: async (patch) => {
      await client.cancelQueries({
        queryKey: ['profile-visibility', session?.user.id],
      })
      const old = visibility.data
      client.setQueryData(['profile-visibility', session?.user.id], {
        ...old,
        ...patch,
      })
      return { old }
    },
    onError: (_e, _v, context) => {
      client.setQueryData(['profile-visibility', session?.user.id], context?.old)
    },
    onSettled: () => {
      void client.invalidateQueries({ queryKey: ['profile-visibility'] })
      void client.invalidateQueries({ queryKey: ['discovery'] })
      void client.invalidateQueries({ queryKey: ['discovery-posts'] })
      void client.invalidateQueries({ queryKey: ['feed-trends'] })
      void client.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith('public-'),
      })
    },
  })
  const query = useQuery({
    queryKey: ['social-preferences', session?.user.id],
    queryFn: async () => {
      const { data, error } = await supabase!
        .from('social_preferences')
        .select('subject_id,muted,blocked')
      if (error) throw error
      if (!data?.length) return []
      const people = await supabase!
        .from('social_profiles')
        .select('id,handle,display_name')
        .in(
          'id',
          data.map((p) => p.subject_id),
        )
      if (people.error) throw people.error
      return data
        .filter((p) => p.muted || p.blocked)
        .map((p) => ({
          ...p,
          name: people.data?.find((person) => person.id === p.subject_id)?.handle ?? 'Account',
        }))
    },
  })
  const change = useMutation({
    mutationFn: async ({ id, field }: { id: string; field: 'muted' | 'blocked' }) => {
      const { error } = await supabase!
        .from('social_preferences')
        .update({ [field]: false })
        .eq('user_id', session!.user.id)
        .eq('subject_id', id)
      if (error) throw error
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['social-preferences'] })
      void client.invalidateQueries({ queryKey: ['social-feed'] })
    },
  })
  return (
    <AppCard className="space-y-4">
      <SectionHeading title="Public visibility" />
      <p className="text-sm text-ink/65">
        Public posts and your public profile can be read without signing in. Older member-visible
        posts stay member-only until you edit their audience.
      </p>
      <QueryFeedback query={visibility} />
      <MutationFeedback mutation={changeVisibility} />
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={visibility.data?.is_private ?? false}
          disabled={visibility.isPending || visibility.isError || changeVisibility.isPending}
          onChange={(e) => changeVisibility.mutate({ is_private: e.target.checked })}
        />
        <span>Hide my profile and posts from public browsing</span>
      </label>
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={visibility.data?.recommend_posts ?? true}
          disabled={visibility.isPending || visibility.isError || changeVisibility.isPending}
          onChange={(e) => changeVisibility.mutate({ recommend_posts: e.target.checked })}
        />
        <span>Recommend my public posts to people who don’t follow me</span>
      </label>
      <p className="text-xs text-ink/60">
        Turning this off removes your posts from recommendations to new audiences and from trending.
        Your chosen audience, public links and manual Reflows still work.
      </p>
      <p className="text-xs text-ink/60">
        Published listings and events have their own publishing controls.{' '}
        <Link to="/privacy" className="underline">
          About audiences
        </Link>
      </p>
      <SectionHeading title="Muted and blocked accounts" />
      <QueryFeedback query={query} />
      <MutationFeedback mutation={change} />
      {query.data?.map((p) => (
        <div
          key={p.subject_id}
          className="flex flex-wrap items-center gap-3 border-b border-border py-3"
        >
          <p className="flex-1">@{p.name}</p>
          {p.muted && (
            <AppButton
              disabled={change.isPending}
              variant="ghost"
              onClick={() => change.mutate({ id: p.subject_id, field: 'muted' })}
            >
              Unmute
            </AppButton>
          )}
          {p.blocked && (
            <AppButton
              disabled={change.isPending}
              variant="ghost"
              onClick={() => change.mutate({ id: p.subject_id, field: 'blocked' })}
            >
              Unblock
            </AppButton>
          )}
        </div>
      ))}
      {!query.isPending && !query.isError && !query.data?.length && (
        <p className="text-sm text-ink/60">No muted or blocked accounts.</p>
      )}
    </AppCard>
  )
}

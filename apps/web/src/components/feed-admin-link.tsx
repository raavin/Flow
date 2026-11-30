import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { useAppStore } from '@/hooks/useAppStore'
import { supabase } from '@/lib/supabase'
export function FeedAdminLink() {
  const { session } = useAppStore()
  const query = useQuery({
    queryKey: ['feed-admin', session?.user.id],
    enabled: !!session,
    staleTime: 60000,
    queryFn: async () => {
      if (!supabase) return null
      const { data, error } = await supabase.rpc('feed_admin', {
        p_action: 'status',
      })
      if (error) throw error
      return data
    },
  })
  return query.data?.admin ? (
    <Link to="/app/settings/feed-admin" className="inline-flex min-h-11 items-center underline">
      Feed administration
    </Link>
  ) : null
}

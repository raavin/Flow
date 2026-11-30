import { supabase } from './supabase'
import { optimisticWrite, setFlag } from './optimistic'
import { queryClient } from './query-client'

export const reflowKeys = [
  'social-feed',
  'discovery-posts',
  'post',
  'profile-posts',
  'topic-feed',
  'public-posts',
  'public-post',
  'public-saved',
  'public-search',
]

export async function setPostReflow(postId: string, reflowed: boolean) {
  return optimisticWrite(
    'engagement:' + postId,
    [setFlag(reflowKeys, postId, 'viewerReposted', reflowed, 'repostCount')],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      // Desired state is safe to retry. The server supplies identity and time,
      // checks the original audience, and changes only the Reflow flag.
      const { error } = await supabase.rpc('set_post_reflow', {
        p_post: postId,
        p_reflowed: reflowed,
      })
      if (error) throw error
      void queryClient.invalidateQueries({ queryKey: ['feed-preferences'] })
      // A previously empty Following/profile view may now contain this post.
      for (const key of reflowKeys) void queryClient.invalidateQueries({ queryKey: [key] })
    },
  )
}

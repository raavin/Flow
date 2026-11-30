import { supabase } from './supabase'
import { optimisticWrite, setFlag } from './optimistic'
import { queryClient } from './query-client'
const memberKeys = ['social-feed', 'post', 'profile-posts', 'topic-feed']
const publicKeys = [
  'discovery-posts',
  'public-posts',
  'public-post',
  'public-saved',
  'public-search',
]
export async function setPostLike(id: string, liked: boolean, userId: string) {
  return optimisticWrite(
    'engagement:' + id,
    [
      setFlag(memberKeys, id, 'viewerLiked', liked, 'likeCount'),
      setFlag(publicKeys, id, 'viewerLiked', liked, 'likes'),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase.rpc('set_post_like', {
        p_post: id,
        p_liked: liked,
        p_expected_user: userId,
      })
      if (error) throw error
      void queryClient.invalidateQueries({
        queryKey: ['feed-preferences', userId],
      })
    },
  )
}

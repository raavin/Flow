import { Heart } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useMutation, useIsMutating } from '@tanstack/react-query'
import { useAppStore } from '@/hooks/useAppStore'
import { setPostLike } from '@/lib/post-like'
export function LikeButton({
  post,
}: {
  post: { id: string; likes: number; viewerLiked?: boolean }
}) {
  const { session } = useAppStore(),
    key = ['post-like', post.id]
  const pending = useIsMutating({ mutationKey: key }) > 0
  const mutation = useMutation({
    mutationKey: key,
    mutationFn: () => setPostLike(post.id, !post.viewerLiked, session!.user.id),
  })
  const contents = (
    <>
      <Heart size={17} aria-hidden="true" fill={post.viewerLiked ? 'currentColor' : 'none'} />
      <span>
        {post.likes} {post.likes === 1 ? 'like' : 'likes'}
      </span>
    </>
  )
  const className =
    'ui-reaction inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm disabled:opacity-60'
  if (!session)
    return (
      <Link to="/signin" search={{ returnTo: `/post/${post.id}` }} className={className}>
        {contents}
      </Link>
    )
  return (
    <span>
      <button
        type="button"
        className={className}
        aria-label={post.viewerLiked ? 'Unlike' : 'Like'}
        aria-pressed={!!post.viewerLiked}
        disabled={pending}
        onClick={() => mutation.mutate()}
      >
        {contents}
      </button>
      {mutation.isError && (
        <span className="text-xs text-danger" role="alert">
          Couldn’t save your like. Try again.
        </span>
      )}
    </span>
  )
}

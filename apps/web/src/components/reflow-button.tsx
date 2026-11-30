import { useIsMutating, useMutation } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Repeat2 } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { setPostReflow } from '@/lib/reflow'

type ReflowPost = {
  id: string
  viewerReposted?: boolean
  repostCount?: number
  canReflow?: boolean
}

export function ReflowButton({ post }: { post: ReflowPost }) {
  const { session } = useAppStore()
  const key = ['reflow', post.id]
  const pending = useIsMutating({ mutationKey: key }) > 0
  const mutation = useMutation({
    mutationKey: key,
    mutationFn: (next: boolean) => setPostReflow(post.id, next),
  })
  if (!post.canReflow && !post.viewerReposted) return null
  const active = post.viewerReposted ?? false
  const className =
    'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm hover:bg-ink/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60'
  const contents = (
    <>
      <Repeat2 size={18} aria-hidden="true" />
      <span>{active ? 'Reflowed' : 'Reflow'}</span>
      {!!post.repostCount && <span className="tabular-nums">{post.repostCount}</span>}
    </>
  )
  if (!session)
    return (
      <Link
        to="/signin"
        search={{ returnTo: `/post/${post.id}` }}
        className={className}
        title="Sign in to share this post with your followers"
      >
        {contents}
      </Link>
    )
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button
        type="button"
        className={`${className} ${active ? 'text-teal' : ''}`}
        aria-label={active ? 'Undo Reflow' : 'Reflow'}
        aria-pressed={active}
        disabled={pending || mutation.isPending}
        title={active ? 'Undo Reflow' : 'Share this post with your followers'}
        onClick={() => mutation.mutate(!active)}
      >
        {contents}
      </button>
      {mutation.isError && (
        <span role="alert" className="text-xs text-berry">
          Couldn’t save your Reflow. Try again; the post may no longer be available.
        </span>
      )}
    </span>
  )
}

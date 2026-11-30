import { afterEach, expect, it, vi } from 'vitest'
const rpc = vi.hoisted(() => vi.fn())
vi.mock('./supabase', () => ({ supabase: { rpc } }))
import { queryClient } from './query-client'
import { optimisticWrites } from './optimistic'
import { setPostReflow } from './reflow'
import { setPostLike } from './post-like'

afterEach(() => {
  optimisticWrites.reset()
  queryClient.clear()
  rpc.mockReset()
})

it('updates every cached copy immediately and rolls back a rejected write', async () => {
  const post = {
    id: 'p',
    viewerReposted: false,
    repostCount: 2,
    viewerLiked: true,
  }
  queryClient.setQueryData(['social-feed'], { pages: [[post]] })
  queryClient.setQueryData(['public-post', 'p'], [post])
  let finish!: (value: { error: Error }) => void
  rpc.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve
      }),
  )
  const saving = setPostReflow('p', true)
  const failed = expect(saving).rejects.toThrow('denied')
  await vi.waitFor(() => expect(rpc).toHaveBeenCalled())
  expect(queryClient.getQueryData(['public-post', 'p'])).toEqual([
    { ...post, viewerReposted: true, repostCount: 3 },
  ])
  expect(rpc).toHaveBeenCalledWith('set_post_reflow', {
    p_post: 'p',
    p_reflowed: true,
  })
  finish({ error: new Error('denied') })
  await failed
  expect(queryClient.getQueryData(['public-post', 'p'])).toEqual([post])
  expect(queryClient.getQueryData(['social-feed'])).toEqual({
    pages: [[post]],
  })
})

it('repeated desired states do not inflate counts and undo keeps other engagement', async () => {
  const post = {
    id: 'p',
    viewerReposted: false,
    repostCount: 0,
    viewerLiked: true,
    viewerBookmarked: true,
  }
  queryClient.setQueryData(['post', 'p'], { post })
  rpc.mockResolvedValue({ error: null })
  await setPostReflow('p', true)
  await setPostReflow('p', true)
  expect(queryClient.getQueryData(['post', 'p'])).toEqual({
    post: { ...post, viewerReposted: true, repostCount: 1 },
  })
  await setPostReflow('p', false)
  expect(queryClient.getQueryData(['post', 'p'])).toEqual({ post })
})

it('shares optimistic like state between Discover and member views without touching Reflows', async () => {
  queryClient.setQueryData(['discovery-posts'], {
    pages: [
      {
        rows: [{ id: 'p', viewerLiked: false, likes: 2, viewerReposted: true }],
        next: 20,
      },
    ],
  })
  queryClient.setQueryData(['post', 'p'], {
    post: { id: 'p', viewerLiked: false, likeCount: 2, viewerReposted: true },
  })
  rpc.mockResolvedValue({ error: null })
  await setPostLike('p', true, 'user')
  expect(queryClient.getQueryData(['discovery-posts'])).toEqual({
    pages: [
      {
        rows: [{ id: 'p', viewerLiked: true, likes: 3, viewerReposted: true }],
        next: 20,
      },
    ],
  })
  expect(queryClient.getQueryData(['post', 'p'])).toEqual({
    post: { id: 'p', viewerLiked: true, likeCount: 3, viewerReposted: true },
  })
  await setPostLike('p', true, 'user')
  expect(queryClient.getQueryData(['post', 'p'])).toEqual({
    post: { id: 'p', viewerLiked: true, likeCount: 3, viewerReposted: true },
  })
  expect(rpc).toHaveBeenLastCalledWith('set_post_like', {
    p_post: 'p',
    p_liked: true,
    p_expected_user: 'user',
  })
})

import { ProfileAvatar } from '@/components/profile-avatar'
import { LikeButton } from '@/components/like-button'
import { ReflowButton } from '@/components/reflow-button'
import { ListingImage } from '@/components/listing-image'
import { useState } from 'react'
import { Link } from '@tanstack/react-router'
import { Bookmark, MessageCircle, Share2, ShoppingBag } from 'lucide-react'
import { PostText, PostMedia } from '@/components/post-content'
import { useBrowsing } from '@/hooks/useBrowsing'
import { useAppStore } from '@/hooks/useAppStore'
import { relativePostDate } from '@/lib/display-date'

import {
  publicPrice,
  type PublicPost,
  type PublicPerson,
  type PublicListing,
} from '@/lib/public-browse'
export function AccountAction({
  destination,
  children,
  className = 'underline',
}: {
  destination: string
  children: React.ReactNode
  className?: string
}) {
  const { session } = useAppStore()
  return session ? (
    <Link to={destination} className={className}>
      {children}
    </Link>
  ) : (
    <Link to="/signin" search={{ returnTo: destination }} className={className}>
      {children}
    </Link>
  )
}
export function SaveButton({ kind, id }: { kind: 'posts' | 'listings' | 'events'; id: string }) {
  const state = useBrowsing()
  const { session } = useAppStore()
  const [busy, setBusy] = useState(false)
  const saved = state[kind].includes(id)
  return (
    <button
      type="button"
      aria-label={
        saved
          ? 'Remove from saved'
          : 'Save ' + (kind === 'posts' ? 'post' : kind === 'events' ? 'event' : 'listing')
      }
      aria-pressed={saved}
      disabled={busy || state.pending}
      title={
        session
          ? 'Private to you'
          : 'Saved on this browser. Added to your account when you sign in.'
      }
      onClick={() => {
        setBusy(true)
        void state.save(kind, id).finally(() => setBusy(false))
      }}
      className="ui-reaction inline-flex min-h-10 items-center gap-1.5 text-sm"
    >
      <Bookmark size={17} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
      {saved ? 'Saved' : 'Save'}
    </button>
  )
}
export function ShareButton({ path }: { path: string }) {
  const [status, setStatus] = useState('')
  return (
    <button
      className="inline-flex min-h-10 items-center gap-1.5"
      onClick={() => {
        if (!navigator.clipboard) {
          setStatus('Copy the link from your address bar')
          return
        }
        void navigator.clipboard.writeText(window.location.origin + path).then(
          () => setStatus('Link copied'),
          () => setStatus('Copy the link from your address bar'),
        )
      }}
      aria-label="Copy link"
    >
      <Share2 size={17} />
      <span role="status">{status || 'Share'}</span>
    </button>
  )
}
export function PersonLink({ person }: { person: PublicPerson }) {
  return (
    <Link to="/people/$profileId" params={{ profileId: person.id }} className="public-person">
      <ProfileAvatar profileId={person.id} label={person.name || person.handle || '?'} size={40} />
      <span className="min-w-0">
        <strong className="block text-sm">{person.name || person.handle}</strong>
        <span className="text-xs text-ink/60">@{person.handle}</span>
        {person.bio && (
          <span className="mt-1 block text-sm text-ink/70 line-clamp-2">{person.bio}</span>
        )}
      </span>
    </Link>
  )
}
export function PublicPostCard({
  post,
  eager = false,
  detail = false,
}: {
  post: PublicPost
  eager?: boolean
  detail?: boolean
}) {
  return (
    <article
      className="public-post"
      aria-label={`Post by ${post.author?.name || post.author?.handle || 'Flow member'}`}
    >
      {post.reflowed_by && (
        <p className="mb-2 text-xs text-ink/60">
          <Link to="/people/$profileId" params={{ profileId: post.reflowed_by.id }}>
            @{post.reflowed_by.handle}
          </Link>{' '}
          reflowed
        </p>
      )}

      <div className="public-post-author">
        <Link
          to="/people/$profileId"
          params={{ profileId: post.author.id }}
          className="shrink-0"
          aria-label={`View ${post.author.name || post.author.handle}`}
        >
          <ProfileAvatar profileId={post.author.id} label={post.author.name || post.author.handle || '?'} size={40} eager={eager} />
        </Link>
        <div className="min-w-0 flex-1">
          <Link
            to="/people/$profileId"
            params={{ profileId: post.author.id }}
            className="font-semibold"
          >
            {post.author.name || post.author.handle}
          </Link>
          <p className="text-xs text-ink/60">@{post.author.handle}</p>
        </div>
        <Link
          to={post.member_only ? '/app/messages/post/$postId' : '/post/$postId'}
          params={{ postId: post.id }}
          className="text-xs text-ink/60"
        >
          <time dateTime={post.created_at}>{relativePostDate(post.created_at)}</time>
        </Link>
      </div>
      {post.content_kind !== 'note' && post.content_kind !== 'update' && (
        <p className="mb-2 text-xs font-medium text-ink/65">
          {{ product: 'Product', opinion: 'Opinion', claim: 'Claim', review: 'Review' }[
            post.content_kind
          ] ?? post.content_kind}
        </p>
      )}
      <div className="public-post-body">
        <PostText body={post.body} publicView={!post.member_only} />
      </div>
      <PostMedia paths={post.media || []} eager={eager} />
      {post.quote && (
        <div className="mt-3 rounded-lg border border-border p-3">
          <Link
            to="/post/$postId"
            params={{ postId: post.quote.id }}
            className="text-xs font-semibold"
          >
            {post.quote.author.name || post.quote.author.handle}
          </Link>
          <div className="mt-2 text-sm">
            <PostText body={post.quote.body} publicView />
          </div>
        </div>
      )}
      <div className="public-post-actions">
        <ReflowButton post={{ ...post, canReflow: true }} />
        <LikeButton post={post} />
        <Link
          to={post.member_only ? '/app/messages/post/$postId' : '/post/$postId'}
          params={{ postId: post.id }}
        >
          <MessageCircle size={17} />
          {post.replies} {post.replies === 1 ? 'reply' : 'replies'}
        </Link>
        <SaveButton kind="posts" id={post.id} />
        <ShareButton path={`${post.member_only ? '/app/messages/post' : '/post'}/${post.id}`} />
        {detail && (
          <AccountAction destination={`/app/messages/post/${post.id}`}>
            Reply or act on this post
          </AccountAction>
        )}
      </div>
    </article>
  )
}
export function PublicListingCard({
  listing,
  eager = false,
}: {
  listing: PublicListing
  eager?: boolean
}) {
  const path = listing.cover
  return (
    <article className="public-listing">
      <Link
        to="/marketplace/$listingId"
        params={{ listingId: listing.id }}
        aria-label={listing.title}
      >
        {path ? (
          <ListingImage
            className="public-listing-image"
            path={path}
            alt={listing.title}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
          />
        ) : (
          <div className="public-listing-image flex items-center justify-center" aria-hidden="true">
            <ShoppingBag size={32} className="opacity-30" />
          </div>
        )}
      </Link>
      <div className="public-listing-info">
        <p className="mb-1 text-xs text-ink/60 capitalize">{listing.kind}</p>
        <h2>
          <Link to="/marketplace/$listingId" params={{ listingId: listing.id }}>
            {listing.title}
          </Link>
        </h2>
        <p className="mt-2 text-sm font-semibold">{publicPrice(listing)}</p>
        {listing.location && <p className="mt-1 text-xs text-ink/60">{listing.location}</p>}
        <SaveButton kind="listings" id={listing.id} />
      </div>
    </article>
  )
}
export function EmptyPublic({
  title = 'Nothing here yet',
  children,
}: {
  title?: string
  children?: React.ReactNode
}) {
  return (
    <div className="public-empty">
      <h2>{title}</h2>
      {children && <div className="mt-2 text-ink/65">{children}</div>}
    </div>
  )
}
export { InfiniteLoadMore as MoreButton } from '../infinite-load-more'

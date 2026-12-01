import { useNearViewport } from './deferred-section'
import { Link } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { sanitizeHtml } from '@/lib/post-content'
import { getSignedPostImageUrls } from '@/lib/message-media'
export function PostText({ body, mentionMap, publicView = false }: { body: string; mentionMap?: Record<string, string>; publicView?: boolean }) {
  if (/<[a-z][\s\S]*>/i.test(body))
    return (
      <div className="rich-content break-words" dangerouslySetInnerHTML={{ __html: sanitizeHtml(body) }} />
    )
  return (
    <p className="whitespace-pre-wrap break-words">
      {body.split(/(@[a-z0-9_.-]+|#[a-z0-9_-]+)/gi).map((text, i) =>
        text.startsWith('@') && mentionMap?.[text.slice(1).toLowerCase()] ? (
          <Link
            key={i}
            to={publicView ? "/people/$profileId" : "/app/messages/profile/$profileId"}
            params={{ profileId: mentionMap[text.slice(1).toLowerCase()] }}
            className="font-semibold underline"
          >
            {text}
          </Link>
        ) : text.startsWith('#') ? (
          <Link
            key={i}
            to={publicView ? "/topics/$slug" : "/app/messages/topics/$slug"}
            params={{ slug: text.slice(1).toLowerCase() }}
            className="font-semibold underline"
          >
            {text}
          </Link>
        ) : (
          <span key={i}>{text}</span>
        ),
      )}
    </p>
  )
}
export function PostMedia({ paths, eager = false }: { paths: string[]; eager?: boolean }) {
  const viewport = useNearViewport()
  const query = useQuery({
    queryKey: ['post-media', paths],
    staleTime: 240_000,
    gcTime: 300_000,
    queryFn: () => getSignedPostImageUrls(paths),
    enabled: paths.length > 0 && (eager || viewport.visible),
  })
  if (!paths.length) return null
  return (
    <div ref={viewport.ref} className="mt-3 grid gap-3" style={query.data ? undefined : { minHeight: 180 }}>
      {paths.map((path, i) => {
        const src = query.data?.[path]
        if (!src) return null
        let url: URL
        try {
          url = new URL(src)
        } catch {
          return null
        }
        if (!['http:', 'https:'].includes(url.protocol)) return null
        if (path.startsWith('aud:') || path.startsWith('audio:'))
          return (
            <audio
              key={path}
              src={src}
              controls
              preload="none"
              aria-label={`Audio attachment ${i + 1}`}
              className="w-full"
            />
          )
        if (path.startsWith('vid:') || path.startsWith('video:')) {
          const id =
            url.hostname === 'youtu.be'
              ? url.pathname.slice(1)
              : ['youtube.com', 'www.youtube.com'].includes(url.hostname)
                ? url.searchParams.get('v')
                : null
          if (id && /^[a-zA-Z0-9_-]{11}$/.test(id))
            return (
              <iframe
                key={path}
                title={`Video attachment ${i + 1}`}
                src={`https://www.youtube-nocookie.com/embed/${id}`}
                className="aspect-video w-full"
                allowFullScreen
                loading={eager ? "eager" : "lazy"}
              />
            )
          return <video key={path} src={src} controls preload={eager ? "metadata" : "none"} className="max-h-96 w-full" />
        }
        return (
          <a key={path} href={src} target="_blank" rel="noreferrer">
            <img
              src={src}
              alt={`Post attachment ${i + 1}`}
              decoding="async"
              loading={eager ? "eager" : "lazy"}
              className="max-h-96 w-full rounded-lg object-contain"
            />
          </a>
        )
      })}
      {query.isError && (
        <p role="alert" className="text-sm text-danger">
          Attachments could not be loaded.{' '}
          <button type="button" className="underline" disabled={query.isFetching} onClick={() => void query.refetch()}>
            {query.isFetching ? 'Loading…' : 'Try again'}
          </button>
        </p>
      )}
    </div>
  )
}

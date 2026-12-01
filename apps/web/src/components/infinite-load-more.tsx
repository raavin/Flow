import { useCallback, useEffect, useRef, useState } from 'react'
import type { FetchNextPageOptions } from '@tanstack/react-query'

type PageQuery = {
  hasNextPage: boolean
  isFetching: boolean
  isError: boolean
  fetchNextPage: (options?: FetchNextPageOptions) => Promise<unknown>
}
type Props = {
  query: PageQuery
  resetKey?: string
  automatic?: boolean
  label?: string
}

/** A new filter gets a fresh observer and cannot inherit an old request's error or lock. */
export function InfiniteLoadMore({ resetKey, ...props }: Props) {
  return <LoadMoreControl key={resetKey} {...props} />
}

function LoadMoreControl({ query, automatic = true, label = 'Load more' }: Omit<Props, 'resetKey'>) {
  const [element, setElement] = useState<HTMLDivElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const state = useRef({ near: false, armed: true, busy: false, failed: false, mounted: true })
  const latest = useRef({ query, automatic })
  latest.current = { query, automatic }

  const load = useCallback(async (manual = false) => {
    const current = latest.current
    const s = state.current
    if (!s.mounted || s.busy || current.query.isFetching || !current.query.hasNextPage) return
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData
    if (!manual && (!current.automatic || !s.near || !s.armed || s.failed || current.query.isError ||
      document.visibilityState === 'hidden' || navigator.onLine === false || saveData)) return
    s.busy = true
    s.armed = false
    s.failed = false
    setBusy(true)
    setFailed(false)
    try {
      // Do not cancel/refetch an already running page when observer and click coincide.
      await current.query.fetchNextPage({ cancelRefetch: false, throwOnError: true })
    } catch {
      s.failed = true
      if (s.mounted) setFailed(true)
    } finally {
      s.busy = false
      if (s.mounted) setBusy(false)
    }
  }, [])

  useEffect(() => {
    const current = state.current
    current.mounted = true
    return () => { current.mounted = false }
  }, [])

  useEffect(() => {
    if (!element || !automatic || !query.hasNextPage || typeof IntersectionObserver === 'undefined') return
    const current = state.current
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return
      current.near = entry.isIntersecting
      // One page per approach. A short/empty page must not drain every remaining page.
      if (!entry.isIntersecting) current.armed = true
      else void load()
    }, { rootMargin: '0px 0px 480px 0px' })
    observer.observe(element)
    return () => { observer.disconnect(); current.near = false }
  }, [element, automatic, query.hasNextPage, load])

  useEffect(() => { void load() }, [query.isFetching, query.hasNextPage, query.isError, busy, load])
  useEffect(() => {
    const resume = () => { void load() }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    return () => {
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
    }
  }, [load])

  if (!query.hasNextPage) return null
  return (
    <div ref={setElement} className="flex min-h-16 flex-wrap items-center gap-3 py-3">
      <button
        type="button"
        className="ui-button ui-button--secondary"
        disabled={query.isFetching || busy}
        onClick={() => void load(true)}
      >
        {query.isFetching || busy ? 'Loading…' : failed || query.isError ? 'Try loading more' : label}
      </button>
      {(failed || query.isError) && <p role="alert" className="text-sm text-danger">Could not load more. Your current results are still here.</p>}
      <span role="status" className="sr-only">{query.isFetching || busy ? 'Loading more results' : ''}</span>
    </div>
  )
}

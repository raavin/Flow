import '../test-setup'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { InfiniteLoadMore } from './infinite-load-more'

class Observer {
  static instances: Observer[] = []
  target?: Element
  disconnected = false
  constructor(private callback: IntersectionObserverCallback) { Observer.instances.push(this) }
  observe(target: Element) { this.target = target }
  disconnect() { this.disconnected = true }
  emit(near: boolean) {
    this.callback([{ isIntersecting: near, target: this.target } as IntersectionObserverEntry], this as unknown as IntersectionObserver)
  }
}
const observer = () => [...Observer.instances].reverse().find((item) => !item.disconnected)!
const query = (fetchNextPage = vi.fn().mockResolvedValue({})) => ({
  hasNextPage: true, isFetching: false, isError: false, fetchNextPage,
})
beforeEach(() => {
  Observer.instances = []
  vi.stubGlobal('IntersectionObserver', Observer)
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('loads one page per approach without draining short pages or duplicating scroll requests', async () => {
  const data = query()
  render(<InfiniteLoadMore query={data} />)
  expect(data.fetchNextPage).not.toHaveBeenCalled()
  await act(async () => { observer().emit(true); observer().emit(true) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
  await act(async () => { observer().emit(true) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
  await act(async () => { observer().emit(false); observer().emit(true) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(2)
})

it('waits for a background refresh before loading the next page', async () => {
  const data = query()
  const { rerender } = render(<InfiniteLoadMore query={{ ...data, isFetching: true }} />)
  await act(async () => { observer().emit(true) })
  expect(data.fetchNextPage).not.toHaveBeenCalled()
  rerender(<InfiniteLoadMore query={data} />)
  await act(async () => {})
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
})

it('keeps a single request when the button and observer run together', async () => {
  let finish!: () => void
  const data = query(vi.fn(() => new Promise<void>((resolve) => { finish = resolve })))
  render(<InfiniteLoadMore query={data} />)
  fireEvent.click(screen.getByRole('button'))
  await act(async () => { observer().emit(true) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
  expect(screen.getByRole('button')).toBeDisabled()
  await act(async () => { finish() })
  expect(screen.getByRole('button')).toBeEnabled()
})

it('pauses after a failure and offers an explicit retry', async () => {
  const data = query(vi.fn().mockRejectedValueOnce(new Error('Offline')).mockResolvedValue({}))
  render(<InfiniteLoadMore query={data} />)
  await act(async () => { observer().emit(true) })
  expect(screen.getByRole('alert')).toHaveTextContent('Your current results are still here')
  await act(async () => { observer().emit(false); observer().emit(true) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
  await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Try loading more' })) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(2)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('does not let an old filter request lock or fail the new filter', async () => {
  let reject!: (reason: Error) => void
  const old = query(vi.fn(() => new Promise<void>((_, fail) => { reject = fail })))
  const next = query()
  const { rerender } = render(<InfiniteLoadMore query={old} resetKey="old" />)
  await act(async () => { observer().emit(true) })
  rerender(<InfiniteLoadMore query={next} resetKey="new" />)
  await act(async () => { observer().emit(true); reject(new Error('Old request failed')) })
  expect(next.fetchNextPage).toHaveBeenCalledTimes(1)
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('does not load in a hidden tab, then resumes when visible', async () => {
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  const data = query()
  render(<InfiniteLoadMore query={data} />)
  await act(async () => { observer().emit(true) })
  expect(data.fetchNextPage).not.toHaveBeenCalled()
  visibility.mockReturnValue('visible')
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
})

it('waits for a connection before loading automatically', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
  const data = query()
  render(<InfiniteLoadMore query={data} />)
  await act(async () => { observer().emit(true) })
  expect(data.fetchNextPage).not.toHaveBeenCalled()
  online.mockReturnValue(true)
  await act(async () => { window.dispatchEvent(new Event('online')) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
})

it('respects data saving while keeping manual loading available', async () => {
  Object.defineProperty(navigator, 'connection', { configurable: true, value: { saveData: true } })
  try {
    const data = query()
    render(<InfiniteLoadMore query={data} />)
    await act(async () => { observer().emit(true) })
    expect(data.fetchNextPage).not.toHaveBeenCalled()
    await act(async () => { fireEvent.click(screen.getByRole('button')) })
    expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
  } finally { Reflect.deleteProperty(navigator, 'connection') }
})

it.each([false, true])('keeps a usable button when automatic loading is unavailable (%s)', async (unsupported) => {
  if (unsupported) vi.stubGlobal('IntersectionObserver', undefined)
  const data = query()
  render(<InfiniteLoadMore query={data} automatic={unsupported} />)
  expect(Observer.instances).toHaveLength(0)
  await act(async () => { fireEvent.click(screen.getByRole('button')) })
  expect(data.fetchNextPage).toHaveBeenCalledTimes(1)
})

it('disconnects and removes the control after the last page', () => {
  const data = query()
  const { rerender } = render(<InfiniteLoadMore query={data} />)
  const old = observer()
  rerender(<InfiniteLoadMore query={{ ...data, hasNextPage: false }} />)
  expect(old.disconnected).toBe(true)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

it('preserves existing query pages after a next-page error and appends a successful retry', async () => {
  let fail = true
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Feed() {
    const pages = useInfiniteQuery({
      queryKey: ['scroll-recovery'], initialPageParam: 1,
      queryFn: async ({ pageParam }) => {
        if (pageParam === 2 && fail) throw new Error('Temporary failure')
        return { label: `Page ${pageParam}`, next: pageParam < 2 ? 2 : undefined }
      },
      getNextPageParam: (page) => page.next,
    })
    return <>{pages.data?.pages.map((page) => <p key={page.label}>{page.label}</p>)}<InfiniteLoadMore query={pages} /></>
  }
  render(<QueryClientProvider client={client}><Feed /></QueryClientProvider>)
  await screen.findByText('Page 1')
  await act(async () => { observer().emit(true) })
  await screen.findByRole('button', { name: 'Try loading more' })
  expect(screen.getByText('Page 1')).toBeInTheDocument()
  fail = false
  fireEvent.click(screen.getByRole('button', { name: 'Try loading more' }))
  await screen.findByText('Page 2')
  expect(screen.getByText('Page 1')).toBeInTheDocument()
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  client.clear()
})

import '../test-setup'
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { DeferredSection, useNearViewport } from './deferred-section'
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('does not mount secondary content until it approaches the viewport, and mounts it only once', () => {
  let notify!: IntersectionObserverCallback
  const disconnect = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(callback: IntersectionObserverCallback) {
        notify = callback
      }
      observe = vi.fn()
      disconnect = disconnect
    },
  )
  const load = vi.fn()
  function Content() {
    useEffect(load, [])
    return <p>Reviews loaded</p>
  }
  render(
    <DeferredSection label="Reviews">
      <Content />
    </DeferredSection>,
  )
  expect(load).not.toHaveBeenCalled()
  act(() =>
    notify([{ isIntersecting: false }] as IntersectionObserverEntry[], {} as IntersectionObserver),
  )
  expect(load).not.toHaveBeenCalled()
  act(() =>
    notify([{ isIntersecting: true }] as IntersectionObserverEntry[], {} as IntersectionObserver),
  )
  expect(screen.getByText('Reviews loaded')).toBeInTheDocument()
  expect(load).toHaveBeenCalledTimes(1)
  expect(disconnect).toHaveBeenCalled()
})
it('observes an attachment that is added after an initially empty post', () => {
  const observe = vi.fn()
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      observe = observe
      disconnect = vi.fn()
    },
  )
  function Attachment({ present }: { present: boolean }) {
    const near = useNearViewport()
    return present ? <div ref={near.ref}>Photo</div> : null
  }
  const { rerender } = render(<Attachment present={false} />)
  expect(observe).not.toHaveBeenCalled()
  rerender(<Attachment present />)
  expect(observe).toHaveBeenCalledWith(screen.getByText('Photo'))
})
it('shows content in browsers without IntersectionObserver', () => {
  vi.stubGlobal('IntersectionObserver', undefined)
  render(
    <DeferredSection label="Reviews">
      <p>Review content</p>
    </DeferredSection>,
  )
  expect(screen.getByText('Review content')).toBeInTheDocument()
})

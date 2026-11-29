import { useEffect, useState, type ReactNode } from 'react'

/** Mount once when near the viewport. Hidden responsive panels remain unfetched. */
export function useNearViewport<T extends HTMLElement = HTMLDivElement>(margin = '300px') {
  const [element, ref] = useState<T | null>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    if (!element || visible) return
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { rootMargin: margin },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [element, margin, visible])
  return { ref, visible }
}

export function DeferredSection({
  children,
  label,
  minHeight = 160,
}: {
  children: ReactNode
  label: string
  minHeight?: number
}) {
  const { ref, visible } = useNearViewport()
  return (
    <div ref={ref} style={visible ? undefined : { minHeight }}>
      {visible ? children : <p className="p-4 text-sm text-ink/60">{label}</p>}
    </div>
  )
}

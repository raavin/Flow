import { useState } from 'react'
import { ChevronLeft, ChevronRight, Expand, ImageIcon } from 'lucide-react'
import { ListingImage } from './listing-image'
import { AppDialog } from './app-dialog'
import type { ListingPhoto } from '@/lib/listing-detail'

export function ListingGallery({ images, title }: { images: ListingPhoto[]; title: string }) {
  const [selected, setSelected] = useState<string>()
  const [expanded, setExpanded] = useState(false)
  const index = Math.max(
    0,
    images.findIndex((image) => image.storagePath === selected),
  )
  const active = images[index]
  const move = (offset: number) =>
    setSelected(images[(index + offset + images.length) % images.length].storagePath)
  if (!active)
    return (
      <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 border border-border bg-cloud text-ink/50">
        <ImageIcon className="h-10 w-10" aria-hidden="true" />
        <p className="text-sm">No photos added</p>
      </div>
    )
  return (
    <section
      aria-label="Listing photos"
      className="min-w-0 space-y-3"
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
          event.preventDefault()
          move(event.key === 'ArrowLeft' ? -1 : 1)
        }
      }}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden border border-border bg-cloud">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="h-full w-full"
          aria-label="Enlarge photo"
        >
          <ListingImage
            path={active.storagePath}
            alt={active.altText || title}
            loading="eager"
            fetchPriority="high"
            className="h-full w-full object-contain"
          />
          <span className="absolute bottom-3 right-3 bg-surface p-2 text-ink">
            <Expand size={18} aria-hidden="true" />
          </span>
        </button>
        {images.length > 1 && (
          <>
            <button
              type="button"
              aria-label="Previous photo"
              onClick={() => move(-1)}
              className="ui-soft-icon-button absolute left-2 top-1/2 -translate-y-1/2 p-3"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              aria-label="Next photo"
              onClick={() => move(1)}
              className="ui-soft-icon-button absolute right-2 top-1/2 -translate-y-1/2 p-3"
            >
              <ChevronRight size={20} />
            </button>
            <span
              className="absolute bottom-3 left-3 bg-surface px-2 py-1 text-xs tabular-nums"
              aria-live="polite"
            >
              {index + 1} of {images.length}
            </span>
          </>
        )}
      </div>
      {images.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1" aria-label="Choose a photo">
          {images.map((photo, i) => (
            <button
              key={photo.storagePath}
              type="button"
              aria-label={`Photo ${i + 1}`}
              aria-pressed={i === index}
              onClick={() => setSelected(photo.storagePath)}
              className={`h-16 w-16 shrink-0 overflow-hidden border-2 ${i === index ? 'border-ink' : 'border-transparent'}`}
            >
              <ListingImage
                path={photo.storagePath}
                alt=""
                className="h-full w-full object-cover"
              />
            </button>
          ))}
        </div>
      )}
      {expanded && (
        <AppDialog title={title} onClose={() => setExpanded(false)} wide>
          <ListingImage
            path={active.storagePath}
            alt={active.altText || title}
            loading="eager"
            className="max-h-[75vh] w-full object-contain"
          />
        </AppDialog>
      )}
    </section>
  )
}

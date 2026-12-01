import { ListingImage } from '@/components/listing-image'
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { AppButton } from '@superapp/ui'
import { deleteListingImage, fetchListingImages } from '@/lib/marketplace'
import { featureError } from '@/lib/supplier-requests'

export type PendingListingPhoto = { id: string; file: File; preview: string; uploadedPath?: string }
export function ListingPhotoField({
  listingId,
  photos,
  onChange,
  busy,
}: {
  listingId?: string
  photos: PendingListingPhoto[]
  onChange: (photos: PendingListingPhoto[]) => void
  busy: boolean
}) {
  const images = useQuery({
    queryKey: ['listing-images', listingId],
    queryFn: () => fetchListingImages(listingId!),
    enabled: !!listingId,
  })
  const [error, setError] = useState('')
  const previews = useRef(new Set<string>())
  useEffect(() => {
    const urls = previews.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])
  const remove = useMutation({
    mutationFn: deleteListingImage,
    onSuccess: () => {
      void images.refetch()
    },
  })
  const existing = (images.data ?? []).filter(
    (im) => !photos.some((p) => p.uploadedPath === im.storagePath),
  )
  const disabled = busy || remove.isPending
  function choose(files: File[]) {
    setError('')
    if (existing.length + photos.length + files.length > 10) {
      setError('Use up to 10 photos per listing.')
      return
    }
    if (
      files.some(
        (f) =>
          !['image/jpeg', 'image/png', 'image/webp'].includes(f.type) || f.size > 10 * 1024 * 1024,
      )
    ) {
      setError('Choose JPG, PNG or WebP photos up to 10 MB each.')
      return
    }
    const added = files.map((file) => {
      const preview = URL.createObjectURL(file)
      previews.current.add(preview)
      return { id: crypto.randomUUID(), file, preview }
    })
    onChange([...photos, ...added])
  }
  return (
    <section aria-label="Listing photos" className="space-y-3 border-y border-border py-4">
      <div>
        <h2 className="font-semibold">Photos</h2>
        <p className="text-xs text-ink/65">
          Up to 10 photos. The first is the cover. Photos become public when you publish the
          listing. Keep receipts in Money.
        </p>
      </div>
      <div className="flex flex-wrap gap-3">
        {existing.map((im) => (
          <div key={im.id} className="w-24 space-y-1">
            <ListingImage
              path={im.storagePath}
              alt={im.altText}
              width={96}
              height={96}
              className="h-24 w-24 border border-border object-cover"
            />
            <AppButton
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={() => remove.mutate(im)}
              aria-label={`Remove ${im.altText || 'photo'}`}
            >
              Remove
            </AppButton>
          </div>
        ))}
        {photos.map((photo, index) => (
          <div key={photo.id} className="w-24 space-y-1">
            <img
              src={photo.preview}
              alt={photo.file.name}
              width={96}
              height={96}
              className="h-24 w-24 border border-border object-cover"
            />
            <p className="truncate text-xs" title={photo.file.name}>
              {index === 0 && !existing.length ? 'Cover · ' : ''}
              {photo.uploadedPath ? 'Uploaded' : photo.file.name}
            </p>
            {photo.uploadedPath && (
              <AppButton
                type="button"
                variant="ghost"
                disabled={
                  disabled || !images.data?.some((im) => im.storagePath === photo.uploadedPath)
                }
                aria-label={`Remove ${photo.file.name}`}
                onClick={() => {
                  const saved = images.data?.find((im) => im.storagePath === photo.uploadedPath)
                  if (saved)
                    remove.mutate(saved, {
                      onSuccess: () => onChange(photos.filter((p) => p.id !== photo.id)),
                    })
                }}
              >
                Remove
              </AppButton>
            )}
            {!photo.uploadedPath && (
              <div className="flex gap-1">
                {index > 0 && !existing.length && !photos.some((p) => p.uploadedPath) && (
                  <AppButton
                    type="button"
                    variant="ghost"
                    disabled={disabled}
                    aria-label={`Use ${photo.file.name} as cover`}
                    onClick={() => onChange([photo, ...photos.filter((p) => p.id !== photo.id)])}
                  >
                    First
                  </AppButton>
                )}
                <AppButton
                  type="button"
                  variant="ghost"
                  disabled={disabled}
                  aria-label={`Remove ${photo.file.name}`}
                  onClick={() => {
                    URL.revokeObjectURL(photo.preview)
                    previews.current.delete(photo.preview)
                    onChange(photos.filter((p) => p.id !== photo.id))
                  }}
                >
                  Remove
                </AppButton>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        <label className="ui-upload-chip cursor-pointer">
          <input
            aria-label="Add listing photos"
            className="sr-only"
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp"
            disabled={disabled || (!!listingId && !images.isSuccess)}
            onChange={(e) => {
              choose(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          Add photos
        </label>
        <label className="ui-upload-chip cursor-pointer">
          <input
            aria-label="Take listing photo"
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            capture="environment"
            disabled={disabled || (!!listingId && !images.isSuccess)}
            onChange={(e) => {
              choose(Array.from(e.target.files ?? []))
              e.target.value = ''
            }}
          />
          Take photo
        </label>
      </div>
      <p className="text-xs text-ink/65">JPG, PNG or WebP · up to 10 MB each</p>
      {listingId && images.isPending && <p role="status">Loading photos…</p>}
      {images.isError && (
        <p role="alert" className="text-danger">
          Photos could not load.{' '}
          <button type="button" className="underline" onClick={() => void images.refetch()}>
            Try again
          </button>
        </p>
      )}
      {(error || remove.error) && (
        <p role="alert" className="text-sm text-danger">
          {error || featureError(remove.error)}
        </p>
      )}
    </section>
  )
}

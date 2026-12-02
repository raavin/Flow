export type PhotoCrop = { zoom: number; x: number; y: number }
export const centredCrop: PhotoCrop = { zoom: 1, x: .5, y: .5 }
export type DecodedPhoto = { source: CanvasImageSource; width: number; height: number; url: string; dispose: () => void }
const clamp = (value: number, min: number, max: number) => Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : min

export function photoCrop(width: number, height: number, crop: PhotoCrop) {
  const side = Math.min(width, height) / clamp(crop.zoom, 1, 3)
  return { side, x: (width - side) * clamp(crop.x, 0, 1), y: (height - side) * clamp(crop.y, 0, 1) }
}

export async function decodeProfilePhoto(file: File): Promise<DecodedPhoto> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Choose a JPG, PNG or WebP photo.')
  if (!file.size || file.size > 10 * 1024 * 1024) throw new Error('Choose a photo smaller than 10 MB.')
  const url = URL.createObjectURL(file)
  let bitmap: ImageBitmap | undefined
  try {
    let source: CanvasImageSource
    let width: number, height: number
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      source = bitmap; width = bitmap.width; height = bitmap.height
    } else {
      const image = new Image()
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve()
        image.onerror = () => reject(new Error('This photo could not be opened. Try a different file.'))
        image.src = url
      })
      source = image; width = image.naturalWidth; height = image.naturalHeight
    }
    if (!width || !height || width * height > 40_000_000) throw new Error('Choose a photo up to 40 megapixels.')
    return { source, width, height, url, dispose: () => { bitmap?.close(); URL.revokeObjectURL(url) } }
  } catch (error) {
    bitmap?.close(); URL.revokeObjectURL(url)
    throw error instanceof Error ? error : new Error('This photo could not be opened.')
  }
}

/** Canvas re-encoding strips original metadata and uploads only the square crop. */
export async function prepareProfilePhoto(photo: DecodedPhoto, crop: PhotoCrop): Promise<File> {
  const area = photoCrop(photo.width, photo.height, crop)
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 512
  try {
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Photo editing is not supported by this browser.')
    context.imageSmoothingQuality = 'high'
    context.drawImage(photo.source, area.x, area.y, area.side, area.side, 0, 0, 512, 512)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', .86))
    if (!blob || !['image/webp', 'image/png'].includes(blob.type) || blob.size > 524288) throw new Error('This photo could not be resized. Try a simpler image.')
    return new File([blob], blob.type === 'image/webp' ? 'profile.webp' : 'profile.png', { type: blob.type })
  } finally { canvas.width = 0; canvas.height = 0 }
}

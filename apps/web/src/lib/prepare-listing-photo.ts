const prepared = new WeakMap<File, Promise<File>>()
const MAX_EDGE = 1920

/** Resize listing photos on the device. Receipt originals use a separate upload path. */
export function prepareListingPhoto(file: File): Promise<File> {
  const cached = prepared.get(file)
  if (cached) return cached
  const result = resize(file)
  prepared.set(file, result)
  return result
}

async function resize(file: File): Promise<File> {
  if (file.size < 256 * 1024 || typeof createImageBitmap !== 'function') return file
  let bitmap: ImageBitmap | undefined
  let canvas: HTMLCanvasElement | undefined
  try {
    bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) return file
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    // Preserve the MIME type and extension so an interrupted upload can retry the same path.
    // PNG retains transparency. Browsers unable to encode the type fall back to the original.
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas!.toBlob(resolve, file.type, 0.84),
    )
    if (!blob || blob.type !== file.type || blob.size >= file.size) return file
    return new File([blob], file.name, { type: file.type, lastModified: file.lastModified })
  } catch {
    // Unsupported browser/decoder: a valid original can still be uploaded.
    return file
  } finally {
    bitmap?.close()
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
  }
}

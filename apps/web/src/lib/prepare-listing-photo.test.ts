import { afterEach, expect, it, vi } from 'vitest'
import { prepareListingPhoto } from './prepare-listing-photo'
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})
function setup(type = 'image/jpeg', size = 20_000) {
  const close = vi.fn(),
    draw = vi.fn()
  const decode = vi.fn().mockResolvedValue({ width: 4000, height: 3000, close })
  vi.stubGlobal('createImageBitmap', decode)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: draw,
  } as unknown as CanvasRenderingContext2D)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
  ) {
    expect([this.width, this.height]).toEqual([1920, 1440])
    callback(new Blob([new Uint8Array(size)], { type }))
  })
  return { close, decode, encode }
}
it('resizes large photos, preserves the upload path/type, and reuses preparation on retry', async () => {
  const { close, decode, encode } = setup()
  const file = new File([new Uint8Array(900_000)], 'camera.jpg', {
    type: 'image/jpeg',
    lastModified: 123,
  })
  const first = prepareListingPhoto(file),
    retry = prepareListingPhoto(file)
  expect(first).toBe(retry)
  const result = await first
  expect(result).toMatchObject({
    name: 'camera.jpg',
    type: 'image/jpeg',
    size: 20_000,
    lastModified: 123,
  })
  expect(decode).toHaveBeenCalledTimes(1)
  expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/jpeg', 0.84)
  expect(close).toHaveBeenCalledOnce()
})
it('keeps the original when encoding makes it larger or changes the type', async () => {
  setup('image/png')
  const file = new File([new Uint8Array(300_000)], 'photo.jpg', { type: 'image/jpeg' })
  expect(await prepareListingPhoto(file)).toBe(file)
})
it('preserves transparent PNG encoding', async () => {
  const { encode } = setup('image/png')
  const file = new File([new Uint8Array(300_000)], 'logo.png', { type: 'image/png' })
  expect((await prepareListingPhoto(file)).type).toBe('image/png')
  expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/png', 0.84)
})
it('allows the original on unsupported or failed decoders and skips small files', async () => {
  const decode = vi.fn().mockRejectedValue(new Error('Unsupported decoder'))
  vi.stubGlobal('createImageBitmap', decode)
  const small = new File(['photo'], 'photo.jpg', { type: 'image/jpeg' })
  expect(await prepareListingPhoto(small)).toBe(small)
  expect(decode).not.toHaveBeenCalled()
  const large = new File([new Uint8Array(300_000)], 'photo.jpg', { type: 'image/jpeg' })
  expect(await prepareListingPhoto(large)).toBe(large)
})

import { afterEach, expect, it, vi } from 'vitest'
import { avatarColour, avatarColours, avatarInitials } from './avatar-colours'
import { centredCrop, decodeProfilePhoto, photoCrop, prepareProfilePhoto } from './prepare-profile-photo'
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
it('generates repeatable palette colours, supports choices and readable initials', () => {
  expect(avatarColour('alice')).toBe(avatarColour('alice'))
  expect(Object.values(avatarColours).map((c) => c.background)).toContain(avatarColour('alice'))
  expect(avatarColour('alice', 'sage')).toBe(avatarColours.sage.background)
  expect(avatarInitials('  Jason Keenan ')).toBe('JK')
  expect(avatarInitials('Jason')).toBe('J')
  expect(avatarInitials('')).toBe('?')
  expect(avatarInitials('😀 User')).toBe('😀U')
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
  }
  for (const c of Object.values(avatarColours)) expect((luminance(c.background) + .05) / (luminance('#17202B') + .05)).toBeGreaterThanOrEqual(4.5)
})
it('keeps square crops within portrait and landscape bounds at every allowed zoom', () => {
  expect(photoCrop(1200, 800, centredCrop)).toEqual({ side: 800, x: 200, y: 0 })
  expect(photoCrop(800, 1200, centredCrop)).toEqual({ side: 800, x: 0, y: 200 })
  for (const zoom of [0, 1, 2, 3, 100]) for (const x of [-1, 0, .5, 1, 2]) {
    const area = photoCrop(1200, 800, { zoom, x, y: x })
    expect(area.x).toBeGreaterThanOrEqual(0); expect(area.y).toBeGreaterThanOrEqual(0)
    expect(area.x + area.side).toBeLessThanOrEqual(1200); expect(area.y + area.side).toBeLessThanOrEqual(800)
  }
})
it('rejects unsafe inputs before decoding', async () => {
  await expect(decodeProfilePhoto(new File(['svg'], 'icon.svg', { type: 'image/svg+xml' }))).rejects.toThrow('JPG, PNG or WebP')
  await expect(decodeProfilePhoto(new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'big.jpg', { type: 'image/jpeg' }))).rejects.toThrow('10 MB')
})
it('decodes phone orientation and releases both the bitmap and preview URL', async () => {
  const close = vi.fn(), revoke = vi.fn(), decode = vi.fn().mockResolvedValue({ width: 800, height: 1200, close })
  vi.stubGlobal('createImageBitmap', decode)
  vi.stubGlobal('URL', { createObjectURL: () => 'blob:photo', revokeObjectURL: revoke })
  const file = new File(['jpeg'], 'phone.jpg', { type: 'image/jpeg' })
  const photo = await decodeProfilePhoto(file)
  expect(decode).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' })
  photo.dispose()
  expect(close).toHaveBeenCalledOnce(); expect(revoke).toHaveBeenCalledWith('blob:photo')
})
it('uploads only a re-encoded 512px crop and clears the canvas afterwards', async () => {
  const draw = vi.fn(), context = { drawImage: draw, imageSmoothingQuality: '' }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
  const encode = vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((callback) => callback(new Blob(['encoded'], { type: 'image/webp' })))
  const source = new Image()
  const result = await prepareProfilePhoto({ source, width: 1200, height: 800, url: 'blob:photo', dispose: vi.fn() }, centredCrop)
  expect(draw).toHaveBeenCalledWith(source, 200, 0, 800, 800, 0, 0, 512, 512)
  expect(encode).toHaveBeenCalledWith(expect.any(Function), 'image/webp', .86)
  expect(result.type).toBe('image/webp')
  expect((encode.mock.instances[0] as HTMLCanvasElement).width).toBe(0)
})

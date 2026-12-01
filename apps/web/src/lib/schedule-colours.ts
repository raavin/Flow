// Identity colours, never priority or payment status. Keep the same project colour in every view.
const palette = ['#9ABAE8', '#B6A4D9', '#81B9BC', '#B1BBD0', '#A4B6D6', '#A5C7CF']

function normaliseHex(value?: string | null) {
  if (!value || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value)) return null
  return value.length === 4 ? '#' + [...value.slice(1)].map((digit) => digit + digit).join('') : value
}

export function readableEventText(background: string) {
  const hex = normaliseHex(background)
  if (!hex) return '#000000'
  const channels = [1, 3, 5].map((offset) => {
    const value = parseInt(hex.slice(offset, offset + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05) ? '#000000' : '#ffffff'
}

export function scheduleColour({
  projectId, itemId, colour,
}: { projectId?: string | null; itemId: string; colour?: string | null }) {
  const identity = projectId ? `project:${projectId}` : `item:${itemId}`
  let hash = 2166136261
  for (const character of identity) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0
  const background = normaliseHex(colour) ?? palette[hash % palette.length]
  return { background, foreground: readableEventText(background) }
}

export const avatarColours = {
  blue: { label: 'Blue', background: '#9ABAE8' },
  sage: { label: 'Sage', background: '#A5C7B5' },
  violet: { label: 'Violet', background: '#B6A4D9' },
  rose: { label: 'Rose', background: '#D0A6B3' },
  sand: { label: 'Sand', background: '#CEBA94' },
  slate: { label: 'Slate', background: '#B1BBD0' },
} as const
export type AvatarColour = keyof typeof avatarColours
export function isAvatarColour(value: unknown): value is AvatarColour {
  return typeof value === 'string' && Object.hasOwn(avatarColours, value)
}
export function avatarColour(identity: string, chosen?: AvatarColour | null) {
  const keys = Object.keys(avatarColours) as AvatarColour[]
  let hash = 2166136261
  for (const char of identity) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0
  return avatarColours[chosen && isAvatarColour(chosen) ? chosen : keys[hash % keys.length]].background
}
export function avatarInitials(label: string) {
  const words = label.trim().split(/\s+/).filter(Boolean)
  return words.length ? (Array.from(words[0])[0] + (words.length > 1 ? Array.from(words.at(-1)!)[0] : '')).toUpperCase() : '?'
}

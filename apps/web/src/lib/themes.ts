export const THEMES = ['mono-dark', 'mono', 'clean', 'flow', 'quirky'] as const
export type Theme = (typeof THEMES)[number]
export const DEFAULT_THEME: Theme = 'mono-dark'
export const THEME_LABELS: Record<Theme, string> = {
  mono: 'Mono',
  'mono-dark': 'Mono Dark',
  clean: 'Clean',
  flow: 'Flow',
  quirky: 'Quirky',
}
export function isTheme(value: unknown): value is Theme {
  return typeof value === 'string' && THEMES.some(theme => theme === value)
}

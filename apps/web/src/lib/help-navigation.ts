export const SUPPORT_EMAIL = 'hello@flow.alishus.com'
export const HELP_UPDATED = '4 December 2026'

export function helpSearch(search: Record<string, unknown>): { q?: string; category?: string } {
  return {
    q: typeof search.q === 'string' ? search.q.slice(0, 160) : undefined,
    category: typeof search.category === 'string' ? search.category.slice(0, 50) : undefined,
  }
}

export function supportEmailLink(subject: string) {
  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Flow — ${subject}`)}`
}

export function hasUnsafeUrlCharacters(value: string) {
  return Array.from(value).some(
    (char) => char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
  )
}

/** Only local application destinations are accepted from stored or URL-provided links. */
export function appDestination(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/app/')) return undefined
  try {
    const decoded = decodeURIComponent(value)
    if (hasUnsafeUrlCharacters(decoded) || decoded.startsWith('//')) return undefined
    const url = new URL(value, 'https://flow.invalid')
    if (url.origin !== 'https://flow.invalid' || !url.pathname.startsWith('/app/')) return undefined
    // Dot segments must not escape the application after URL decoding either.
    const normalized = new URL(decoded, 'https://flow.invalid')
    if (!normalized.pathname.startsWith('/app/')) return undefined
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return undefined
  }
}

/** Allowlisted local destinations, including public content, never authentication loops. */
export function signInDestination(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//'))
    return undefined
  try {
    const decoded = decodeURIComponent(value)
    if (hasUnsafeUrlCharacters(decoded) || decoded.startsWith('//')) return undefined
    const parsed = new URL(value, 'https://flow.invalid'),
      normal = new URL(decoded, 'https://flow.invalid')
    const allowed = (p: string) =>
      p === '/' ||
      /^\/(app\/|post\/|people\/|topics\/|sellers\/|events(?:\/|$)|marketplace(?:\/|$)|explore$|search$|saved$|about$|help$|privacy$)/.test(
        p,
      )
    if (
      parsed.origin !== 'https://flow.invalid' ||
      normal.origin !== 'https://flow.invalid' ||
      !allowed(parsed.pathname) ||
      !allowed(normal.pathname)
    )
      return undefined
    return parsed.pathname + parsed.search + parsed.hash
  } catch {
    return undefined
  }
}

/** Compatibility for older shared URLs. Never map workspace/financial routes. */
export function publicDestination(value: string | undefined): string | undefined {
  if (!value) return undefined
  const path = value.split(/[?#]/)[0]
  const post = path.match(/^\/app\/messages\/post\/([0-9a-f-]{36})$/i)
  if (post) return `/post/${post[1]}`
  const person = path.match(/^\/app\/messages\/profile\/([0-9a-f-]{36})$/i)
  if (person) return `/people/${person[1]}`
  const topic = path.match(/^\/app\/messages\/topics\/([^/]+)$/)
  if (topic) return `/topics/${topic[1]}`
  const listing = path.match(/^\/app\/marketplace\/listings\/([0-9a-f-]{36})$/i)
  if (listing) return `/marketplace/${listing[1]}`
  const seller = path.match(/^\/app\/marketplace\/seller\/([0-9a-f-]{36})$/i)
  if (seller) return `/sellers/${seller[1]}`
  if (path === '/app/marketplace') return '/marketplace'
  return undefined
}

import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Only public, canonical pages belong here. Account pages, saved items,
// search/filter variants and authenticated copies of help guides are omitted.
const origin = 'https://flow.alishus.com'
const publicPaths = [
  '/',
  '/about',
  '/explore',
  '/marketplace',
  '/events',
  '/help',
  '/contact',
  '/privacy',
  '/terms',
  '/community-guidelines',
  '/cookies',
  '/accessibility',
]
const articles = JSON.parse(
  readFileSync(new URL('../src/data/support-index.json', import.meta.url), 'utf8'),
)
assert(Array.isArray(articles) && articles.length > 0, 'Help articles must be present')
const helpPaths = articles.map(({ slug }) => {
  assert(typeof slug === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug),
    `Invalid help article slug: ${slug}`)
  return `/help/${slug}`
})
const paths = [...publicPaths, ...helpPaths]
assert.equal(new Set(paths).size, paths.length, 'Sitemap URLs must be unique')
assert(paths.length <= 50_000, 'Split the sitemap before exceeding 50,000 URLs')

const escapeXml = value => value.replace(/[<>&"']/g, char => ({
  '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
})[char])

// Omit lastmod until we have reliable per-page content modification dates.
// A build timestamp is not a content update; Google ignores priority/changefreq.
const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...paths.map(path => `  <url><loc>${escapeXml(new URL(path, origin).href)}</loc></url>`),
  '</urlset>',
  '',
].join('\n')
assert(Buffer.byteLength(xml, 'utf8') <= 50 * 1024 * 1024, 'Sitemap exceeds 50 MB')

const output = new URL('../dist/', import.meta.url)
mkdirSync(output, { recursive: true })
writeFileSync(new URL('sitemap.xml', output), xml, 'utf8')
console.log(`Generated sitemap.xml with ${paths.length} public URLs (${helpPaths.length} help guides).`)

import supportIndex from '@/data/support-index.json'

export type SupportEntry = {
  id: string
  slug: string
  title: string
  summary: string
  body: string
  shortcut?: string
  tags: string[]
  keywords: string[]
  route?: string
  category: string
  sections: HelpSection[]
  related?: string[]
}

export type HelpSection = {
  id: string
  title: string
  paragraphs?: string[]
  steps?: string[]
  bullets?: string[]
  note?: string
  links?: { label: string; href: string }[]
  table?: { headers: string[]; rows: string[][] }
  image?: { src: string; alt: string; caption: string; width: number; height: number }
}

export const supportCategories = [
  { id: 'getting-started', title: 'Getting started', description: 'Find your way around, join Flow and set up your profile.' },
  { id: 'conversations', title: 'Posts & conversations', description: 'Share ideas, message people and turn discussions into plans.' },
  { id: 'projects', title: 'Projects & plans', description: 'Bring people, tasks and useful notes together.' },
  { id: 'calendar', title: 'Calendar & events', description: 'Schedule, repeat, import and publish dates.' },
  { id: 'money', title: 'Money & marketplace', description: 'Plan costs, record spending and arrange buying or selling.' },
  { id: 'privacy-safety', title: 'Privacy & safety', description: 'Choose your audience, control your feed and get help with concerns.' },
  { id: 'troubleshooting', title: 'Troubleshooting', description: 'Resolve sign-in, upload, saving and display problems.' },
] as const

const entries = supportIndex as SupportEntry[]
const searchableEntries = entries.map(entry => {
  const title = [entry.title, entry.summary, ...entry.tags, ...entry.keywords].join(' ').toLowerCase()
  const sections = entry.sections.flatMap(section => [
    section.title, ...(section.paragraphs ?? []), ...(section.steps ?? []),
    ...(section.bullets ?? []), section.note ?? '',
    ...(section.table?.headers ?? []), ...(section.table?.rows.flat() ?? []),
    ...(section.links?.map(link => link.label) ?? []), section.image?.alt ?? '',
  ])
  return { entry, title, content: [title, entry.body, entry.shortcut ?? '', ...sections].join(' ').toLowerCase() }
})

export function getSupportEntries() {
  return entries
}

export function searchSupportEntries(query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return entries
  return searchableEntries.filter(({ content }) => words.every(word => content.includes(word)))
    .map(({ entry, title }) => ({ entry, score: words.filter(word => title.includes(word)).length }))
    .sort((a, b) => b.score - a.score).map(result => result.entry)
}

export function findSupportEntryBySlug(slug: string) {
  return entries.find((entry) => entry.slug === slug) ?? null
}

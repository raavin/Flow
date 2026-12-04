import { useEffect, useMemo } from 'react'
import { Link, useNavigate, useRouterState, useSearch } from '@tanstack/react-router'
import { BookOpen, Search, Mail, ShieldCheck, LifeBuoy } from 'lucide-react'
import { HelpDocument, useHelpTitle } from '@/components/help-document'
import { PolicyLinks } from '@/components/policy-links'
import { findSupportEntryBySlug, getSupportEntries, searchSupportEntries, supportCategories } from '@/lib/support'
import { HELP_UPDATED, supportEmailLink } from '@/lib/help-navigation'
import './support.css'

function useHelpLocation() {
  const path = useRouterState({ select: state => state.location.pathname })
  return { base: path.startsWith('/app/') ? '/app/support' as const : '/help' as const, path }
}

function ContactHelp() {
  return <aside className="help-contact">
    <LifeBuoy size={24} aria-hidden="true" />
    <div><h2>Still need a hand?</h2><p>Send the page, what you tried and what happened. Leave passwords and private details out.</p></div>
    <Link to="/contact" className="ui-button ui-button--ghost">Contact Flow</Link>
  </aside>
}

export function SupportPage() {
  const { base } = useHelpLocation()
  const navigate = useNavigate()
  const { q = '', category = '' } = useSearch({ strict: false }) as { q?: string; category?: string }
  const hash = useRouterState({ select: state => state.location.hash })
  const selectedCategory = supportCategories.some(item => item.id === category) ? category : ''
  const results = useMemo(() => searchSupportEntries(q).filter(entry => !selectedCategory || entry.category === selectedCategory), [q, selectedCategory])
  useHelpTitle('Help centre')

  // Preserve links shared before help articles had their own URLs.
  useEffect(() => {
    const slug = hash === 'feed' ? 'feed-preferences' : hash
    if (slug && findSupportEntryBySlug(slug)) void navigate({ to: `${base}/$slug`, params: { slug }, replace: true })
  }, [base, hash, navigate])

  function changeSearch(next: { q?: string; category?: string }) {
    void navigate({ to: base, search: next, replace: true, resetScroll: false })
  }

  return <div className="help-centre">
    <header className="help-hero">
      <p className="help-eyebrow"><BookOpen size={17} aria-hidden="true" /> FLOW HELP</p>
      <h1>What would you like to do?</h1>
      <p className="help-lead">From your first conversation to a project with a plan. Find the steps, check a setting or get a hand.</p>
      <form role="search" onSubmit={event => event.preventDefault()} className="help-search">
        <Search size={21} aria-hidden="true" />
        <input aria-label="Search help" placeholder="Try group messages, receipts or account access" value={q} maxLength={160}
          onChange={event => changeSearch({ q: event.target.value || undefined, category: selectedCategory || undefined })} />
        {q && <button type="button" onClick={() => changeSearch({ category: selectedCategory || undefined })}>Clear</button>}
      </form>
      <div className="help-quick-links">
        <Link to={`${base}/$slug`} params={{ slug: 'getting-started' }}>Start with Flow</Link>
        <Link to={`${base}/$slug`} params={{ slug: 'sign-in-help' }}>Trouble signing in</Link>
        <Link to="/contact"><Mail size={15} aria-hidden="true" /> Contact support</Link>
      </div>
    </header>
    <div className="help-body">
      <nav className="help-categories" aria-label="Help categories">
        <h2>Browse topics</h2>
        <button type="button" aria-pressed={!selectedCategory} onClick={() => changeSearch({ q: q || undefined })}>All topics <span>{getSupportEntries().length}</span></button>
        {supportCategories.map(item => <button key={item.id} type="button" aria-pressed={selectedCategory === item.id}
          onClick={() => changeSearch({ q: q || undefined, category: item.id })}>{item.title}<span>{getSupportEntries().filter(entry => entry.category === item.id).length}</span></button>)}
        <Link to="/privacy" className="help-policy-callout"><ShieldCheck size={19} aria-hidden="true" /><span>Privacy, safety & your choices</span></Link>
      </nav>
      <section className="help-results" aria-labelledby="help-results-heading">
        <div className="help-results-head">
          <h2 id="help-results-heading">{q ? 'Search results' : supportCategories.find(item => item.id === selectedCategory)?.title ?? 'Explore the guides'}</h2>
          <p role="status" aria-live="polite">{results.length} {results.length === 1 ? 'guide' : 'guides'}{q ? ` for “${q}”` : ''}</p>
        </div>
        {selectedCategory && !q && <p className="help-category-description">{supportCategories.find(item => item.id === selectedCategory)?.description}</p>}
        {!results.length ? <div className="help-empty"><h3>No matching guides</h3><p>Try a shorter phrase, such as “photos” or “payment”. You can also clear the category filter.</p>
          <button className="ui-button ui-button--ghost" onClick={() => changeSearch({})}>Show all guides</button>
          <Link to="/contact">Contact Flow</Link>
        </div> : <div className="help-article-list">{results.map(entry => <Link key={entry.id} to={`${base}/$slug`} params={{ slug: entry.slug }} className="help-article-row">
          <div><h3>{entry.title}</h3><p>{entry.summary}</p></div>
          <span>{supportCategories.find(item => item.id === entry.category)?.title}</span>
        </Link>)}</div>}
      </section>
    </div>
    <ContactHelp />
    <footer className="help-footer"><p>Guides reviewed {HELP_UPDATED}. Screenshots use fictional sample data.</p>{base === '/app/support' && <PolicyLinks />}</footer>
  </div>
}

export function SupportArticlePage() {
  const { base, path } = useHelpLocation()
  const slug = path.split('/').filter(Boolean).at(-1) ?? ''
  const entry = findSupportEntryBySlug(slug)
  const related = entry?.related?.map(findSupportEntryBySlug).filter(item => item !== null) ?? []
  if (!entry) return <div className="help-centre"><HelpDocument title="Guide not found" summary="This guide may have moved. Search the help centre or contact Flow." sections={[]}>
    <Link to={base} className="ui-button ui-button--primary">Browse all guides</Link>
  </HelpDocument><ContactHelp /></div>
  return <div className="help-centre">
    <nav className="help-breadcrumb" aria-label="Breadcrumb"><Link to={base}>Help centre</Link><span aria-hidden="true">/</span><Link to={base} search={{ category: entry.category }}>{supportCategories.find(item => item.id === entry.category)?.title}</Link></nav>
    <HelpDocument title={entry.title} summary={entry.summary} sections={entry.sections}>
      {entry.route && <div className="help-open-section"><Link to={entry.route as never} className="ui-button ui-button--ghost">Open {entry.route === '/contact' ? 'contact options' : 'this section in Flow'}</Link><p>Private sections require sign-in and the relevant access.</p></div>}
      {related.length > 0 && <aside className="help-related"><h2>Related guides</h2><ul>{related.map(item => <li key={item.slug}><Link to={`${base}/$slug`} params={{ slug: item.slug }}>{item.title}</Link></li>)}</ul></aside>}
    </HelpDocument>
    <ContactHelp />
    <footer className="help-footer"><a href={supportEmailLink(`Help with ${entry.title}`)}>Suggest a correction to this guide</a>{base === '/app/support' && <PolicyLinks />}</footer>
  </div>
}

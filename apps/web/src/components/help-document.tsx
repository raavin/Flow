import { useEffect } from 'react'
import { Link } from '@tanstack/react-router'
import { Printer } from 'lucide-react'
import type { HelpSection } from '@/lib/support'
import { HELP_UPDATED } from '@/lib/help-navigation'

export function useHelpTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} · Flow`
    // A new article should begin at its heading, even after a long results list.
    // Preserve explicit section anchors when opening a shared link.
    if (!window.location.hash && document.scrollingElement) document.scrollingElement.scrollTop = 0
    return () => { document.title = previous }
  }, [title])
}

export function HelpLink({ href, children }: { href: string; children: React.ReactNode }) {
  return href.startsWith('/')
    ? <Link to={href as never}>{children}</Link>
    : <a href={href}>{children}</a>
}

export function HelpDocument({ title, summary, sections, kind = 'Guide', children }: {
  title: string
  summary: string
  sections: HelpSection[]
  kind?: string
  children?: React.ReactNode
}) {
  useHelpTitle(title)
  return (
    <article className="help-document">
      <header className="help-document-header">
        <p className="help-eyebrow">{kind}</p>
        <h1>{title}</h1>
        <p className="help-lead">{summary}</p>
        <div className="help-document-meta">
          <p>Updated <time dateTime="2026-12-04">{HELP_UPDATED}</time></p>
          <button className="help-print" type="button" onClick={() => window.print()}>
            <Printer size={16} aria-hidden="true" /> Print or save PDF
          </button>
        </div>
      </header>
      {sections.length > 2 && <nav className="help-contents" aria-label="On this page">
        <h2>On this page</h2>
        <ul>{sections.map(section => <li key={section.id}><a href={`#${section.id}`}>{section.title}</a></li>)}</ul>
      </nav>}
      <div className="help-prose">
        {sections.map(section => <section key={section.id} id={section.id}>
          <h2>{section.title}</h2>
          {section.paragraphs?.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
          {section.steps && <ol>{section.steps.map(step => <li key={step}>{step}</li>)}</ol>}
          {section.bullets && <ul>{section.bullets.map(bullet => <li key={bullet}>{bullet}</li>)}</ul>}
          {section.table && <div className="help-table-scroll" role="region" tabIndex={0} aria-label={`${section.title} table`}>
            <table><thead><tr>{section.table.headers.map(header => <th key={header} scope="col">{header}</th>)}</tr></thead>
              <tbody>{section.table.rows.map((row, index) => <tr key={index}>{row.map((cell, cellIndex) => cellIndex === 0
                ? <th scope="row" key={cellIndex}>{cell}</th>
                : <td key={cellIndex}>{cell}</td>)}</tr>)}</tbody>
            </table>
          </div>}
          {section.note && <aside className="help-note"><p>{section.note}</p></aside>}
          {section.image && <figure>
            <a href={section.image.src} target="_blank" rel="noreferrer" aria-label={`Enlarge screenshot: ${section.title} (opens in a new tab)`}>
              <img src={section.image.src} alt={section.image.alt} loading="lazy" decoding="async" width={section.image.width} height={section.image.height} />
            </a>
            <figcaption>{section.image.caption}</figcaption>
          </figure>}
          {section.links && <ul className="help-resource-links">{section.links.map(link => <li key={link.href}><HelpLink href={link.href}>{link.label}</HelpLink></li>)}</ul>}
        </section>)}
      </div>
      {children}
    </article>
  )
}

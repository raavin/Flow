import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { CalendarDays, Bookmark, Compass, Search, ShoppingBag, MessagesSquare, CircleHelp } from 'lucide-react'
import { useAppStore } from '@/hooks/useAppStore'
import { useBrowsing } from '@/hooks/useBrowsing'
import { THEME_LABELS, THEMES } from '@/hooks/useTheme'
import { signInDestination } from '@/lib/navigation'
import { PolicyLinks } from '@/components/policy-links'
import './public.css'
export function PublicLayout() {
  const { session } = useAppStore()
  const browsing = useBrowsing()
  const href = useRouterState({ select: (s) => s.location.href })
  const path = useRouterState({ select: (s) => s.location.pathname })
  const items = [
    { to: '/', name: 'Feed', icon: MessagesSquare },
    { to: '/explore', name: 'Explore', icon: Compass },
    { to: '/marketplace', name: 'Marketplace', icon: ShoppingBag },
    { to: '/search', name: 'Search', icon: Search },
    { to: '/events', name: 'Events', icon: CalendarDays },
    { to: '/saved', name: 'Saved', icon: Bookmark },
  ] as const
  return (
    <div className="public-shell">
      <a href="#public-content" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <header className="public-header">
        <Link to="/" aria-label="Flow home" className="public-logo">
          <img src="/logo-flow.png" alt="Flow" className="flow-logo" />
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/help" className="ui-button ui-button--ghost gap-2" aria-label="Help centre"><CircleHelp size={20} aria-hidden="true" /><span className="hidden sm:inline">Help centre</span></Link>
          {session ? (
            <Link to="/app/messages" className="ui-button ui-button--primary">
              Open Flow
            </Link>
          ) : (
            <>
              <Link
                to="/signin"
                search={{ returnTo: signInDestination(href) }}
                className="ui-button ui-button--ghost"
              >
                Sign in
              </Link>
              <Link
                to="/signin"
                search={{ returnTo: signInDestination(href), signup: true }}
                className="ui-button ui-button--primary"
              >
                Join Flow
              </Link>
            </>
          )}
        </div>
      </header>
      <aside className="public-sidebar">
        <nav aria-label="Public navigation">
          {items.map(({ to, name, icon: Icon }) => (
            <Link
              key={to}
              to={to}
              aria-current={(to === '/' ? path === '/' : path.startsWith(to)) ? 'page' : undefined}
              className="public-nav-link"
            >
              <Icon size={20} />
              <span>{name}</span>
            </Link>
          ))}
        </nav>
        <div className="public-sidebar-footer">
          <label className="text-sm">
            Appearance
            <select
              aria-label="Appearance"
              value={browsing.theme.theme}
              onChange={(e) =>
                browsing.changePreferences({ theme: e.target.value as typeof browsing.theme.theme })
              }
              className="ui-input ui-select mt-2"
            >
              {THEMES.map((t) => (
                <option key={t} value={t}>
                  {THEME_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-4 text-sm">
            <Link to="/about">About</Link>
            <PolicyLinks />
          </div>
        </div>
      </aside>
      <main id="public-content" className="public-main">
        {browsing.pending && (
          <p role="status" className="public-notice">
            Adding your browser saves…
          </p>
        )}
        {browsing.notice && (
          <p role="status" className="public-notice">
            {browsing.notice}
          </p>
        )}
        {browsing.error && (
          <div role="alert" className="public-notice text-danger">
            {browsing.error}{' '}
            <button onClick={browsing.retryImport} className="underline">
              Retry
            </button>
          </div>
        )}
        <Outlet />
      </main>
      <footer className="public-mobile-footer">
        <Link to="/about">About</Link>
        <PolicyLinks />
        <label>
          Appearance{' '}
          <select
            aria-label="Mobile appearance"
            value={browsing.theme.theme}
            onChange={(e) =>
              browsing.changePreferences({ theme: e.target.value as typeof browsing.theme.theme })
            }
          >
            {THEMES.map((t) => (
              <option key={t} value={t}>
                {THEME_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
      </footer>
    </div>
  )
}

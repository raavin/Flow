import { Link } from '@tanstack/react-router'

export function PolicyLinks({ className = '', onNavigate }: { className?: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Help and policies" className={`flex flex-wrap gap-x-4 gap-y-1 text-sm ${className}`}>
      <Link to="/help" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Help centre</Link>
      <Link to="/contact" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Contact</Link>
      <Link to="/privacy" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Privacy</Link>
      <Link to="/terms" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Terms</Link>
      <Link to="/community-guidelines" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Community guidelines</Link>
      <Link to="/cookies" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Cookies & storage</Link>
      <Link to="/accessibility" onClick={onNavigate} className="inline-flex min-h-11 items-center hover:underline">Accessibility</Link>
    </nav>
  )
}

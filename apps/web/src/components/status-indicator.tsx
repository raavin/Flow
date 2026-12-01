import { AlertCircle, CheckCircle2, Circle, Clock3, Info } from 'lucide-react'
import type { ReactNode } from 'react'

export type StatusTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'
const icons = { neutral: Circle, info: Info, success: CheckCircle2, warning: Clock3, danger: AlertCircle }
// Literal class names are required so Tailwind retains every tone in production.
const tones = {
  neutral: 'ui-status--neutral',
  info: 'ui-status--info',
  success: 'ui-status--success',
  warning: 'ui-status--warning',
  danger: 'ui-status--danger',
}

/** A label and shape carry the meaning even without colour. No pill padding or extra row height. */
export function StatusIndicator({
  tone = 'neutral', children, className = '',
}: { tone?: StatusTone; children: ReactNode; className?: string }) {
  const Icon = icons[tone]
  return (
    <span className={`ui-status ${tones[tone]} ${className}`}>
      <Icon size={14} aria-hidden="true" />
      <span>{children}</span>
    </span>
  )
}

export function UnreadIndicator({ label = 'Unread' }: { label?: string }) {
  return <span className="ui-unread"><span aria-hidden="true" className="ui-unread-dot" />{label}</span>
}

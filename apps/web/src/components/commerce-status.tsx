import { StatusIndicator } from './status-indicator'
import { FULFILLMENT, SALE_STATUS, type Sale } from '@/lib/sales'

export function SaleStatus({ state, pending = false }: { state: Sale['status']; pending?: boolean }) {
  return <StatusIndicator tone={pending ? 'neutral' : state === 'completed' ? 'success' : state === 'confirmed' ? 'info' : 'neutral'}>
    {pending ? 'Saving…' : SALE_STATUS[state]}
  </StatusIndicator>
}

export function FulfilmentStatus({ state }: { state: Sale['fulfillment'] }) {
  return <StatusIndicator tone={state === 'fulfilled' ? 'success' : state === 'in_progress' ? 'info' : 'warning'}>
    {FULFILLMENT[state]}
  </StatusIndicator>
}

export function QuoteStatus({ state }: { state: string }) {
  return <StatusIndicator tone={state === 'accepted' ? 'success' : state === 'pending' ? 'warning' : 'neutral'}>
    {state === 'pending' ? 'Awaiting decision' : state.charAt(0).toUpperCase() + state.slice(1)}
  </StatusIndicator>
}

export function RequestStatus({ state }: { state: string }) {
  return <StatusIndicator tone={state === 'completed' ? 'success' : ['open', 'assigned'].includes(state) ? 'info' : 'neutral'}>
    {state === 'assigned' ? 'Supplier selected' : state.charAt(0).toUpperCase() + state.slice(1)}
  </StatusIndicator>
}

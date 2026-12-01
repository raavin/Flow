import type { MoneyRecord } from '@/lib/money'
import { StatusIndicator } from './status-indicator'

/** This describes a record in Flow, not a payment processed or guaranteed by Flow. */
export function MoneyStatus({ record }: { record: Pick<MoneyRecord, 'status' | 'direction' | 'pending'> }) {
  const label = record.pending ? 'Saving…' : record.status === 'pending'
    ? record.direction === 'in' ? 'Expected' : 'Unpaid'
    : record.status === 'paid' && record.direction === 'in' ? 'Received'
    : record.status.charAt(0).toUpperCase() + record.status.slice(1)
  const tone = record.pending ? 'neutral' : record.status === 'paid' ? 'success'
    : ['pending', 'part paid', 'committed'].includes(record.status) ? 'warning' : 'neutral'
  return <StatusIndicator tone={tone}>{label}</StatusIndicator>
}

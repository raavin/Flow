import { StatusIndicator, type StatusTone } from './status-indicator'

const labels: Record<string, string> = { todo: 'To do', doing: 'In progress', in_progress: 'In progress', done: 'Completed' }
const tones: Record<string, StatusTone> = {
  active: 'info', upcoming: 'info', scheduled: 'info', doing: 'info', in_progress: 'info',
  done: 'success', completed: 'success', waiting: 'warning', delayed: 'warning', blocked: 'warning',
}

export function WorkStatus({ state, pending = false }: { state: string; pending?: boolean }) {
  return <StatusIndicator tone={pending ? 'neutral' : tones[state] ?? 'neutral'}>
    {pending ? 'Saving…' : labels[state] ?? state.charAt(0).toUpperCase() + state.slice(1).replaceAll('_', ' ')}
  </StatusIndicator>
}

import { AppButton } from '@superapp/ui'
import { StatusIndicator } from './status-indicator'

export function QueryFeedback({ query, nextPageErrorHandled = false }: {
  query: { isPending: boolean; isError: boolean; isFetchNextPageError?: boolean; refetch: () => unknown }
  nextPageErrorHandled?: boolean
}) {
  if (query.isPending) return <p role="status" className="text-sm text-ink/65">Loading…</p>
  if (!query.isError || (nextPageErrorHandled && query.isFetchNextPageError)) return null
  return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-danger"><StatusIndicator tone="danger">Could not load this page.</StatusIndicator><AppButton variant="secondary" onClick={() => { void query.refetch() }}>Try again</AppButton></div>
}

export function MutationFeedback({ mutation, success }: { mutation: { isError: boolean; isPending: boolean; isSuccess: boolean }; success?: string }) {
  if (mutation.isError) return <p role="alert" className="text-danger"><StatusIndicator tone="danger">Changes could not be saved. Please try again.</StatusIndicator></p>
  if (mutation.isPending) return <p role="status"><StatusIndicator>Saving…</StatusIndicator></p>
  if (mutation.isSuccess && success) return <p role="status"><StatusIndicator tone="success">{success}</StatusIndicator></p>
  return null
}

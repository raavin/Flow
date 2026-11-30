import { QueryClient } from '@tanstack/react-query'

// Revisiting a view uses its recent data; explicit writes still invalidate it.
// Keep this cache in memory only: private data must not survive account changes.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, gcTime: 10 * 60_000, retry: 1 },
    mutations: { retry: false },
  },
})

// Shared pickers should not re-download the same directories on every page change.
// Existing mutations invalidate these prefixes; account changes clear all private data.
for (const key of ['people-directory', 'topics', 'marketplace-projects']) {
  queryClient.setQueryDefaults([key], { staleTime: 2 * 60_000 })
}

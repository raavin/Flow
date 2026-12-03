import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

/** Keep a slow safety refresh: filtered DELETE events are not supported by Realtime. */
export function useDmRealtime(threadId: string, shouldMarkRead = true) {
  const queryClient = useQueryClient()
  const reading = useRef(shouldMarkRead)
  reading.current = shouldMarkRead
  const [connectedThread, setConnectedThread] = useState<string | null>(null)
  useEffect(() => {
    if (!supabase) return
    const client = supabase
    let active = true
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    const refresh = () => {
      if (!active || document.visibilityState === 'hidden') return
      void queryClient.invalidateQueries({ queryKey: ['dm-messages', threadId] })
    }
    const markRead = () => {
      if (!active || !reading.current || document.visibilityState === 'hidden') return
      void client.rpc('mark_dm_read', { p_thread_id: threadId }).then(({ error }) => {
        if (active && !error) void queryClient.invalidateQueries({ queryKey: ['dm-threads'] })
      })
    }
    markRead()
    const resume = () => {
      refresh()
      markRead()
    }
    document.addEventListener('visibilitychange', resume)
    const channel = client
      .channel(`dm:${threadId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'dm_messages',
          filter: `thread_id=eq.${threadId}`,
        },
        () => {
          if (!active || document.visibilityState === 'hidden') return
          // Coalesce a burst into one query/read receipt, without delaying the
          // initial conversation or visibility/reconnection catch-up.
          clearTimeout(refreshTimer)
          refreshTimer = setTimeout(() => { refresh(); markRead() }, 250)
        },
      )
      .subscribe((status) => {
        if (!active) return
        setConnectedThread(status === 'SUBSCRIBED' ? threadId : null)
        // Catch messages received between the initial read and subscription, or while disconnected.
        if (status === 'SUBSCRIBED') refresh()
      })
    return () => {
      active = false
      clearTimeout(refreshTimer)
      document.removeEventListener('visibilitychange', resume)
      void client.removeChannel(channel)
    }
  }, [threadId, queryClient])
  return connectedThread === threadId ? 60_000 : 15_000
}

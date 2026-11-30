import { useQuery } from '@tanstack/react-query'
import type { ImgHTMLAttributes } from 'react'
import { supabase } from '@/lib/supabase'
import { useAppStore } from '@/hooks/useAppStore'
import { useNearViewport } from './deferred-section'

/** Request access only when an image approaches the viewport. URLs expire in five minutes. */
export function ListingImage({
  path,
  loading = 'lazy',
  alt,
  ...props
}: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { path: string }) {
  const { session } = useAppStore()
  const { ref, visible } = useNearViewport<HTMLImageElement>()
  const query = useQuery({
    queryKey: ['listing-image-url', session?.user.id ?? 'visitor', path],
    enabled: !!path && (visible || loading === 'eager'),
    staleTime: 240000,
    gcTime: 300000,
    queryFn: async () => {
      if (!supabase) return ''
      const { data, error } = await supabase.storage
        .from('listing-images')
        .createSignedUrl(path, 300)
      if (error) throw error
      return data.signedUrl
    },
  })
  return (
    <img
      {...props}
      ref={ref}
      src={query.data || undefined}
      alt={query.isError ? 'Photo unavailable' : alt}
      loading={loading}
      decoding="async"
    />
  )
}

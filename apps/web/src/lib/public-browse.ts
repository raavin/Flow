import { supabase } from './supabase'
export type PublicPerson = {
  id: string
  handle: string
  name: string
  bio?: string
  category?: string
  service_area?: string
}
export type PublicPost = {
  id: string
  body: string
  created_at: string
  content_kind: string
  author: PublicPerson
  reply_to: string | null
  quote: { id: string; body: string; author: PublicPerson } | null
  sort_at?: string
  repostCount?: number
  viewerLiked?: boolean
  member_only?: boolean
  topics?: { slug: string; label: string }[]
  viewerReposted?: boolean
  reflowed_by?: PublicPerson | null
  likes: number
  replies: number
  media: string[]
}
export type PublicListing = {
  id: string
  seller_name?: string | null
  seller_id: string | null
  title: string
  summary: string
  kind: string
  category: string
  price_label: string
  price_cents: number
  currency_code: string
  pricing_mode: string
  cover: string | null
  location: string
  created_at: string
  rating_count: number
  rating_sum: number
  description?: string
  delivery_method?: string
  item_condition?: string
  return_policy?: string
  fulfillment_notes?: string
  fulfillment_days_min?: number | null
  fulfillment_days_max?: number | null
  seller_type?: 'personal' | 'business'
  photos?: { path: string; alt: string }[]
}
export type PublicTopic = { slug: string; label: string; posts: number }
export type PublicReview = {
  id: string
  rating: number
  body: string
  response: string | null
  created_at: string
}
export const PUBLIC_PAGE_SIZE = 12
export async function browseFlow<T>(
  kind: 'posts' | 'people' | 'topics' | 'listings' | 'sellers' | 'reviews' | 'events',
  options: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T[]> {
  if (!supabase) return []
  const request = supabase.rpc('browse_flow', {
    p_kind: kind,
    p_options: options,
  })
  const { data, error } = await (signal && typeof request.abortSignal === 'function'
    ? request.abortSignal(signal)
    : request)
  if (error) throw error
  return Array.isArray(data) ? (data as T[]) : []
}
export function browseCursor(rows: { created_at: string; sort_at?: string; id: string }[]) {
  return rows.length === PUBLIC_PAGE_SIZE
    ? {
        before: rows[rows.length - 1].sort_at ?? rows[rows.length - 1].created_at,
        beforeId: rows[rows.length - 1].id,
      }
    : undefined
}
export function validPublicId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
}
export function publicPrice(item: PublicListing) {
  if (item.pricing_mode === 'free') return 'Free'
  if (item.pricing_mode === 'quote') return 'Request a quote'
  return (
    item.price_label ||
    new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: item.currency_code || 'AUD',
    }).format(item.price_cents / 100)
  )
}

export type PublicEvent = {
  id: string
  title: string
  description: string
  location: string
  starts_at: string
  ends_at: string
  timezone: string
  is_all_day: boolean
  organizer: PublicPerson | null
  event_type: 'event' | 'launch'
  admission: 'free' | 'paid' | 'not_applicable'
  listing: PublicListing | null
}

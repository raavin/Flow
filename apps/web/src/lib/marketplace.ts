import { optimisticWrite, editRows } from './optimistic'
import type {
  BrowseListing,
  BusinessProfileRecord,
  ListingImage,
  MarketplaceKind,
  MarketplaceListing,
  SellerPublicProfile,
  TemplatePayload,
} from '@superapp/types'
import { supabase } from './supabase'
import type { PricingMode } from '@superapp/types'
import { offerPrice } from './marketplace-model'

type MarketplaceRow = {
  id: string
  owner_id: string
  title: string
  summary: string
  kind: MarketplaceKind
  category: string
  price_label: string
  price_cents: number
  currency_code: string
  sku: string | null
  tax_rate_basis_points: number
  workspace_project_id: string | null
  fulfillment_notes: string
  whimsical_note: string
  is_published: boolean
  template_payload?: TemplatePayload
}

type PublicBusinessProfile = Pick<
  BusinessProfileRecord,
  | 'id'
  | 'business_name'
  | 'category'
  | 'service_area'
  | 'offerings'
  | 'booking_model'
  | 'availability_notes'
  | 'visibility_mode'
>

export async function fetchMarketplaceListings(
  kind: MarketplaceKind,
): Promise<MarketplaceListing[]> {
  if (!supabase) {
    return []
  }

  const { data, error } = await supabase
    .from('marketplace_listings')
    .select(
      'id, owner_id, title, summary, kind, category, price_label, price_cents, currency_code, sku, tax_rate_basis_points, workspace_project_id, fulfillment_notes, whimsical_note, is_published, template_payload',
    )
    .eq('kind', kind)
    .eq('is_published', true)
    .order('created_at', { ascending: false })

  if (error) throw error

  return (data as MarketplaceRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    summary: row.summary,
    kind: row.kind,
    category: row.category,
    priceLabel: row.price_label,
    priceCents: row.price_cents,
    currencyCode: row.currency_code,
    sku: row.sku,
    taxRateBasisPoints: row.tax_rate_basis_points,
    workspaceProjectId: row.workspace_project_id,
    fulfillmentNotes: row.fulfillment_notes,
    whimsicalNote: row.whimsical_note,
    ownerId: row.owner_id,
    isPublished: row.is_published,
    templatePayload: row.template_payload,
  }))
}

export type ListingDetail = {
  id: string
  owner_id: string
  title: string
  summary: string
  kind: MarketplaceKind
  category: string
  price_label: string
  price_cents: number
  currency_code: string
  sku: string | null
  tax_rate_basis_points: number
  workspace_project_id: string | null
  fulfillment_notes: string
  whimsical_note: string
  is_published: boolean
  created_at: string
  template_payload: TemplatePayload | null
  pricing_mode: PricingMode
  seller_type: 'personal' | 'business'
  delivery_method: 'arrange' | 'collection' | 'delivery' | 'online' | 'in_person'
  item_condition: 'not_applicable' | 'new' | 'used' | 'refurbished'
  // Extended fields from migration
  cover_image_path: string | null
  location_label: string
  description: string
  return_policy: string
  fulfillment_days_min: number | null
  fulfillment_days_max: number | null
  review_count: number
  rating_sum: number
}

export async function fetchListingDetail(listingId: string): Promise<ListingDetail | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select(
      `id, owner_id, title, summary, kind, category, price_label, price_cents, currency_code, sku,
       tax_rate_basis_points, workspace_project_id, fulfillment_notes, whimsical_note, is_published,
       created_at, template_payload, pricing_mode, seller_type, delivery_method, item_condition, cover_image_path, location_label, description, return_policy,
       fulfillment_days_min, fulfillment_days_max, review_count, rating_sum`,
    )
    .eq('id', listingId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const r = data as Record<string, unknown>
  return {
    id: r.id as string,
    owner_id: r.owner_id as string,
    title: r.title as string,
    summary: (r.summary as string) ?? '',
    kind: r.kind as MarketplaceKind,
    category: (r.category as string) ?? '',
    price_label: (r.price_label as string) ?? '',
    price_cents: (r.price_cents as number) ?? 0,
    currency_code: (r.currency_code as string) ?? 'AUD',
    sku: r.sku as string | null,
    tax_rate_basis_points: (r.tax_rate_basis_points as number) ?? 1000,
    workspace_project_id: r.workspace_project_id as string | null,
    fulfillment_notes: (r.fulfillment_notes as string) ?? '',
    whimsical_note: (r.whimsical_note as string) ?? '',
    is_published: r.is_published as boolean,
    created_at: r.created_at as string,
    template_payload: r.template_payload as TemplatePayload | null,
    pricing_mode: (r.pricing_mode as PricingMode) ?? (Number(r.price_cents) > 0 ? 'fixed' : 'free'),
    seller_type: (r.seller_type as ListingDetail['seller_type']) ?? 'personal',
    delivery_method: (r.delivery_method as ListingDetail['delivery_method']) ?? 'arrange',
    item_condition: (r.item_condition as ListingDetail['item_condition']) ?? 'not_applicable',
    cover_image_path: r.cover_image_path as string | null,
    location_label: (r.location_label as string) ?? '',
    description: (r.description as string) ?? '',
    return_policy: (r.return_policy as string) ?? '',
    fulfillment_days_min: r.fulfillment_days_min as number | null,
    fulfillment_days_max: r.fulfillment_days_max as number | null,
    review_count: (r.review_count as number) ?? 0,
    rating_sum: (r.rating_sum as number) ?? 0,
  }
}

export async function fetchPublicBusinessProfile(
  ownerId: string,
): Promise<PublicBusinessProfile | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('business_profiles')
    .select(
      'id, business_name, category, service_area, offerings, booking_model, availability_notes, visibility_mode',
    )
    .eq('id', ownerId)
    .maybeSingle<PublicBusinessProfile>()
  if (error) throw error
  return data
}

export async function fetchBusinessListings(ownerId: string): Promise<ListingDetail[]> {
  if (!supabase) return []
  const [{ data, error }, links] = await Promise.all([
    supabase
      .from('marketplace_listings')
      .select('*')
      .eq('owner_id', ownerId)
      .order('created_at', { ascending: false }),
    (async () => {
      const rows: { listing_id: string; project_id: string | null }[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await supabase!
          .from('listing_money_links')
          .select('listing_id,project_id')
          .eq('owner_id', ownerId)
          .order('listing_id')
          .range(start, start + 499)
        if (error) throw error
        rows.push(...data)
        if (data.length < 500) return rows
      }
    })(),
  ])
  if (error) throw error
  const byListing = new Map(links.map((l) => [l.listing_id, l.project_id]))
  return (data ?? []).map((l) => ({
    ...l,
    workspace_project_id: byListing.get(l.id) ?? null,
  })) as ListingDetail[]
}

export async function fetchMarketplaceProjects(ownerId: string) {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('projects')
    .select('id,title')
    .eq('owner_id', ownerId)
    .order('title')
  if (error) throw error
  return (data ?? []) as Array<{ id: string; title: string }>
}

export type OfferInput = {
  listingId?: string
  title: string
  summary: string
  kind: MarketplaceKind
  category: string
  pricingMode: PricingMode
  amount: string
  isPublished: boolean
  projectId: string
  sellerType: ListingDetail['seller_type']
  deliveryMethod: ListingDetail['delivery_method']
  itemCondition: ListingDetail['item_condition']
  location: string
  deliveryNotes: string
  returnPolicy: string
  templatePayload?: TemplatePayload
}
export async function saveMarketplaceOffer(input: OfferInput): Promise<string> {
  if (!supabase) throw new Error('Supabase is not configured.')
  const cents = offerPrice(input.pricingMode, input.amount)
  const { data, error } = await supabase.rpc('save_marketplace_offer', {
    p_listing_id: input.listingId ?? null,
    p_project_id: input.projectId || null,
    p_offer: {
      title: input.title.trim(),
      summary: input.summary.trim(),
      kind: input.kind,
      category: input.category.trim(),
      price_cents: cents,
      pricing_mode: input.pricingMode,
      currency_code: 'AUD',
      is_published: input.isPublished,
      seller_type: input.sellerType,
      delivery_method: input.deliveryMethod,
      item_condition: input.kind === 'product' ? input.itemCondition : 'not_applicable',
      location_label: input.location,
      fulfillment_notes: input.deliveryNotes,
      return_policy: input.returnPolicy,
      template_payload: input.kind === 'template' ? (input.templatePayload ?? {}) : {},
    },
  })
  if (error) throw error
  return data as string
}

export async function fetchMarketplaceListingsBrowse(
  filters: {
    kind?: MarketplaceKind
    category?: string
    sort?: 'newest' | 'rating' | 'price_asc' | 'price_desc'
  } = {},
): Promise<BrowseListing[]> {
  if (!supabase) return []

  // Select base columns — avoid joining to business_profiles (no direct FK from owner_id).
  // Seller names are fetched via a separate business_profiles query below.
  let query = supabase
    .from('marketplace_listings')
    .select(
      `id, owner_id, title, summary, kind, category, price_label, price_cents, pricing_mode, currency_code,
       cover_image_path, location_label, review_count, rating_sum, is_published`,
    )
    .eq('is_published', true)

  if (filters.kind) query = query.eq('kind', filters.kind)
  if (filters.category) query = query.eq('category', filters.category)

  if (filters.sort === 'price_asc') query = query.order('price_cents', { ascending: true })
  else if (filters.sort === 'price_desc') query = query.order('price_cents', { ascending: false })
  else query = query.order('created_at', { ascending: false })

  const { data, error } = await query
  if (error) throw error
  if (!data?.length) return []

  // Fetch business names for all owner IDs in one round-trip
  const ownerIds = [...new Set(data.map((r) => r.owner_id as string).filter(Boolean))]
  const [{ data: bpData }, { data: social }] = await Promise.all([
    supabase.from('business_profiles').select('id, business_name').in('id', ownerIds),
    supabase.from('social_profiles').select('id,display_name,handle').in('id', ownerIds),
  ])
  const bpMap = new Map(
    (social ?? []).map((p) => [p.id, p.display_name || p.handle || 'Flow seller']),
  )
  for (const bp of bpData ?? []) if (bp.business_name) bpMap.set(bp.id, bp.business_name)

  return (data as unknown[]).map((row: unknown) => {
    const r = row as Record<string, unknown>
    return {
      id: r.id as string,
      title: r.title as string,
      kind: r.kind as MarketplaceKind,
      category: r.category as string,
      priceCents: (r.price_cents as number) ?? 0,
      priceLabel: r.price_label as string,
      pricingMode: r.pricing_mode as PricingMode,
      summary: (r.summary as string) ?? '',
      currencyCode: (r.currency_code as string) ?? 'AUD',
      coverImagePath: (r.cover_image_path as string | null) ?? null,
      locationLabel: (r.location_label as string | null) ?? '',
      reviewCount: (r.review_count as number) ?? 0,
      ratingSum: (r.rating_sum as number) ?? 0,
      sellerId: r.owner_id as string,
      sellerName: bpMap.get(r.owner_id as string) ?? 'Flow seller',
      isPublished: r.is_published as boolean,
    }
  })
}

export async function fetchListingImages(listingId: string): Promise<ListingImage[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('listing_images')
    .select('id, listing_id, storage_path, alt_text, sort_order, created_at')
    .eq('listing_id', listingId)
    .order('sort_order', { ascending: true })
  if (error) throw error
  return ((data as unknown[]) ?? []).map((r: unknown) => {
    const row = r as Record<string, unknown>
    return {
      id: row.id as string,
      listingId: row.listing_id as string,
      storagePath: row.storage_path as string,
      altText: (row.alt_text as string) ?? '',
      sortOrder: (row.sort_order as number) ?? 0,
      createdAt: row.created_at as string,
    }
  })
}

export async function fetchMoreFromSeller(
  sellerId: string,
  excludeListingId: string,
  limit = 4,
): Promise<BrowseListing[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('marketplace_listings')
    .select(
      'id, owner_id, title, kind, category, price_label, price_cents, currency_code, cover_image_path, location_label, review_count, rating_sum, is_published',
    )
    .eq('owner_id', sellerId)
    .eq('is_published', true)
    .neq('id', excludeListingId)
    .order('created_at', { ascending: false })
    .limit(limit)
  if (error) throw error
  return ((data as unknown[]) ?? []).map((r: unknown) => {
    const row = r as Record<string, unknown>
    return {
      id: row.id as string,
      title: row.title as string,
      kind: row.kind as MarketplaceKind,
      category: row.category as string,
      priceCents: (row.price_cents as number) ?? 0,
      priceLabel: row.price_label as string,
      currencyCode: (row.currency_code as string) ?? 'AUD',
      coverImagePath: (row.cover_image_path as string | null) ?? null,
      locationLabel: (row.location_label as string) ?? '',
      reviewCount: (row.review_count as number) ?? 0,
      ratingSum: (row.rating_sum as number) ?? 0,
      sellerId: row.owner_id as string,
      sellerName: 'Flow seller',
      isPublished: row.is_published as boolean,
    }
  })
}

export async function uploadListingImage(
  listingId: string,
  file: File,
  sortOrder: number,
  imageId: string = crypto.randomUUID(),
): Promise<string> {
  if (!supabase) throw new Error('Supabase not configured')
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
  }
  const ext = extensions[file.type]
  if (!ext || file.size > 10 * 1024 * 1024)
    throw new Error('Choose a JPG, PNG or WebP image up to 10 MB.')
  const path = `${listingId}/${imageId}.${ext}`
  const { error: uploadError } = await supabase.storage
    .from('listing-images')
    .upload(path, file, { upsert: false })
  // A retry uses the same file ID, including when the upload succeeded but its response was lost.
  if (
    uploadError &&
    String(uploadError.statusCode) !== '409' &&
    uploadError.message !== 'The resource already exists'
  )
    throw uploadError

  const { error: insertError } = await supabase.from('listing_images').upsert(
    {
      id: imageId,
      listing_id: listingId,
      storage_path: path,
      alt_text: file.name.replace(/\.[^.]+$/, ''),
      sort_order: sortOrder,
    },
    { onConflict: 'id', ignoreDuplicates: true },
  )
  // Do not delete on an unknown response: the row may already have committed.
  // Retrying repairs either the metadata or cover without duplicating the photo.
  if (insertError) throw insertError

  // Update cover_image_path if this is the first image
  if (sortOrder === 0) {
    const { error: coverError } = await supabase
      .from('marketplace_listings')
      .update({ cover_image_path: path })
      .eq('id', listingId)
    if (coverError) throw coverError
  }

  return path
}

export async function deleteListingImage(image: ListingImage): Promise<void> {
  if (!supabase) throw new Error('Supabase not configured')
  // Refresh the cover before removing the image so a deleted photo is never the cover.
  const remaining = (await fetchListingImages(image.listingId)).filter(
    (item) => item.id !== image.id,
  )
  const { error: coverError } = await supabase
    .from('marketplace_listings')
    .update({ cover_image_path: remaining[0]?.storagePath ?? null })
    .eq('id', image.listingId)
    .eq('cover_image_path', image.storagePath)
  if (coverError) throw coverError
  const { error: storageError } = await supabase.storage
    .from('listing-images')
    .remove([image.storagePath])
  if (storageError) throw storageError
  const { error } = await supabase.from('listing_images').delete().eq('id', image.id)
  if (error) throw error
}

export function getListingImageUrl(storagePath: string): string {
  if (!supabase) return ''
  const { data } = supabase.storage.from('listing-images').getPublicUrl(storagePath)
  return data.publicUrl
}

export async function fetchSellerPublicProfile(
  sellerId: string,
): Promise<SellerPublicProfile | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('business_profiles')
    .select(
      'id, business_name, category, service_area, offerings, booking_model, availability_notes, total_sales, total_review_count, total_rating_sum, member_since, logo_path',
    )
    .eq('id', sellerId)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    const { data: social, error: socialError } = await supabase
      .from('social_profiles')
      .select('id,display_name,handle')
      .eq('id', sellerId)
      .maybeSingle()
    if (socialError) throw socialError
    if (!social) return null
    return {
      id: social.id,
      businessName: social.display_name || social.handle || 'Flow seller',
      category: '',
      serviceArea: '',
      offerings: [],
      bookingModel: '',
      availabilityNotes: '',
      totalSales: 0,
      totalReviewCount: 0,
      totalRatingSum: 0,
      memberSince: null,
      logoPath: null,
    }
  }
  const r = data as Record<string, unknown>
  return {
    id: r.id as string,
    businessName: (r.business_name as string) ?? '',
    category: (r.category as string) ?? '',
    serviceArea: (r.service_area as string) ?? '',
    offerings: (r.offerings as string[]) ?? [],
    bookingModel: (r.booking_model as string) ?? '',
    availabilityNotes: (r.availability_notes as string) ?? '',
    totalSales: (r.total_sales as number) ?? 0,
    totalReviewCount: (r.total_review_count as number) ?? 0,
    totalRatingSum: (r.total_rating_sum as number) ?? 0,
    memberSince: (r.member_since as string | null) ?? null,
    logoPath: (r.logo_path as string | null) ?? null,
  }
}

export async function fetchListingsByProject(projectId: string) {
  if (!supabase) return []
  const { data: links, error } = await supabase
    .from('listing_money_links')
    .select('listing_id')
    .eq('project_id', projectId)
  if (error) throw error
  if (!links?.length) return []
  const result = await supabase
    .from('marketplace_listings')
    .select('*')
    .in(
      'id',
      links.map((l) => l.listing_id),
    )
    .order('created_at', { ascending: false })
  if (result.error) throw result.error
  return result.data ?? []
}

export async function hasPurchasedListing(listingId: string): Promise<boolean> {
  if (!supabase) return false
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return false
  const { data, error } = await supabase
    .from('commerce_order_items')
    .select('order_id, commerce_orders!inner(id, status,buyer_profile_id,payment_provider)')
    .eq('commerce_orders.buyer_profile_id', auth.user.id)
    .neq('commerce_orders.payment_provider', 'mock')
    .eq('listing_id', listingId)
    .in('commerce_orders.status', ['paid', 'fulfilled'])
    .limit(1)
    .maybeSingle()
  if (error) return false
  return data !== null
}

export async function updateListingPublished(listingId: string, isPublished: boolean) {
  return optimisticWrite(
    'listing:' + listingId,
    [
      editRows(
        ['project-listings', 'business-listings', 'managed-listings', 'listing'],
        listingId,
        {
          is_published: isPublished,
        },
      ),
    ],
    async () => {
      if (!supabase) throw new Error('Supabase is not configured.')
      const { error } = await supabase
        .from('marketplace_listings')
        .update({ is_published: isPublished })
        .eq('id', listingId)
      if (error) throw error
    },
  )
}

export type ManagedListing = Pick<
  ListingDetail,
  'id' | 'title' | 'kind' | 'price_label' | 'is_published' | 'workspace_project_id'
>
/** Only table columns; descriptions, template payloads and photos load on expansion. */
export async function fetchManagedListings(ownerId: string): Promise<ManagedListing[]> {
  if (!supabase) return []
  const [items, links] = await Promise.all([
    (async () => {
      const rows: Omit<ManagedListing, 'workspace_project_id'>[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await supabase!
          .from('marketplace_listings')
          .select('id,title,kind,price_label,is_published')
          .eq('owner_id', ownerId)
          .order('created_at', { ascending: false })
          .order('id')
          .range(start, start + 499)
        if (error) throw error
        rows.push(...(data as typeof rows))
        if (data.length < 500) return rows
      }
    })(),
    (async () => {
      const rows: { listing_id: string; project_id: string | null }[] = []
      for (let start = 0; ; start += 500) {
        const { data, error } = await supabase!
          .from('listing_money_links')
          .select('listing_id,project_id')
          .eq('owner_id', ownerId)
          .order('listing_id')
          .range(start, start + 499)
        if (error) throw error
        rows.push(...data)
        if (data.length < 500) return rows
      }
    })(),
  ])
  const projects = new Map(links.map((link) => [link.listing_id, link.project_id]))
  return items.map((item) => ({ ...item, workspace_project_id: projects.get(item.id) ?? null }))
}

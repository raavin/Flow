import { browseFlow, publicPrice, validPublicId, type PublicListing } from './public-browse'
import type { ListingDetail } from './marketplace'

/** Only fields shown to a buyer. Account-only fields are never added to the guest DTO. */
export type ListingDisplay = Pick<
  ListingDetail,
  | 'id'
  | 'owner_id'
  | 'title'
  | 'summary'
  | 'kind'
  | 'category'
  | 'price_label'
  | 'price_cents'
  | 'currency_code'
  | 'pricing_mode'
  | 'seller_type'
  | 'delivery_method'
  | 'item_condition'
  | 'cover_image_path'
  | 'location_label'
  | 'description'
  | 'return_policy'
  | 'fulfillment_days_min'
  | 'fulfillment_days_max'
  | 'fulfillment_notes'
  | 'review_count'
  | 'rating_sum'
  | 'is_published'
> & {
  template_payload?: ListingDetail['template_payload']
  photos?: ListingPhoto[]
}
export type ListingPhoto = { id: string; storagePath: string; altText: string }

export function listingPhotos(photos: ListingPhoto[], cover: string | null, title: string) {
  const result: ListingPhoto[] = []
  const paths = new Set<string>()
  // A cover may exist without a separate photo row (older listings).
  for (const photo of [
    ...(cover ? [{ id: cover, storagePath: cover, altText: title }] : []),
    ...photos,
  ]) {
    if (!photo.storagePath || paths.has(photo.storagePath)) continue
    paths.add(photo.storagePath)
    result.push(photo)
  }
  return result
}

export async function fetchPublicListingDetail(id: string): Promise<ListingDisplay | null> {
  if (!validPublicId(id)) return null
  const item = (await browseFlow<PublicListing>('listings', { id }))[0]
  if (!item) return null
  return {
    id: item.id,
    owner_id: item.seller_id || '',
    title: item.title,
    summary: item.summary,
    kind: item.kind as ListingDetail['kind'],
    category: item.category,
    price_label: publicPrice(item),
    price_cents: item.price_cents,
    currency_code: item.currency_code,
    pricing_mode: item.pricing_mode as ListingDetail['pricing_mode'],
    seller_type: item.seller_type ?? 'personal',
    delivery_method: (item.delivery_method ?? 'arrange') as ListingDetail['delivery_method'],
    item_condition: (item.item_condition ?? 'not_applicable') as ListingDetail['item_condition'],
    cover_image_path: item.cover,
    location_label: item.location,
    description: item.description ?? '',
    return_policy: item.return_policy ?? '',
    fulfillment_notes: item.fulfillment_notes ?? '',
    fulfillment_days_min: item.fulfillment_days_min ?? null,
    fulfillment_days_max: item.fulfillment_days_max ?? null,
    review_count: item.rating_count,
    rating_sum: item.rating_sum,
    is_published: true,
    photos: (item.photos ?? []).map((photo) => ({
      id: photo.path,
      storagePath: photo.path,
      altText: photo.alt,
    })),
  }
}

import { beforeEach, expect, it, vi } from 'vitest'
const mocks = vi.hoisted(() => ({ from: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: { from: mocks.from } }))
import { fetchListingReviews, fetchSellerReviews } from './reviews'

beforeEach(() => mocks.from.mockReset())
it('resolves reviewers from public identity fields without an invalid private-profile join', async () => {
  const people = { select: vi.fn(), in: vi.fn().mockResolvedValue({ data: [{ id: 'alice', handle: 'alice', display_name: 'Alice' }], error: null }) }
  people.select.mockReturnValue(people)
  const reviews = { select: vi.fn(), eq: vi.fn(), order: vi.fn(), limit: vi.fn(), then: (resolve: (value: unknown) => unknown) => Promise.resolve(resolve({ data: [
    { id: 'review-1', reviewer_id: 'alice', body: 'Useful', rating: 5 },
    { id: 'review-2', reviewer_id: 'alice', body: 'Clear', rating: 4 },
  ], error: null })) }
  for (const method of ['select', 'eq', 'order', 'limit'] as const) reviews[method].mockReturnValue(reviews)
  mocks.from.mockImplementation((table: string) => table === 'listing_reviews' ? reviews : people)
  const listing = await fetchListingReviews('listing')
  expect(listing.map((review) => review.reviewerDisplayName)).toEqual(['Alice', 'Alice'])
  expect(people.select).toHaveBeenCalledWith('id,handle,display_name')
  expect(people.in).toHaveBeenCalledWith('id', ['alice'])
  expect(reviews.select.mock.calls[0][0]).not.toMatch(/social_profiles|avatar_path/)
  expect(await fetchSellerReviews('seller')).toHaveLength(2)
  expect(reviews.limit).toHaveBeenCalledWith(6)
})

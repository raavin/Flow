// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const buyer = randomUUID(), seller = randomUUID(), stranger = randomUUID()
const listing = randomUUID(), otherListing = randomUUID(), order = randomUUID(), review = randomUUID()
async function as(id: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('set role authenticated')
}
async function insert(patch: Record<string, unknown> = {}) {
  const r = { id: review, listing_id: listing, order_id: order, reviewer_id: buyer, seller_id: seller, rating: 4, body: 'Useful', ...patch }
  return db.query(`insert into listing_reviews(${Object.keys(r).join(',')}) values(${Object.keys(r).map((_, i) => '$' + (i+1)).join(',')})`, Object.values(r))
}
beforeAll(async () => {
  await db.exec(`create role authenticated; create role anon; create schema auth; create schema flow_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated;
    create table profiles(id uuid primary key,created_at timestamptz default now());
    create table business_profiles(id uuid primary key,total_sales integer default 0,total_review_count integer default 0,total_rating_sum integer default 0,member_since date);
    create table marketplace_listings(id uuid primary key,owner_id uuid,review_count integer default 0,rating_sum integer default 0);
    create table commerce_orders(id uuid primary key,buyer_profile_id uuid,status text,payment_provider text);
    create table commerce_order_items(order_id uuid,listing_id uuid,seller_profile_id uuid);
    create table conversation_threads(id uuid primary key);
    create table messages(id uuid primary key,message_type text);`)
  const dir = new URL('../../../../supabase/migrations/', import.meta.url)
  for (const suffix of ['_marketplace_reviews.sql', '_review_integrity.sql']) {
    await db.exec(readFileSync(new URL(readdirSync(dir).find(f => f.endsWith(suffix))!, dir), 'utf8'))
  }
  await db.exec('grant select,insert,update on listing_reviews to authenticated; grant select,update on marketplace_listings,business_profiles to authenticated;')
  await db.query('insert into profiles(id) values($1),($2),($3)', [buyer,seller,stranger])
  await db.query('insert into business_profiles(id) values($1)', [seller])
  await db.query('insert into marketplace_listings(id,owner_id) values($1,$2),($3,$2)', [listing,seller,otherListing])
  await db.query("insert into commerce_orders values($1,$2,'fulfilled','manual')", [order,buyer])
  await db.query('insert into commerce_order_items values($1,$2,$3)', [order,listing,seller])
}, 30000)
afterAll(() => db.close())
it('rejects fake purchases, foreign buyers, other listings and forged seller responses', async () => {
  await as(stranger)
  await expect(insert({ reviewer_id: stranger })).rejects.toThrow('completed purchase')
  await as(buyer)
  await expect(insert({ order_id: null })).rejects.toThrow('completed purchase')
  await expect(insert({ listing_id: otherListing })).rejects.toThrow('completed purchase')
  await expect(insert({ seller_id: buyer })).rejects.toThrow('completed purchase')
  await expect(insert({ response_body: 'Fake seller reply' })).rejects.toThrow('Invalid review fields')
  await expect(insert({ is_visible: false })).rejects.toThrow('Invalid review fields')
  for (const [status,provider] of [['placed','manual'],['fulfilled','mock']]) {
    await db.exec('reset role')
    await db.query('update commerce_orders set status=$1,payment_provider=$2', [status,provider])
    await as(buyer)
    await expect(insert()).rejects.toThrow('completed purchase')
  }
  await db.exec('reset role')
  await db.exec("update commerce_orders set status='fulfilled',payment_provider='manual'")
})
it('allows a real review and seller reply while keeping rating and purchase immutable', async () => {
  await as(buyer)
  await insert()
  await db.query('update listing_reviews set body=$1 where id=$2', ['Updated review',review])
  await expect(db.query('update listing_reviews set listing_id=$1 where id=$2', [otherListing,review])).rejects.toThrow('identity')
  await as(seller)
  await expect(db.query('update marketplace_listings set rating_sum=500,review_count=100 where id=$1',[listing])).rejects.toThrow('maintained by Flow')
  await expect(db.query('update business_profiles set total_sales=999 where id=$1',[seller])).rejects.toThrow('maintained by Flow')
  await expect(db.query('update listing_reviews set rating=5 where id=$1', [review])).rejects.toThrow('only change their response')
  await expect(db.query('update listing_reviews set is_visible=false where id=$1', [review])).rejects.toThrow('identity')
  await db.query('update listing_reviews set response_body=$1 where id=$2', ['Thank you',review])
  const rows = (await db.query<{ rating: number; body: string; response_body: string; response_at: string }>('select rating,body,response_body,response_at from listing_reviews')).rows
  expect(rows[0]).toMatchObject({ rating:4,body:'Updated review',response_body:'Thank you' })
  expect(rows[0].response_at).toBeTruthy()
  await as(buyer)
  await db.query('update listing_reviews set body=$1 where id=$2', ['After response',review])
  expect((await db.query<{ body: string }>('select body from listing_reviews')).rows[0].body).toBe('Updated review')
  expect((await db.query('select rating_sum,review_count from marketplace_listings where id=$1',[listing])).rows).toEqual([{ rating_sum:4,review_count:1 }])
})

// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const alice = '00000000-0000-0000-0000-000000000001',
  bob = '00000000-0000-0000-0000-000000000002'
const project = '10000000-0000-0000-0000-000000000001',
  otherProject = '10000000-0000-0000-0000-000000000002'
let listing: string
async function as(id: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('set role authenticated')
}
async function save(
  overrides: Record<string, unknown> = {},
  id: string | null = null,
  projectId: string | null = null,
) {
  const result = await db.query<{ id: string }>(
    'select save_marketplace_offer($1::jsonb,$2,$3) as id',
    [
      JSON.stringify({
        title: 'Desk',
        summary: 'A second-hand desk.',
        kind: 'product',
        pricing_mode: 'fixed',
        price_cents: 2500,
        is_published: true,
        ...overrides,
      }),
      id,
      projectId,
    ],
  )
  return result.rows[0].id
}
beforeAll(async () => {
  await db.exec(`create role authenticated;create role anon;create role service_role;create schema auth;create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to authenticated,anon;
 create table profiles(id uuid primary key);create table projects(id uuid primary key,owner_id uuid references profiles,title text,project_kind text default 'general');
 create table marketplace_listings(id uuid primary key default gen_random_uuid(),owner_id uuid references profiles,kind text not null constraint marketplace_listings_kind_check check(kind in('template','service','product')),title text,category text,summary text,description text,price_label text,price_cents integer default 0 check(price_cents>=0),currency_code text default 'AUD',tax_rate_basis_points integer default 1000,workspace_project_id uuid references projects,location_label text,fulfillment_notes text,return_policy text,template_payload jsonb default '{}',is_published boolean default true,created_at timestamptz default now());
 create table commerce_orders(id uuid primary key default gen_random_uuid(),buyer_profile_id uuid,payment_provider text default 'mock',payment_reference text);
 create table commerce_order_items(id uuid primary key default gen_random_uuid());
 create function link_order_payment(p_order_id uuid,p_provider text,p_reference text) returns void language plpgsql security definer as $$begin update commerce_orders set payment_provider=p_provider,payment_reference=p_reference where id=p_order_id and buyer_profile_id=auth.uid();end;$$;
 grant all on commerce_orders,commerce_order_items to authenticated,anon;
 create table cart_items(id uuid primary key default gen_random_uuid(),owner_id uuid references profiles,listing_id uuid references marketplace_listings,linked_project_id uuid references projects,quantity integer default 1,status text default 'draft',booking_note text,booking_date timestamptz,created_at timestamptz default now());
 create table financial_transactions(id uuid primary key default gen_random_uuid(),profile_id uuid references profiles,linked_listing_id uuid references marketplace_listings,direction text,total_cents integer);
 create schema storage;create table storage.objects(bucket_id text,name text,owner uuid);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant insert,select on storage.objects to authenticated;create policy "Authenticated users can upload listing images" on storage.objects for insert to authenticated with check(auth.uid() is not null);
 create table listing_images(id uuid primary key default gen_random_uuid(),listing_id uuid references marketplace_listings);
 alter table listing_images enable row level security;create policy "Public can read listing images" on listing_images for select using(true);
 alter table marketplace_listings enable row level security;create policy listings_public on marketplace_listings for select using(is_published);create policy listings_owner on marketplace_listings for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 alter table cart_items enable row level security;create policy cart_owner on cart_items for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 alter table financial_transactions enable row level security;create policy money_owner on financial_transactions for all to authenticated using(profile_id=auth.uid()) with check(profile_id=auth.uid());
 grant select,insert,update,delete on marketplace_listings,cart_items,financial_transactions to authenticated;grant select on projects,listing_images to authenticated;grant select on marketplace_listings,listing_images to anon;`)
  await db.query('insert into profiles values($1),($2)', [alice, bob])
  await db.query('insert into projects(id,owner_id,title) values($1,$2,$3),($4,$5,$6)', [
    project,
    alice,
    'Private project',
    otherProject,
    bob,
    'Other project',
  ])
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261128213629_marketplace_offers_money.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261128213909_restrict_manual_payment_links.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.query('insert into commerce_orders(id,buyer_profile_id) values($1,$2)', [project, alice])
  await as(alice)
  listing = await save({}, null, project)
}, 30000)
afterAll(() => db.close())
it('keeps project and money associations private and does not change a project type', async () => {
  await as(alice)
  expect(
    (await db.query('select project_id from listing_money_links where listing_id=$1', [listing]))
      .rows,
  ).toEqual([{ project_id: project }])
  expect((await db.query('select project_kind from projects where id=$1', [project])).rows).toEqual(
    [{ project_kind: 'general' }],
  )
  await as(bob)
  expect((await db.query('select * from listing_money_links')).rows).toEqual([])
  expect(
    (await db.query('select workspace_project_id from marketplace_listings where id=$1', [listing]))
      .rows,
  ).toEqual([{ workspace_project_id: null }])
  await expect(save({}, listing)).rejects.toThrow('not owned by you')
  await expect(
    db.query('insert into listing_money_links(listing_id,owner_id,project_id) values($1,$2,$3)', [
      listing,
      bob,
      otherProject,
    ]),
  ).rejects.toThrow(/row-level security/)
})
it('rejects a foreign project and rolls back the whole listing save', async () => {
  await as(alice)
  const before = (await db.query('select count(*) from marketplace_listings')).rows
  await expect(save({}, null, otherProject)).rejects.toThrow('Choose a project you own')
  expect((await db.query('select count(*) from marketplace_listings')).rows).toEqual(before)
  await expect(
    db.query('update marketplace_listings set workspace_project_id=$1 where id=$2', [
      project,
      listing,
    ]),
  ).rejects.toThrow(/marketplace_project_is_private/)
})
it('supports all offer types, free goods, quoted work and numeric prices', async () => {
  await as(alice)
  for (const kind of ['product', 'digital', 'experience', 'template', 'service'])
    await save({ kind, pricing_mode: 'free', price_cents: 0 })
  const quote = await save({ pricing_mode: 'quote', price_cents: 0 })
  expect(
    (await db.query('select price_label from marketplace_listings where id=$1', [quote])).rows,
  ).toEqual([{ price_label: 'Price on request' }])
  await expect(save({ pricing_mode: 'free', price_cents: 100 })).rejects.toThrow(
    /marketplace_price_matches_mode/,
  )
  await expect(save({ pricing_mode: 'fixed', price_cents: 0 })).rejects.toThrow(
    /marketplace_price_matches_mode/,
  )
  await expect(save({ price_cents: 1.2 })).rejects.toThrow()
})
it('drafts stay private and publishing requires a description through the save API', async () => {
  await as(alice)
  const draft = await save({ is_published: false, summary: '' })
  await as(bob)
  expect((await db.query('select id from marketplace_listings where id=$1', [draft])).rows).toEqual(
    [],
  )
  await as(alice)
  await expect(save({ summary: '' }, draft)).rejects.toThrow('Add a description')
})
it('saving an item twice does not add quantity, create an order or record money', async () => {
  await as(bob)
  const a = await db.query('select save_marketplace_item($1) as id', [listing])
  const b = await db.query('select save_marketplace_item($1) as id', [listing])
  expect(b.rows).toEqual(a.rows)
  expect((await db.query('select quantity from cart_items')).rows).toEqual([{ quantity: 1 }])
  expect((await db.query('select * from financial_transactions')).rows).toEqual([])
  await expect(db.query('select save_marketplace_item($1,$2)', [listing, project])).rejects.toThrow(
    'Choose a project you own',
  )
})
it('cannot claim income against another person’s listing or read their income', async () => {
  await as(bob)
  await expect(
    db.query(
      "insert into financial_transactions(profile_id,linked_listing_id,direction,total_cents) values($1,$2,'in',2500)",
      [bob, listing],
    ),
  ).rejects.toThrow('own listings')
  await as(alice)
  await db.query(
    "insert into financial_transactions(profile_id,linked_listing_id,direction,total_cents) values($1,$2,'in',2500)",
    [alice, listing],
  )
  await as(bob)
  expect((await db.query('select * from financial_transactions')).rows).toEqual([])
})

it('restricts image uploads to the seller’s own listing folder', async () => {
  await as(bob)
  await expect(
    db.query("insert into storage.objects(bucket_id,name,owner) values('listing-images',$1,$2)", [
      listing + '/photo.jpg',
      bob,
    ]),
  ).rejects.toThrow(/row-level security/)
  await as(alice)
  await db.query(
    "insert into storage.objects(bucket_id,name,owner) values('listing-images',$1,$2)",
    [listing + '/photo.jpg', alice],
  )
  await expect(
    db.query(
      "insert into storage.objects(bucket_id,name,owner) values('listing-images','not-a-listing/photo.jpg',$1)",
      [alice],
    ),
  ).rejects.toThrow(/row-level security/)
})

it('prevents buyers from claiming a payment provider for an unverified order', async () => {
  await as(alice)
  await expect(
    db.query("select link_order_payment($1,'stripe','claimed-reference')", [project]),
  ).rejects.toThrow(/permission denied/)
  await expect(
    db.query("update commerce_orders set payment_provider='stripe' where id=$1", [project]),
  ).rejects.toThrow(/permission denied/)
  expect(
    (await db.query('select payment_provider from commerce_orders where id=$1', [project])).rows,
  ).toEqual([{ payment_provider: 'mock' }])
  expect(
    (
      await db.query(
        "select has_function_privilege('anon','link_order_payment(uuid,text,text)','execute') as allowed",
      )
    ).rows,
  ).toEqual([{ allowed: false }])
})

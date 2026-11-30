// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const alice = '00000000-0000-0000-0000-000000000001',
  bob = '00000000-0000-0000-0000-000000000002'
const root = '10000000-0000-0000-0000-000000000001',
  secret = '10000000-0000-0000-0000-000000000002',
  old = '10000000-0000-0000-0000-000000000003',
  reply = '10000000-0000-0000-0000-000000000004'
const listing = '20000000-0000-0000-0000-000000000001',
  draft = '20000000-0000-0000-0000-000000000002',
  calendar = '30000000-0000-0000-0000-000000000001'
async function as(id: string | null) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ''])
  await db.exec('set role ' + (id ? 'authenticated' : 'anon'))
}
async function browse(kind: string, options: Record<string, unknown> = {}) {
  return (
    await db.query<{ data: Record<string, unknown>[] }>('select browse_flow($1,$2) as data', [
      kind,
      JSON.stringify(options),
    ])
  ).rows[0].data
}
beforeAll(async () => {
  await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema public,auth,storage to anon,authenticated;
 create table profiles(id uuid primary key);
 create table social_profiles(id uuid primary key references profiles,handle text,display_name text,bio text default '',is_private boolean default false);
 create table business_profiles(id uuid primary key,business_name text,category text,service_area text,internal_secret text);
 create table projects(id uuid primary key default gen_random_uuid(),owner_id uuid,title text);
 create table social_preferences(user_id uuid,subject_id uuid,blocked boolean,muted boolean);
 create function public.social_blocked(p_subject uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.social_preferences where blocked and ((user_id=auth.uid() and subject_id=p_subject) or (subject_id=auth.uid() and user_id=p_subject)))$$;
 create table posts(id uuid primary key default gen_random_uuid(),author_id uuid references profiles,body text,visibility text,content_kind text default 'note',review_state text default 'clear',reply_to_post_id uuid references posts,quote_post_id uuid references posts,linked_project_id uuid,is_promoted boolean default false,metadata jsonb default '{}',created_at timestamptz default now());
 create table post_media(id uuid primary key default gen_random_uuid(),post_id uuid references posts,owner_id uuid,storage_path text,sort_order integer default 0);
 create table post_engagements(id uuid primary key default gen_random_uuid(),post_id uuid references posts,user_id uuid,liked boolean default false,reposted boolean default false,bookmarked boolean default false,created_at timestamptz default now(),unique(post_id,user_id));
 create table social_follows(follower_id uuid,followee_id uuid);
 create table topics(id uuid primary key default gen_random_uuid(),slug text,label text);
 create table post_topics(post_id uuid references posts,topic_id uuid references topics);
 create table topic_subscriptions(user_id uuid,topic_id uuid);
 create table marketplace_listings(id uuid primary key default gen_random_uuid(),owner_id uuid,title text,summary text default '',description text default '',kind text default 'product',seller_type text default 'personal',category text default '',price_label text default '',price_cents integer default 0,currency_code text default 'AUD',pricing_mode text default 'free',cover_image_path text,location_label text default '',created_at timestamptz default now(),review_count integer default 0,rating_sum integer default 0,is_published boolean default false,delivery_method text default 'arrange',item_condition text default 'used',return_policy text default '',fulfillment_notes text default '',fulfillment_days_min integer,fulfillment_days_max integer,workspace_project_id uuid,template_payload jsonb,commerce_metadata jsonb);
 create table dm_messages(id uuid primary key default gen_random_uuid(),thread_id uuid,created_at timestamptz default now());
 create table listing_images(id uuid primary key default gen_random_uuid(),listing_id uuid references marketplace_listings,storage_path text,alt_text text default '',sort_order integer default 0);
 create table listing_reviews(id uuid primary key default gen_random_uuid(),listing_id uuid references marketplace_listings,rating integer,body text,response_body text,created_at timestamptz default now(),is_visible boolean default true,order_id uuid,reviewer_id uuid);
 create table cart_items(id uuid primary key default gen_random_uuid(),owner_id uuid,listing_id uuid references marketplace_listings,linked_project_id uuid,quantity integer default 1,status text default 'draft',created_at timestamptz default now(),booking_note text,booking_date timestamptz);
 create table calendar_events(id uuid primary key default gen_random_uuid(),owner_id uuid,title text,starts_at timestamptz,ends_at timestamptz,is_all_day boolean default false,timezone text default 'UTC',notes text,location text);
 create table financial_transactions(id uuid primary key default gen_random_uuid(),profile_id uuid,amount integer);
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
 alter table listing_images enable row level security;alter table posts enable row level security;alter table post_media enable row level security;alter table post_engagements enable row level security;alter table cart_items enable row level security;alter table calendar_events enable row level security;alter table financial_transactions enable row level security;alter table marketplace_listings enable row level security;alter table storage.objects enable row level security;
 create function public.can_read_post(p_id uuid) returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and exists(select 1 from public.posts p where p.id=p_id and (p.visibility='public' or p.author_id=auth.uid()))$$;
 create policy posts_read on posts for select to authenticated using(can_read_post(id));create policy posts_write on posts for all to authenticated using(author_id=auth.uid()) with check(author_id=auth.uid());
 create policy post_media_write_own on post_media for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 create policy engagement_read on post_engagements for select to authenticated using(can_read_post(post_id));create policy engagement_write on post_engagements for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
 create policy cart_owner on cart_items for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());create policy calendar_owner on calendar_events for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 create policy money_owner on financial_transactions for all using(profile_id=auth.uid()) with check(profile_id=auth.uid());
 create policy listings_read on marketplace_listings for select using(is_published or owner_id=auth.uid());create policy listings_owner on marketplace_listings for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 grant select,insert,update,delete on all tables in schema public to anon,authenticated;grant select on storage.objects to anon,authenticated;
 `)
  const offer = readFileSync(
    new URL(
      '../../../../supabase/migrations/20261128213629_marketplace_offers_money.sql',
      import.meta.url,
    ),
    'utf8',
  )
  await db.exec(
    offer.slice(
      offer.indexOf('create function public.save_marketplace_item'),
      offer.indexOf("-- A seller's record"),
    ),
  )
  await db.query('insert into profiles values($1),($2)', [alice, bob])
  await db.query(
    "insert into social_profiles(id,handle,display_name,bio) values($1,'alice','Alice','A public biography'),($2,'bob','Bob','Other biography')",
    [alice, bob],
  )
  await db.query(
    "insert into posts(id,author_id,body,visibility) values($1,$2,'Previously members only','public')",
    [old, alice],
  )
  await db.query(
    'insert into post_engagements(post_id,user_id,liked,bookmarked) values($1,$2,true,true)',
    [old, alice],
  )
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261130004154_public_browsing.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261130034056_listing_details_and_message_delivery.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.exec(
    readFileSync(
      new URL('../../../../supabase/migrations/20261130082305_reflow.sql', import.meta.url),
      'utf8',
    ),
  )
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261130084240_controlled_discovery.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.exec(readFileSync(new URL('../../../../supabase/migrations/20261201000000_mono_dark_theme.sql',import.meta.url),'utf8'))
  await db.query(
    "insert into posts(id,author_id,body,visibility,web_public,metadata) values($1,$2,'A public idea','public',true,'{\"privateProjectNote\":\"never expose\"}'),($3,$2,'Secret','private',true,'{}'),($4,$2,'Public reply','public',true,'{}')",
    [root, alice, secret, reply],
  )
  await db.query('update posts set reply_to_post_id=$1,quote_post_id=$2 where id=$3', [
    root,
    secret,
    reply,
  ])
  await db.query(
    "insert into marketplace_listings(id,owner_id,title,is_published,workspace_project_id,template_payload,commerce_metadata) values($1,$2,'Public desk',true,$3,'{\"private\":true}','{\"cost\":999}'),($4,$2,'Private draft',false,null,null,null)",
    [listing, alice, calendar, draft],
  )
  await db.query(
    "insert into calendar_events(id,owner_id,title,starts_at,ends_at,notes,location) values($1,$2,'Private meeting','2026-12-10T01:00Z','2026-12-10T02:00Z','Private meeting URL and notes','Secret room')",
    [calendar, alice],
  )
  await db.query(
    "insert into storage.objects(bucket_id,name) values('post-media',$1),('post-media',$2),('expense-receipts',$3)",
    [alice + '/public.jpg', alice + '/private.jpg', alice + '/receipt.jpg'],
  )
  await db.query(
    'insert into post_media(post_id,owner_id,storage_path) values($1,$2,$3),($4,$2,$5)',
    [root, alice, alice + '/public.jpg', secret, alice + '/private.jpg'],
  )
}, 30000)
afterAll(() => db.close())
it('filters and sorts listings before paging, with quote prices last and no duplicate pages', async () => {
  await db.exec('reset role; begin')
  try {
    await db.query(
      `insert into marketplace_listings(owner_id,title,summary,is_published,pricing_mode,price_cents,review_count,rating_sum)
      select $1, 'Pagination test '||n, 'Red chair', true,
        case when n=27 then 'quote' when n=1 then 'free' else 'fixed' end,
        case when n in (1,27) then 0 else n*100 end, 2, (n%5+1)*2
      from generate_series(1,27) n`,
      [alice],
    )
    await as(null)
    const first = await browse('listings', {
      q: 'pagination test',
      sort: 'price_asc',
      limit: 24,
    })
    const second = await browse('listings', {
      q: 'pagination test',
      sort: 'price_asc',
      limit: 24,
      page: 1,
    })
    expect(first).toHaveLength(24)
    expect(second).toHaveLength(3)
    expect(new Set([...first, ...second].map((row) => row.id)).size).toBe(27)
    expect(first[0].pricing_mode).toBe('free')
    expect(second.at(-1)?.pricing_mode).toBe('quote')
    const descending = await browse('listings', {
      q: 'chair red pagination',
      sort: 'price_desc',
      limit: 24,
    })
    expect(descending[0].price_cents).toBe(2600)
    expect(await browse('listings', { q: 'pagination test', freeOnly: true })).toHaveLength(1)
    const rated = await browse('listings', {
      q: 'pagination test',
      sort: 'rating',
      limit: 24,
    })
    const ratings = rated.map((row) => Number(row.rating_sum) / Number(row.rating_count))
    expect(ratings).toEqual([...ratings].sort((a, b) => b - a))
    expect(await browse('listings', { q: "pagination' OR true --" })).toEqual([])
    expect(await browse('listings', { q: 'pagination test', limit: 1000 })).toHaveLength(24)
  } finally {
    await db.exec('reset role; rollback')
  }
})
it('does not publish a private seller name or include full details in browse cards', async () => {
  await db.exec('reset role; begin')
  try {
    await db.query('update social_profiles set is_private=true where id=$1', [alice])
    await as(null)
    const card = (await browse('listings', { ids: [listing] }))[0]
    expect(card.seller_name).toBeNull()
    expect(card).not.toHaveProperty('photos')
    expect(card).not.toHaveProperty('fulfillment_notes')
  } finally {
    await db.exec('reset role; rollback')
  }
})
it('returns only web-published posts with an explicit field allowlist and hides private quotes', async () => {
  await as(null)
  const posts = await browse('posts')
  expect(posts.map((p) => p.id)).toEqual([root])
  expect(JSON.stringify(posts)).not.toMatch(/privateProjectNote|linked_project|metadata|bookmarked/)
  expect(await browse('posts', { id: secret })).toEqual([])
  const replies = await browse('posts', { parent: root })
  expect(replies[0].quote).toBeNull()
  expect(await browse('posts', { id: old })).toEqual([])
})
it('denies raw tables, all writes and authenticated functions to visitors', async () => {
  await as(null)
  for (const table of [
    'posts',
    'social_profiles',
    'marketplace_listings',
    'cart_items',
    'financial_transactions',
    'calendar_events',
    'browsing_preferences',
    'post_bookmarks',
    'public_events',
  ])
    await expect(db.query(`select * from ${table}`)).rejects.toThrow(/permission denied/)
  await expect(db.query("select merge_visitor_state('{}','{}','{}','{}')")).rejects.toThrow(
    /permission denied/,
  )
  await expect(db.query('select add_public_event_to_calendar($1)', [root])).rejects.toThrow(
    /permission denied/,
  )
  await expect(
    db.query("insert into posts(author_id,body,visibility) values($1,'bad','public')", [alice]),
  ).rejects.toThrow(/permission denied/)
})
it('never exposes drafts, private listing metadata or private media', async () => {
  await as(null)
  const rows = await browse('listings', { id: listing })
  expect(rows[0].title).toBe('Public desk')
  expect(rows[0]).toMatchObject({
    seller_type: 'personal',
    fulfillment_notes: '',
    fulfillment_days_min: null,
    fulfillment_days_max: null,
  })
  expect(JSON.stringify(rows)).not.toMatch(
    /commerce_metadata|workspace_project_id|template_payload|cost/,
  )
  expect(await browse('listings', { id: draft })).toEqual([])
  expect((await db.query('select name from storage.objects')).rows).toEqual([
    { name: alice + '/public.jpg' },
  ])
})
it('checks every ancestor and removes public access when any parent becomes private', async () => {
  await as(alice)
  await db.query("update posts set visibility='private' where id=$1", [root])
  await as(null)
  expect(await browse('posts', { id: reply })).toEqual([])
  expect((await db.query('select name from storage.objects')).rows).toEqual([])
  await as(alice)
  await db.query("update posts set visibility='public',web_public=true where id=$1", [root])
})
it('hides private profiles and their public posts', async () => {
  await db.exec('reset role')
  await db.query('update social_profiles set is_private=true where id=$1', [alice])
  await as(null)
  expect(await browse('people', { id: alice })).toEqual([])
  expect(await browse('posts')).toEqual([])
  await db.exec('reset role')
  await db.query('update social_profiles set is_private=false where id=$1', [alice])
})
it('merges saves idempotently, preserves reactions and keeps bookmarks private', async () => {
  await as(alice)
  const args = [
    [root],
    [listing],
    JSON.stringify({ theme: 'clean', showReviews: false, secret: 'drop' }),
  ]
  await db.query('select merge_visitor_state($1,$2,$3)', args)
  await db.query('select merge_visitor_state($1,$2,$3)', args)
  expect((await db.query('select post_id from post_bookmarks order by post_id')).rows).toEqual([
    { post_id: root },
    { post_id: old },
  ])
  expect((await db.query('select listing_id from cart_items')).rows).toHaveLength(1)
  expect((await db.query('select preferences from browsing_preferences')).rows).toEqual([
    { preferences: { theme: 'clean', showReviews: false } },
  ])
  expect(
    (await db.query('select liked,bookmarked from post_engagements where post_id=$1', [old])).rows,
  ).toEqual([{ liked: true, bookmarked: false }])
  await as(bob)
  expect((await db.query('select * from post_bookmarks')).rows).toEqual([])
  expect((await db.query('select * from browsing_preferences')).rows).toEqual([])
  await expect(
    db.query('insert into post_bookmarks(user_id,post_id) values($1,$2)', [alice, root]),
  ).rejects.toThrow(/row-level security/)
})
it('publishes only a deliberate event copy and adds it to the current user calendar once', async () => {
  await as(alice)
  const r = await db.query<{ id: string }>(
    "insert into public_events(owner_id,source_event_id,source_occurrence,title,description,location,starts_at,ends_at,is_published) values($1,$2,'2026-12-10T01:00Z','Community meetup','Come along','Public park','2026-12-10T01:00Z','2026-12-10T02:00Z',true) returning id",
    [alice, calendar],
  )
  const id = r.rows[0].id
  await as(null)
  const events = await browse('events')
  expect(events[0].title).toBe('Community meetup')
  expect(JSON.stringify(events)).not.toMatch(
    /source_event|source_occurrence|Private meeting|Secret room/,
  )
  await as(bob)
  await expect(
    db.query(
      "insert into public_events(owner_id,source_event_id,source_occurrence,title,starts_at,ends_at) values($1,$2,now(),'bad',now(),now()+interval '1 hour')",
      [bob, calendar],
    ),
  ).rejects.toThrow(/row-level security/)
  const first = (await db.query<{ id: string }>('select add_public_event_to_calendar($1) id', [id]))
    .rows[0].id
  expect(
    (await db.query<{ id: string }>('select add_public_event_to_calendar($1) id', [id])).rows[0].id,
  ).toBe(first)
  expect(
    (await db.query('select owner_id,notes,location from calendar_events where id=$1', [first]))
      .rows,
  ).toEqual([{ owner_id: bob, notes: 'Come along', location: 'Public park' }])
  await as(alice)
  await db.query('update public_events set is_published=false where id=$1', [id])
  await as(null)
  expect(await browse('events', { id })).toEqual([])
})
it('paginates public content without duplicate rows and caps result sizes', async () => {
  await db.exec('reset role')
  for (let i = 0; i < 27; i++)
    await db.query(
      "insert into posts(author_id,body,visibility,web_public,created_at) values($1,'Page','public',true,'2026-01-01')",
      [alice],
    )
  await as(null)
  const first = await browse('posts')
  const next = await browse('posts', {
    before: first.at(-1)!.created_at,
    beforeId: first.at(-1)!.id,
  })
  expect(first).toHaveLength(12)
  expect(next).toHaveLength(12)
  expect(new Set([...first, ...next].map((p) => p.id)).size).toBe(24)
  expect((await browse('posts', { limit: 10000 })).length).toBe(24)
})
it('rejects an import when the authenticated account changed after it was queued', async () => {
  await as(bob)
  await expect(
    db.query('select merge_visitor_state($1,$2,$3,$4,$5)', [[root], [], {}, [], alice]),
  ).rejects.toThrow(/Account changed/)
  expect((await db.query('select * from post_bookmarks')).rows).toEqual([])
})
it('requires ownership of linked listings and hides a draft booking link', async () => {
  await as(alice)
  await expect(
    db.query(
      "insert into public_events(owner_id,source_event_id,source_occurrence,title,starts_at,ends_at,is_published,listing_id) values($1,$2,now(),'Draft link',now(),now()+interval '1 hour',true,$3)",
      [alice, calendar, draft],
    ),
  ).rejects.toThrow(/published listings/)
  const { rows } = await db.query<{ id: string }>(
    "insert into public_events(owner_id,source_event_id,source_occurrence,title,starts_at,ends_at,is_published,event_type,admission,listing_id) values($1,$2,now(),'Product launch',now(),now()+interval '1 hour',true,'launch','not_applicable',$3) returning id",
    [alice, calendar, listing],
  )
  await as(null)
  const event = (await browse('events', { id: rows[0].id }))[0]
  expect(event.event_type).toBe('launch')
  expect((event.listing as Record<string, unknown>).id).toBe(listing)
  expect((await browse('events', { listing }))[0].id).toBe(rows[0].id)
  await as(alice)
  await db.query('update marketplace_listings set is_published=false where id=$1', [listing])
  await as(null)
  expect((await browse('events', { id: rows[0].id }))[0].listing).toBeNull()
  await as(alice)
  await db.query('update public_events set is_published=false where id=$1', [rows[0].id])
  await db.query('update marketplace_listings set is_published=true where id=$1', [listing])
  await as(bob)
  await expect(
    db.query(
      "insert into public_events(owner_id,source_event_id,source_occurrence,title,starts_at,ends_at,is_published,listing_id) values($1,$2,now(),'Someone else listing',now(),now()+interval '1 hour',true,$3)",
      [bob, calendar, listing],
    ),
  ).rejects.toThrow(/published listings/)
})
it('shows only attached published listing photos and rejects cross-listing paths', async () => {
  await db.exec('reset role')
  await db.query(
    "insert into storage.objects(bucket_id,name) values('listing-images',$1),('listing-images',$2),('listing-images',$3)",
    [listing + '/photo.jpg', draft + '/photo.jpg', listing + '/unattached.jpg'],
  )
  await db.query('insert into listing_images(listing_id,storage_path) values($1,$2),($3,$4)', [
    listing,
    listing + '/photo.jpg',
    draft,
    draft + '/photo.jpg',
  ])
  await as(null)
  expect(
    (await db.query("select name from storage.objects where bucket_id='listing-images'")).rows,
  ).toEqual([{ name: listing + '/photo.jpg' }])
  await as(alice)
  expect(
    (await db.query("select name from storage.objects where bucket_id='listing-images'")).rows,
  ).toHaveLength(3)
  await expect(
    db.query('insert into listing_images(listing_id,storage_path) values($1,$2)', [
      listing,
      draft + '/secret.jpg',
    ]),
  ).rejects.toThrow(/row-level security/)
  await as(bob)
  await expect(
    db.query('insert into listing_images(listing_id,storage_path) values($1,$2)', [
      listing,
      listing + '/other.jpg',
    ]),
  ).rejects.toThrow(/row-level security/)
})

it('Reflow is idempotent, preserves likes/saves and uses a stable server timestamp', async () => {
  await db.exec('reset role; begin')
  try {
    await as(bob)
    await db.query('insert into post_engagements(post_id,user_id,liked) values($1,$2,true)', [
      root,
      bob,
    ])
    await db.query('insert into post_bookmarks(post_id,user_id) values($1,$2)', [root, bob])
    await db.query('select set_post_reflow($1,true)', [root])
    const first = (
      await db.query<{ reposted_at: string }>(
        'select reposted_at from post_engagements where post_id=$1 and user_id=$2',
        [root, bob],
      )
    ).rows[0].reposted_at
    await db.query('select set_post_reflow($1,true)', [root])
    await db.query('select set_post_reflow($1,false)', [root])
    await db.query('select set_post_reflow($1,true)', [root])
    await db.query(
      "update post_engagements set created_at='2099-01-01',reposted_at='2099-01-01' where post_id=$1 and user_id=$2",
      [root, bob],
    )
    const state = (
      await db.query(
        'select liked,reposted,reposted_at from post_engagements where post_id=$1 and user_id=$2',
        [root, bob],
      )
    ).rows
    expect(state).toEqual([{ liked: true, reposted: true, reposted_at: first }])
    expect(
      (await db.query('select * from post_bookmarks where post_id=$1 and user_id=$2', [root, bob]))
        .rows,
    ).toHaveLength(1)
    const member = (await browse('posts', { id: root }))[0]
    expect(member).toMatchObject({ repostCount: 1, viewerReposted: true })
    await as(null)
    const visitor = (await browse('posts', { id: root }))[0]
    expect(visitor).toMatchObject({ repostCount: 1, viewerReposted: false })
    expect(visitor).not.toHaveProperty('engagements')
  } finally {
    await db.exec('rollback; reset role')
  }
})

it('rejects private/followers/project posts, private authors, private reply parents and blocks', async () => {
  // Each failure gets its own transaction: PostgreSQL aborts a transaction after an error.
  for (const restriction of [
    'private',
    'followers',
    'project',
    'private-author',
    'private-parent',
    'block',
  ]) {
    await db.exec('reset role; begin')
    try {
      if (restriction === 'private-author')
        await db.query('update social_profiles set is_private=true where id=$1', [alice])
      else if (restriction === 'private-parent')
        await db.query('update posts set reply_to_post_id=$1 where id=$2', [secret, root])
      else if (restriction === 'block')
        await db.query(
          'insert into social_preferences(user_id,subject_id,blocked) values($1,$2,true)',
          [alice, bob],
        )
      else await db.query('update posts set visibility=$1 where id=$2', [restriction, root])
      await as(bob)
      await expect(db.query('select set_post_reflow($1,true)', [root])).rejects.toThrow(
        'cannot be reflowed',
      )
    } finally {
      await db.exec('rollback; reset role')
    }
  }
})

it('also protects the direct table API and rejects anonymous writes', async () => {
  for (const guest of [false, true]) {
    await db.exec('reset role; begin')
    try {
      await as(guest ? null : bob)
      if (guest)
        await expect(db.query('select set_post_reflow($1,true)', [root])).rejects.toThrow(
          'permission denied',
        )
      else
        await expect(
          db.query('insert into post_engagements(post_id,user_id,reposted) values($1,$2,true)', [
            secret,
            bob,
          ]),
        ).rejects.toThrow('cannot be reflowed')
    } finally {
      await db.exec('rollback; reset role')
    }
  }
})

it('shows the original once in followers/profile feeds and removes it when undone', async () => {
  await db.exec('reset role; begin')
  try {
    const charlie = '00000000-0000-0000-0000-000000000003'
    await db.query('insert into profiles values($1);', [charlie])
    await db.query(
      "insert into social_profiles(id,handle,display_name) values($1,'charlie','Charlie')",
      [charlie],
    )
    await db.query('insert into social_follows values($1,$2)', [charlie, bob])
    await as(bob)
    await db.query('select set_post_reflow($1,true)', [root])
    await as(charlie)
    expect((await db.query("select id from feed_post_ids('following')")).rows).toEqual([
      { id: root },
    ])
    expect((await db.query('select id from feed_post_ids(p_author:=$1)', [bob])).rows).toEqual([
      { id: root },
    ])
    await as(null)
    const profile = await browse('posts', { author: bob })
    expect(profile.map((p) => p.id)).toEqual([root])
    expect(profile[0].reflowed_by).toMatchObject({ id: bob, handle: 'bob' })
    expect(profile[0].author).toMatchObject({ id: alice })
    await as(bob)
    await db.query('select set_post_reflow($1,false)', [root])
    await as(charlie)
    expect((await db.query("select id from feed_post_ids('following')")).rows).toEqual([])
    await as(null)
    expect(await browse('posts', { author: bob })).toEqual([])
  } finally {
    await db.exec('rollback; reset role')
  }
})

it('keeps member-only posts off the web and permits undo after access is removed', async () => {
  await db.exec('reset role; begin')
  try {
    await as(bob)
    await db.query('select set_post_reflow($1,true)', [old])
    await as(null)
    expect(await browse('posts', { author: bob })).toEqual([])
    await db.exec('reset role')
    await db.query("update posts set visibility='private' where id=$1", [old])
    await as(bob)
    await db.query('select set_post_reflow($1,false)', [old])
    expect(
      (
        await db.query('select reposted from post_engagements where post_id=$1 and user_id=$2', [
          old,
          bob,
        ])
      ).rows,
    ).toEqual([{ reposted: false }])
  } finally {
    await db.exec('rollback; reset role')
  }
})

it('does not expose a private reposter’s profile activity to strangers or visitors', async () => {
  await db.exec('reset role; begin')
  try {
    await as(bob)
    await db.query('select set_post_reflow($1,true)', [root])
    await db.exec('reset role')
    await db.query('update social_profiles set is_private=true where id=$1', [bob])
    await as(alice)
    expect((await db.query('select id from feed_post_ids(p_author:=$1)', [bob])).rows).toEqual([])
    await as(null)
    expect(await browse('posts', { author: bob })).toEqual([])
  } finally {
    await db.exec('rollback; reset role')
  }
})

it('honours muted reposters and never changes another account’s Reflow', async () => {
  await db.exec('reset role; begin')
  try {
    await as(bob)
    await db.query('select set_post_reflow($1,true)', [old])
    await db.exec('reset role')
    // Alice already authored this post, so inspect the ordering timestamp instead
    // of expecting it to disappear from her own feed when Bob is muted.
    await db.query('insert into social_follows values($1,$2)', [alice, bob])
    await db.query('insert into social_preferences(user_id,subject_id,muted) values($1,$2,true)', [
      alice,
      bob,
    ])
    await as(alice)
    const feed = (
      await db.query<{ id: string; sort_at: string }>('select * from feed_post_ids(p_post:=$1)', [
        old,
      ])
    ).rows[0]
    const original = (
      await db.query<{ created_at: string }>('select created_at from posts where id=$1', [old])
    ).rows[0]
    expect(feed.sort_at).toEqual(original.created_at)
    await db.query('select set_post_reflow($1,false)', [old])
    expect(
      (
        await db.query('select reposted from post_engagements where post_id=$1 and user_id=$2', [
          old,
          bob,
        ])
      ).rows,
    ).toEqual([{ reposted: true }])
  } finally {
    await db.exec('rollback; reset role')
  }
})

it('paginates public profile Reflows by their sort time without duplicate originals', async () => {
  await db.exec('reset role; begin')
  try {
    const inserted = (
      await db.query<{ id: string }>(
        "insert into posts(author_id,body,visibility,web_public,created_at) select $1,'Paged Reflow '||n,'public',true,now()-interval '1 day' from generate_series(1,15)n returning id",
        [alice],
      )
    ).rows
    await as(bob)
    for (const p of inserted) await db.query('select set_post_reflow($1,true)', [p.id])
    await as(null)
    const first = await browse('posts', { author: bob, limit: 12 })
    const last = first.at(-1)!
    const second = await browse('posts', {
      author: bob,
      limit: 12,
      before: last.sort_at,
      beforeId: last.id,
    })
    expect(first).toHaveLength(12)
    expect(second).toHaveLength(3)
    expect(new Set([...first, ...second].map((p) => p.id)).size).toBe(15)
    expect(first.every((p) => p.sort_at !== p.created_at)).toBe(true)
  } finally {
    await db.exec('rollback; reset role')
  }
})

// These run the real migration, wrappers and RLS under anonymous/member roles.
async function isolated(fn: () => Promise<void>) {
  await db.exec('reset role; begin')
  try {
    await fn()
  } finally {
    await db.exec('rollback; reset role')
  }
}
async function rpc<T = Record<string, unknown>>(sql: string, args: unknown[] = []): Promise<T> {
  return (await db.query<{ data: T }>(`select ${sql} as data`, args)).rows[0].data
}
it('returns bounded candidate metadata and rechecks privacy when loading cards', () =>
  isolated(async () => {
    await as(null)
    const feed = await rpc<{ candidates: { id: string }[] }>('discovery_candidates()')
    expect(feed.candidates.some((p) => p.id === root)).toBe(true)
    expect(feed.candidates.some((p) => p.id === old || p.id === secret || p.id === reply)).toBe(
      false,
    )
    expect(JSON.stringify(feed.candidates)).not.toMatch(
      /body|media|metadata|bookmarked|linked_project/,
    )
    await db.exec('reset role')
    await db.query("update posts set visibility='private' where id=$1", [root])
    await as(null)
    expect(await rpc('discovery_posts($1)', [[root]])).toEqual([])
  }))
it('never exposes private configuration, admin roles or activity through raw tables', async () => {
  await as(bob)
  for (const table of [
    'feed_admins',
    'feed_configuration',
    'feed_configuration_history',
    'feed_preferences',
    'feed_activity',
    'feed_trend_cache',
  ])
    await expect(db.query('select * from flow_private.' + table)).rejects.toThrow(
      /permission denied/,
    )
  expect(await rpc("feed_admin('status')")).toEqual({ admin: false })
  await expect(rpc("feed_admin('save','{}',1,'Bad request')")).rejects.toThrow(
    /administrator access/,
  )
  await expect(db.query('insert into flow_private.feed_admins values($1)', [bob])).rejects.toThrow(
    /permission denied/,
  )
  await as(null)
  for (const fn of [
    'feed_admin()',
    'discovery_preferences()',
    "set_post_like('10000000-0000-0000-0000-000000000001',true,'00000000-0000-0000-0000-000000000002')",
  ])
    await expect(rpc(fn)).rejects.toThrow(/permission denied/)
})
it('saves versioned preferences, preserves existing account choices on import and rejects account switching', () =>
  isolated(async () => {
    await as(bob)
    const first = await rpc("discovery_preferences('save',$1,$2,0)", [{ preset: 'explore' }, bob])
    expect(first.version).toBe(1)
    const imported = await rpc("discovery_preferences('import',$1,$2)", [
      { preset: 'familiar' },
      bob,
    ])
    expect(imported.preferences).toMatchObject({ preset: 'explore' })
    await as(alice)
    expect((await rpc('discovery_preferences()')).version).toBe(0)
    await db.exec('savepoint bad_identity')
    await expect(rpc("discovery_preferences('save','{}',$1,0)", [bob])).rejects.toThrow(
      /Account changed/,
    )
    await db.exec('rollback to bad_identity')
    await as(bob)
    await db.exec('savepoint stale')
    await expect(rpc("discovery_preferences('save','{}',$1,0)", [bob])).rejects.toThrow(
      /another tab/,
    )
    await db.exec('rollback to stale')
  }))
it('validates preference limits and cannot use client preferences to override saved exclusions', () =>
  isolated(async () => {
    await as(bob)
    await rpc("discovery_preferences('save',$1,$2,0)", [{ hidden_posts: [root] }, bob])
    expect(await rpc('discovery_posts($1,$2)', [[root], {}])).toEqual([])
    await as(null)
    for (const bad of [
      { preset: null },
      { hidden_posts: [null] },
      { hidden_posts: ['not-uuid'] },
      { topic_weights: { topic: 'force' } },
      { admin: true },
    ]) {
      await db.exec('savepoint invalid')
      await expect(rpc('discovery_candidates($1)', [bad])).rejects.toThrow()
      await db.exec('rollback to invalid')
    }
    await db.exec('savepoint oversized')
    await expect(rpc('discovery_posts($1)', [Array(21).fill(root)])).rejects.toThrow(/20 posts/)
    await db.exec('rollback to oversized')
  }))
it('honours author opt-out, guest publication and muted authors', () =>
  isolated(async () => {
    await db.query('update social_profiles set recommend_posts=false where id=$1', [alice])
    await as(bob)
    expect(await rpc('discovery_posts($1)', [[root, old]])).toEqual([])
    await db.exec('reset role')
    await db.query('insert into social_follows values($1,$2)', [bob, alice])
    await as(bob)
    const rows = await rpc<{ id: string; member_only: boolean }[]>('discovery_posts($1)', [
      [root, old],
    ])
    expect(rows).toHaveLength(2)
    expect(rows.find((p) => p.id === old)?.member_only).toBe(true)
    await as(null)
    expect(await rpc('discovery_posts($1)', [[root, old]])).toEqual([])
    await db.exec('reset role')
    await db.query('insert into social_preferences(user_id,subject_id,muted) values($1,$2,true)', [
      bob,
      alice,
    ])
    await as(bob)
    expect(await rpc('discovery_posts($1)', [[root, old]])).toEqual([])
  }))
it('cannot recommend private profiles, unpromoted projects or posts under review', () =>
  isolated(async () => {
    for (const patch of [
      'linked_project_id=gen_random_uuid()',
      "review_state='under_review'",
      "review_state='peer_review'",
      "visibility='followers'",
    ]) {
      await db.exec('reset role; savepoint restriction')
      await db.query('update posts set ' + patch + ' where id=$1', [root])
      await as(bob)
      expect(await rpc('discovery_posts($1)', [[root]])).toEqual([])
      await db.exec('reset role; rollback to restriction')
    }
    await db.query('update social_profiles set is_private=true where id=$1', [alice])
    await as(bob)
    expect(await rpc('discovery_posts($1)', [[root]])).toEqual([])
  }))
it('allows approved admins to tune and restore settings with validation, history and concurrency protection', () =>
  isolated(async () => {
    await db.query('insert into flow_private.feed_admins values($1)', [alice])
    await as(alice)
    const initial = await rpc<{
      version: number
      config: Record<string, unknown>
    }>('feed_admin()')
    const next = { ...initial.config, author_limit: 3 }
    const saved = await rpc<{
      version: number
      history: { reason: string }[]
      config: unknown
    }>("feed_admin('save',$1,$2,$3)", [next, initial.version, 'Try three posts per author'])
    expect(saved.version).toBe(2)
    expect(saved.history[0].reason).toContain('three posts')
    for (const bad of [
      { ...next, trend_min_people: 1 },
      { ...next, trend_min_authors: 2 },
      { ...next, candidates_per_pool: 10000 },
      {
        ...next,
        pools: {
          familiar: [70, 20, null],
          balanced: [50, 25, 25],
          explore: [30, 25, 45],
        },
      },
      { ...next, algorithm: null },
      { ...next, ignore_privacy: true },
    ]) {
      await db.exec('savepoint invalid_admin')
      await expect(rpc("feed_admin('save',$1,2,'Invalid setting')", [bad])).rejects.toThrow()
      await db.exec('rollback to invalid_admin')
    }
    await db.exec('savepoint stale_admin')
    await expect(rpc("feed_admin('save',$1,1,'Outdated change')", [next])).rejects.toThrow(
      /another tab/,
    )
    await db.exec('rollback to stale_admin')
    const restored = await rpc("feed_admin('save',$1,2,'Restore initial configuration')", [
      initial.config,
    ])
    expect(restored.version).toBe(3)
    expect(restored.config).toEqual(initial.config)
  }))
it('counts each person once and makes likes idempotent without overwriting Reflows', () =>
  isolated(async () => {
    await as(bob)
    await rpc('set_post_like($1,true,$2)', [root, bob])
    await rpc('set_post_like($1,true,$2)', [root, bob])
    await rpc('set_post_reflow($1,true)', [root])
    const feed = await rpc<{
      candidates: { id: string; positive_people: number }[]
    }>('discovery_candidates()')
    expect(feed.candidates.find((p) => p.id === root)?.positive_people).toBe(1)
    await rpc('set_post_like($1,false,$2)', [root, bob])
    expect((await browse('posts', { id: root }))[0]).toMatchObject({
      viewerLiked: false,
      viewerReposted: true,
    })
    await db.exec('savepoint switch_like')
    await expect(rpc('set_post_like($1,true,$2)', [root, alice])).rejects.toThrow(/Account changed/)
    await db.exec('rollback to switch_like')
  }))
it('learns only after opt-in, keeps explicit preferences on reset and deduplicates toggling', () =>
  isolated(async () => {
    const topic = (
      await db.query<{ id: string }>(
        "insert into topics(slug,label) values('gardening','Gardening') returning id",
      )
    ).rows[0].id
    await db.query('insert into post_topics values($1,$2)', [root, topic])
    await as(bob)
    await rpc('set_post_like($1,true,$2)', [root, bob])
    expect((await rpc('discovery_preferences()')).learned).toEqual([])
    await db.exec('reset role')
    await db.query("update flow_private.feed_activity set first_at=now()-interval '1 hour'")
    await as(bob)
    await rpc("discovery_preferences('save',$1,$2,0)", [
      { use_activity: true, topic_weights: { food: 'more' } },
      bob,
    ])
    expect((await rpc('discovery_preferences()')).learned).toEqual([])
    await rpc('set_post_reflow($1,true)', [root])
    expect((await rpc('discovery_preferences()')).learned).toEqual([
      { slug: 'gardening', label: 'Gardening', posts: 1 },
    ])
    const before = await db.exec('reset role')
    void before
    const times = (
      await db.query('select kind,first_at from flow_private.feed_activity order by kind')
    ).rows
    await as(bob)
    await rpc('set_post_reflow($1,false)', [root])
    await rpc('set_post_reflow($1,true)', [root])
    await db.exec('reset role')
    expect(
      (await db.query('select kind,first_at from flow_private.feed_activity order by kind')).rows,
    ).toEqual(times)
    // now() is transaction-stable; place the original signal before the reset boundary.
    await db.query("update flow_private.feed_activity set first_at=now()-interval '1 second'")
    await as(bob)
    const reset = await rpc("discovery_preferences('reset_learning','{}',$1,1)", [bob])
    expect(reset.learned).toEqual([])
    expect(reset.preferences).toMatchObject({
      topic_weights: { food: 'more' },
    })
  }))
it('never invents trends from old engagement and applies minimum participation and scope', () =>
  isolated(async () => {
    await as(null)
    const empty = await rpc('discovery_trends()')
    expect(empty).toMatchObject({
      mode: 'active',
      items: [],
      min_people: 5,
      min_authors: 3,
    })
    await db.exec('reset role')
    const ids = Array.from(
      { length: 5 },
      (_, i) => `90000000-0000-0000-0000-${String(i + 1).padStart(12, '0')}`,
    )
    const topic = (
      await db.query<{ id: string }>(
        "insert into topics(slug,label) values('community','Community') returning id",
      )
    ).rows[0].id
    const posts: string[] = []
    for (const [i, id] of ids.entries()) {
      await db.query('insert into profiles values($1)', [id])
      await db.query('insert into social_profiles(id,handle,display_name) values($1,$2,$2)', [
        id,
        'Person' + i,
      ])
      if (i < 3) {
        const p = (
          await db.query<{ id: string }>(
            "insert into posts(author_id,body,visibility,web_public) values($1,'Community post','public',true) returning id",
            [id],
          )
        ).rows[0].id
        posts.push(p)
        await db.query('insert into post_topics values($1,$2)', [p, topic])
      }
    }
    await as(ids[3])
    await rpc('set_post_like($1,true,$2)', [posts[0], ids[3]])
    await as(ids[4])
    await rpc('set_post_like($1,true,$2)', [posts[1], ids[4]])
    await db.exec("reset role; update flow_private.feed_trend_cache set computed_at='-infinity'")
    await as(null)
    const trends = await rpc<{
      items: { slug: string; people: number; authors: number }[]
    }>('discovery_trends()')
    expect(trends.items).toMatchObject([{ slug: 'community', people: 5, authors: 3 }])
    expect(
      (await rpc('discovery_trends($1)', [{ topic_weights: { community: 'hide' } }])).items,
    ).toEqual([])
    expect((await rpc("discovery_trends('{}','topics')")).items).toEqual([])
    await db.exec('reset role')
    await db.query('update social_profiles set recommend_posts=false where id=$1', [ids[0]])
    await as(null)
    expect((await rpc('discovery_trends()')).items).toEqual([])
  }))
it('hides Reflows globally or by person without removing their original posts', () =>
  isolated(async () => {
    await db.query('insert into social_follows values($1,$2)', [alice, bob])
    await as(bob)
    await rpc('set_post_reflow($1,true)', [root])
    await as(alice)
    await rpc("discovery_preferences('save',$1,$2,0)", [{ hidden_reflows: [bob] }, alice])
    const row = (
      await db.query<{ sort_at: string }>(
        "select sort_at from feed_post_ids('following',p_post:=$1)",
        [root],
      )
    ).rows[0]
    const created = (
      await db.query<{ created_at: string }>('select created_at from posts where id=$1', [root])
    ).rows[0]
    expect(row.sort_at).toEqual(created.created_at)
    await rpc("discovery_preferences('save',$1,$2,1)", [{ show_reflows: false }, alice])
    expect(
      (await db.query("select id from feed_post_ids('following',p_post:=$1)", [root])).rows,
    ).toEqual([{ id: root }])
  }))

it('persists Mono Dark through authenticated preference saves without changing other choices',()=>isolated(async()=>{
 await as(bob)
 await rpc('merge_visitor_state(p_preferences:=$1,p_expected_user:=$2)',[{theme:'mono-dark',showReviews:false},bob])
 const first=(await db.query('select preferences from browsing_preferences where user_id=$1',[bob])).rows[0]
 expect(first).toEqual({preferences:{theme:'mono-dark',showReviews:false}})
 await rpc('merge_visitor_state(p_preferences:=$1,p_expected_user:=$2)',[{theme:'invalid'},bob])
 expect((await db.query('select preferences from browsing_preferences where user_id=$1',[bob])).rows[0]).toEqual(first)
 await as(alice)
 expect((await db.query('select preferences from browsing_preferences where user_id=$1',[bob])).rows).toEqual([])
}))

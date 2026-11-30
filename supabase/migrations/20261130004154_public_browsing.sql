-- Public browsing is a separate, read-only API. Existing member-visible posts
-- are not silently republished to the web; authors choose the new Public audience.
create schema if not exists flow_private;
revoke all on schema flow_private from public;
grant usage on schema flow_private to anon, authenticated;
alter table public.posts add column web_public boolean not null default false;
create index posts_web_page_idx on public.posts(created_at desc,id desc) where visibility='public' and web_public;
create index posts_public_author_idx on public.posts(author_id,created_at desc,id desc) where visibility='public' and web_public;

create function flow_private.web_post_visible(p_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare p public.posts; cursor_id uuid:=p_id; seen uuid[]:='{}';
begin
 loop
  if cursor_id is null or cursor_id=any(seen) or cardinality(seen)>=100 then return false; end if;
  select * into p from public.posts where id=cursor_id;
  if not found or p.visibility<>'public' or not p.web_public or (p.linked_project_id is not null and not p.is_promoted)
    or not exists(select 1 from public.social_profiles s where s.id=p.author_id and not s.is_private) then return false; end if;
  if auth.uid() is not null and public.social_blocked(p.author_id) then return false; end if;
  if p.reply_to_post_id is null then return true; end if;
  seen:=array_append(seen,cursor_id); cursor_id:=p.reply_to_post_id;
 end loop;
end; $$;
revoke all on function flow_private.web_post_visible(uuid) from public,anon,authenticated;

create function flow_private.inherit_web_audience() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.reply_to_post_id is not null and tg_op='INSERT' then
  select web_public into new.web_public from public.posts where id=new.reply_to_post_id;
 end if;
 if new.visibility<>'public' then new.web_public:=false; end if;
 return new;
end; $$;
revoke all on function flow_private.inherit_web_audience() from public,anon,authenticated;
create trigger posts_z_web_audience before insert or update on public.posts for each row execute function flow_private.inherit_web_audience();

-- This serializer deliberately excludes project IDs, arbitrary metadata, and
-- bookmark identities. A quoted private post is never included in a public reply.
create function flow_private.web_post_json(p public.posts) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'body',p.body,'created_at',p.created_at,'content_kind',p.content_kind,
 'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=p.author_id and not s.is_private),
 'reply_to',case when flow_private.web_post_visible(p.reply_to_post_id) then p.reply_to_post_id else null end,
 'quote',(select jsonb_build_object('id',q.id,'body',q.body,'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=q.author_id)) from public.posts q where q.id=p.quote_post_id and flow_private.web_post_visible(q.id)),
 'likes',(select count(*) from public.post_engagements e where e.post_id=p.id and e.liked),
 'replies',(select count(*) from public.posts r where r.reply_to_post_id=p.id and flow_private.web_post_visible(r.id)),
 'media',coalesce((select jsonb_agg(m.storage_path order by m.sort_order,m.id) from public.post_media m where m.post_id=p.id and m.owner_id=p.author_id and (split_part(regexp_replace(m.storage_path,'^(vid|aud):',''), '/',1)=p.author_id::text or m.storage_path ~ '^(video|audio):https://')),'[]'::jsonb));
$$;
revoke all on function flow_private.web_post_json(public.posts) from public,anon,authenticated;

create function flow_private.web_listing_json(l public.marketplace_listings,p_detail boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',l.id,'seller_id',l.owner_id,'title',l.title,'summary',l.summary,'kind',l.kind,'category',l.category,
 'price_label',l.price_label,'price_cents',l.price_cents,'currency_code',l.currency_code,'pricing_mode',l.pricing_mode,
 'cover',case when split_part(l.cover_image_path,'/',1)=l.id::text then l.cover_image_path else null end,'location',l.location_label,'created_at',l.created_at,'rating_count',l.review_count,'rating_sum',l.rating_sum)
 || case when p_detail then jsonb_build_object('description',l.description,'delivery_method',l.delivery_method,'item_condition',l.item_condition,'return_policy',l.return_policy,
 'photos',coalesce((select jsonb_agg(jsonb_build_object('path',i.storage_path,'alt',i.alt_text) order by i.sort_order,i.id) from public.listing_images i where i.listing_id=l.id and split_part(i.storage_path,'/',1)=l.id::text),'[]'::jsonb)) else '{}'::jsonb end;
$$;
revoke all on function flow_private.web_listing_json(public.marketplace_listings,boolean) from public,anon,authenticated;

-- Public event announcements are separate from the private calendar. A specific
-- occurrence is published explicitly; notes, guests and meeting URLs never copy.
create table public.public_events(
 id uuid primary key default gen_random_uuid(),owner_id uuid not null references public.profiles(id) on delete cascade,
 source_event_id uuid not null references public.calendar_events(id) on delete cascade,source_occurrence timestamptz not null,
 title text not null check(length(trim(title)) between 1 and 160),description text not null default '' check(length(description)<=5000),
 location text not null default '' check(length(location)<=500),starts_at timestamptz not null,ends_at timestamptz not null,
 timezone text not null default 'UTC',is_all_day boolean not null default false,is_published boolean not null default false,
 event_type text not null default 'event' check(event_type in ('event','launch')),
 admission text not null default 'free' check(admission in ('free','paid','not_applicable')),
 listing_id uuid references public.marketplace_listings(id) on delete set null,
 created_at timestamptz not null default now(),check(ends_at>starts_at and ends_at<=starts_at+interval '366 days'),unique(owner_id,source_event_id,source_occurrence)
);
alter table public.public_events enable row level security;
revoke all on public.public_events from public,anon;
grant select,insert,update,delete on public.public_events to authenticated;
create policy public_event_owner on public.public_events for all to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()) and exists(select 1 from public.calendar_events c where c.id=source_event_id and c.owner_id=(select auth.uid())));
create index public_events_dates_idx on public.public_events(starts_at,id) where is_published;
create index public_events_listing_idx on public.public_events(listing_id) where listing_id is not null;
create function flow_private.validate_public_event() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then raise exception 'Choose a valid timezone';end if;
 if new.listing_id is not null and not exists(select 1 from public.marketplace_listings l where l.id=new.listing_id and l.owner_id=new.owner_id and (not new.is_published or l.is_published)) then
  raise exception 'Choose one of your published listings';
 end if;
 if new.admission='paid' and new.listing_id is null and new.is_published then
  if tg_op='UPDATE' and old.listing_id is not null then new.is_published:=false;
  else raise exception 'Link a listing for booking details';end if;
 end if;
 return new;
end;$$;
revoke all on function flow_private.validate_public_event() from public,anon,authenticated;
create trigger public_event_validate before insert or update on public.public_events for each row execute function flow_private.validate_public_event();
create table public.event_bookmarks(user_id uuid not null references public.profiles(id) on delete cascade,event_id uuid not null references public.public_events(id) on delete cascade,primary key(user_id,event_id));
alter table public.event_bookmarks enable row level security;
revoke all on public.event_bookmarks from public,anon;
grant select,delete on public.event_bookmarks to authenticated;
create policy event_bookmarks_owner on public.event_bookmarks for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
create function flow_private.bookmark_public_events(p_ids uuid[]) returns integer language plpgsql security definer set search_path='' as $$
declare n integer;begin
 if auth.uid() is null then raise exception 'Sign in to save an event';end if;
 if cardinality(p_ids)>200 then raise exception 'Too many events';end if;
 insert into public.event_bookmarks(user_id,event_id) select auth.uid(),id from public.public_events where id=any(p_ids) and is_published and not public.social_blocked(owner_id) on conflict do nothing;
 get diagnostics n=row_count;return n;
end;$$;
revoke all on function flow_private.bookmark_public_events(uuid[]) from public,anon;
grant execute on function flow_private.bookmark_public_events(uuid[]) to authenticated;

-- Bounded, parameterised reads with no raw table access for visitors. Definer
-- implementation stays outside exposed API schemas; the API wrapper is invoker.
create function flow_private.browse_flow(p_kind text,p_options jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; id_filter uuid:=nullif(p_options->>'id','')::uuid;
 before_time timestamptz:=nullif(p_options->>'before','')::timestamptz;
 before_id uuid:=nullif(p_options->>'beforeId','')::uuid;
 query_text text:=left(coalesce(p_options->>'q',''),120);
 page_size integer:=least(greatest(coalesce((p_options->>'limit')::integer,12),1),24);
 ids uuid[]; parent_filter uuid:=nullif(p_options->>'parent','')::uuid;
begin
 if jsonb_typeof(p_options)<>'object' or octet_length(p_options::text)>20000 then raise exception 'Invalid browse options'; end if;
 if p_options ? 'ids' then select array_agg(x::uuid) into ids from jsonb_array_elements_text(p_options->'ids') x; ids:=coalesce(ids,'{}'); if cardinality(ids)>200 then raise exception 'Too many items'; end if; end if;
 if p_kind='posts' then
  select coalesce(jsonb_agg(flow_private.web_post_json(p) order by p.created_at desc,p.id desc),'[]'::jsonb) into result
  from (select p.* from public.posts p where p.visibility='public' and p.web_public and flow_private.web_post_visible(p.id)
   and (id_filter is null or p.id=id_filter) and (ids is null or p.id=any(ids))
   and (case when parent_filter is not null then p.reply_to_post_id=parent_filter when id_filter is not null or ids is not null then true else p.reply_to_post_id is null end)
   and (not (p_options ? 'author') or p.author_id=(p_options->>'author')::uuid)
   and (query_text='' or p.body ilike '%'||query_text||'%')
   and (coalesce((p_options->>'showReviews')::boolean,true) or p.content_kind<>'review')
   and (not (p_options ? 'topic') or exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=p_options->>'topic'))
   and (before_time is null or (p.created_at,p.id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by p.created_at desc,p.id desc limit page_size) p;
 elsif p_kind='people' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name,'bio',s.bio) order by s.handle),'[]'::jsonb) into result
  from (select s.* from public.social_profiles s where not s.is_private and (auth.uid() is null or not public.social_blocked(s.id))
   and (id_filter is null or s.id=id_filter) and (query_text='' or s.handle ilike '%'||query_text||'%' or s.display_name ilike '%'||query_text||'%')
   and (coalesce(p_options->>'afterHandle','')='' or (s.handle,s.id)>(p_options->>'afterHandle',coalesce(nullif(p_options->>'afterId','')::uuid,'00000000-0000-0000-0000-000000000000'::uuid)))
   order by s.handle,s.id limit page_size) s;
 elsif p_kind='topics' then
  select coalesce(jsonb_agg(jsonb_build_object('slug',t.slug,'label',t.label,'posts',t.posts) order by t.posts desc,t.slug),'[]'::jsonb) into result
  from (select t.slug,t.label,count(*) as posts from public.topics t join public.post_topics pt on pt.topic_id=t.id join public.posts p on p.id=pt.post_id
   where p.web_public and p.visibility='public' and flow_private.web_post_visible(p.id) and (query_text='' or t.label ilike '%'||query_text||'%' or t.slug ilike '%'||query_text||'%')
   group by t.id,t.slug,t.label order by count(*) desc,t.slug limit page_size) t;
 elsif p_kind='listings' then
  select coalesce(jsonb_agg(flow_private.web_listing_json(l,id_filter is not null) order by l.created_at desc,l.id desc),'[]'::jsonb) into result
  from (select l.* from public.marketplace_listings l where l.is_published and (auth.uid() is null or not public.social_blocked(l.owner_id))
   and (id_filter is null or l.id=id_filter) and (ids is null or l.id=any(ids))
   and (not (p_options ? 'seller') or l.owner_id=(p_options->>'seller')::uuid)
   and (coalesce(p_options->>'kind','')='' or l.kind=p_options->>'kind')
   and (coalesce(p_options->>'category','')='' or l.category=p_options->>'category')
   and (query_text='' or l.title ilike '%'||query_text||'%' or l.summary ilike '%'||query_text||'%')
   and (before_time is null or (l.created_at,l.id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by l.created_at desc,l.id desc limit page_size) l;
 elsif p_kind='sellers' then
  select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'handle',s.handle,'name',coalesce(nullif(b.business_name,''),nullif(s.display_name,''),s.handle),'bio',s.bio,'category',b.category,'service_area',b.service_area)),'[]'::jsonb) into result
  from public.social_profiles s left join public.business_profiles b on b.id=s.id and exists(select 1 from public.marketplace_listings l where l.owner_id=s.id and l.is_published and l.seller_type='business')
  where s.id=id_filter and not s.is_private and exists(select 1 from public.marketplace_listings l where l.owner_id=s.id and l.is_published)
  and (auth.uid() is null or not public.social_blocked(s.id));
 elsif p_kind='events' then
  select coalesce(jsonb_agg(jsonb_build_object('id',e.id,'title',e.title,'description',e.description,'location',e.location,'starts_at',e.starts_at,'ends_at',e.ends_at,'timezone',e.timezone,'is_all_day',e.is_all_day,
   'event_type',e.event_type,'admission',e.admission,
   'listing',(select flow_private.web_listing_json(l) from public.marketplace_listings l where l.id=e.listing_id and l.owner_id=e.owner_id and l.is_published and (auth.uid() is null or not public.social_blocked(l.owner_id))),
   'organizer',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=e.owner_id and not s.is_private)) order by e.starts_at,e.id),'[]'::jsonb) into result
  from(select e.* from public.public_events e where e.is_published and (id_filter is null or e.id=id_filter) and (ids is null or e.id=any(ids))
   and (not(p_options ? 'listing') or e.listing_id=(p_options->>'listing')::uuid)
   and (query_text='' or e.title ilike '%'||query_text||'%' or e.location ilike '%'||query_text||'%')
   and (not(p_options ? 'from') or e.ends_at>(p_options->>'from')::timestamptz)
   and (not(p_options ? 'to') or e.starts_at<(p_options->>'to')::timestamptz)
   and (before_time is null or (e.starts_at,e.id)>(before_time,coalesce(before_id,'00000000-0000-0000-0000-000000000000'::uuid)))
   and (auth.uid() is null or not public.social_blocked(e.owner_id)) order by e.starts_at,e.id limit page_size) e;
 elsif p_kind='reviews' then
  select coalesce(jsonb_agg(jsonb_build_object('id',r.id,'rating',r.rating,'body',r.body,'created_at',r.created_at,'response',r.response_body) order by r.created_at desc,r.id desc),'[]'::jsonb) into result
  from (select r.* from public.listing_reviews r join public.marketplace_listings l on l.id=r.listing_id where r.listing_id=id_filter and r.is_visible and l.is_published
   and (auth.uid() is null or not public.social_blocked(l.owner_id))
   and (before_time is null or (r.created_at,r.id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by r.created_at desc,r.id desc limit page_size) r;
 else raise exception 'Unknown public page'; end if;
 return result;
end; $$;
revoke all on function flow_private.browse_flow(text,jsonb) from public;
grant execute on function flow_private.browse_flow(text,jsonb) to anon,authenticated;
create function public.browse_flow(p_kind text,p_options jsonb default '{}'::jsonb) returns jsonb language sql stable security invoker set search_path='' as $$select flow_private.browse_flow(p_kind,p_options);$$;
revoke all on function public.browse_flow(text,jsonb) from public;
grant execute on function public.browse_flow(text,jsonb) to anon,authenticated;

-- The visitor API is the allowlist. Existing account-only API privileges remain.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
-- Remove legacy PUBLIC execution grants on application functions, preserving
-- the exact authenticated access they had before this migration. Exclude extensions.
do $$ declare f record; begin
 for f in select p.oid, p.oid::regprocedure as signature,has_function_privilege('authenticated',p.oid,'EXECUTE') as member_access
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname<>'browse_flow'
 and has_function_privilege('anon',p.oid,'EXECUTE') and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e') loop
  if f.member_access then execute format('grant execute on function %s to authenticated',f.signature); end if;
  execute format('revoke execute on function %s from public,anon',f.signature);
 end loop;
end $$;

create function flow_private.web_media_visible(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.post_media m join public.posts p on p.id=m.post_id where regexp_replace(m.storage_path,'^(vid|aud):','')=p_path
 and m.owner_id=p.author_id and split_part(p_path,'/',1)=p.author_id::text and flow_private.web_post_visible(p.id));
$$;
revoke all on function flow_private.web_media_visible(text) from public;
grant execute on function flow_private.web_media_visible(text) to anon,authenticated;
create policy post_media_public_web_read on storage.objects for select to anon,authenticated using(bucket_id='post-media' and flow_private.web_media_visible(name));
-- Photos of drafts and unlinked uploads must not be readable via storage.
create function flow_private.listing_media_visible(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.marketplace_listings l where l.id::text=split_part(p_path,'/',1)
 and (l.owner_id=auth.uid() or (l.is_published and (auth.uid() is null or not public.social_blocked(l.owner_id))
 and (l.cover_image_path=p_path or exists(select 1 from public.listing_images i where i.listing_id=l.id and i.storage_path=p_path)))));
$$;
revoke all on function flow_private.listing_media_visible(text) from public;
grant execute on function flow_private.listing_media_visible(text) to anon,authenticated;
drop policy if exists "Anyone can read listing images" on storage.objects;
create policy listing_media_visible on storage.objects for select to anon,authenticated using(bucket_id='listing-images' and flow_private.listing_media_visible(name));
drop policy if exists "Owner can manage listing images" on public.listing_images;
create policy listing_images_owner on public.listing_images for all to authenticated using(exists(select 1 from public.marketplace_listings l where l.id=listing_id and l.owner_id=(select auth.uid())))
 with check(split_part(storage_path,'/',1)=listing_id::text and exists(select 1 from public.marketplace_listings l where l.id=listing_id and l.owner_id=(select auth.uid())));
-- Existing owner upload policy is tightened so a post cannot attach another
-- person's private storage object and make it public through that reference.
drop policy post_media_write_own on public.post_media;
create policy post_media_write_own on public.post_media for all to authenticated using(owner_id=(select auth.uid())) with check(
 owner_id=(select auth.uid()) and exists(select 1 from public.posts p where p.id=post_id and p.author_id=(select auth.uid()))
 and (split_part(regexp_replace(storage_path,'^(vid|aud):',''), '/',1)=(select auth.uid())::text or storage_path ~ '^(video|audio):https://'));

create table public.browsing_preferences(user_id uuid primary key references public.profiles(id) on delete cascade, preferences jsonb not null default '{}'::jsonb check(jsonb_typeof(preferences)='object' and octet_length(preferences::text)<=2000));
alter table public.browsing_preferences enable row level security;
revoke all on public.browsing_preferences from public,anon;
grant select,insert,update on public.browsing_preferences to authenticated;
create policy browsing_preferences_owner on public.browsing_preferences for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));

-- Private saves must not share a readable row with public likes/reposts.
create table public.post_bookmarks(user_id uuid not null references public.profiles(id) on delete cascade,post_id uuid not null references public.posts(id) on delete cascade,created_at timestamptz not null default now(),primary key(user_id,post_id));
alter table public.post_bookmarks enable row level security;
revoke all on public.post_bookmarks from public,anon;
grant select,insert,delete on public.post_bookmarks to authenticated;
create policy bookmarks_read on public.post_bookmarks for select to authenticated using(user_id=(select auth.uid()));
create policy bookmarks_insert on public.post_bookmarks for insert to authenticated with check(user_id=(select auth.uid()) and public.can_read_post(post_id));
create policy bookmarks_delete on public.post_bookmarks for delete to authenticated using(user_id=(select auth.uid()));
insert into public.post_bookmarks(user_id,post_id,created_at) select user_id,post_id,created_at from public.post_engagements where bookmarked;
update public.post_engagements set bookmarked=false where bookmarked;
alter table public.post_engagements add constraint bookmarks_are_private check(not bookmarked);

create or replace function public.feed_post_ids(p_mode text default 'following',p_project uuid default null,p_author uuid default null,p_topic text default null,p_before timestamptz default null,p_before_id uuid default null,p_limit integer default 40,p_post uuid default null)
returns table(id uuid,sort_at timestamptz) language sql stable security invoker set search_path='' as $$
 with visible as (
  select p.id,greatest(p.created_at,coalesce((select max(e.created_at) from public.post_engagements e where e.post_id=p.id and e.reposted and (e.user_id=auth.uid() or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=e.user_id))),p.created_at)) sort_at
  from public.posts p
  where (case when p_post is not null then p.id=p_post else p.reply_to_post_id is null end)
  and (p_project is null or p.linked_project_id=p_project) and (p_author is null or p.author_id=p_author)
  and (p_topic is null or exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=p_topic))
  and (p_post is not null or p_author is not null or not exists(select 1 from public.social_preferences s where s.user_id=auth.uid() and s.subject_id=p.author_id and (s.muted or s.blocked)))
  and (p_post is not null or p_project is not null or p_author is not null or p_topic is not null or p_mode='discover'
   or (p_mode='bookmarks' and exists(select 1 from public.post_bookmarks e where e.post_id=p.id and e.user_id=auth.uid()))
   or (p_mode='following' and (p.author_id=auth.uid() or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id)
     or exists(select 1 from public.post_engagements e where e.post_id=p.id and e.reposted and exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=e.user_id)))))
 ) select v.id,v.sort_at from visible v where p_before is null or (v.sort_at,v.id)<(p_before,p_before_id)
 order by v.sort_at desc,v.id desc limit least(greatest(p_limit,1),100);
$$;
revoke all on function public.feed_post_ids(text,uuid,uuid,text,timestamptz,uuid,integer,uuid) from public,anon;
grant execute on function public.feed_post_ids(text,uuid,uuid,text,timestamptz,uuid,integer,uuid) to authenticated;

create function public.merge_visitor_state(p_posts uuid[] default '{}',p_listings uuid[] default '{}',p_preferences jsonb default '{}',p_events uuid[] default '{}',p_expected_user uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); item uuid; post_count integer:=0; listing_count integer:=0; clean jsonb:='{}';
begin
 if uid is null then raise exception 'Sign in to save your preferences'; end if;
 if p_expected_user is not null and uid<>p_expected_user then raise exception 'Account changed. Your browser saves have been kept.';end if;
 if cardinality(p_posts)>200 or cardinality(p_listings)>200 or jsonb_typeof(p_preferences)<>'object' or octet_length(p_preferences::text)>2000 then raise exception 'Invalid saved preferences'; end if;
 if p_preferences->>'theme' in ('mono','clean','flow','quirky') then clean:=clean||jsonb_build_object('theme',p_preferences->>'theme'); end if;
 if jsonb_typeof(p_preferences->'showReviews')='boolean' then clean:=clean||jsonb_build_object('showReviews',p_preferences->'showReviews'); end if;
 if p_preferences->>'marketplaceKind' in ('','product','service','template','digital','experience') then clean:=clean||jsonb_build_object('marketplaceKind',p_preferences->>'marketplaceKind'); end if;
 foreach item in array coalesce(p_posts,'{}') loop
  if exists(select 1 from public.posts where id=item) then
   insert into public.post_bookmarks(post_id,user_id) values(item,uid) on conflict(post_id,user_id) do nothing;
   post_count:=post_count+1;
  end if;
 end loop;
 foreach item in array coalesce(p_listings,'{}') loop
  if exists(select 1 from public.marketplace_listings where id=item and is_published) then
   perform public.save_marketplace_item(item); listing_count:=listing_count+1;
  end if;
 end loop;
 if clean<>'{}'::jsonb then insert into public.browsing_preferences(user_id,preferences) values(uid,clean)
 on conflict(user_id) do update set preferences=public.browsing_preferences.preferences||excluded.preferences; end if;
 return jsonb_build_object('posts',post_count,'listings',listing_count,'events',flow_private.bookmark_public_events(p_events));
end; $$;
revoke all on function public.merge_visitor_state(uuid[],uuid[],jsonb,uuid[],uuid) from public,anon;
grant execute on function public.merge_visitor_state(uuid[],uuid[],jsonb,uuid[],uuid) to authenticated;

create table public.public_event_calendar_links(user_id uuid not null references public.profiles(id) on delete cascade,public_event_id uuid not null references public.public_events(id) on delete cascade,calendar_event_id uuid not null references public.calendar_events(id) on delete cascade,primary key(user_id,public_event_id));
alter table public.public_event_calendar_links enable row level security;
revoke all on public.public_event_calendar_links from public,anon;
grant select on public.public_event_calendar_links to authenticated;
create policy public_event_calendar_owner on public.public_event_calendar_links for select to authenticated using(user_id=(select auth.uid()));
create function flow_private.add_public_event_to_calendar(p_id uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid();e public.public_events;target uuid;begin
 if uid is null then raise exception 'Sign in to add an event';end if;
 select * into e from public.public_events where id=p_id and is_published;
 if not found or public.social_blocked(e.owner_id) then raise exception 'Event unavailable';end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text||p_id::text,0));
 select calendar_event_id into target from public.public_event_calendar_links where user_id=uid and public_event_id=p_id;
 if target is not null then return target;end if;
 insert into public.calendar_events(owner_id,title,starts_at,ends_at,is_all_day,timezone,notes,location)
 values(uid,e.title,e.starts_at,e.ends_at,e.is_all_day,e.timezone,e.description,e.location) returning id into target;
 insert into public.public_event_calendar_links values(uid,p_id,target);return target;
end;$$;
revoke all on function flow_private.add_public_event_to_calendar(uuid) from public,anon;
grant execute on function flow_private.add_public_event_to_calendar(uuid) to authenticated;
create function public.add_public_event_to_calendar(p_id uuid) returns uuid language sql security invoker set search_path='' as $$select flow_private.add_public_event_to_calendar(p_id);$$;
revoke all on function public.add_public_event_to_calendar(uuid) from public,anon;
grant execute on function public.add_public_event_to_calendar(uuid) to authenticated;

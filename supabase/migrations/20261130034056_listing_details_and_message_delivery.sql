create or replace function flow_private.web_listing_json(l public.marketplace_listings,p_detail boolean default false) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',l.id,'seller_id',l.owner_id,
 'seller_name',(select coalesce(case when l.seller_type='business' then nullif(b.business_name,'') end,nullif(s.display_name,''),s.handle) from public.social_profiles s left join public.business_profiles b on b.id=s.id where s.id=l.owner_id and not s.is_private),'title',l.title,'summary',l.summary,'kind',l.kind,'category',l.category,
 'price_label',l.price_label,'price_cents',l.price_cents,'currency_code',l.currency_code,'pricing_mode',l.pricing_mode,
 'cover',case when split_part(l.cover_image_path,'/',1)=l.id::text then l.cover_image_path else null end,'location',l.location_label,'created_at',l.created_at,'rating_count',l.review_count,'rating_sum',l.rating_sum)
 || case when p_detail then jsonb_build_object('description',l.description,'delivery_method',l.delivery_method,'item_condition',l.item_condition,'return_policy',l.return_policy,
 'seller_type',l.seller_type,'fulfillment_notes',l.fulfillment_notes,'fulfillment_days_min',l.fulfillment_days_min,'fulfillment_days_max',l.fulfillment_days_max,
 'photos',coalesce((select jsonb_agg(jsonb_build_object('path',i.storage_path,'alt',i.alt_text) order by i.sort_order,i.id) from public.listing_images i where i.listing_id=l.id and split_part(i.storage_path,'/',1)=l.id::text),'[]'::jsonb)) else '{}'::jsonb end;
$$;
revoke all on function flow_private.web_listing_json(public.marketplace_listings,boolean) from public,anon,authenticated;

-- The existing member-only RLS policies also apply to realtime delivery.
-- No anonymous grants, policy changes, paid services or background workers.
create index if not exists dm_messages_thread_page_idx
  on public.dm_messages(thread_id, created_at desc, id desc);
do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='dm_messages') then
    alter publication supabase_realtime add table public.dm_messages;
  end if;
end $$;

-- Match and sort before limiting; visitors and members share the same safe listing DTO.
create or replace function flow_private.browse_flow(p_kind text,p_options jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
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
  select coalesce(jsonb_agg(flow_private.web_listing_json(l,id_filter is not null) order by case when p_options->>'sort' in ('price_asc','price_desc') then (l.pricing_mode='quote')::integer end asc,
     case when p_options->>'sort'='price_asc' then l.price_cents end asc,
     case when p_options->>'sort'='price_desc' then l.price_cents end desc,
     case when p_options->>'sort'='rating' then coalesce(l.rating_sum::numeric/nullif(l.review_count,0),0) end desc,
     case when p_options->>'sort'='rating' then l.review_count end desc,
     l.created_at desc,l.id desc),'[]'::jsonb) into result
  from (select l.* from public.marketplace_listings l
   left join public.social_profiles s on s.id=l.owner_id and not s.is_private
   left join public.business_profiles b on b.id=s.id and l.seller_type='business'
   where l.is_published and (auth.uid() is null or not public.social_blocked(l.owner_id))
   and (id_filter is null or l.id=id_filter) and (ids is null or l.id=any(ids))
   and (not(p_options ? 'exclude') or l.id<>(p_options->>'exclude')::uuid)
   and (not(p_options ? 'seller') or l.owner_id=(p_options->>'seller')::uuid)
   and (coalesce(p_options->>'kind','')='' or l.kind=p_options->>'kind')
   and (coalesce(p_options->>'category','')='' or l.category=p_options->>'category')
   and (not coalesce((p_options->>'freeOnly')::boolean,false) or l.pricing_mode='free')
   and (query_text='' or not exists(
     select 1 from unnest(regexp_split_to_array(lower(trim(query_text)), '\s+')) term
     where strpos(lower(concat_ws(' ',l.title,l.summary,l.category,l.location_label,s.display_name,s.handle,b.business_name)),term)=0
   ))
   and (before_time is null or (l.created_at,l.id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by case when p_options->>'sort' in ('price_asc','price_desc') then (l.pricing_mode='quote')::integer end asc,
     case when p_options->>'sort'='price_asc' then l.price_cents end asc,
     case when p_options->>'sort'='price_desc' then l.price_cents end desc,
     case when p_options->>'sort'='rating' then coalesce(l.rating_sum::numeric/nullif(l.review_count,0),0) end desc,
     case when p_options->>'sort'='rating' then l.review_count end desc,
     l.created_at desc,l.id desc limit page_size
   offset least(greatest(coalesce((p_options->>'page')::integer,0),0),1000)*page_size) l;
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

create index if not exists marketplace_listings_public_page_idx on public.marketplace_listings(created_at desc,id desc) where is_published;

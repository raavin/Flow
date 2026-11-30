-- A Reflow is a reference to the original post, never a copy or an audience change.
alter table public.post_engagements add column reposted_at timestamptz;
update public.post_engagements set reposted_at=least(created_at,now()) where reposted;
create index post_engagements_reflows_by_user on public.post_engagements(user_id,reposted_at desc,post_id) where reposted;

create function flow_private.reflow_allowed(p_id uuid) returns boolean
language plpgsql stable security definer set search_path='' as $$
declare p public.posts; cursor_id uuid:=p_id; seen uuid[]:='{}';
begin
 if auth.uid() is null or not public.can_read_post(p_id) then return false; end if;
 loop
  if cursor_id is null or cursor_id=any(seen) or cardinality(seen)>=100 then return false; end if;
  select * into p from public.posts where id=cursor_id;
  if not found or p.visibility<>'public' or (p.linked_project_id is not null and not p.is_promoted)
   or public.social_blocked(p.author_id)
   or not exists(select 1 from public.social_profiles s where s.id=p.author_id and not s.is_private) then return false; end if;
  if p.reply_to_post_id is null then return true; end if;
  seen:=array_append(seen,cursor_id); cursor_id:=p.reply_to_post_id;
 end loop;
end; $$;
revoke all on function flow_private.reflow_allowed(uuid) from public,anon;
grant execute on function flow_private.reflow_allowed(uuid) to authenticated;

create function flow_private.check_reflow() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.post_id<>old.post_id or new.user_id<>old.user_id) then
  raise exception 'An engagement cannot be moved to another post or account';
 end if;
 if new.reposted and (tg_op='INSERT' or not old.reposted) then
  if auth.uid() is distinct from new.user_id or not flow_private.reflow_allowed(new.post_id) then
   raise exception 'This post cannot be reflowed' using errcode='42501';
  end if;
 end if;
 -- Server time only. Undo/redo and changes to likes cannot repeatedly bump a post.
 if tg_op='INSERT' then new.reposted_at:=case when new.reposted then now() end;
 else new.reposted_at:=coalesce(old.reposted_at,case when new.reposted then now() end); end if;
 return new;
end; $$;
revoke all on function flow_private.check_reflow() from public,anon,authenticated;
create trigger check_reflow before insert or update on public.post_engagements
for each row execute function flow_private.check_reflow();

create function flow_private.set_post_reflow(p_post uuid,p_reflowed boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_reflowed is null then raise exception 'Sign in to reflow a post' using errcode='42501'; end if;
 if p_reflowed then
  if not flow_private.reflow_allowed(p_post) then raise exception 'This post cannot be reflowed' using errcode='42501'; end if;
  insert into public.post_engagements(post_id,user_id,reposted) values(p_post,auth.uid(),true)
  on conflict(post_id,user_id) do update set reposted=true;
 else
  -- Owners can undo even after an original post becomes private or a block is added.
  update public.post_engagements set reposted=false where post_id=p_post and user_id=auth.uid();
 end if;
end; $$;
revoke all on function flow_private.set_post_reflow(uuid,boolean) from public,anon;
grant execute on function flow_private.set_post_reflow(uuid,boolean) to authenticated;
create function public.set_post_reflow(p_post uuid,p_reflowed boolean) returns void
language sql security invoker set search_path='' as $$select flow_private.set_post_reflow(p_post,p_reflowed);$$;
revoke all on function public.set_post_reflow(uuid,boolean) from public,anon;
grant execute on function public.set_post_reflow(uuid,boolean) to authenticated;

-- RLS still governs original posts and engagements. Muted/blocked reposters do not
-- inject posts into Following; a profile shows that person's posts and Reflows.
create or replace function public.feed_post_ids(p_mode text default 'following',p_project uuid default null,p_author uuid default null,p_topic text default null,p_before timestamptz default null,p_before_id uuid default null,p_limit integer default 40,p_post uuid default null)
returns table(id uuid,sort_at timestamptz) language sql stable security invoker set search_path='' as $$
 with visible as (
  select p.id,greatest(p.created_at,coalesce(r.at,p.created_at)) sort_at
  from public.posts p
  left join lateral (
   select max(e.reposted_at) at from public.post_engagements e
   where e.post_id=p.id and e.reposted and flow_private.reflow_allowed(p.id)
    and not public.social_blocked(e.user_id)
    and exists(select 1 from public.social_profiles s where s.id=e.user_id and (not s.is_private or s.id=auth.uid() or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=s.id)))
    and not exists(select 1 from public.social_preferences s where s.user_id=auth.uid() and s.subject_id=e.user_id and s.muted)
    and (case when p_author is not null then e.user_id=p_author else
      e.user_id=auth.uid() or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=e.user_id) end)
  ) r on true
  where (case when p_post is not null then p.id=p_post else p.reply_to_post_id is null or r.at is not null end)
   and (p_project is null or p.linked_project_id=p_project)
   and (p_author is null or p.author_id=p_author or r.at is not null)
   and (p_topic is null or exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=p_topic))
   and (p_post is not null or p_author is not null or not exists(select 1 from public.social_preferences s where s.user_id=auth.uid() and s.subject_id=p.author_id and (s.muted or s.blocked)))
   and (p_post is not null or p_project is not null or p_author is not null or p_topic is not null or p_mode='discover'
    or (p_mode='bookmarks' and exists(select 1 from public.post_bookmarks b where b.post_id=p.id and b.user_id=auth.uid()))
    or (p_mode='following' and (p.author_id=auth.uid() or r.at is not null or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id))))
 ) select v.id,v.sort_at from visible v where p_before is null or (v.sort_at,v.id)<(p_before,p_before_id)
 order by v.sort_at desc,v.id desc limit least(greatest(p_limit,1),100);
$$;
revoke all on function public.feed_post_ids(text,uuid,uuid,text,timestamptz,uuid,integer,uuid) from public,anon;
grant execute on function public.feed_post_ids(text,uuid,uuid,text,timestamptz,uuid,integer,uuid) to authenticated;

create or replace function flow_private.web_post_json(p public.posts) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'body',p.body,'created_at',p.created_at,'content_kind',p.content_kind,
 'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=p.author_id and not s.is_private),
 'reply_to',case when flow_private.web_post_visible(p.reply_to_post_id) then p.reply_to_post_id else null end,
 'quote',(select jsonb_build_object('id',q.id,'body',q.body,'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=q.author_id)) from public.posts q where q.id=p.quote_post_id and flow_private.web_post_visible(q.id)),
 'likes',(select count(*) from public.post_engagements e where e.post_id=p.id and e.liked),
 'repostCount',(select count(*) from public.post_engagements e where e.post_id=p.id and e.reposted),
 'viewerReposted',exists(select 1 from public.post_engagements e where e.post_id=p.id and e.user_id=auth.uid() and e.reposted),
 'replies',(select count(*) from public.posts r where r.reply_to_post_id=p.id and flow_private.web_post_visible(r.id)),
 'media',coalesce((select jsonb_agg(m.storage_path order by m.sort_order,m.id) from public.post_media m where m.post_id=p.id and m.owner_id=p.author_id and (split_part(regexp_replace(m.storage_path,'^(vid|aud):',''), '/',1)=p.author_id::text or m.storage_path ~ '^(video|audio):https://')),'[]'::jsonb));
$$;
revoke all on function flow_private.web_post_json(public.posts) from public,anon,authenticated;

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
  select coalesce(jsonb_agg(flow_private.web_post_json(p)||jsonb_build_object('sort_at',v.sort_at,'reflowed_by',v.reflowed_by) order by v.sort_at desc,p.id desc),'[]'::jsonb) into result
  from (
   select p.id,greatest(p.created_at,coalesce(r.at,p.created_at)) sort_at,
    case when r.at is not null and p.author_id<>(p_options->>'author')::uuid then
     (select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=(p_options->>'author')::uuid and not s.is_private) end reflowed_by
   from public.posts p
   left join lateral (
    select max(e.reposted_at) at from public.post_engagements e
    join public.social_profiles s on s.id=e.user_id and not s.is_private
    where p_options ? 'author' and e.user_id=(p_options->>'author')::uuid and e.post_id=p.id and e.reposted
     and (auth.uid() is null or not public.social_blocked(e.user_id))
   ) r on true
   where p.visibility='public' and p.web_public and flow_private.web_post_visible(p.id)
    and (id_filter is null or p.id=id_filter) and (ids is null or p.id=any(ids))
    and (case when parent_filter is not null then p.reply_to_post_id=parent_filter when id_filter is not null or ids is not null then true else p.reply_to_post_id is null or r.at is not null end)
    and (not(p_options ? 'author') or p.author_id=(p_options->>'author')::uuid or r.at is not null)
    and (query_text='' or p.body ilike '%'||query_text||'%')
    and (coalesce((p_options->>'showReviews')::boolean,true) or p.content_kind<>'review')
    and (not(p_options ? 'topic') or exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=p_options->>'topic'))
    and (before_time is null or (greatest(p.created_at,coalesce(r.at,p.created_at)),p.id)<(before_time,coalesce(before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
   order by sort_at desc,p.id desc limit page_size
  ) v join public.posts p on p.id=v.id;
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


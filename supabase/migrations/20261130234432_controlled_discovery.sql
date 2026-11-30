-- Feed tuning lives outside the exposed API schema. No client can appoint an admin.
create table flow_private.feed_admins(user_id uuid primary key references public.profiles(id) on delete cascade);
create table flow_private.feed_configuration(id boolean primary key default true check(id),version integer not null default 1,config jsonb not null,started_at timestamptz not null default now());
create table flow_private.feed_configuration_history(id bigint generated always as identity primary key,version integer not null,actor uuid references public.profiles(id) on delete set null,reason text not null,config jsonb not null,created_at timestamptz not null default now());
create table flow_private.feed_preferences(user_id uuid primary key references public.profiles(id) on delete cascade,preferences jsonb not null,version integer not null default 1,learning_since timestamptz,updated_at timestamptz not null default now());
create table flow_private.feed_activity(user_id uuid references public.profiles(id) on delete cascade,post_id uuid references public.posts(id) on delete cascade,kind text check(kind in ('like','reflow')),first_at timestamptz not null default now(),active boolean not null,primary key(user_id,post_id,kind));
create index feed_activity_post on flow_private.feed_activity(post_id,first_at desc);
create index feed_activity_recent on flow_private.feed_activity(first_at desc) where active;
create table flow_private.feed_trend_cache(id boolean primary key default true check(id),version integer not null default 0,computed_at timestamptz not null default '-infinity',payload jsonb not null default '[]');
insert into flow_private.feed_trend_cache(id) values(true);
alter table flow_private.feed_admins enable row level security;
alter table flow_private.feed_configuration enable row level security;
alter table flow_private.feed_configuration_history enable row level security;
alter table flow_private.feed_preferences enable row level security;
alter table flow_private.feed_activity enable row level security;
alter table flow_private.feed_trend_cache enable row level security;
revoke all on flow_private.feed_admins,flow_private.feed_configuration,flow_private.feed_configuration_history,flow_private.feed_preferences,flow_private.feed_activity,flow_private.feed_trend_cache from public,anon,authenticated;
alter table public.social_profiles add column recommend_posts boolean not null default true;
create index posts_discovery_recent on public.posts(created_at desc,id desc) where visibility='public' and reply_to_post_id is null;
create index if not exists post_topics_topic_post on public.post_topics(topic_id,post_id);

create function flow_private.default_feed_preferences() returns jsonb language sql immutable set search_path='' as $$select '{"preset":"balanced","default_feed":"following","topic_weights":{},"kind_weights":{},"hidden_authors":[],"hidden_posts":[],"hidden_reflows":[],"show_reflows":true,"use_activity":false}'::jsonb;$$;
create function flow_private.default_feed_configuration() returns jsonb language sql immutable set search_path='' as $$select '{"enabled":true,"trending_enabled":true,"algorithm":"mixed","pools":{"familiar":[70,20,10],"balanced":[50,25,25],"explore":[30,25,45]},"weights":{"interests":45,"relationships":25,"freshness":20,"engagement":10},"candidates_per_pool":60,"author_limit":2,"topic_limit":6,"freshness_hours":48,"engagement_cap":20,"diversity":0.3,"trend_hours":2,"trend_min_people":5,"trend_min_authors":3,"trend_cache_seconds":300}'::jsonb;$$;
insert into flow_private.feed_configuration(id,config) values(true,flow_private.default_feed_configuration());
insert into flow_private.feed_configuration_history(version,reason,config) values(1,'Initial settings',flow_private.default_feed_configuration());

create function flow_private.clean_feed_preferences(p jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
declare k text; v jsonb; item text;
begin
 if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>20000 then raise exception 'Invalid feed preferences'; end if;
 if exists(select 1 from jsonb_object_keys(p) key where not flow_private.default_feed_preferences() ? key) then raise exception 'Unknown feed preference'; end if;
 p:=flow_private.default_feed_preferences()||p;
 if coalesce(p->>'preset','') not in ('familiar','balanced','explore') or coalesce(p->>'default_feed','') not in ('following','discover')
 or jsonb_typeof(p->'show_reflows')<>'boolean' or jsonb_typeof(p->'use_activity')<>'boolean' then raise exception 'Invalid feed choice'; end if;
 foreach k in array array['topic_weights','kind_weights'] loop
  if jsonb_typeof(p->k)<>'object' or (select count(*) from jsonb_object_keys(p->k))>40 then raise exception 'Too many preferences'; end if;
  for item,v in select * from jsonb_each(p->k) loop
   if item !~ '^[a-z0-9][a-z0-9_-]{0,79}$' or jsonb_typeof(v)<>'string' or v#>>'{}' not in ('more','normal','less','hide')
    or (k='kind_weights' and item not in ('note','update','product','opinion','claim','review')) then raise exception 'Invalid topic or post type'; end if;
  end loop;
 end loop;
 foreach k in array array['hidden_authors','hidden_posts','hidden_reflows'] loop
  if jsonb_typeof(p->k)<>'array' or jsonb_array_length(p->k)>200 then raise exception 'Too many hidden items'; end if;
  for item in select jsonb_array_elements_text(p->k) loop
   if item is null or item !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then raise exception 'Invalid hidden item'; end if;
  end loop;
  p:=jsonb_set(p,array[k],coalesce((select jsonb_agg(distinct lower(value)) from jsonb_array_elements_text(p->k)), '[]'::jsonb));
 end loop;
 return p;
end; $$;

create function flow_private.validate_feed_configuration(c jsonb) returns void language plpgsql immutable set search_path='' as $$
declare k text; n numeric; total numeric;
begin
 if jsonb_typeof(c)<>'object' or octet_length(c::text)>5000 or (select array_agg(key order by key) from jsonb_object_keys(c) key) is distinct from
  (select array_agg(key order by key) from jsonb_object_keys(flow_private.default_feed_configuration()) key) then raise exception 'Invalid configuration fields'; end if;
 if jsonb_typeof(c->'enabled')<>'boolean' or jsonb_typeof(c->'trending_enabled')<>'boolean' or coalesce(c->>'algorithm','') not in ('mixed','diverse') then raise exception 'Invalid ranking mode'; end if;
 if jsonb_typeof(c->'pools')<>'object' or (select count(*) from jsonb_object_keys(c->'pools'))<>3 then raise exception 'Three presets are required'; end if;
 foreach k in array array['familiar','balanced','explore'] loop
  if jsonb_typeof(c->'pools'->k) is distinct from 'array' or jsonb_array_length(c->'pools'->k)<>3 then raise exception 'Each preset needs three percentages'; end if;
  if exists(select 1 from jsonb_array_elements(c->'pools'->k) where jsonb_typeof(value) is distinct from 'number') then raise exception 'Preset percentages must be numbers'; end if;
  total:=0;
  for n in select value::numeric from jsonb_array_elements_text(c->'pools'->k) loop
   if n is null or n<0 or n>100 or n<>trunc(n) then raise exception 'Preset percentages must be whole numbers from 0 to 100'; end if;
   total:=total+n;
  end loop;
  if total<>100 then raise exception 'Each preset must total 100 percent'; end if;
 end loop;
 if jsonb_typeof(c->'weights')<>'object' or (select count(*) from jsonb_object_keys(c->'weights'))<>4 then raise exception 'Four ranking weights are required'; end if;
 total:=0;
 foreach k in array array['interests','relationships','freshness','engagement'] loop
  if jsonb_typeof(c->'weights'->k) is distinct from 'number' then raise exception 'Invalid ranking weight'; end if;
  n:=(c->'weights'->>k)::numeric;
  if n<0 or n>100 then raise exception 'Weight outside permitted range'; end if;
  total:=total+n;
 end loop;
 if total<>100 then raise exception 'Ranking weights must total 100'; end if;
 foreach k in array array['candidates_per_pool','author_limit','topic_limit','freshness_hours','engagement_cap','trend_hours','trend_min_people','trend_min_authors','trend_cache_seconds','diversity'] loop
  if jsonb_typeof(c->k)<>'number' then raise exception 'Invalid numeric parameter'; end if;
  n:=(c->>k)::numeric;
  if k<>'diversity' and n<>trunc(n) then raise exception 'Use whole numbers'; end if;
  if (k='candidates_per_pool' and n not between 20 and 100) or (k='author_limit' and n not between 1 and 10)
   or (k='topic_limit' and n not between 2 and 20) or (k='freshness_hours' and n not between 1 and 168)
   or (k='engagement_cap' and n not between 1 and 100) or (k='trend_hours' and n not between 1 and 24)
   or (k='trend_min_people' and n not between 5 and 1000) or (k='trend_min_authors' and n not between 3 and 100)
   or (k='trend_cache_seconds' and n not between 60 and 900) or (k='diversity' and n not between 0 and 1)
  then raise exception 'Parameter outside permitted range: %',k; end if;
 end loop;
end; $$;

create function flow_private.learned_feed_topics() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('slug',x.slug,'label',x.label,'posts',x.posts)),'[]') from (
  select t.slug,t.label,count(distinct a.post_id) posts from flow_private.feed_activity a
  join flow_private.feed_preferences f on f.user_id=a.user_id and (f.preferences->>'use_activity')::boolean and a.first_at>=f.learning_since
  join public.posts p on p.id=a.post_id and p.visibility='public' and (p.linked_project_id is null or p.is_promoted)
  join public.post_topics pt on pt.post_id=p.id join public.topics t on t.id=pt.topic_id
  where a.user_id=auth.uid() and a.active and a.first_at>=now()-interval '7 days' and flow_private.reflow_allowed(p.id)
  group by t.slug,t.label order by posts desc,t.slug limit 12
 )x;
$$;
create function flow_private.discovery_preferences(p_action text,p_preferences jsonb,p_expected_user uuid,p_version integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); current_row flow_private.feed_preferences; prefs jsonb; stamp timestamptz;
begin
 if me is null or (p_expected_user is not null and p_expected_user<>me) then raise exception 'Account changed. Sign in again.' using errcode='42501'; end if;
 select * into current_row from flow_private.feed_preferences where user_id=me for update;
 if p_action not in ('get','save','import','reset_learning') then raise exception 'Unknown preference action'; end if;
 if p_action='save' or (p_action='import' and current_row.user_id is null) or p_action='reset_learning' then
  if p_action<>'import' and coalesce(p_version,-1)<>coalesce(current_row.version,0) then raise exception 'Preferences changed in another tab. Reload them first.' using errcode='40001'; end if;
  prefs:=flow_private.clean_feed_preferences(case when p_action='reset_learning' then coalesce(current_row.preferences,'{}') else p_preferences end);
  stamp:=case when (prefs->>'use_activity')::boolean then case when p_action='reset_learning' then now() else coalesce(current_row.learning_since,now()) end end;
  insert into flow_private.feed_preferences(user_id,preferences,version,learning_since) values(me,prefs,1,stamp)
  on conflict(user_id) do update set preferences=excluded.preferences,version=flow_private.feed_preferences.version+1,learning_since=excluded.learning_since,updated_at=now()
  where p_action<>'import' and flow_private.feed_preferences.version=p_version;
  if not found and p_action<>'import' then raise exception 'Preferences changed in another tab. Reload them first.' using errcode='40001'; end if;
 end if;
 select * into current_row from flow_private.feed_preferences where user_id=me;
 return jsonb_build_object('preferences',coalesce(current_row.preferences,flow_private.default_feed_preferences()),'version',coalesce(current_row.version,0),'learning_since',current_row.learning_since,'learned',flow_private.learned_feed_topics());
end; $$;
create function flow_private.feed_options(p_guest jsonb) returns jsonb language sql stable security definer set search_path='' as $$
 select case when auth.uid() is null then flow_private.clean_feed_preferences(coalesce(p_guest,'{}')) else coalesce((select preferences from flow_private.feed_preferences where user_id=auth.uid()),flow_private.default_feed_preferences()) end;
$$;
create function flow_private.feed_admin(p_action text,p_config jsonb,p_version integer,p_reason text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c flow_private.feed_configuration;
begin
 if not exists(select 1 from flow_private.feed_admins where user_id=auth.uid()) then
  if p_action='status' then return jsonb_build_object('admin',false); end if;
  raise exception 'Feed administrator access required' using errcode='42501';
 end if;
 if p_action not in ('status','get','save') then raise exception 'Unknown administrator action'; end if;
 if p_action='save' then
  perform flow_private.validate_feed_configuration(p_config);
  if length(trim(coalesce(p_reason,''))) not between 5 and 300 then raise exception 'Add a short reason for this change'; end if;
  update flow_private.feed_configuration set config=p_config,version=version+1 where id and version=p_version returning * into c;
  if not found then raise exception 'Settings changed in another tab. Reload before saving.' using errcode='40001'; end if;
  insert into flow_private.feed_configuration_history(version,actor,reason,config) values(c.version,auth.uid(),trim(p_reason),c.config);
  update flow_private.feed_trend_cache set computed_at='-infinity',payload='[]'::jsonb;
 end if;
 select * into c from flow_private.feed_configuration where id;
 return jsonb_build_object('admin',true,'version',c.version,'config',c.config,'defaults',flow_private.default_feed_configuration(),'history',(select coalesce(jsonb_agg(to_jsonb(h)),'[]') from (select version,actor,reason,config,created_at from flow_private.feed_configuration_history order by version desc limit 20)h));
end; $$;

-- Only public engagement contributes, never private projects, messages, saves or spending.
create function flow_private.record_feed_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare who uuid; pid uuid; k text; enabled boolean; changed boolean;
begin
 who:=case when tg_op='DELETE' then old.user_id else new.user_id end;
 pid:=case when tg_op='DELETE' then old.post_id else new.post_id end;
 if tg_op='DELETE' then update flow_private.feed_activity set active=false where user_id=who and post_id=pid; return old; end if;
 foreach k in array array['like','reflow'] loop
  enabled:=case when k='like' then new.liked else new.reposted end;
  changed:=tg_op='INSERT' or case when k='like' then new.liked is distinct from old.liked else new.reposted is distinct from old.reposted end;
  if changed then
   if enabled and exists(select 1 from public.posts p where p.id=pid and p.visibility='public' and (p.linked_project_id is null or p.is_promoted) and p.author_id<>who) then
    insert into flow_private.feed_activity(user_id,post_id,kind,active) values(who,pid,k,true)
    on conflict(user_id,post_id,kind) do update set active=true,
     first_at=case when flow_private.feed_activity.first_at<now()-interval '8 days' then now() else flow_private.feed_activity.first_at end;
   else update flow_private.feed_activity set active=false where user_id=who and post_id=pid and kind=k; end if;
  end if;
 end loop;
 return new;
end; $$;
create trigger feed_activity_changes after insert or update or delete on public.post_engagements for each row execute function flow_private.record_feed_activity();

create function flow_private.discovery_allowed(p_id uuid,p_options jsonb) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.posts p join public.social_profiles s on s.id=p.author_id
 where p.id=p_id and p.reply_to_post_id is null and p.visibility='public' and not s.is_private
 and (p.linked_project_id is null or p.is_promoted) and p.review_state not in ('under_review','peer_review')
 and (case when auth.uid() is null then flow_private.web_post_visible(p.id) else flow_private.reflow_allowed(p.id) end)
 and (s.recommend_posts or exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id))
 and not(p_options->'hidden_posts' ? p.id::text) and not(p_options->'hidden_authors' ? p.author_id::text)
 and coalesce(p_options->'kind_weights'->>p.content_kind,'normal')<>'hide'
 and not exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and p_options->'topic_weights'->>t.slug='hide')
 and not exists(select 1 from public.social_preferences sp where sp.user_id=auth.uid() and sp.subject_id=p.author_id and (sp.muted or sp.blocked))
 );
$$;
create function flow_private.discovery_candidates(p_preferences jsonb,p_seed text) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare opts jsonb:=flow_private.feed_options(p_preferences); c flow_private.feed_configuration; n integer; subscriptions jsonb; learned jsonb; interests text[]; result jsonb;
begin
 if length(coalesce(p_seed,''))>80 then raise exception 'Invalid feed seed'; end if;
 select * into c from flow_private.feed_configuration where id;
 n:=(c.config->>'candidates_per_pool')::integer;
 select coalesce(jsonb_agg(t.slug),'[]') into subscriptions from public.topic_subscriptions s join public.topics t on t.id=s.topic_id where s.user_id=auth.uid();
 learned:=case when (opts->>'use_activity')::boolean then flow_private.learned_feed_topics() else '[]'::jsonb end;
 select coalesce(array_agg(distinct slug),'{}') into interests from (
  select jsonb_array_elements_text(subscriptions) slug union select e->>'slug' from jsonb_array_elements(learned)e union select key from jsonb_each_text(opts->'topic_weights') where value in ('more','normal')
 )x where coalesce(opts->'topic_weights'->>slug,'normal') not in ('less','hide');
 with eligible as not materialized (
  select p.id,p.author_id,p.created_at,p.content_kind from public.posts p where p.visibility='public' and p.created_at<=now() and p.reply_to_post_id is null and flow_private.discovery_allowed(p.id,opts)
 ), selected as (
  (select p.id from eligible p where exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=any(interests)) order by p.created_at desc,p.id desc limit n)
  union
  (select p.id from eligible p where exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id)
   or exists(select 1 from public.post_engagements e join public.social_follows f on f.followee_id=e.user_id and f.follower_id=auth.uid() where e.post_id=p.id and e.reposted and not public.social_blocked(e.user_id) and not exists(select 1 from public.social_preferences sp where sp.user_id=auth.uid() and sp.subject_id=e.user_id and sp.muted)) order by p.created_at desc,p.id desc limit n)
  union
  (select recent.id from (select p.id from eligible p
   where not exists(select 1 from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id and t.slug=any(interests))
   and not exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id)
   and not exists(select 1 from public.post_engagements e join public.social_follows f on f.followee_id=e.user_id and f.follower_id=auth.uid() where e.post_id=p.id and e.reposted and not public.social_blocked(e.user_id) and not exists(select 1 from public.social_preferences sp where sp.user_id=auth.uid() and sp.subject_id=e.user_id and sp.muted))
   order by p.created_at desc,p.id desc limit n*10)recent order by md5(recent.id::text||coalesce(p_seed,'')) limit n)
 )
 select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'author_id',p.author_id,'created_at',p.created_at,'kind',p.content_kind,
 'topics',coalesce((select jsonb_agg(jsonb_build_object('slug',t.slug,'label',t.label)) from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id),'[]'),
 'followed',exists(select 1 from public.social_follows f where f.follower_id=auth.uid() and f.followee_id=p.author_id),
 'nearby',exists(select 1 from public.post_engagements e join public.social_follows f on f.followee_id=e.user_id and f.follower_id=auth.uid() where e.post_id=p.id and e.reposted and not public.social_blocked(e.user_id) and not exists(select 1 from public.social_preferences sp where sp.user_id=auth.uid() and sp.subject_id=e.user_id and sp.muted)),
 'positive_people',(select count(*) from (select e.user_id from public.post_engagements e where e.post_id=p.id and (e.liked or e.reposted) and e.user_id<>p.author_id limit (c.config->>'engagement_cap')::integer)x))), '[]') into result
 from selected s join public.posts p on p.id=s.id;
 return jsonb_build_object('candidates',result,'config',c.config,'config_version',c.version,'preferences',opts,'subscribed',subscriptions,'learned',learned,'at',now());
end; $$;

create function flow_private.discovery_posts(p_ids uuid[],p_preferences jsonb) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare opts jsonb:=flow_private.feed_options(p_preferences); result jsonb;
begin
 if coalesce(cardinality(p_ids),0)>20 then raise exception 'At most 20 posts per page'; end if;
 select coalesce(jsonb_agg(flow_private.web_post_json(p)||jsonb_build_object('member_only',not flow_private.web_post_visible(p.id),
  'viewerLiked',exists(select 1 from public.post_engagements e where e.post_id=p.id and e.user_id=auth.uid() and e.liked),
  'topics',coalesce((select jsonb_agg(jsonb_build_object('slug',t.slug,'label',t.label)) from public.post_topics pt join public.topics t on t.id=pt.topic_id where pt.post_id=p.id),'[]')) order by array_position(p_ids,p.id)),'[]') into result
 from public.posts p where p.id=any(p_ids) and flow_private.discovery_allowed(p.id,opts);
 return result;
end; $$;

-- A shared, on-demand snapshot; no scheduler, worker or per-visitor database row.
create function flow_private.discovery_trends(p_preferences jsonb,p_scope text) returns jsonb language plpgsql security definer set search_path='' as $$
declare c flow_private.feed_configuration; cache flow_private.feed_trend_cache; opts jsonb:=flow_private.feed_options(p_preferences); hours integer; cutoff timestamptz; rows jsonb; mode text;
begin
 if p_scope not in ('all','topics') then raise exception 'Invalid trend scope'; end if;
 select * into c from flow_private.feed_configuration where id;
 if not(c.config->>'trending_enabled')::boolean then return jsonb_build_object('mode','off','items','[]'::jsonb); end if;
 hours:=(c.config->>'trend_hours')::integer; cutoff:=now()-make_interval(hours=>hours);
 select * into cache from flow_private.feed_trend_cache where id;
 if (cache.version<>c.version or cache.computed_at<now()-make_interval(secs=>(c.config->>'trend_cache_seconds')::integer))
 and pg_try_advisory_xact_lock(625031,17) then
  -- Retain only the history required for a seven-day baseline and toggle deduplication.
  delete from flow_private.feed_activity where first_at<now()-interval '8 days';
  with eligible as materialized (
   select p.id,p.author_id,p.created_at from public.posts p join public.social_profiles s on s.id=p.author_id
   where p.reply_to_post_id is null and p.visibility='public' and p.web_public and not s.is_private and s.recommend_posts
    and (p.linked_project_id is null or p.is_promoted) and p.review_state not in ('under_review','peer_review')
    and (p.created_at>=now()-interval '8 days' or exists(select 1 from flow_private.feed_activity a where a.post_id=p.id and a.active and a.first_at>=now()-interval '8 days'))
  ), signals as (
   select p.id post_id,p.author_id actor,p.author_id,p.created_at at from eligible p where p.created_at>=now()-interval '8 days' and p.created_at<=now()
   union all
   select p.id,a.user_id,p.author_id,a.first_at from eligible p join flow_private.feed_activity a on a.post_id=p.id where a.active and a.first_at>=now()-interval '8 days'
  ), counts as (
   select t.slug,t.label,count(distinct s.actor) filter(where s.at>=cutoff) people,
    count(distinct s.author_id) filter(where s.at>=cutoff) authors,
    count(distinct (s.actor,floor(extract(epoch from s.at)/(hours*3600)))) filter(where s.at<cutoff and s.at>=cutoff-interval '7 days')::numeric/(168.0/hours) expected,
    max(s.at) last_at
   from signals s join public.post_topics pt on pt.post_id=s.post_id join public.topics t on t.id=pt.topic_id group by t.slug,t.label
  ), scores as (
   select *,ln(1+people)*greatest(0,ln((people+3)/(expected+3)))*power(0.5,extract(epoch from now()-last_at)/(hours*3600)) score
   from counts where people>=(c.config->>'trend_min_people')::integer and authors>=(c.config->>'trend_min_authors')::integer
  ) select coalesce(jsonb_agg(to_jsonb(s) order by s.score desc,s.people desc,s.slug),'[]') into rows from (select * from scores order by score desc,people desc,slug limit 50)s;
  update flow_private.feed_trend_cache set payload=rows,computed_at=now(),version=c.version where id returning * into cache;
 end if;
 mode:=case when now()-c.started_at<interval '7 days' then 'active' else 'trending' end;
 select coalesce(jsonb_agg(x.value order by case when mode='active' then (x.value->>'people')::numeric else (x.value->>'score')::numeric end desc),'[]') into rows
 from (select value from jsonb_array_elements(cache.payload) where coalesce(opts->'topic_weights'->>(value->>'slug'),'normal')<>'hide'
  and (p_scope='all' or opts->'topic_weights'->>(value->>'slug') in ('more','normal') or exists(select 1 from public.topic_subscriptions ts join public.topics t on t.id=ts.topic_id where ts.user_id=auth.uid() and t.slug=value->>'slug'))
  and exists(select 1 from public.posts p join public.post_topics pt on pt.post_id=p.id join public.topics t on t.id=pt.topic_id where t.slug=value->>'slug' and p.web_public and flow_private.discovery_allowed(p.id,opts))
  order by case when mode='active' then (value->>'people')::numeric else (value->>'score')::numeric end desc limit 10)x;
 return jsonb_build_object('mode',mode,'items',rows,'hours',hours,'computed_at',case when cache.computed_at='-infinity' then null else cache.computed_at end,'min_people',(c.config->>'trend_min_people')::integer,'min_authors',(c.config->>'trend_min_authors')::integer);
end; $$;

-- Changing an audience, opt-out, moderation state or topic removes stale trend aggregates.
create function flow_private.invalidate_feed_trends() returns trigger language plpgsql security definer set search_path='' as $$
begin update flow_private.feed_trend_cache set computed_at='-infinity',payload='[]'::jsonb where id; return null; end; $$;
create trigger feed_trend_post_privacy after update of visibility,web_public,review_state,linked_project_id,is_promoted or delete on public.posts for each statement execute function flow_private.invalidate_feed_trends();
create trigger feed_trend_author_privacy after update of is_private,recommend_posts or delete on public.social_profiles for each statement execute function flow_private.invalidate_feed_trends();
create trigger feed_trend_topics after delete or update on public.post_topics for each statement execute function flow_private.invalidate_feed_trends();

-- Explicit, narrowly granted API wrappers. Preferences and admin writes require login.
create function public.discovery_preferences(p_action text default 'get',p_preferences jsonb default '{}',p_expected_user uuid default null,p_version integer default null) returns jsonb language sql security invoker set search_path='' as $$select flow_private.discovery_preferences(p_action,p_preferences,p_expected_user,p_version);$$;
create function public.feed_admin(p_action text default 'status',p_config jsonb default null,p_version integer default null,p_reason text default null) returns jsonb language sql security invoker set search_path='' as $$select flow_private.feed_admin(p_action,p_config,p_version,p_reason);$$;
create function public.discovery_candidates(p_preferences jsonb default '{}',p_seed text default '') returns jsonb language sql stable security invoker set search_path='' as $$select flow_private.discovery_candidates(p_preferences,p_seed);$$;
create function public.discovery_posts(p_ids uuid[],p_preferences jsonb default '{}') returns jsonb language sql stable security invoker set search_path='' as $$select flow_private.discovery_posts(p_ids,p_preferences);$$;
create function public.discovery_trends(p_preferences jsonb default '{}',p_scope text default 'all') returns jsonb language sql security invoker set search_path='' as $$select flow_private.discovery_trends(p_preferences,p_scope);$$;

do $$ declare f record; begin
 for f in select p.oid::regprocedure signature from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','flow_private') and p.proname in
 ('default_feed_preferences','default_feed_configuration','clean_feed_preferences','validate_feed_configuration','learned_feed_topics','discovery_preferences','feed_options','feed_admin','record_feed_activity','discovery_allowed','discovery_candidates','discovery_posts','discovery_trends','invalidate_feed_trends') loop
  execute format('revoke all on function %s from public,anon,authenticated',f.signature);
 end loop;
end; $$;
grant execute on function public.discovery_preferences(text,jsonb,uuid,integer),flow_private.discovery_preferences(text,jsonb,uuid,integer),public.feed_admin(text,jsonb,integer,text),flow_private.feed_admin(text,jsonb,integer,text),flow_private.feed_options(jsonb) to authenticated;
grant execute on function public.discovery_candidates(jsonb,text),flow_private.discovery_candidates(jsonb,text),public.discovery_posts(uuid[],jsonb),flow_private.discovery_posts(uuid[],jsonb),public.discovery_trends(jsonb,text),flow_private.discovery_trends(jsonb,text) to anon,authenticated;

create or replace function public.feed_post_ids(p_mode text default 'following',p_project uuid default null,p_author uuid default null,p_topic text default null,p_before timestamptz default null,p_before_id uuid default null,p_limit integer default 40,p_post uuid default null)
returns table(id uuid,sort_at timestamptz) language sql stable security invoker set search_path='' as $$
 with options as materialized (select flow_private.feed_options('{}') prefs), visible as (
  select p.id,greatest(p.created_at,coalesce(r.at,p.created_at)) sort_at
  from public.posts p
  left join lateral (
   select max(e.reposted_at) at from public.post_engagements e
   where e.post_id=p.id and e.reposted and flow_private.reflow_allowed(p.id)
    and (p_author is not null or p_mode<>'following' or ((select (prefs->>'show_reflows')::boolean from options) and not((select prefs->'hidden_reflows' from options) ? e.user_id::text)))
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


-- Desired-state likes preserve other engagement flags and are safe to retry.
create function flow_private.set_post_like(p_post uuid,p_liked boolean,p_expected_user uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or p_expected_user is distinct from auth.uid() then raise exception 'Account changed. Sign in again.' using errcode='42501'; end if;
 if p_liked is null then raise exception 'A like state is required'; end if;
 if not p_liked then update public.post_engagements set liked=false where user_id=auth.uid() and post_id=p_post; return; end if;
 if not public.can_read_post(p_post) or exists(select 1 from public.posts p where p.id=p_post and public.social_blocked(p.author_id)) then raise exception 'Post is not available' using errcode='42501'; end if;
 insert into public.post_engagements(post_id,user_id,liked) values(p_post,auth.uid(),true)
 on conflict(post_id,user_id) do update set liked=true;
end; $$;
create function public.set_post_like(p_post uuid,p_liked boolean,p_expected_user uuid) returns void language sql security invoker set search_path='' as $$select flow_private.set_post_like(p_post,p_liked,p_expected_user);$$;
revoke all on function public.set_post_like(uuid,boolean,uuid),flow_private.set_post_like(uuid,boolean,uuid) from public,anon,authenticated;
grant execute on function public.set_post_like(uuid,boolean,uuid),flow_private.set_post_like(uuid,boolean,uuid) to authenticated;
create or replace function flow_private.web_post_json(p public.posts) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('id',p.id,'body',p.body,'created_at',p.created_at,'content_kind',p.content_kind,
 'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=p.author_id and not s.is_private),
 'reply_to',case when flow_private.web_post_visible(p.reply_to_post_id) then p.reply_to_post_id else null end,
 'quote',(select jsonb_build_object('id',q.id,'body',q.body,'author',(select jsonb_build_object('id',s.id,'handle',s.handle,'name',s.display_name) from public.social_profiles s where s.id=q.author_id)) from public.posts q where q.id=p.quote_post_id and flow_private.web_post_visible(q.id)),
 'viewerLiked',exists(select 1 from public.post_engagements e where e.post_id=p.id and e.user_id=auth.uid() and e.liked),
 'likes',(select count(*) from public.post_engagements e where e.post_id=p.id and e.liked),
 'repostCount',(select count(*) from public.post_engagements e where e.post_id=p.id and e.reposted),
 'viewerReposted',exists(select 1 from public.post_engagements e where e.post_id=p.id and e.user_id=auth.uid() and e.reposted),
 'replies',(select count(*) from public.posts r where r.reply_to_post_id=p.id and flow_private.web_post_visible(r.id)),
 'media',coalesce((select jsonb_agg(m.storage_path order by m.sort_order,m.id) from public.post_media m where m.post_id=p.id and m.owner_id=p.author_id and (split_part(regexp_replace(m.storage_path,'^(vid|aud):',''), '/',1)=p.author_id::text or m.storage_path ~ '^(video|audio):https://')),'[]'::jsonb));
$$;
revoke all on function flow_private.web_post_json(public.posts) from public,anon,authenticated;


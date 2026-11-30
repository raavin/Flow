-- Preserve the existing identity checks, RLS and save behaviour; accept Mono Dark.
create or replace function public.merge_visitor_state(p_posts uuid[] default '{}',p_listings uuid[] default '{}',p_preferences jsonb default '{}',p_events uuid[] default '{}',p_expected_user uuid default null) returns jsonb language plpgsql security invoker set search_path='' as $$
declare uid uuid:=auth.uid(); item uuid; post_count integer:=0; listing_count integer:=0; clean jsonb:='{}';
begin
 if uid is null then raise exception 'Sign in to save your preferences'; end if;
 if p_expected_user is not null and uid<>p_expected_user then raise exception 'Account changed. Your browser saves have been kept.';end if;
 if cardinality(p_posts)>200 or cardinality(p_listings)>200 or jsonb_typeof(p_preferences)<>'object' or octet_length(p_preferences::text)>2000 then raise exception 'Invalid saved preferences'; end if;
 if p_preferences->>'theme' in ('mono','mono-dark','clean','flow','quirky') then clean:=clean||jsonb_build_object('theme',p_preferences->>'theme'); end if;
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


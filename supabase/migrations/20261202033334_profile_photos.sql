-- Profile photos use the existing private profiles.avatar_path field. Originals never need
-- to leave the device. Immutable filenames avoid stale CDN images after replacement.
alter table public.profiles add column avatar_colour text
  check (avatar_colour in ('blue','sage','violet','rose','sand','slate'));
create unique index profiles_avatar_path_idx on public.profiles(avatar_path) where avatar_path is not null;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('profile-photos','profile-photos',false,524288,array['image/webp','image/png','image/jpeg'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

-- Match the existing profile audience: members can see profiles unless blocked;
-- hidden profiles are excluded from anonymous browsing. Only the current photo is shared.
create function flow_private.profile_photo_visible(p_path text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.profiles p left join public.social_profiles s on s.id=p.id
   where p.avatar_path=p_path and (p.id=auth.uid() or
     (s.id is not null and (not s.is_private or auth.uid() is not null)
       and (auth.uid() is null or not public.social_blocked(p.id)))));
$$;
revoke all on function flow_private.profile_photo_visible(text) from public,anon,authenticated;
grant execute on function flow_private.profile_photo_visible(text) to anon,authenticated;

create policy profile_photos_read on storage.objects for select to anon,authenticated using(
 bucket_id='profile-photos' and
 (split_part(name,'/',1)=(select auth.uid())::text or flow_private.profile_photo_visible(name))
);
create policy profile_photos_insert on storage.objects for insert to authenticated with check(
 bucket_id='profile-photos' and split_part(name,'/',1)=(select auth.uid())::text
 and name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png|jpg)$'
 and exists(select 1 from public.profiles p where p.id=(select auth.uid()))
);
-- A failed/ambiguous client save may clean up its new upload, but cannot delete a
-- photo that the server already committed. Replacements cannot overwrite an existing object.
create policy profile_photos_delete on storage.objects for delete to authenticated using(
 bucket_id='profile-photos' and split_part(name,'/',1)=(select auth.uid())::text
 and not exists(select 1 from public.profiles p where p.id=(select auth.uid()) and p.avatar_path=objects.name)
);

create function flow_private.validate_profile_photo() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and new.avatar_path is not distinct from old.avatar_path then return new; end if;
 if new.avatar_path is null then return new; end if;
 if auth.uid() is distinct from new.id
   or split_part(new.avatar_path,'/',1) is distinct from new.id::text
   or new.avatar_path !~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|png|jpg)$'
   or not exists(select 1 from storage.objects o where o.bucket_id='profile-photos' and o.name=new.avatar_path)
 then raise exception 'Choose an uploaded photo belonging to your account.' using errcode='42501'; end if;
 return new;
end; $$;
revoke all on function flow_private.validate_profile_photo() from public,anon,authenticated;
create trigger profile_photo_validate before insert or update of avatar_path on public.profiles
for each row execute function flow_private.validate_profile_photo();

-- Bounded allowlist for avatar rendering. No anonymous access to profiles or other
-- personal fields is granted. The expected viewer protects queued requests at sign-in/out.
create function flow_private.get_profile_photos(p_ids uuid[],p_expected_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_expected_user is distinct from auth.uid() then raise exception 'Account changed.' using errcode='42501'; end if;
 if coalesce(cardinality(p_ids),0)>100 then raise exception 'Too many profiles.' using errcode='22023'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'path',p.avatar_path,'colour',p.avatar_colour))
   from public.profiles p left join public.social_profiles s on s.id=p.id
   where p.id=any(p_ids) and (p.id=auth.uid() or
     (s.id is not null and (not s.is_private or auth.uid() is not null)
       and (auth.uid() is null or not public.social_blocked(p.id))))),'[]'::jsonb);
end; $$;
create function public.get_profile_photos(p_ids uuid[],p_expected_user uuid default null) returns jsonb
language sql stable security invoker set search_path='' as $$
 select flow_private.get_profile_photos(p_ids,p_expected_user);
$$;
revoke all on function public.get_profile_photos(uuid[],uuid),flow_private.get_profile_photos(uuid[],uuid) from public,anon,authenticated;
grant execute on function public.get_profile_photos(uuid[],uuid),flow_private.get_profile_photos(uuid[],uuid) to anon,authenticated;

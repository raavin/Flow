-- One private conversation model for people, groups and projects. Existing posts stay intact.
alter table public.dm_threads drop constraint dm_threads_thread_kind_check;
alter table public.dm_threads add constraint dm_threads_thread_kind_check check(thread_kind in ('direct','group','project'));
create unique index dm_project_conversation_idx on public.dm_threads(linked_project_id) where thread_kind='project';
alter table public.dm_thread_members add column muted boolean not null default false;
alter table public.dm_messages add column reply_to_id uuid references public.dm_messages(id) on delete set null;
alter table public.dm_messages add column edited_at timestamptz;
alter table public.dm_messages add column pinned_at timestamptz;
create index dm_reply_idx on public.dm_messages(reply_to_id) where reply_to_id is not null;
create index dm_pinned_idx on public.dm_messages(thread_id,pinned_at desc) where pinned_at is not null;

-- Project access is checked live: stale read receipts never grant a removed member access.
create or replace function public.is_dm_thread_member(p_thread_id uuid,p_user_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select p_user_id=auth.uid() and exists(select 1 from public.dm_threads d where d.id=p_thread_id and
 case when d.thread_kind='project' then public.user_can_access_project(d.linked_project_id)
 else exists(select 1 from public.dm_thread_members m where m.thread_id=d.id and m.user_id=auth.uid()) end);
$$;
drop policy dm_threads_read_member on public.dm_threads;
drop policy dm_threads_write_owner on public.dm_threads;
create policy dm_threads_read_member on public.dm_threads for select to authenticated using(public.is_dm_thread_member(id,(select auth.uid())));
-- All conversation creation/membership changes use checked RPCs, never broad owner writes.
revoke insert,update,delete on public.dm_threads from authenticated;
drop policy dm_thread_members_read_member on public.dm_thread_members;
create policy dm_thread_members_read_member on public.dm_thread_members for select to authenticated using(public.is_dm_thread_member(thread_id,(select auth.uid())));
drop policy dm_messages_read_member on public.dm_messages;
drop policy dm_messages_write_member on public.dm_messages;
create policy dm_messages_read_member on public.dm_messages for select to authenticated using(public.is_dm_thread_member(thread_id,(select auth.uid())));
create policy dm_messages_insert_member on public.dm_messages for insert to authenticated with check(author_id=(select auth.uid()) and public.is_dm_thread_member(thread_id,(select auth.uid())));
revoke update,delete on public.dm_messages from authenticated;

create or replace function public.check_dm_recipient_blocks() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or new.author_id<>auth.uid() or not public.is_dm_thread_member(new.thread_id,auth.uid()) then raise exception 'Conversation access required'; end if;
 if exists(select 1 from public.dm_thread_members m join public.dm_threads d on d.id=m.thread_id where m.thread_id=new.thread_id and d.thread_kind<>'project' and public.social_blocked(m.user_id))
 or exists(select 1 from public.dm_threads d join public.projects p on p.id=d.linked_project_id where d.id=new.thread_id and d.thread_kind='project' and (public.social_blocked(p.owner_id) or exists(select 1 from public.project_participants member where member.project_id=p.id and member.status='active' and public.social_blocked(member.profile_id)))) then raise exception 'Messaging is unavailable'; end if;
 if jsonb_typeof(coalesce(new.metadata->'imagePaths','[]'::jsonb))<>'array' or jsonb_array_length(coalesce(new.metadata->'imagePaths','[]'::jsonb))>8 then raise exception 'Attach up to 8 photos'; end if;
 if exists(select 1 from jsonb_array_elements_text(coalesce(new.metadata->'imagePaths','[]'::jsonb)) path where split_part(path,'/',1)<>new.author_id::text or not exists(select 1 from storage.objects o where o.bucket_id='dm-media' and o.name=path)) then raise exception 'Photo must be uploaded by the sender'; end if;
 if length(new.body)>10000 or (length(trim(new.body))=0 and jsonb_array_length(coalesce(new.metadata->'imagePaths','[]'::jsonb))=0) then raise exception 'Write a message or attach a photo'; end if;
 if new.reply_to_id is not null and not exists(select 1 from public.dm_messages where id=new.reply_to_id and thread_id=new.thread_id) then raise exception 'Reply must be in this conversation'; end if;
 new.edited_at:=null; new.pinned_at:=null;
 return new;
end; $$;

create schema if not exists flow_private;
grant usage on schema flow_private to authenticated;
create function flow_private.open_project_conversation(p_project_id uuid) returns uuid
language plpgsql security definer set search_path='' as $$
declare chosen uuid; me uuid:=auth.uid();
begin
 if me is null or not public.user_can_access_project(p_project_id) then raise exception 'Project access required'; end if;
 perform pg_advisory_xact_lock(hashtextextended('project-chat:'||p_project_id::text,0));
 select id into chosen from public.dm_threads where linked_project_id=p_project_id and thread_kind='project';
 if chosen is null then
  insert into public.dm_threads(owner_id,title,thread_kind,linked_project_id)
  select owner_id,title,'project',id from public.projects where id=p_project_id returning id into chosen;
 end if;
 insert into public.dm_thread_members(thread_id,user_id) values(chosen,me) on conflict(thread_id,user_id) do nothing;
 return chosen;
end; $$;
create function public.open_project_conversation(p_project_id uuid) returns uuid language sql set search_path='' as $$select flow_private.open_project_conversation(p_project_id)$$;

-- Stable per-user names and unread state, shared by Inbox and project conversation.
create function public.conversation_inbox(p_before_at timestamptz default null,p_before_id uuid default null,p_search text default '',p_kind text default 'all')
returns table(id uuid,title text,thread_kind text,linked_project_id uuid,created_at timestamptz,last_body text,last_at timestamptz,unread bigint,muted boolean)
language sql stable set search_path='' as $$
 select * from (
 select d.id,case when d.thread_kind='project' then coalesce(p.title,d.title)
 when d.thread_kind='direct' then coalesce((select string_agg(coalesce(nullif(s.display_name,''),s.handle),', ') from public.dm_thread_members m join public.social_profiles s on s.id=m.user_id where m.thread_id=d.id and m.user_id<>auth.uid()),d.title) else d.title end as title,
 d.thread_kind,d.linked_project_id,d.created_at,latest.body as last_body,coalesce(latest.created_at,d.created_at) as last_at,
 (select count(*) from public.dm_messages msg where msg.thread_id=d.id and msg.author_id<>auth.uid() and msg.created_at>coalesce(mine.last_read_at,'-infinity'::timestamptz)) as unread,
 coalesce(mine.muted,false) as muted
 from public.dm_threads d left join public.projects p on p.id=d.linked_project_id and d.thread_kind='project'
 left join public.dm_thread_members mine on mine.thread_id=d.id and mine.user_id=auth.uid()
 left join lateral(select body,created_at from public.dm_messages where thread_id=d.id order by created_at desc,id desc limit 1) latest on true
 ) inbox where (p_before_at is null or (last_at,id)<(p_before_at,p_before_id))
 and (coalesce(p_search,'')='' or strpos(lower(title),lower(left(p_search,100)))>0)
 and (p_kind='all' or (p_kind='unread' and unread>0 and not muted) or thread_kind=p_kind)
 order by last_at desc,id desc limit 50;
$$;

create function flow_private.conversation_settings(p_thread_id uuid,p_muted boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_dm_thread_member(p_thread_id,auth.uid()) then raise exception 'Conversation access required'; end if;
 insert into public.dm_thread_members(thread_id,user_id,muted) values(p_thread_id,auth.uid(),p_muted)
 on conflict(thread_id,user_id) do update set muted=excluded.muted;
end; $$;
create function public.conversation_settings(p_thread_id uuid,p_muted boolean) returns void language sql set search_path='' as $$ select flow_private.conversation_settings(p_thread_id,p_muted) $$;

create function flow_private.change_dm_message(p_message_id uuid,p_action text,p_body text default null) returns void
language plpgsql security definer set search_path='' as $$
declare msg public.dm_messages;
begin
 select * into msg from public.dm_messages where id=p_message_id for update;
 if msg.id is null or not public.is_dm_thread_member(msg.thread_id,auth.uid()) then raise exception 'Message unavailable'; end if;
 if p_action='pin' then
  update public.dm_messages set pinned_at=case when pinned_at is null then now() end where id=msg.id;
 elsif p_action in ('edit','delete') and msg.author_id=auth.uid() then
  if p_action='delete' then delete from public.dm_messages where id=msg.id;
  else
   if p_body is null or length(trim(p_body))=0 or length(p_body)>10000 then raise exception 'Write a message of up to 10,000 characters'; end if;
   update public.dm_messages set body=trim(p_body),edited_at=now() where id=msg.id;
  end if;
 else raise exception 'You can only change your own messages'; end if;
end; $$;
create function public.change_dm_message(p_message_id uuid,p_action text,p_body text default null) returns void language sql set search_path='' as $$select flow_private.change_dm_message(p_message_id,p_action,p_body)$$;

create table public.dm_reactions(
 message_id uuid not null references public.dm_messages(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 emoji text not null check(emoji in ('👍','❤️','🎉')),
 primary key(message_id,user_id,emoji)
);
alter table public.dm_reactions enable row level security;
grant select,insert,delete on public.dm_reactions to authenticated;
create policy dm_reactions_read on public.dm_reactions for select to authenticated using(exists(select 1 from public.dm_messages m where m.id=message_id));
create policy dm_reactions_insert on public.dm_reactions for insert to authenticated with check(user_id=(select auth.uid()) and exists(select 1 from public.dm_messages m where m.id=message_id));
create policy dm_reactions_delete on public.dm_reactions for delete to authenticated using(user_id=(select auth.uid()) and exists(select 1 from public.dm_messages m where m.id=message_id));
create index dm_reactions_user_idx on public.dm_reactions(user_id);

-- Direct messages remain separate from a project's membership, even if created from it.
-- Group management never grants access to linked projects or their finances.
create function flow_private.manage_conversation(p_thread_id uuid,p_action text,p_title text default null,p_member_ids uuid[] default '{}') returns void
language plpgsql security definer set search_path='' as $$
declare thread public.dm_threads; me uuid:=auth.uid(); next_owner uuid;
begin
 select * into thread from public.dm_threads where id=p_thread_id for update;
 if thread.id is null or not public.is_dm_thread_member(thread.id,me) or thread.thread_kind<>'group' then raise exception 'Group access required'; end if;
 if p_action='leave' then
  if thread.owner_id=me then
   select user_id into next_owner from public.dm_thread_members where thread_id=thread.id and user_id<>me order by created_at,user_id limit 1;
   if next_owner is null then delete from public.dm_threads where id=thread.id; return; end if;
   update public.dm_threads set owner_id=next_owner where id=thread.id;
  end if;
  delete from public.dm_thread_members where thread_id=thread.id and user_id=me;
 elsif p_action='save' and thread.owner_id=me then
  if p_title is null or length(trim(p_title))=0 or length(p_title)>100 then raise exception 'Enter a group name of up to 100 characters'; end if;
  if exists(select 1 from unnest(p_member_ids) member where public.social_blocked(member)) then raise exception 'Messaging is unavailable'; end if;
  if (select count(distinct member) from (select user_id member from public.dm_thread_members where thread_id=thread.id union select unnest(p_member_ids)) people)>50 then raise exception 'Groups can have up to 50 people'; end if;
  update public.dm_threads set title=trim(p_title) where id=thread.id;
  insert into public.dm_thread_members(thread_id,user_id) select thread.id,unnest(p_member_ids) on conflict(thread_id,user_id) do nothing;
 else raise exception 'Only the group owner can change the group'; end if;
end; $$;
create function public.manage_conversation(p_thread_id uuid,p_action text,p_title text default null,p_member_ids uuid[] default '{}') returns void language sql set search_path='' as $$select flow_private.manage_conversation(p_thread_id,p_action,p_title,p_member_ids)$$;

-- Source conversions also recheck current membership, including removed project members.
create or replace function public.create_source_action(p_id uuid,p_post_id uuid,p_message_id uuid,p_kind text,p_title text,p_project_id uuid default null,p_date timestamptz default null)
returns public.source_actions language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); result public.source_actions; target uuid:=p_project_id; object uuid; event_id uuid;
begin
 if me is null then raise exception 'Authentication required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into result from public.source_actions where id=p_id and owner_id=me;
 if found then return result; end if;
 if num_nonnulls(p_post_id,p_message_id)<>1 or length(trim(p_title))=0 or length(p_title)>300 then raise exception 'Choose a source and title'; end if;
 if p_post_id is not null and not public.can_read_post(p_post_id) then raise exception 'Post unavailable'; end if;
 if p_message_id is not null and not exists(select 1 from public.dm_messages m where m.id=p_message_id and public.is_dm_thread_member(m.thread_id,me)) then raise exception 'Message unavailable'; end if;
 -- Creating work in someone else's project requires a future explicit editor role.
 if target is not null and not exists(select 1 from public.projects where id=target and owner_id=me) then raise exception 'Choose a project you own'; end if;
 if p_kind='project' then
  insert into public.projects(owner_id,title,category,target_date) values(me,trim(p_title),'General',p_date::date) returning id into target;
 elsif p_kind in ('task','event') then
  if p_kind='event' and p_date is null then raise exception 'Choose an event date and time'; end if;
  if p_kind='event' then
   insert into public.calendar_events(owner_id,project_id,title,starts_at,ends_at) values(me,target,trim(p_title),p_date,p_date+interval '1 hour') returning id into event_id;
  end if;
  insert into public.coordination_objects(owner_id,source_table,source_id,kind,display_kind,title,intent,state,starts_at,ends_at,due_at,linked_project_id,flexibility)
  values(me,case when p_kind='event' then 'calendar_events' else null end,event_id,p_kind,p_kind,trim(p_title),case when p_kind='task' then 'deliver' else 'attend' end,
    case when p_date is null then 'pending' else 'scheduled' end,case when p_kind='event' then p_date end,case when p_kind='event' then p_date+interval '1 hour' end,case when p_kind='task' then p_date end,target,'shiftable') returning id into object;
 elsif p_kind<>'link' or target is null then raise exception 'Unknown action';
 end if;
 insert into public.source_actions(id,owner_id,source_post_id,source_message_id,project_id,object_id) values(p_id,me,p_post_id,p_message_id,target,object) returning * into result;
 return result;
end; $$;
revoke all on function public.create_source_action(uuid,uuid,uuid,text,text,uuid,timestamptz) from public,anon;
grant execute on function public.create_source_action(uuid,uuid,uuid,text,text,uuid,timestamptz) to authenticated;
revoke all on function flow_private.open_project_conversation(uuid) from public,anon;
grant execute on function flow_private.open_project_conversation(uuid) to authenticated;
revoke all on function flow_private.conversation_settings(uuid,boolean) from public,anon;
grant execute on function flow_private.conversation_settings(uuid,boolean) to authenticated;
revoke all on function flow_private.change_dm_message(uuid,text,text) from public,anon;
grant execute on function flow_private.change_dm_message(uuid,text,text) to authenticated;
revoke all on function flow_private.manage_conversation(uuid,text,text,uuid[]) from public,anon;
grant execute on function flow_private.manage_conversation(uuid,text,text,uuid[]) to authenticated;
revoke all on function public.open_project_conversation(uuid) from public,anon;
grant execute on function public.open_project_conversation(uuid) to authenticated;
revoke all on function public.conversation_settings(uuid,boolean) from public,anon;
grant execute on function public.conversation_settings(uuid,boolean) to authenticated;
revoke all on function public.change_dm_message(uuid,text,text) from public,anon;
grant execute on function public.change_dm_message(uuid,text,text) to authenticated;
revoke all on function public.manage_conversation(uuid,text,text,uuid[]) from public,anon;
grant execute on function public.manage_conversation(uuid,text,text,uuid[]) to authenticated;
revoke all on function public.conversation_inbox(timestamptz,uuid,text,text) from public,anon;
grant execute on function public.conversation_inbox(timestamptz,uuid,text,text) to authenticated;
create function flow_private.conversation_people(p_thread_id uuid)
returns table(id uuid,display_name text,handle text) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_dm_thread_member(p_thread_id,auth.uid()) then raise exception 'Conversation access required'; end if;
 return query select s.id,s.display_name,s.handle from public.social_profiles s where s.id in(
 select m.user_id from public.dm_thread_members m join public.dm_threads d on d.id=m.thread_id where m.thread_id=p_thread_id and d.thread_kind<>'project'
 union select p.owner_id from public.projects p join public.dm_threads d on d.linked_project_id=p.id where d.id=p_thread_id and d.thread_kind='project'
 union select p.profile_id from public.project_participants p join public.dm_threads d on d.linked_project_id=p.project_id where d.id=p_thread_id and d.thread_kind='project' and p.status='active'
 ) order by s.display_name,s.handle;
end; $$;
create function public.conversation_people(p_thread_id uuid) returns table(id uuid,display_name text,handle text)
language sql stable set search_path='' as $$select * from flow_private.conversation_people(p_thread_id)$$;
revoke all on function flow_private.conversation_people(uuid),public.conversation_people(uuid) from public,anon;
grant execute on function flow_private.conversation_people(uuid),public.conversation_people(uuid) to authenticated;
-- Read only through messages actually rendered; an arrival during a fetch remains unread.
create function flow_private.mark_conversation_read(p_thread_id uuid,p_through timestamptz) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_dm_thread_member(p_thread_id,auth.uid()) then raise exception 'Conversation access required'; end if;
 insert into public.dm_thread_members(thread_id,user_id,last_read_at) values(p_thread_id,auth.uid(),least(p_through,now()))
 on conflict(thread_id,user_id) do update set last_read_at=greatest(coalesce(dm_thread_members.last_read_at,'-infinity'::timestamptz),excluded.last_read_at);
end; $$;
create function public.mark_conversation_read(p_thread_id uuid,p_through timestamptz) returns void language sql set search_path='' as $$select flow_private.mark_conversation_read(p_thread_id,p_through)$$;
revoke all on function flow_private.mark_conversation_read(uuid,timestamptz),public.mark_conversation_read(uuid,timestamptz) from public,anon;
grant execute on function flow_private.mark_conversation_read(uuid,timestamptz),public.mark_conversation_read(uuid,timestamptz) to authenticated;
-- A project member sees the source link only if they can also read that source.
drop policy source_actions_read on public.source_actions;
create policy source_actions_read on public.source_actions for select to authenticated using(
 owner_id=(select auth.uid()) or (project_id is not null and public.user_can_access_project(project_id) and
 ((source_post_id is not null and public.can_read_post(source_post_id)) or
 (source_message_id is not null and exists(select 1 from public.dm_messages m where m.id=source_message_id))))
);

-- Recipient photo reads follow the same live membership check as message reads.
-- Match the uploader to the message author, so guessing another user's path grants nothing.
create index dm_message_images_idx on public.dm_messages using gin ((metadata->'imagePaths'));
create policy dm_media_conversation_read on storage.objects for select to authenticated using(
 bucket_id='dm-media' and exists(select 1 from public.dm_messages m
 where m.metadata->'imagePaths' ? storage.objects.name
 and m.author_id::text=split_part(storage.objects.name,'/',1))
);

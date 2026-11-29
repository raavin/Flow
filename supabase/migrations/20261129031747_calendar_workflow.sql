-- Calendar events are canonical. End timestamps are exclusive (RFC 5545).
alter table public.calendar_events
 add column location text not null default '',
 add column meeting_url text not null default '',
 add column availability text not null default 'busy' check(availability in ('busy','free')),
 add column reminder_minutes integer check(reminder_minutes between 0 and 40320),
 add column version integer not null default 1;
alter table public.calendar_event_exceptions add column overrides jsonb not null default '{}'::jsonb;
update public.calendar_events set ends_at=(date_trunc('day',ends_at at time zone 'UTC')+interval '1 day') at time zone 'UTC'
 where is_all_day and (ends_at at time zone 'UTC')::time<>'00:00:00';

create index calendar_events_range_idx on public.calendar_events(starts_at,ends_at) where rrule is null;
create index calendar_events_recurring_idx on public.calendar_events(owner_id) where rrule is not null;
create index if not exists calendar_event_guests_profile_idx on public.calendar_event_guests(profile_id);

create function public.validate_calendar_event() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if length(trim(new.title))=0 or length(new.title)>300 then raise exception 'Enter an event title (up to 300 characters)'; end if;
 if not isfinite(new.starts_at) or not isfinite(new.ends_at) or new.ends_at<=new.starts_at or new.ends_at-new.starts_at>interval '366 days' then raise exception 'End must be after start, within one year'; end if;
 if new.starts_at<'1900-01-01'::timestamptz or new.ends_at>'2101-01-01'::timestamptz then raise exception 'Choose dates between 1900 and 2100'; end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then raise exception 'Invalid time zone'; end if;
 if new.is_all_day and ((new.starts_at at time zone 'UTC')::time<>'00:00:00' or (new.ends_at at time zone 'UTC')::time<>'00:00:00') then raise exception 'All-day events require date boundaries'; end if;
 if length(new.notes)>20000 or length(new.location)>500 or length(new.meeting_url)>2000 then raise exception 'Event details are too long'; end if;
 if new.meeting_url<>'' and new.meeting_url !~* '^https?://' then raise exception 'Use an http or https meeting link'; end if;
 if new.color is not null and new.color !~ '^#[0-9A-Fa-f]{6}$' then raise exception 'Invalid event colour'; end if;
 if new.rrule is not null and (length(new.rrule)>2000 or new.rrule !~ 'FREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)(;|$)' or new.rrule ~ '(RDATE|EXDATE|BYSECOND|BYMINUTE|BYHOUR)') then raise exception 'Unsupported repeat rule'; end if;
 if new.rrule is not null and (coalesce(substring(new.rrule from 'COUNT=([0-9]+)')::numeric,1) not between 1 and 1000 or coalesce(substring(new.rrule from 'INTERVAL=([0-9]+)')::numeric,1) not between 1 and 99 or (new.rrule like '%COUNT=%' and new.rrule like '%UNTIL=%')) then raise exception 'Invalid repeat count or interval'; end if;
 if tg_op='UPDATE' then
  if new.owner_id<>old.owner_id then raise exception 'Event owner cannot be changed'; end if;
  new.version:=old.version+1;
 end if;
 return new;
end; $$;
revoke all on function public.validate_calendar_event() from public,anon,authenticated;
create trigger calendar_validate before insert or update on public.calendar_events for each row execute function public.validate_calendar_event();

-- All readers of the event need its exceptions, including accepted project members
-- and invited guests. Ownership remains necessary for changes.
drop policy calendar_exceptions_owner on public.calendar_event_exceptions;
create policy calendar_exceptions_read on public.calendar_event_exceptions for select to authenticated using(exists(select 1 from public.calendar_events e where e.id=event_id));
create policy calendar_exceptions_write on public.calendar_event_exceptions for all to authenticated
 using(public.is_calendar_event_owner(event_id,(select auth.uid()))) with check(public.is_calendar_event_owner(event_id,(select auth.uid())));

-- Guests can change only their own response, never the guest identity or event.
create function public.calendar_rsvp(p_guest_id uuid,p_state text) returns void language plpgsql security invoker set search_path='' as $$
begin
 if p_state not in ('accepted','declined','tentative') or p_state is null then raise exception 'Invalid response'; end if;
 update public.calendar_event_guests set rsvp_state=p_state where id=p_guest_id and profile_id=auth.uid();
 if not found then raise exception 'Invitation unavailable'; end if;
end; $$;
revoke all on function public.calendar_rsvp(uuid,text) from public,anon;
grant execute on function public.calendar_rsvp(uuid,text) to authenticated;
create policy calendar_guests_response on public.calendar_event_guests for update to authenticated using(profile_id=(select auth.uid())) with check(profile_id=(select auth.uid()));
create function public.guard_calendar_guest() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and not public.is_calendar_event_owner(old.event_id,auth.uid()) and
 (new.event_id<>old.event_id or new.profile_id is distinct from old.profile_id or new.display_name is distinct from old.display_name or new.id<>old.id or new.created_at is distinct from old.created_at) then raise exception 'Only your response can be changed'; end if;
 return new;
end; $$;
revoke all on function public.guard_calendar_guest() from public,anon,authenticated;
create trigger calendar_guest_guard before update on public.calendar_event_guests for each row execute function public.guard_calendar_guest();

-- Keep existing timeline/plan projections in sync, in the same transaction.
create function public.sync_calendar_projection() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if pg_trigger_depth()>1 then return null; end if;
 if tg_op='DELETE' then
  update public.coordination_objects set state='archived' where source_table='calendar_events' and source_id=old.id;
 else
  update public.coordination_objects set title=new.title,summary=new.notes,starts_at=new.starts_at,ends_at=new.ends_at,is_all_day=new.is_all_day,linked_project_id=new.project_id,
   metadata=metadata||jsonb_build_object('calendarExclusiveEnd',true,'rrule',new.rrule,'timezone',new.timezone),state=case when state='archived' then 'scheduled' else state end
   where source_table='calendar_events' and source_id=new.id;
 end if;
 return null;
end; $$;
revoke all on function public.sync_calendar_projection() from public,anon,authenticated;
create trigger calendar_projection_sync after update or delete on public.calendar_events for each row execute function public.sync_calendar_projection();

-- A timeline or plan edit must never quietly fork a calendar event. Date changes
-- use the calendar editor to preserve timezone and recurring-instance semantics.
create function public.guard_calendar_projection() returns trigger language plpgsql security invoker set search_path='' as $$
declare event public.calendar_events;
begin
 if tg_op='INSERT' then
  if new.source_table='calendar_events' then
   select * into event from public.calendar_events where id=new.source_id and owner_id=new.owner_id;
   if not found then raise exception 'Event owner access required';end if;
   new.title:=event.title;new.summary:=event.notes;new.starts_at:=event.starts_at;new.ends_at:=event.ends_at;new.is_all_day:=event.is_all_day;new.linked_project_id:=event.project_id;
   new.metadata:=coalesce(new.metadata,'{}')||jsonb_build_object('calendarExclusiveEnd',true,'rrule',event.rrule,'timezone',event.timezone);
  end if;
  return new;
 end if;
 if old.source_table is distinct from 'calendar_events' or pg_trigger_depth()>1 then return new; end if;
 if new.starts_at is distinct from old.starts_at or new.ends_at is distinct from old.ends_at or new.is_all_day is distinct from old.is_all_day or new.state is distinct from old.state or new.source_table is distinct from old.source_table or new.source_id is distinct from old.source_id then raise exception 'Edit this event in Calendar'; end if;
 if new.title is distinct from old.title or new.linked_project_id is distinct from old.linked_project_id or new.summary is distinct from old.summary then
  update public.calendar_events set title=new.title,project_id=new.linked_project_id,notes=new.summary where id=old.source_id and owner_id=auth.uid();
  if not found then raise exception 'Event owner access required'; end if;
 end if;
 return new;
end; $$;
revoke all on function public.guard_calendar_projection() from public,anon,authenticated;
create trigger calendar_projection_guard before insert or update on public.coordination_objects for each row execute function public.guard_calendar_projection();

-- Atomic series changes with row-version checks. Invoker security preserves RLS.
create function public.manage_calendar_event(p_id uuid,p_version integer,p_action text,p_scope text,p_data jsonb default '{}',p_instance date default null,p_before_rule text default null,p_new_id uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare me uuid:=auth.uid(); old_event public.calendar_events; next_event public.calendar_events; result uuid:=p_id; cut timestamptz; rule text; projection uuid;
begin
 if me is null or p_id is null or p_version is null or p_version<0 or p_action not in ('save','delete') or p_action is null or p_scope not in ('all','this','future') or p_scope is null then raise exception 'Invalid calendar request'; end if;
 select * into old_event from public.calendar_events where id=p_id and owner_id=me for update;
 if not found then
  if p_version<>0 or p_action<>'save' or p_scope<>'all' then raise exception 'Event unavailable'; end if;
 elsif old_event.version<>p_version then raise exception 'This event changed. Reload it before saving'; end if;
 if p_scope<>'all' and (old_event.rrule is null or p_instance is null) then raise exception 'Choose a recurring occurrence'; end if;
 if p_action='save' then
  next_event:=jsonb_populate_record(null::public.calendar_events,p_data);
  next_event.id:=p_id;next_event.owner_id:=me;next_event.created_at:=now();next_event.updated_at:=now();next_event.version:=1;
  next_event.location:=coalesce(next_event.location,'');next_event.meeting_url:=coalesce(next_event.meeting_url,'');next_event.availability:=coalesce(next_event.availability,'busy');next_event.timezone:=coalesce(next_event.timezone,'UTC');next_event.is_all_day:=coalesce(next_event.is_all_day,false);
  if next_event.project_id is not null and not public.user_can_access_project(next_event.project_id) then raise exception 'Project access required'; end if;
 end if;
 if p_scope='this' then
  if p_action='save' and (next_event.project_id is distinct from old_event.project_id or next_event.timezone<>old_event.timezone) then raise exception 'Change project or time zone for the whole series'; end if;
  if p_action='save' and (next_event.ends_at<=next_event.starts_at or length(trim(next_event.title))=0 or next_event.meeting_url !~* '^(https?://|$)' or next_event.ends_at-next_event.starts_at>interval '366 days') then raise exception 'Invalid occurrence details'; end if;
  insert into public.calendar_event_exceptions(event_id,original_date,exception_type,new_title,new_starts_at,new_ends_at,new_notes,overrides)
  values(p_id,p_instance,case when p_action='delete' then 'deleted' else 'modified' end,next_event.title,next_event.starts_at,next_event.ends_at,next_event.notes,
   case when p_action='delete' then '{}'::jsonb else jsonb_build_object('title',next_event.title,'startsAt',next_event.starts_at,'endsAt',next_event.ends_at,'notes',next_event.notes,'isAllDay',next_event.is_all_day,'color',next_event.color,'location',next_event.location,'meetingUrl',next_event.meeting_url,'availability',next_event.availability,'reminderMinutes',next_event.reminder_minutes) end)
  on conflict(event_id,original_date) do update set exception_type=excluded.exception_type,new_title=excluded.new_title,new_starts_at=excluded.new_starts_at,new_ends_at=excluded.new_ends_at,new_notes=excluded.new_notes,overrides=excluded.overrides;
  update public.calendar_events set updated_at=now() where id=p_id;
  return p_id;
 end if;
 if p_scope='future' then
  cut:=p_instance::timestamp at time zone case when old_event.is_all_day then 'UTC' else old_event.timezone end;
  if cut<=old_event.starts_at then p_scope:='all'; else
   rule:=regexp_replace(old_event.rrule,E'^DTSTART[^\n]*\n','','g');
   rule:=regexp_replace(rule,'(^|;)(COUNT|UNTIL)=[^;\r\n]+','','g');
   rule:=rule||';UNTIL='||to_char((cut-interval '1 second') at time zone 'UTC','YYYYMMDD"T"HH24MISS"Z"');
   update public.calendar_events set rrule=rule where id=p_id;
   delete from public.calendar_event_exceptions where event_id=p_id and original_date>=p_instance;
   if p_action='delete' then return p_id; end if;
   if p_new_id is null then raise exception 'New series ID required'; end if;
   result:=p_new_id;next_event.id:=result;
   insert into public.calendar_events select next_event.*;
   insert into public.calendar_event_guests(event_id,profile_id,display_name,rsvp_state) select result,profile_id,display_name,'invited' from public.calendar_event_guests where event_id=p_id;
  end if;
 end if;
 if p_scope='all' then
  if p_action='delete' then delete from public.calendar_events where id=p_id;return p_id; end if;
  if p_version=0 then insert into public.calendar_events select next_event.*; else
   update public.calendar_events set title=next_event.title,starts_at=next_event.starts_at,ends_at=next_event.ends_at,notes=next_event.notes,rrule=next_event.rrule,is_all_day=next_event.is_all_day,color=next_event.color,timezone=next_event.timezone,project_id=next_event.project_id,location=next_event.location,meeting_url=next_event.meeting_url,availability=next_event.availability,reminder_minutes=next_event.reminder_minutes where id=p_id;
   -- Editing all preserves overrides unless the recurrence schedule changes.
   if old_event.rrule is distinct from next_event.rrule or old_event.starts_at<>next_event.starts_at then delete from public.calendar_event_exceptions where event_id=p_id; end if;
  end if;
 end if;
 insert into public.coordination_objects(owner_id,source_table,source_id,kind,display_kind,title,summary,intent,state,starts_at,ends_at,is_all_day,linked_project_id,metadata)
 values(me,'calendar_events',result,'event','event',next_event.title,next_event.notes,'attend','scheduled',next_event.starts_at,next_event.ends_at,next_event.is_all_day,next_event.project_id,jsonb_build_object('calendarExclusiveEnd',true,'rrule',next_event.rrule,'timezone',next_event.timezone))
 on conflict(source_table,source_id) do nothing returning id into projection;
 return result;
end; $$;
revoke all on function public.manage_calendar_event(uuid,integer,text,text,jsonb,date,text,uuid) from public,anon;
grant execute on function public.manage_calendar_event(uuid,integer,text,text,jsonb,date,text,uuid) to authenticated;

create function public.validate_calendar_exception() returns trigger language plpgsql security invoker set search_path='' as $$
declare master public.calendar_events;
begin
 select * into master from public.calendar_events where id=new.event_id;
 if master.rrule is null then raise exception 'A recurring event is required'; end if;
 if new.original_date<'1900-01-01' or new.original_date>'2100-12-31' then raise exception 'Invalid occurrence date'; end if;
 if new.exception_type='deleted' then new.overrides:='{}';return new;end if;
 if new.new_starts_at is null or new.new_ends_at is null or not isfinite(new.new_starts_at) or not isfinite(new.new_ends_at) or new.new_ends_at<=new.new_starts_at or new.new_ends_at-new.new_starts_at>interval '366 days' or new.new_starts_at<'1900-01-01' or new.new_ends_at>'2101-01-01' then raise exception 'Invalid occurrence dates'; end if;
 if new.new_title is null or length(trim(new.new_title))=0 or length(new.new_title)>300 or length(new.new_notes)>20000 then raise exception 'Invalid occurrence details'; end if;
 if jsonb_typeof(new.overrides)<>'object' or exists(select 1 from jsonb_object_keys(new.overrides) key where not(key=any(array['title','startsAt','endsAt','notes','isAllDay','color','location','meetingUrl','availability','reminderMinutes']))) then raise exception 'Invalid occurrence fields'; end if;
 if new.overrides->>'meetingUrl' is not null and new.overrides->>'meetingUrl' !~* '^(https?://|$)' then raise exception 'Invalid meeting link'; end if;
 if length(new.overrides->>'meetingUrl')>2000 or length(new.overrides->>'location')>500 or (new.overrides->>'color' is not null and new.overrides->>'color' !~ '^#[0-9A-Fa-f]{6}$') then raise exception 'Invalid occurrence details'; end if;
 if new.overrides ? 'availability' and new.overrides->>'availability' not in ('busy','free') then raise exception 'Invalid availability'; end if;
 if new.overrides->>'reminderMinutes' is not null and (new.overrides->>'reminderMinutes')::integer not between 0 and 40320 then raise exception 'Invalid reminder'; end if;
 if coalesce((new.overrides->>'isAllDay')::boolean,master.is_all_day) and ((new.new_starts_at at time zone 'UTC')::time<>'00:00:00' or (new.new_ends_at at time zone 'UTC')::time<>'00:00:00') then raise exception 'All-day events require date boundaries'; end if;
 new.overrides:=new.overrides||jsonb_build_object('title',new.new_title,'startsAt',new.new_starts_at,'endsAt',new.new_ends_at,'notes',new.new_notes);
 return new;
end; $$;
revoke all on function public.validate_calendar_exception() from public,anon,authenticated;
create trigger calendar_exception_validate before insert or update on public.calendar_event_exceptions for each row execute function public.validate_calendar_exception();

create function public.prevent_calendar_projection_delete() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if old.source_table='calendar_events' and pg_trigger_depth()=1 and exists(select 1 from public.calendar_events where id=old.source_id) then raise exception 'Delete this event in Calendar'; end if;
 return old;
end; $$;
revoke all on function public.prevent_calendar_projection_delete() from public,anon,authenticated;
create trigger calendar_projection_delete_guard before delete on public.coordination_objects for each row execute function public.prevent_calendar_projection_delete();

-- Live calendar updates, protected by each source table's existing RLS.
do $$ declare t text; begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['calendar_events','calendar_event_exceptions','calendar_event_guests','tasks','milestones','coordination_objects','marketplace_sales'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
  end loop;
 end if;
end; $$;

-- One file is one transaction. Stable, owner-scoped UIDs make retries skip entries.
create function public.import_calendar_events(p_events jsonb) returns jsonb language plpgsql security invoker set search_path='' as $$
declare item jsonb; ex jsonb; target uuid; v integer; added integer:=0; skipped integer:=0;
begin
 if auth.uid() is null or jsonb_typeof(p_events)<>'array' or jsonb_array_length(p_events) not between 1 and 250 then raise exception 'Import between 1 and 250 events'; end if;
 for item in select value from jsonb_array_elements(p_events) loop
  target:=(item->>'id')::uuid;
  if exists(select 1 from public.calendar_events where id=target and owner_id=auth.uid()) then skipped:=skipped+1;continue;end if;
  perform public.manage_calendar_event(target,0,'save','all',item->'event');v:=1;
  if jsonb_array_length(coalesce(item->'exceptions','[]'))>1000 then raise exception 'Too many event exceptions'; end if;
  for ex in select value from jsonb_array_elements(coalesce(item->'exceptions','[]')) loop
   perform public.manage_calendar_event(target,v,case when (ex->>'deleted')::boolean then 'delete' else 'save' end,'this',coalesce(ex->'event','{}'),(ex->>'date')::date);v:=v+1;
  end loop;
  added:=added+1;
 end loop;
 return jsonb_build_object('imported',added,'skipped',skipped);
end; $$;
revoke all on function public.import_calendar_events(jsonb) from public,anon;
grant execute on function public.import_calendar_events(jsonb) to authenticated;

create index calendar_events_owner_start_idx on public.calendar_events(owner_id,starts_at);
create index calendar_events_project_start_idx on public.calendar_events(project_id,starts_at);
create index calendar_exceptions_moved_idx on public.calendar_event_exceptions(new_starts_at,new_ends_at) where exception_type='modified';
create index calendar_tasks_due_idx on public.tasks(project_id,due_on) where due_on is not null;
create index calendar_milestones_range_idx on public.milestones(project_id,starts_on,ends_on);

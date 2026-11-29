-- One policy per action, with identity evaluated once per statement.
-- Preserve the audience: event owner, project readers, invited guests.
drop policy calendar_events_invited_select on public.calendar_events;
drop policy calendar_events_modify_own on public.calendar_events;
drop policy calendar_events_select_own on public.calendar_events;
drop policy events_project_read on public.calendar_events;
create policy calendar_events_read on public.calendar_events for select to authenticated using(
 owner_id=(select auth.uid()) or (project_id is not null and public.user_can_access_project(project_id)) or public.is_calendar_event_guest(id,(select auth.uid())));
create policy calendar_events_insert on public.calendar_events for insert to authenticated with check(owner_id=(select auth.uid()));
create policy calendar_events_update on public.calendar_events for update to authenticated using(owner_id=(select auth.uid())) with check(owner_id=(select auth.uid()));
create policy calendar_events_delete on public.calendar_events for delete to authenticated using(owner_id=(select auth.uid()));

drop policy calendar_exceptions_write on public.calendar_event_exceptions;
create policy calendar_exceptions_insert on public.calendar_event_exceptions for insert to authenticated with check(public.is_calendar_event_owner(event_id,(select auth.uid())));
create policy calendar_exceptions_update on public.calendar_event_exceptions for update to authenticated using(public.is_calendar_event_owner(event_id,(select auth.uid()))) with check(public.is_calendar_event_owner(event_id,(select auth.uid())));
create policy calendar_exceptions_delete on public.calendar_event_exceptions for delete to authenticated using(public.is_calendar_event_owner(event_id,(select auth.uid())));

drop policy calendar_guests_owner on public.calendar_event_guests;
drop policy calendar_guests_self on public.calendar_event_guests;
drop policy calendar_guests_response on public.calendar_event_guests;
create policy calendar_guests_read on public.calendar_event_guests for select to authenticated using(profile_id=(select auth.uid()) or public.is_calendar_event_owner(event_id,(select auth.uid())));
create policy calendar_guests_insert on public.calendar_event_guests for insert to authenticated with check(public.is_calendar_event_owner(event_id,(select auth.uid())));
create policy calendar_guests_update on public.calendar_event_guests for update to authenticated using(profile_id=(select auth.uid()) or public.is_calendar_event_owner(event_id,(select auth.uid()))) with check(profile_id=(select auth.uid()) or public.is_calendar_event_owner(event_id,(select auth.uid())));
create policy calendar_guests_delete on public.calendar_event_guests for delete to authenticated using(public.is_calendar_event_owner(event_id,(select auth.uid())));

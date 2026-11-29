// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const alice = randomUUID(),
  bob = randomUUID(),
  guest = randomUUID(),
  project = randomUUID(),
  foreignProject = randomUUID()
async function as(id: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('set role authenticated')
}
const sample = {
  title: 'Meeting',
  starts_at: '2026-10-02T22:00:00Z',
  ends_at: '2026-10-02T23:00:00Z',
  timezone: 'Australia/Melbourne',
  is_all_day: false,
  rrule: 'RRULE:FREQ=DAILY;COUNT=10',
  project_id: project,
}
async function command(
  id: string,
  version: number,
  action = 'save',
  scope = 'all',
  data: unknown = sample,
  instance: string | null = null,
  next: string | null = null,
) {
  return db.query('select manage_calendar_event($1,$2,$3,$4,$5::jsonb,$6::date,null,$7) id', [
    id,
    version,
    action,
    scope,
    JSON.stringify(data),
    instance,
    next,
  ])
}
beforeAll(async () => {
  await db.exec(`create role authenticated;create role anon;create schema auth;
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema public,auth to authenticated,anon;
 create table profiles(id uuid primary key);create table projects(id uuid primary key,owner_id uuid references profiles);
 create table tasks(project_id uuid,due_on date);create table milestones(project_id uuid,starts_on date,ends_on date);
 create table calendar_events(id uuid primary key default gen_random_uuid(),project_id uuid references projects,owner_id uuid not null references profiles,title text not null,starts_at timestamptz not null,ends_at timestamptz not null,notes text,created_at timestamptz default now(),rrule text,is_all_day boolean default false,color text,timezone text default 'UTC',updated_at timestamptz default now());
 create table calendar_event_exceptions(id uuid primary key default gen_random_uuid(),event_id uuid references calendar_events on delete cascade,original_date date,exception_type text,new_title text,new_starts_at timestamptz,new_ends_at timestamptz,new_notes text,unique(event_id,original_date));
 create table calendar_event_guests(id uuid primary key default gen_random_uuid(),event_id uuid references calendar_events on delete cascade,profile_id uuid references profiles,display_name text,rsvp_state text default 'invited',created_at timestamptz default now(),unique(event_id,profile_id));
 create table coordination_objects(id uuid primary key default gen_random_uuid(),owner_id uuid references profiles,source_table text,source_id uuid,kind text,display_kind text,title text,summary text,intent text,state text,starts_at timestamptz,ends_at timestamptz,is_all_day boolean,linked_project_id uuid references projects,metadata jsonb default '{}',unique(source_table,source_id));
 create function user_can_access_project(p uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.projects where id=p and owner_id=auth.uid())$$;
 create function is_calendar_event_owner(p uuid,u uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.calendar_events where id=p and owner_id=auth.uid())$$;
 create function is_calendar_event_guest(p uuid,u uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.calendar_event_guests where event_id=p and profile_id=auth.uid())$$;
 alter table calendar_events enable row level security;alter table calendar_event_exceptions enable row level security;alter table calendar_event_guests enable row level security;alter table coordination_objects enable row level security;
 create policy calendar_events_modify_own on calendar_events for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 create policy calendar_events_invited_select on calendar_events for select to authenticated using(is_calendar_event_guest(id,auth.uid()));
 create policy calendar_events_select_own on calendar_events for select to authenticated using(owner_id=auth.uid());
 create policy events_project_read on calendar_events for select to authenticated using(project_id is not null and user_can_access_project(project_id));
 create policy calendar_exceptions_owner on calendar_event_exceptions for all using(is_calendar_event_owner(event_id,auth.uid()));
 create policy calendar_guests_owner on calendar_event_guests for all to authenticated using(is_calendar_event_owner(event_id,auth.uid())) with check(is_calendar_event_owner(event_id,auth.uid()));
 create policy calendar_guests_self on calendar_event_guests for select to authenticated using(profile_id=auth.uid());
 create policy co_owner on coordination_objects for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 grant select,insert,update,delete on calendar_events,calendar_event_exceptions,calendar_event_guests,coordination_objects to authenticated;grant select on projects,profiles to authenticated;`)
  await db.query('insert into profiles values($1),($2),($3)', [alice, bob, guest])
  await db.query('insert into projects values($1,$2),($3,$4)', [
    project,
    alice,
    foreignProject,
    bob,
  ])
  const dir = new URL('../../../../supabase/migrations/', import.meta.url)
  const path = readdirSync(dir).find((f) => f.endsWith('_calendar_workflow.sql'))!
  await db.exec(readFileSync(new URL(path, dir), 'utf8'))
  const policies=readdirSync(dir).find(f=>f.endsWith('_calendar_policy_performance.sql'))!
  await db.exec(readFileSync(new URL(policies,dir),'utf8'))
  await as(alice)
}, 30000)
afterAll(() => db.close())
it('rejects foreign projects, invalid dates/links/timezones and stale versions', async () => {
  await as(alice)
  await expect(
    command(randomUUID(), 0, 'save', 'all', {
      ...sample,
      project_id: foreignProject,
    }),
  ).rejects.toThrow('Project access')
  for (const patch of [
    { ends_at: sample.starts_at },
    { meeting_url: 'javascript:alert(1)' },
    { title: '' },
    { timezone: 'Bad/Zone' },
    { is_all_day: true },
  ])
    await expect(command(randomUUID(), 0, 'save', 'all', { ...sample, ...patch })).rejects.toThrow()
  const id = randomUUID()
  await command(id, 0)
  await expect(command(id, 0)).rejects.toThrow('changed')
  await command(id, 1, 'save', 'all', { ...sample, title: 'Updated' })
  expect(
    (
      await db.query<{ title: string }>(
        'select title from coordination_objects where source_id=$1',
        [id],
      )
    ).rows[0].title,
  ).toBe('Updated')
  await as(bob)
  expect((await db.query('select * from calendar_events where id=$1', [id])).rows).toHaveLength(0)
  await expect(command(id, 2)).rejects.toThrow('unavailable')
})
it('keeps recurrence while changing one instance; guests see exceptions and can only RSVP', async () => {
  await as(alice)
  const id = randomUUID()
  await command(id, 0)
  await command(
    id,
    1,
    'save',
    'this',
    {
      ...sample,
      title: 'Only Tuesday',
      starts_at: '2026-10-05T22:00:00Z',
      ends_at: '2026-10-05T23:00:00Z',
    },
    '2026-10-06',
  )
  expect(
    (await db.query<{ rrule: string }>('select rrule from calendar_events where id=$1', [id]))
      .rows[0].rrule,
  ).toBe(sample.rrule)
  const gid = randomUUID()
  await db.query(
    'insert into calendar_event_guests(id,event_id,profile_id,display_name) values($1,$2,$3,$4)',
    [gid, id, guest, 'Guest'],
  )
  await as(guest)
  expect(
    (await db.query('select * from calendar_event_exceptions where event_id=$1', [id])).rows,
  ).toHaveLength(1)
  await expect(command(id, 2, 'delete')).rejects.toThrow('unavailable')
  await db.query("select calendar_rsvp($1,'accepted')", [gid])
  await expect(
    db.query('update calendar_event_guests set profile_id=$1 where id=$2', [bob, gid]),
  ).rejects.toThrow('Only your response')
})
it('splits atomically at the event timezone boundary', async () => {
  await as(alice)
  const id = randomUUID(),
    next = randomUUID()
  await command(id, 0)
  await expect(
    command(id, 1, 'save', 'future', { ...sample, title: '' }, '2026-10-06', next),
  ).rejects.toThrow()
  expect(
    (await db.query<{ version: number }>('select version from calendar_events where id=$1', [id]))
      .rows[0].version,
  ).toBe(1)
  await command(
    id,
    1,
    'save',
    'future',
    {
      ...sample,
      starts_at: '2026-10-05T22:00:00Z',
      ends_at: '2026-10-05T23:00:00Z',
      rrule: 'RRULE:FREQ=DAILY;COUNT=7',
    },
    '2026-10-06',
    next,
  )
  const rows = await db.query<{ id: string; rrule: string }>(
    'select id,rrule from calendar_events where id in($1,$2)',
    [id, next],
  )
  expect(rows.rows).toHaveLength(2)
  expect(rows.rows.find((r) => r.id === id)?.rrule).toContain('UNTIL=20261005T125959Z')
  expect(rows.rows.find((r) => r.id === next)?.rrule).toBe('RRULE:FREQ=DAILY;COUNT=7')
})
it('deletes this/future/all correctly and archives deleted events in the timeline', async () => {
  await as(alice)
  const id = randomUUID()
  await command(id, 0)
  await command(id, 1, 'delete', 'this', {}, '2026-10-06')
  expect(
    (
      await db.query<{ exception_type: string }>(
        'select exception_type from calendar_event_exceptions where event_id=$1',
        [id],
      )
    ).rows[0].exception_type,
  ).toBe('deleted')
  await command(id, 2, 'delete', 'future', {}, '2026-10-07')
  await command(id, 3, 'delete')
  expect(
    (
      await db.query<{ state: string }>(
        'select state from coordination_objects where source_id=$1',
        [id],
      )
    ).rows[0].state,
  ).toBe('archived')
})
it('prevents divergent calendar projections while preserving title changes', async () => {
  await as(alice)
  const id = randomUUID()
  await command(id, 0)
  await expect(
    db.query('update coordination_objects set starts_at=now() where source_id=$1', [id]),
  ).rejects.toThrow('Calendar')
  await expect(
    db.query('delete from coordination_objects where source_id=$1', [id]),
  ).rejects.toThrow('Calendar')
  await db.query("update coordination_objects set title='Renamed' where source_id=$1", [id])
  expect(
    (await db.query<{ title: string }>('select title from calendar_events where id=$1', [id]))
      .rows[0].title,
  ).toBe('Renamed')
})
it('rejects forged exception fields and anonymous command access', async () => {
  await as(alice)
  const id = randomUUID()
  await command(id, 0)
  await expect(
    db.query(
      "insert into calendar_event_exceptions(event_id,original_date,exception_type,new_title,new_starts_at,new_ends_at,overrides) values($1,'2026-10-03','modified','Bad',$2,$3,'{\"ownerId\":\"someone\"}')",
      [id, sample.starts_at, sample.ends_at],
    ),
  ).rejects.toThrow('Invalid occurrence fields')
  await db.exec('reset role;set role anon')
  await expect(command(id, 1, 'delete')).rejects.toThrow('permission denied')
})
it('imports atomically, skips stable IDs on retry, and cannot overwrite another owner', async () => {
  await as(alice)
  const first = randomUUID(),
    second = randomUUID()
  const valid = {
    id: first,
    event: sample,
    exceptions: [{ date: '2026-10-04', deleted: true }],
  }
  await expect(
    db.query('select import_calendar_events($1::jsonb)', [
      JSON.stringify([valid, { id: second, event: { ...sample, title: '' } }]),
    ]),
  ).rejects.toThrow()
  expect((await db.query('select id from calendar_events where id=$1', [first])).rows).toHaveLength(
    0,
  )
  const result = await db.query<{
    result: { imported: number; skipped: number }
  }>('select import_calendar_events($1::jsonb) result', [JSON.stringify([valid])])
  expect(result.rows[0].result).toEqual({ imported: 1, skipped: 0 })
  expect(
    (
      await db.query<{ result: { imported: number; skipped: number } }>(
        'select import_calendar_events($1::jsonb) result',
        [JSON.stringify([valid])],
      )
    ).rows[0].result,
  ).toEqual({ imported: 0, skipped: 1 })
  await as(bob)
  await expect(
    db.query('select import_calendar_events($1::jsonb)', [
      JSON.stringify([{ id: first, event: { ...sample, project_id: null } }]),
    ]),
  ).rejects.toThrow()
  await as(alice)
  expect(
    (await db.query('select * from calendar_event_exceptions where event_id=$1', [first])).rows,
  ).toHaveLength(1)
})

// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const alice = '00000000-0000-0000-0000-000000000001'
const bob = '00000000-0000-0000-0000-000000000002'
async function as(id: string) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id])
  await db.exec('set role authenticated')
}
beforeAll(async () => {
  await db.exec(`create role authenticated; create role anon; create schema auth; create schema storage;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth,public,storage to authenticated,anon;
    create table projects(id integer primary key, owner_id uuid, created_at timestamptz default now());
    create table project_expenses(id integer primary key,project_id integer,owner_id uuid,created_at timestamptz default now());
    create table notifications(id integer primary key,profile_id uuid,created_at timestamptz default now());
    create table storage.objects(id integer primary key,owner_id uuid);
    alter table projects enable row level security;
    alter table project_expenses enable row level security;
    alter table notifications enable row level security;
    alter table storage.objects enable row level security;
    create policy project_write on projects for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
    create policy project_read on projects for select using(owner_id=auth.uid());
    create policy shared_read on projects for select to authenticated using(id=3);
    create policy expense_write on project_expenses for all using(owner_id=auth.uid() and exists(select 1 from projects p where p.id=project_id and p.owner_id=auth.uid())) with check(owner_id=auth.uid());
    create policy note_read on notifications for select using(profile_id=(select auth.uid()));
    create policy files_own on storage.objects for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
    grant select,insert,update,delete on projects,project_expenses,notifications,storage.objects to authenticated;
    insert into projects(id,owner_id) values(1,'${alice}'),(2,'${bob}'),(3,'${bob}');
    insert into project_expenses(id,project_id,owner_id) values(1,1,'${alice}'),(2,2,'${bob}');
    insert into storage.objects values(1,'${alice}'),(2,'${bob}');`)
  const dir = new URL('../../../../supabase/migrations/', import.meta.url)
  const file = readdirSync(dir).find(f => f.endsWith('_rls_query_efficiency.sql'))!
  await db.exec(readFileSync(new URL(file, dir), 'utf8'))
}, 30000)
afterAll(() => db.close())
it('preserves ownership, shared read access and storage isolation', async () => {
  await as(alice)
  expect((await db.query('select id from projects order by id')).rows).toEqual([{ id: 1 }, { id: 3 }])
  expect((await db.query('select id from project_expenses')).rows).toEqual([{ id: 1 }])
  expect((await db.query('select id from storage.objects')).rows).toEqual([{ id: 1 }])
  await expect(db.query('update projects set owner_id=$1 where id=1', [bob])).rejects.toThrow('row-level security')
  await expect(db.query('insert into storage.objects values(3,$1)', [bob])).rejects.toThrow('row-level security')
  await as(bob)
  expect((await db.query('select id from project_expenses')).rows).toEqual([{ id: 2 }])
  await db.exec('reset role; set role anon')
  await expect(db.query('select * from projects')).rejects.toThrow('permission denied')
})
it('removes only duplicate reads and caches auth independently of row predicates', async () => {
  await db.exec('reset role')
  const policies = (await db.query<{ policyname: string; qual: string }>("select policyname,qual from pg_policies where schemaname='public'")).rows
  expect(policies.some(p => p.policyname === 'project_read')).toBe(false)
  expect(policies.some(p => p.policyname === 'shared_read')).toBe(true)
  expect(policies.filter(p => p.policyname === 'note_read')[0].qual.match(/auth.uid/g)).toHaveLength(1)
  await as(alice)
  const plan = await db.query('explain (format json) select * from project_expenses')
  expect(JSON.stringify(plan.rows)).toContain('InitPlan')
})

// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest'

const db = new PGlite()
const alice = '00000000-0000-0000-0000-000000000001'
const bob = '00000000-0000-0000-0000-000000000002'
const file = '10000000-0000-0000-0000-000000000001.webp'
const aPath = `${alice}/${file}`, bPath = `${bob}/${file}`
async function as(id: string | null) {
  await db.exec('reset role')
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id ?? ''])
  await db.exec(`set role ${id ? 'authenticated' : 'anon'}`)
}
async function photos(ids = [alice, bob], expected: string | null = null) {
  return (await db.query<{ value: { id: string; path: string | null; colour: string | null }[] }>(
    'select public.get_profile_photos($1,$2) value', [ids, expected],
  )).rows[0].value
}
beforeAll(async () => {
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth; create schema storage; create schema flow_private;
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth,storage,flow_private to anon,authenticated;
    create table public.profiles(id uuid primary key,avatar_path text,private_detail text);
    create table public.social_profiles(id uuid primary key,is_private boolean default false);
    create table public.social_preferences(user_id uuid,subject_id uuid,blocked boolean);
    create function public.social_blocked(p_subject uuid) returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.social_preferences where blocked and ((user_id=auth.uid() and subject_id=p_subject) or (subject_id=auth.uid() and user_id=p_subject)))$$;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,unique(bucket_id,name));
    alter table public.profiles enable row level security;
    create policy profile_owner on public.profiles for all to authenticated using(id=auth.uid()) with check(id=auth.uid());
    grant select,insert,update on public.profiles to authenticated;
    alter table storage.objects enable row level security;
    grant select on storage.objects to anon;
    grant select,insert,update,delete on storage.objects to authenticated;
  `)
  await db.exec(readFileSync(new URL('../../../../supabase/migrations/20261202033334_profile_photos.sql', import.meta.url), 'utf8'))
  await db.query('insert into public.profiles(id) values($1),($2)', [alice, bob])
  await db.query('insert into public.social_profiles(id) values($1),($2)', [alice, bob])
}, 30_000)
beforeEach(async () => {
  await db.exec("reset role; update public.profiles set avatar_path=null,avatar_colour=null; update public.social_profiles set is_private=false; delete from storage.objects; delete from public.social_preferences;")
  for (const id of [alice, bob]) {
    await as(id)
    await db.query("insert into storage.objects(bucket_id,name) values('profile-photos',$1)", [`${id}/${file}`])
    await db.query('update public.profiles set avatar_path=$1 where id=$2', [`${id}/${file}`, id])
  }
})
afterAll(() => db.close())

it('shares only allowlisted appearance fields, without granting private profile access', async () => {
  await as(null)
  expect(await photos()).toEqual([{ id: alice, path: aPath, colour: null }, { id: bob, path: bPath, colour: null }])
  await expect(db.query('select * from public.profiles')).rejects.toThrow(/permission denied/)
  expect((await db.query('select name from storage.objects')).rows).toHaveLength(2)
})
it('hides private profiles from visitors but follows the existing member audience', async () => {
  await db.exec('reset role')
  await db.query('update social_profiles set is_private=true where id=$1', [alice])
  await as(null)
  expect((await photos()).map((p) => p.id)).toEqual([bob])
  expect((await db.query('select name from storage.objects')).rows).toEqual([{ name: bPath }])
  await as(bob)
  expect(await photos([alice], bob)).toHaveLength(1)
})
it.each([true, false])('honours blocks in either direction (outbound=%s)', async (outbound) => {
  await db.exec('reset role')
  await db.query('insert into social_preferences values($1,$2,true)', outbound ? [alice, bob] : [bob, alice])
  await as(bob)
  expect(await photos([alice], bob)).toEqual([])
  expect((await db.query('select name from storage.objects')).rows).toEqual([{ name: bPath }])
})
it('prevents attaching missing files, another account’s files, arbitrary URLs or unsafe types', async () => {
  await as(alice)
  for (const path of [bPath, `${alice}/20000000-0000-0000-0000-000000000001.png`, 'https://outside.test/avatar.png', `${alice}/bad.svg`]) {
    await expect(db.query('update profiles set avatar_path=$1 where id=$2', [path, alice])).rejects.toThrow(/belonging to your account/)
  }
  expect(await photos([alice], alice)).toEqual([{ id: alice, path: aPath, colour: null }])
})
it('prevents cross-account upload, overwrite and deletion', async () => {
  await as(alice)
  await expect(db.query("insert into storage.objects(bucket_id,name) values('profile-photos',$1)", [`${bob}/20000000-0000-0000-0000-000000000001.jpg`])).rejects.toThrow(/row-level security/)
  expect((await db.query('update storage.objects set name=$1 where name=$2 returning id', ['changed', aPath])).rows).toEqual([])
  expect((await db.query('delete from storage.objects where name=$1 returning id', [bPath])).rows).toEqual([])
  expect((await db.query('update profiles set avatar_colour=$1 where id=$2 returning id', ['rose', bob])).rows).toEqual([])
})
it('only shares the current file and refuses to delete a committed photo during ambiguous-save cleanup', async () => {
  const draft = `${alice}/20000000-0000-0000-0000-000000000001.webp`
  await as(alice)
  await db.query("insert into storage.objects(bucket_id,name) values('profile-photos',$1)", [draft])
  expect((await db.query('delete from storage.objects where name=$1 returning id', [aPath])).rows).toEqual([])
  await as(null)
  expect((await db.query('select name from storage.objects where name=$1', [draft])).rows).toEqual([])
  await as(alice)
  await db.query('update profiles set avatar_path=$1 where id=$2', [draft, alice])
  await as(null)
  expect((await db.query('select name from storage.objects where name=$1', [aPath])).rows).toEqual([])
  await as(alice)
  expect((await db.query('delete from storage.objects where name=$1 returning id', [aPath])).rows).toHaveLength(1)
})
it('preserves the selected colour after removing a photo and bounds both colours and requests', async () => {
  await as(alice)
  await db.query("update profiles set avatar_path=null,avatar_colour='sage' where id=$1", [alice])
  expect(await photos([alice], alice)).toEqual([{ id: alice, path: null, colour: 'sage' }])
  await expect(db.query("update profiles set avatar_colour='evil' where id=$1", [alice])).rejects.toThrow(/check constraint/)
  await expect(photos(Array(101).fill(alice), alice)).rejects.toThrow(/Too many profiles/)
  await expect(photos([bob], bob)).rejects.toThrow(/Account changed/)
  await as(null)
  await expect(photos([alice], alice)).rejects.toThrow(/Account changed/)
})
it('keeps the bucket private and the public metadata function security invoker', async () => {
  await db.exec('reset role')
  expect((await db.query('select public,file_size_limit,allowed_mime_types from storage.buckets')).rows).toEqual([
    { public: false, file_size_limit: 524288, allowed_mime_types: ['image/webp','image/png','image/jpeg'] },
  ])
  expect((await db.query("select prosecdef from pg_proc where oid='public.get_profile_photos(uuid[],uuid)'::regprocedure")).rows[0]).toEqual({ prosecdef: false })
})

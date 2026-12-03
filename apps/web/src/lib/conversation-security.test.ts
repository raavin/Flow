// @vitest-environment node
import { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { beforeAll, afterAll, it, expect } from 'vitest'
const db = new PGlite()
const a = '00000000-0000-0000-0000-000000000001',
  b = '00000000-0000-0000-0000-000000000002',
  c = '00000000-0000-0000-0000-000000000003'
const post = '10000000-0000-0000-0000-000000000001',
  project = '20000000-0000-0000-0000-000000000001'
async function as(user: string) {
  await db.exec('reset role')
  await db.query<Record<string, unknown>>("select set_config('request.jwt.claim.sub',$1,false)", [
    user,
  ])
  await db.exec('set role authenticated')
}
beforeAll(async () => {
  await db.exec(`create role anon; create role authenticated; create schema auth; create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema public,auth to authenticated,anon;
 create table profiles(id uuid primary key);
 create table social_profiles(id uuid primary key references profiles,handle text,display_name text);
 create table projects(id uuid primary key default gen_random_uuid(),owner_id uuid,title text,category text,target_date date);
 create table project_participants(id uuid primary key default gen_random_uuid(),project_id uuid,owner_id uuid,name text,contact_hint text,role text,status text);
 create table posts(id uuid primary key default gen_random_uuid(),author_id uuid,body text,visibility text,reply_to_post_id uuid,linked_project_id uuid,is_promoted boolean default false,created_at timestamptz default now());
 create table social_follows(follower_id uuid,followee_id uuid);
 create table dm_threads(id uuid primary key default gen_random_uuid(),owner_id uuid,title text,thread_kind text,linked_project_id uuid,created_at timestamptz default now());
 create table dm_thread_members(thread_id uuid,user_id uuid,primary key(thread_id,user_id));
 create table dm_messages(id uuid primary key default gen_random_uuid(),thread_id uuid,author_id uuid,body text,created_at timestamptz default now());
 create table calendar_events(id uuid primary key default gen_random_uuid(),owner_id uuid,project_id uuid,title text,starts_at timestamptz,ends_at timestamptz);
 create table coordination_objects(parent_id uuid,summary text,metadata jsonb,is_all_day boolean,id uuid primary key default gen_random_uuid(),owner_id uuid,source_table text,source_id uuid,kind text,display_kind text,title text,intent text,state text,starts_at timestamptz,ends_at timestamptz,due_at timestamptz,linked_project_id uuid,flexibility text);
 create table coordination_messages(coordination_object_id uuid,author_id uuid,body text);
 create table tasks(project_id uuid);create table milestones(project_id uuid);create table project_notes(project_id uuid);
 create table notifications(profile_id uuid,title text,body text,kind text,link_url text);
 create table post_media(post_id uuid);create table post_topics(post_id uuid,topic_id uuid);create table topics(id uuid,slug text,label text);create table marketplace_listings(id uuid,title text);create table jobs(id uuid,title text);create table post_engagements(post_id uuid,user_id uuid,reposted boolean,bookmarked boolean,created_at timestamptz);create table post_label_flags(post_id uuid);
 alter table coordination_objects enable row level security;alter table coordination_messages enable row level security;create policy coordination_owner on coordination_objects for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 alter table posts enable row level security; alter table projects enable row level security; alter table project_participants enable row level security;
 create policy projects_owner on projects for all using(owner_id=auth.uid()) with check(owner_id=auth.uid());
 grant select,insert,update,delete on all tables in schema public to authenticated;
 `)
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261127031320_social_workflow_integrity.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.exec(`
    create schema storage;
    grant usage on schema storage to authenticated;
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant select on storage.objects to authenticated;
    create policy media_own on storage.objects for select to authenticated using(split_part(name,'/',1)=auth.uid()::text);
    alter table dm_threads add constraint dm_threads_thread_kind_check check(thread_kind in ('direct','group'));
    alter table dm_messages add column metadata jsonb default '{}'::jsonb;
    alter table dm_messages add constraint dm_messages_thread_id_fkey foreign key(thread_id) references dm_threads on delete cascade;
    alter table dm_thread_members add column created_at timestamptz default now();
    alter table dm_thread_members add constraint dm_thread_members_thread_fkey foreign key(thread_id) references dm_threads on delete cascade;
    alter table dm_threads enable row level security;
    alter table dm_thread_members enable row level security;
    alter table dm_messages enable row level security;
    create policy dm_threads_read_member on dm_threads for select using(owner_id=auth.uid());
    create policy dm_threads_write_owner on dm_threads for all using(owner_id=auth.uid());
    create policy dm_thread_members_read_member on dm_thread_members for select using(user_id=auth.uid());
    create policy dm_messages_read_member on dm_messages for select using(author_id=auth.uid());
    create policy dm_messages_write_member on dm_messages for all using(author_id=auth.uid());
    revoke insert,update,delete on dm_thread_members from authenticated;
  `)
  await db.exec(
    readFileSync(
      new URL(
        '../../../../supabase/migrations/20261203223032_conversation_workflow.sql',
        import.meta.url,
      ),
      'utf8',
    ),
  )
  await db.query<Record<string, unknown>>('insert into profiles values($1),($2),($3)', [a, b, c])
  await db.query<Record<string, unknown>>(
    "insert into social_profiles values($1,'alice','Alice'),($2,'bob','Bob'),($3,'carol','Carol')",
    [a, b, c],
  )
  await db.query<Record<string, unknown>>(
    "insert into projects(id,owner_id,title) values($1,$2,'Party')",
    [project, a],
  )
  await as(a)
  await db.query<Record<string, unknown>>(
    "insert into posts(id,author_id,body,visibility) values($1,$2,'Private followers discussion','followers')",
    [post, a],
  )
  await db.exec('reset role')
  await db.query<Record<string, unknown>>('insert into social_follows values($1,$2)', [b, a])
}, 30000)
afterAll(() => db.close())
async function open(projectId = project) {
  return (await db.query<{ id: string }>('select open_project_conversation($1) id', [projectId]))
    .rows[0].id
}
async function group(members = [b], title = 'Our group') {
  return (
    await db.query<{ id: string }>("select id from create_dm_thread($1,'group',null,$2::uuid[])", [
      title,
      members,
    ])
  ).rows[0].id
}
async function send(thread: string, author: string, body = 'Hello', reply: string | null = null) {
  return (
    await db.query<{ id: string }>(
      'insert into dm_messages(thread_id,author_id,body,reply_to_id) values($1,$2,$3,$4) returning id',
      [thread, author, body, reply],
    )
  ).rows[0].id
}

it('opens the same project conversation from either member and revokes removed-member access', async () => {
  await as(a)
  const first = await open()
  const msg = await send(first, a)
  await as(b)
  await expect(open()).rejects.toThrow('Project access required')
  await db.exec('reset role')
  await db.query(
    "insert into project_participants(project_id,profile_id,status) values($1,$2,'active')",
    [project, b],
  )
  await as(b)
  await db.query('select mark_conversation_read($1,now())', [first])
  expect(
    (
      await db.query('select user_id from dm_thread_members where thread_id=$1 and user_id=$2', [
        first,
        b,
      ])
    ).rows,
  ).toHaveLength(1)
  expect(await open()).toBe(first)
  expect((await db.query('select id from dm_messages where id=$1', [msg])).rows).toHaveLength(1)
  await db.query('select mark_conversation_read($1,now())', [first])
  expect(
    (
      await db.query<{ unread: number }>('select unread from conversation_inbox() where id=$1', [
        first,
      ])
    ).rows[0].unread,
  ).toBe(0)
  await db.exec('reset role')
  await db.query("update project_participants set status='declined' where profile_id=$1", [b])
  await as(b)
  expect((await db.query('select id from dm_threads where id=$1', [first])).rows).toHaveLength(0)
  expect((await db.query('select id from dm_messages where id=$1', [msg])).rows).toHaveLength(0)
  await expect(send(first, b)).rejects.toThrow(/access|policy/)
  await expect(
    db.query("select create_source_action(gen_random_uuid(),null,$1,'task','Copy',null,null)", [
      msg,
    ]),
  ).rejects.toThrow('Message unavailable')
  await expect(db.query('select conversation_people($1)', [first])).rejects.toThrow('access')
})
it('keeps direct/group creation checked and rejects direct table access or spoofed membership probes', async () => {
  await as(a)
  const id = await group()
  await expect(
    db.query("update dm_threads set thread_kind='project' where id=$1", [id]),
  ).rejects.toThrow('permission denied')
  await expect(
    db.query("insert into dm_threads(owner_id,title,thread_kind) values($1,'forged','group')", [a]),
  ).rejects.toThrow('permission denied')
  await expect(
    db.query('insert into dm_thread_members(thread_id,user_id) values($1,$2)', [id, c]),
  ).rejects.toThrow('permission denied')
  await as(c)
  expect(
    (await db.query<{ allowed: boolean }>('select is_dm_thread_member($1,$2) allowed', [id, a]))
      .rows[0].allowed,
  ).toBe(false)
  await expect(
    db.query("select create_dm_thread('forged','project',$1,array[$2::uuid])", [project, a]),
  ).rejects.toThrow()
})
it('checks replies, author edits, pins and reactions against the same conversation audience', async () => {
  await as(a)
  const id = await group(),
    other = await group([c])
  const msg = await send(id, a),
    privateMsg = await send(other, a, 'Other group')
  await expect(send(id, a, 'Quote private', privateMsg)).rejects.toThrow(
    'Reply must be in this conversation',
  )
  await as(b)
  const reply = await send(id, b, 'Reply', msg)
  await expect(db.query("select change_dm_message($1,'edit','Changed')", [msg])).rejects.toThrow(
    'own messages',
  )
  await db.query("select change_dm_message($1,'pin')", [msg])
  await db.query("insert into dm_reactions values($1,$2,'👍')", [msg, b])
  await expect(
    db.query('update dm_messages set author_id=$1 where id=$2', [b, msg]),
  ).rejects.toThrow('permission denied')
  await as(c)
  expect(
    (await db.query('select * from dm_reactions where message_id=$1', [msg])).rows,
  ).toHaveLength(0)
  await expect(db.query("insert into dm_reactions values($1,$2,'👍')", [msg, c])).rejects.toThrow(
    /policy/,
  )
  await as(a)
  await db.query("select change_dm_message($1,'edit','Corrected')", [msg])
  expect(
    (await db.query<{ body: string }>('select body from dm_messages where id=$1', [msg])).rows[0]
      .body,
  ).toBe('Corrected')
  await db.query("select change_dm_message($1,'delete')", [msg])
  expect(
    (
      await db.query<{ reply_to_id: string | null }>(
        'select reply_to_id from dm_messages where id=$1',
        [reply],
      )
    ).rows[0].reply_to_id,
  ).toBeNull()
})
it('allows group owners to add people, requires explicit leaving, and transfers ownership safely', async () => {
  await as(a)
  const id = await group()
  const msg = await send(id, a)
  await as(b)
  await expect(
    db.query("select manage_conversation($1,'save','Changed',array[$2::uuid])", [id, c]),
  ).rejects.toThrow('Only the group owner')
  await as(a)
  await db.query("select manage_conversation($1,'save','Weekend makers',array[$2::uuid])", [id, c])
  await as(c)
  expect((await db.query('select id from dm_messages where id=$1', [msg])).rows).toHaveLength(1)
  await as(a)
  await db.query("select manage_conversation($1,'leave')", [id])
  expect((await db.query('select id from dm_threads where id=$1', [id])).rows).toHaveLength(0)
  await as(b)
  expect(
    (await db.query<{ owner_id: string }>('select owner_id from dm_threads where id=$1', [id]))
      .rows[0].owner_id,
  ).toBe(b)
  await db.query('select conversation_settings($1,true)', [id])
  expect(
    (await db.query<{ muted: boolean }>('select muted from conversation_inbox() where id=$1', [id]))
      .rows[0].muted,
  ).toBe(true)
  await as(c)
  expect(
    (await db.query<{ muted: boolean }>('select muted from conversation_inbox() where id=$1', [id]))
      .rows[0].muted,
  ).toBe(false)
})
it('marks only rendered history as read and keeps later arrivals unread', async () => {
  await as(a)
  const id = await group()
  const msg = await send(id, a)
  await db.exec('reset role')
  await db.query("update dm_messages set created_at=now()-interval '5 minutes' where id=$1", [msg])
  const old = (
    await db.query<{ created_at: string }>('select created_at from dm_messages where id=$1', [msg])
  ).rows[0].created_at
  await as(a)
  await send(id, a, 'New arrival')
  await as(b)
  await db.query('select mark_conversation_read($1,$2)', [id, old])
  expect(
    (
      await db.query<{ unread: number }>('select unread from conversation_inbox() where id=$1', [
        id,
      ])
    ).rows[0].unread,
  ).toBe(1)
})
it('paginates equal-time conversation entries without losing rows', async () => {
  await db.exec('reset role')
  await db.exec('delete from dm_threads')
  await as(a)
  for (let i = 0; i < 51; i++) await group([b], `Group ${i}`)
  await db.exec("reset role; update dm_threads set created_at='2026-01-01T00:00:00Z'")
  await as(a)
  const page = (
    await db.query<{ id: string; last_at: string }>('select * from conversation_inbox()')
  ).rows
  const next = (
    await db.query<{ id: string }>('select * from conversation_inbox($1,$2)', [
      page[49].last_at,
      page[49].id,
    ])
  ).rows
  expect(page).toHaveLength(50)
  expect(next).toHaveLength(1)
  expect(new Set([...page, ...next].map((x) => x.id)).size).toBe(51)
})
it('does not expose private conversation RPCs to visitors', async () => {
  await db.exec('reset role; set role anon')
  for (const call of [
    'conversation_inbox()',
    `open_project_conversation('${project}')`,
    `conversation_people('${project}')`,
    `conversation_settings('${project}',true)`,
  ])
    await expect(db.query(`select ${call}`)).rejects.toThrow('permission denied')
})

it('shares photos only with conversation members and rejects borrowed photo paths', async () => {
  await as(a)
  const id = await group()
  const path = `${a}/photo.webp`
  await db.exec('reset role')
  await db.query("insert into storage.objects(bucket_id,name) values('dm-media',$1)", [path])
  await as(a)
  await db.query(
    "insert into dm_messages(thread_id,author_id,body,metadata) values($1,$2,'Photo',$3)",
    [id, a, JSON.stringify({ imagePaths: [path] })],
  )
  await as(b)
  expect(
    (await db.query('select name from storage.objects where name=$1', [path])).rows,
  ).toHaveLength(1)
  await expect(
    db.query(
      "insert into dm_messages(thread_id,author_id,body,metadata) values($1,$2,'Borrowed',$3)",
      [id, b, JSON.stringify({ imagePaths: [path] })],
    ),
  ).rejects.toThrow('Photo must be uploaded by the sender')
  await db.query("select manage_conversation($1,'leave')", [id])
  expect(
    (await db.query('select name from storage.objects where name=$1', [path])).rows,
  ).toHaveLength(0)
  await as(c)
  expect(
    (await db.query('select name from storage.objects where name=$1', [path])).rows,
  ).toHaveLength(0)
})

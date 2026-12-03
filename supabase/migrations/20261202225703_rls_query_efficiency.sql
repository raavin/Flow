-- Cache only row-independent auth.uid() calls. Preserve every policy predicate,
-- WITH CHECK and permissive/restrictive setting; do not cache row-dependent helpers.
do $$
declare p record; expression text;
begin
  for p in select * from pg_policies where schemaname in ('public','storage') loop
    if p.qual like '%auth.uid()%' and p.qual !~* 'SELECT\s+auth\.uid' then
      expression=replace(p.qual,'auth.uid()','(select auth.uid())');
      execute format('alter policy %I on %I.%I using (%s)',p.policyname,p.schemaname,p.tablename,expression);
    end if;
    if p.with_check like '%auth.uid()%' and p.with_check !~* 'SELECT\s+auth\.uid' then
      expression=replace(p.with_check,'auth.uid()','(select auth.uid())');
      execute format('alter policy %I on %I.%I with check (%s)',p.policyname,p.schemaname,p.tablename,expression);
    end if;
    -- Anonymous readers use allowlisted RPC projections, not private tables.
    if p.schemaname='public' and p.roles=array['public']::name[]
      and not has_table_privilege('anon',format('%I.%I',p.schemaname,p.tablename),'SELECT') then
      execute format('alter policy %I on %I.%I to authenticated',p.policyname,p.schemaname,p.tablename);
    end if;
  end loop;
  -- Remove a SELECT policy only if an ALL policy has the exact same predicate,
  -- roles and permissive mode. Different member/guest access stays untouched.
  for p in
    select s.* from pg_policies s where s.schemaname in ('public','storage') and s.cmd='SELECT'
      and exists(select 1 from pg_policies a where a.schemaname=s.schemaname
        and a.tablename=s.tablename and a.cmd='ALL' and a.roles=s.roles
        and a.permissive=s.permissive and a.qual=s.qual)
  loop
    execute format('drop policy %I on %I.%I',p.policyname,p.schemaname,p.tablename);
  end loop;
end $$;

-- Frequent owner/time and project/time reads; avoid speculative indexing of
-- every foreign key or removing indexes merely unused on this small database.
create index if not exists notifications_profile_created_idx on public.notifications(profile_id,created_at desc);
create index if not exists project_expenses_project_created_idx on public.project_expenses(project_id,created_at desc);
create index if not exists projects_owner_created_idx on public.projects(owner_id,created_at desc);

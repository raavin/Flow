-- Private, manually recorded sales. These records never certify a processor payment.
create schema if not exists private;
revoke all on schema private from public,anon;
grant usage on schema private to authenticated;

create table public.marketplace_sales (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 number bigint generated always as identity unique, project_id uuid references public.projects(id) on delete set null,
 customer_name text not null check(length(trim(customer_name)) between 1 and 200),
 status text not null default 'draft' check(status in ('draft','confirmed','completed','cancelled')),
 fulfillment text not null default 'unfulfilled' check(fulfillment in ('unfulfilled','in_progress','fulfilled')),
 currency_code text not null default 'AUD' check(currency_code='AUD'), sale_on date not null default current_date,
 due_on date, deliver_on date, notes text not null default '' check(length(notes)<=5000),
 total_cents integer not null default 0 check(total_cents>=0), received_cents integer not null default 0 check(received_cents>=0),
 refunded_cents integer not null default 0 check(refunded_cents between 0 and received_cents),
 cost_cents integer not null default 0 check(cost_cents>=0), cost_complete boolean not null default false,
 version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table public.marketplace_sale_lines (
 id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.marketplace_sales(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade,
 listing_id uuid references public.marketplace_listings(id) on delete restrict,
 title text not null check(length(trim(title)) between 1 and 200), kind text not null,
 quantity integer not null check(quantity between 1 and 100000), unit_price_cents integer not null check(unit_price_cents>=0),
 unit_cost_cents integer check(unit_cost_cents>=0), stock_tracked boolean not null default false,
 restocked_quantity integer not null default 0 check(restocked_quantity between 0 and quantity), position integer not null default 0
);
create table public.marketplace_inventory (
 listing_id uuid primary key references public.marketplace_listings(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade, enabled boolean not null default false,
 available integer not null default 0 check(available between 0 and 1000000), unit_cost_cents integer check(unit_cost_cents>=0),
 version integer not null default 1, updated_at timestamptz not null default now()
);
create table public.marketplace_sale_events (
 id uuid primary key default gen_random_uuid(), sale_id uuid not null references public.marketplace_sales(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade, action text not null, detail text not null default '',
 request_id uuid not null, request_hash text not null, result_id uuid not null, created_at timestamptz not null default now(),
 unique(owner_id,request_id)
);
create table public.marketplace_stock_events (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.marketplace_listings(id) on delete cascade,
 owner_id uuid not null references public.profiles(id) on delete cascade, sale_id uuid references public.marketplace_sales(id),
 quantity_change integer not null, reason text not null, request_id uuid, request_hash text, created_at timestamptz not null default now(),
 unique(owner_id,request_id)
);
create index marketplace_sales_owner_created on public.marketplace_sales(owner_id,created_at desc);
create index marketplace_sales_project on public.marketplace_sales(project_id);
create index marketplace_sale_lines_sale on public.marketplace_sale_lines(sale_id);
create index marketplace_sale_lines_listing on public.marketplace_sale_lines(listing_id);
create index marketplace_sale_lines_owner on public.marketplace_sale_lines(owner_id);
create index marketplace_inventory_owner on public.marketplace_inventory(owner_id);
create index marketplace_sale_events_sale on public.marketplace_sale_events(sale_id,created_at);
create index marketplace_stock_events_listing on public.marketplace_stock_events(listing_id,created_at desc);
create index marketplace_stock_events_sale on public.marketplace_stock_events(sale_id);

alter table public.marketplace_sales enable row level security;
alter table public.marketplace_sale_lines enable row level security;
alter table public.marketplace_inventory enable row level security;
alter table public.marketplace_sale_events enable row level security;
alter table public.marketplace_stock_events enable row level security;
revoke all on public.marketplace_sales,public.marketplace_sale_lines,public.marketplace_inventory,public.marketplace_sale_events,public.marketplace_stock_events from public,anon,authenticated;
grant select on public.marketplace_sales,public.marketplace_sale_lines,public.marketplace_inventory,public.marketplace_sale_events,public.marketplace_stock_events to authenticated;
create policy sale_owner_read on public.marketplace_sales for select to authenticated using(owner_id=(select auth.uid()));
create policy sale_line_owner_read on public.marketplace_sale_lines for select to authenticated using(owner_id=(select auth.uid()));
create policy inventory_owner_read on public.marketplace_inventory for select to authenticated using(owner_id=(select auth.uid()));
create policy sale_event_owner_read on public.marketplace_sale_events for select to authenticated using(owner_id=(select auth.uid()));
create policy stock_event_owner_read on public.marketplace_stock_events for select to authenticated using(owner_id=(select auth.uid()));

alter table public.financial_transactions add column linked_sale_id uuid references public.marketplace_sales(id) on delete restrict;
alter table public.financial_transactions add column sale_entry_kind text check(sale_entry_kind in ('receivable','payment','refund'));
alter table public.financial_transactions add constraint sale_entry_link check((linked_sale_id is null)=(sale_entry_kind is null));
alter table public.financial_transactions add constraint sale_payment_not_cost check(linked_sale_id is null or expense_id is null);
create index financial_transactions_sale on public.financial_transactions(linked_sale_id);
create unique index sale_one_receivable on public.financial_transactions(linked_sale_id) where sale_entry_kind='receivable';

-- Client writes to sales-linked money must go through the atomic, owner-checked commands.
create function private.protect_sale_money() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op<>'INSERT' and old.linked_sale_id is not null then raise exception 'Manage this entry from its sale'; end if;
  if tg_op<>'DELETE' and new.linked_sale_id is not null then raise exception 'Manage this entry from its sale'; end if;
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function private.protect_sale_money() from public,anon,authenticated;
create trigger protect_sale_money before insert or update or delete on public.financial_transactions for each row execute function private.protect_sale_money();

create function private.sync_marketplace_sale(p_id uuid) returns void language plpgsql security invoker set search_path='' as $$
declare s public.marketplace_sales; gross bigint; received bigint; refunded bigint; costs bigint; complete_cost boolean; due integer; listing uuid;
begin
 select * into s from public.marketplace_sales where id=p_id;
 select coalesce(sum(quantity::bigint*unit_price_cents),0),coalesce(sum((quantity-restocked_quantity)::bigint*unit_cost_cents),0),coalesce(bool_and(unit_cost_cents is not null),false)
 into gross,costs,complete_cost from public.marketplace_sale_lines where sale_id=p_id;
 select coalesce(sum(total_cents) filter(where sale_entry_kind='payment'),0),coalesce(sum(total_cents) filter(where sale_entry_kind='refund'),0)
 into received,refunded from public.financial_transactions where linked_sale_id=p_id and status='settled';
 if gross>2147483647 or costs>2147483647 then raise exception 'Sale amount is too large'; end if;
 update public.marketplace_sales set total_cents=gross,received_cents=received,refunded_cents=refunded,cost_cents=costs,cost_complete=complete_cost,updated_at=now() where id=p_id;
 -- A single outstanding amount is reduced as payments arrive; it never duplicates received income.
 due:=case when s.status in ('confirmed','completed') then greatest(gross-received,0)::integer else 0 end;
 select case when count(distinct listing_id)=1 and count(listing_id)=count(*) then min(listing_id::text)::uuid else null end into listing from public.marketplace_sale_lines where sale_id=p_id;
 if due>0 or exists(select 1 from public.financial_transactions where linked_sale_id=p_id and sale_entry_kind='receivable') then
  insert into public.financial_transactions(profile_id,linked_project_id,linked_listing_id,linked_sale_id,sale_entry_kind,transaction_role,transaction_type,source_kind,direction,description,counterparty_label,reference_number,currency_code,subtotal_cents,total_cents,seller_net_cents,status,occurred_at)
  values(s.owner_id,s.project_id,listing,s.id,'receivable','seller','sale','marketplace','in','Sale S-'||s.number||' · outstanding',s.customer_name,'S-'||s.number,'AUD',due,due,due,case when due=0 then 'cancelled' else 'pending' end,coalesce(s.due_on,s.sale_on)::timestamp at time zone 'Australia/Melbourne')
  on conflict(linked_sale_id) where sale_entry_kind='receivable' do update set subtotal_cents=excluded.subtotal_cents,total_cents=excluded.total_cents,seller_net_cents=excluded.seller_net_cents,status=excluded.status;
 end if;
end $$;
revoke all on function private.sync_marketplace_sale(uuid) from public,anon,authenticated;

-- SECURITY DEFINER is limited to private command code because clients cannot write the managed tables.
-- Every command authenticates, locks the seller's row, checks state and commits Money/stock together.
create function private.manage_marketplace_sale(p_action text,p_id uuid,p_request uuid,p_version integer,p_data jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); s public.marketplace_sales; e public.marketplace_sale_events; line jsonb; l public.marketplace_listings; item public.marketplace_sale_lines; inv public.marketplace_inventory;
 result uuid; project uuid; q integer; price integer; cost integer; position integer:=0; amount integer; listing uuid; tx public.financial_transactions; hash text; qty record; label text;
begin
 if uid is null then raise exception 'Sign in to manage sales'; end if;
 if p_action is null or p_version is null or p_version<0 or p_id is null or p_request is null or p_data is null or jsonb_typeof(p_data)<>'object' or length(p_data::text)>100000 then raise exception 'Invalid sale request'; end if;
 hash:=md5(p_action||p_id::text||p_version::text||p_data::text);
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text||p_request::text,0));
 select * into e from public.marketplace_sale_events where owner_id=uid and request_id=p_request;
 if found then
  if e.request_hash<>hash then raise exception 'This request was already used; reload the sale'; end if;
  return e.result_id;
 end if;
 -- Serialises creation as well as later changes, and prevents lost updates after a stale edit.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,1));
 select * into s from public.marketplace_sales where id=p_id for update;
 if found and s.owner_id<>uid then raise exception 'Sale not found'; end if;
 if s.id is not null and p_version<>s.version then raise exception 'This sale changed. Reload before saving'; end if;
 if s.id is null and (p_action<>'save' or p_version<>0) then raise exception 'Sale not found'; end if;
 result:=p_id;
 if p_action='save' then
  if s.id is not null and s.status<>'draft' then raise exception 'Confirmed sale details are fixed; cancel an unfulfilled sale or record a refund'; end if;
  project:=nullif(p_data->>'project_id','')::uuid;
  if project is not null and not exists(select 1 from public.projects where id=project and owner_id=uid) then raise exception 'Choose a project you own'; end if;
  if length(trim(coalesce(p_data->>'customer_name',''))) not between 1 and 200 then raise exception 'Enter the customer name'; end if;
  if jsonb_typeof(p_data->'lines') is distinct from 'array' or jsonb_array_length(p_data->'lines') not between 1 and 50 then raise exception 'Add between 1 and 50 sale lines'; end if;
  if s.id is null then
   insert into public.marketplace_sales(id,owner_id,project_id,customer_name,sale_on,due_on,deliver_on,notes)
   values(p_id,uid,project,trim(p_data->>'customer_name'),coalesce((p_data->>'sale_on')::date,current_date),nullif(p_data->>'due_on','')::date,nullif(p_data->>'deliver_on','')::date,coalesce(p_data->>'notes',''));
  else
   update public.marketplace_sales set project_id=project,customer_name=trim(p_data->>'customer_name'),sale_on=coalesce((p_data->>'sale_on')::date,current_date),due_on=nullif(p_data->>'due_on','')::date,deliver_on=nullif(p_data->>'deliver_on','')::date,notes=coalesce(p_data->>'notes','') where id=p_id;
   delete from public.marketplace_sale_lines where sale_id=p_id;
  end if;
  for line in select value from jsonb_array_elements(p_data->'lines') loop
   listing:=nullif(line->>'listing_id','')::uuid; l:=null;
   if listing is not null then
    select * into l from public.marketplace_listings where id=listing and owner_id=uid;
    if not found then raise exception 'Choose one of your own listings'; end if;
    if l.currency_code<>'AUD' then raise exception 'Sales currently use AUD'; end if;
   end if;
   q:=(line->>'quantity')::integer; price:=(line->>'unit_price_cents')::integer; cost:=nullif(line->>'unit_cost_cents','')::integer;
   if q is null or price is null then raise exception 'Enter quantity and unit price for every line'; end if;
   insert into public.marketplace_sale_lines(sale_id,owner_id,listing_id,title,kind,quantity,unit_price_cents,unit_cost_cents,position)
   values(p_id,uid,listing,trim(coalesce(nullif(line->>'title',''),l.title)),coalesce(l.kind,'service'),q,price,cost,position);
   position:=position+1;
  end loop;
  label:='Draft saved';
 elsif p_action='confirm' then
  if s.status<>'draft' then raise exception 'Only drafts can be confirmed'; end if;
  -- Share the listing -> inventory lock order with first-time stock setup.
  perform 1 from public.marketplace_listings where id in(select listing_id from public.marketplace_sale_lines where sale_id=p_id) order by id for update;
  perform 1 from public.marketplace_inventory where listing_id in(select listing_id from public.marketplace_sale_lines where sale_id=p_id) order by listing_id for update;
  for qty in select listing_id,sum(quantity)::integer as quantity from public.marketplace_sale_lines where sale_id=p_id and listing_id is not null group by listing_id order by listing_id loop
   select * into inv from public.marketplace_inventory where listing_id=qty.listing_id;
   if found and inv.enabled then
    if inv.owner_id<>uid or inv.available<qty.quantity then raise exception 'Not enough available stock. Update stock or reduce the quantity'; end if;
    update public.marketplace_inventory set available=available-qty.quantity,version=version+1,updated_at=now() where listing_id=qty.listing_id;
    update public.marketplace_sale_lines set stock_tracked=true where sale_id=p_id and listing_id=qty.listing_id;
    insert into public.marketplace_stock_events(listing_id,owner_id,sale_id,quantity_change,reason) values(qty.listing_id,uid,p_id,-qty.quantity,'Sale confirmed');
   end if;
  end loop;
  update public.marketplace_sales set status='confirmed' where id=p_id;
  label:='Sale confirmed';
 elsif p_action in ('payment','refund','link_payment') then
  if s.status not in ('confirmed','completed') then raise exception 'Confirm the sale before recording money'; end if;
  if p_action='link_payment' then
   select * into tx from public.financial_transactions where id=(p_data->>'transaction_id')::uuid and profile_id=uid for update;
   if not found or tx.direction<>'in' or tx.status<>'settled' or tx.transaction_role<>'manual' or tx.linked_sale_id is not null or tx.order_id is not null or tx.expense_id is not null or tx.currency_code<>'AUD' then raise exception 'Choose an unlinked received income entry'; end if;
   if tx.linked_listing_id is not null and not exists(select 1 from public.marketplace_sale_lines where sale_id=p_id and listing_id=tx.linked_listing_id) then raise exception 'This income belongs to another listing'; end if;
   if tx.linked_project_id is distinct from s.project_id then raise exception 'The existing income must belong to the same project'; end if;
   amount:=tx.total_cents;
  else amount:=(p_data->>'amount_cents')::integer;
  end if;
  if amount is null or amount<=0 then raise exception 'Enter an amount greater than zero'; end if;
  if p_action='refund' then
   if amount>s.received_cents-s.refunded_cents then raise exception 'Refund exceeds the amount received'; end if;
  elsif amount>s.total_cents-s.received_cents then raise exception 'Payment exceeds the balance owing'; end if;
  select case when count(distinct listing_id)=1 and count(listing_id)=count(*) then min(listing_id::text)::uuid else null end into listing from public.marketplace_sale_lines where sale_id=p_id;
  if p_action='link_payment' then
   update public.financial_transactions set linked_sale_id=p_id,sale_entry_kind='payment',transaction_role='seller',transaction_type='sale',source_kind='marketplace' where id=tx.id;
   result:=tx.id; label:='Existing Money entry linked';
  else
   if length(coalesce(p_data->>'reference',''))>200 then raise exception 'Reference is too long'; end if;
   insert into public.financial_transactions(profile_id,linked_project_id,linked_listing_id,linked_sale_id,sale_entry_kind,transaction_role,transaction_type,source_kind,direction,description,counterparty_label,reference_number,currency_code,subtotal_cents,total_cents,seller_net_cents,status,occurred_at)
   values(uid,s.project_id,listing,p_id,p_action,'seller',case when p_action='refund' then 'refund' else 'sale' end,'marketplace',case when p_action='refund' then 'out' else 'in' end,'Sale S-'||s.number||case when p_action='refund' then ' · refund' else ' · payment' end,s.customer_name,nullif(p_data->>'reference',''),'AUD',amount,amount,amount,'settled',coalesce(nullif(p_data->>'date','')::date,current_date)::timestamp at time zone 'Australia/Melbourne') returning id into result;
   label:=case when p_action='refund' then 'Refund recorded' else 'Payment recorded' end;
  end if;
 elsif p_action='fulfil' then
  if s.status<>'confirmed' then raise exception 'Only confirmed sales can be fulfilled'; end if;
  if p_data->>'fulfillment' is null or p_data->>'fulfillment' not in ('unfulfilled','in_progress','fulfilled') then raise exception 'Choose a fulfillment status'; end if;
  if s.fulfillment='fulfilled' and p_data->>'fulfillment'<>'fulfilled' then raise exception 'Record a return for items already fulfilled'; end if;
  update public.marketplace_sales set fulfillment=p_data->>'fulfillment' where id=p_id;
  label:=case p_data->>'fulfillment' when 'fulfilled' then 'Fulfilled' when 'in_progress' then 'Fulfillment started' else 'Fulfillment reset' end;
 elsif p_action='complete' then
  if s.status<>'confirmed' or s.fulfillment<>'fulfilled' or s.received_cents<s.total_cents then raise exception 'Finish fulfillment and record the outstanding payment first'; end if;
  update public.marketplace_sales set status='completed' where id=p_id; label:='Sale completed';
 elsif p_action='cancel' then
  if s.status not in ('draft','confirmed') or s.fulfillment='fulfilled' then raise exception 'Use returns and refunds for a fulfilled sale'; end if;
  if s.received_cents>s.refunded_cents then raise exception 'Record the refund before cancelling this sale'; end if;
  perform 1 from public.marketplace_inventory where listing_id in(select listing_id from public.marketplace_sale_lines where sale_id=p_id and stock_tracked) order by listing_id for update;
  for qty in select listing_id,sum(quantity-restocked_quantity)::integer as quantity from public.marketplace_sale_lines where sale_id=p_id and stock_tracked group by listing_id order by listing_id loop
   update public.marketplace_inventory set available=available+qty.quantity,version=version+1,updated_at=now() where listing_id=qty.listing_id;
   insert into public.marketplace_stock_events(listing_id,owner_id,sale_id,quantity_change,reason) values(qty.listing_id,uid,p_id,qty.quantity,'Sale cancelled');
  end loop;
  update public.marketplace_sales set status='cancelled' where id=p_id; label:='Sale cancelled';
 elsif p_action='restock' then
  if s.status not in ('confirmed','completed') or s.fulfillment<>'fulfilled' then raise exception 'Only fulfilled items can be returned to stock'; end if;
  select * into item from public.marketplace_sale_lines where id=(p_data->>'line_id')::uuid and sale_id=p_id;
  q:=(p_data->>'quantity')::integer;
  if item.id is null or not item.stock_tracked or q is null or q<1 or q>item.quantity-item.restocked_quantity then raise exception 'Enter a valid return quantity'; end if;
  update public.marketplace_inventory set available=available+q,version=version+1,updated_at=now() where listing_id=item.listing_id;
  update public.marketplace_sale_lines set restocked_quantity=restocked_quantity+q where id=item.id;
  insert into public.marketplace_stock_events(listing_id,owner_id,sale_id,quantity_change,reason) values(item.listing_id,uid,p_id,q,'Return restocked');
  label:='Returned stock: '||q||' × '||item.title;
 elsif p_action='cost' then
  if s.status not in ('confirmed','completed') then raise exception 'Edit costs in the draft, or in an active sale'; end if;
  select * into item from public.marketplace_sale_lines where id=(p_data->>'line_id')::uuid and sale_id=p_id;
  if not found then raise exception 'Sale item not found'; end if;
  cost:=nullif(p_data->>'unit_cost_cents','')::integer;
  update public.marketplace_sale_lines set unit_cost_cents=cost where id=item.id;
  label:='Item cost updated: '||item.title||' · '||coalesce((item.unit_cost_cents::numeric/100)::text,'not recorded')||' to '||coalesce((cost::numeric/100)::text,'not recorded')||' AUD';
 elsif p_action='note' then
  if length(trim(coalesce(p_data->>'note',''))) not between 1 and 2000 then raise exception 'Enter a note of up to 2000 characters'; end if;
  label:=trim(p_data->>'note');
 else raise exception 'Unknown sales action';
 end if;
 if s.id is not null then update public.marketplace_sales set version=version+1 where id=p_id; end if;
 perform private.sync_marketplace_sale(p_id);
 insert into public.marketplace_sale_events(sale_id,owner_id,action,detail,request_id,request_hash,result_id) values(p_id,uid,p_action,label,p_request,hash,result);
 return result;
end $$;
revoke all on function private.manage_marketplace_sale(text,uuid,uuid,integer,jsonb) from public,anon;
grant execute on function private.manage_marketplace_sale(text,uuid,uuid,integer,jsonb) to authenticated;
create function public.manage_marketplace_sale(p_action text,p_id uuid,p_request uuid,p_version integer,p_data jsonb default '{}'::jsonb)
returns uuid language sql security invoker set search_path='' as $$select private.manage_marketplace_sale(p_action,p_id,p_request,p_version,p_data)$$;
revoke all on function public.manage_marketplace_sale(text,uuid,uuid,integer,jsonb) from public,anon;
grant execute on function public.manage_marketplace_sale(text,uuid,uuid,integer,jsonb) to authenticated;

create function private.set_marketplace_inventory(p_listing uuid,p_version integer,p_enabled boolean,p_available integer,p_cost integer,p_reason text,p_request uuid)
returns void language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); i public.marketplace_inventory; previous integer:=0; e public.marketplace_stock_events; hash text;
begin
 if uid is null or p_request is null then raise exception 'Sign in to update stock'; end if;
 if not exists(select 1 from public.marketplace_listings where id=p_listing and owner_id=uid and kind='product') then raise exception 'Choose one of your own physical items'; end if;
 if length(trim(coalesce(p_reason,''))) not between 1 and 200 then raise exception 'Enter a stock adjustment reason'; end if;
 if p_version is null or p_version<0 or p_available is null or p_enabled is null then raise exception 'Enter the available stock'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text||p_request::text,2));
 hash:=md5(jsonb_build_array(p_listing,p_version,p_enabled,p_available,p_cost,p_reason)::text);
 select * into e from public.marketplace_stock_events where owner_id=uid and request_id=p_request;
 if found then
  if e.request_hash is distinct from hash then raise exception 'This stock request was already used'; end if;
  return;
 end if;
 -- Locks the listing as well for the first inventory row, which has no row lock yet.
 perform 1 from public.marketplace_listings where id=p_listing for update;
 select * into i from public.marketplace_inventory where listing_id=p_listing for update;
 if coalesce(i.version,0)<>p_version then raise exception 'Stock changed. Reload before saving'; end if;
 previous:=coalesce(i.available,0);
 insert into public.marketplace_inventory(listing_id,owner_id,enabled,available,unit_cost_cents) values(p_listing,uid,p_enabled,p_available,p_cost)
 on conflict(listing_id) do update set enabled=excluded.enabled,available=excluded.available,unit_cost_cents=excluded.unit_cost_cents,version=public.marketplace_inventory.version+1,updated_at=now();
 insert into public.marketplace_stock_events(listing_id,owner_id,quantity_change,reason,request_id,request_hash) values(p_listing,uid,p_available-previous,trim(p_reason),p_request,hash);
end $$;
revoke all on function private.set_marketplace_inventory(uuid,integer,boolean,integer,integer,text,uuid) from public,anon;
grant execute on function private.set_marketplace_inventory(uuid,integer,boolean,integer,integer,text,uuid) to authenticated;
create function public.set_marketplace_inventory(p_listing uuid,p_version integer,p_enabled boolean,p_available integer,p_cost integer,p_reason text,p_request uuid)
returns void language sql security invoker set search_path='' as $$select private.set_marketplace_inventory(p_listing,p_version,p_enabled,p_available,p_cost,p_reason,p_request)$$;
revoke all on function public.set_marketplace_inventory(uuid,integer,boolean,integer,integer,text,uuid) from public,anon;
grant execute on function public.set_marketplace_inventory(uuid,integer,boolean,integer,integer,text,uuid) to authenticated;

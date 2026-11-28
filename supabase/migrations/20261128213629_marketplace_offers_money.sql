-- Offers are public; the project used for the seller's bookkeeping is private.
alter table public.marketplace_listings drop constraint marketplace_listings_kind_check;
alter table public.marketplace_listings add constraint marketplace_listings_kind_check
 check(kind in ('product','service','digital','template','experience'));
alter table public.marketplace_listings add column pricing_mode text;
update public.marketplace_listings set pricing_mode=case when price_cents=0 then 'free' else 'fixed' end;
alter table public.marketplace_listings alter column pricing_mode set default 'free';
alter table public.marketplace_listings alter column pricing_mode set not null;
alter table public.marketplace_listings add constraint marketplace_pricing_mode check(pricing_mode in ('free','fixed','from','quote'));
alter table public.marketplace_listings add constraint marketplace_price_matches_mode
 check((pricing_mode in ('free','quote') and price_cents=0) or (pricing_mode in ('fixed','from') and price_cents>0));
alter table public.marketplace_listings add column seller_type text not null default 'personal' check(seller_type in ('personal','business'));
alter table public.marketplace_listings add column delivery_method text not null default 'arrange' check(delivery_method in ('arrange','collection','delivery','online','in_person'));
alter table public.marketplace_listings add column item_condition text not null default 'not_applicable' check(item_condition in ('not_applicable','new','used','refurbished'));
alter table public.marketplace_listings alter column tax_rate_basis_points set default 0;
alter table public.marketplace_listings alter column is_published set default false;

create table public.listing_money_links (
 listing_id uuid primary key references public.marketplace_listings(id) on delete cascade,
 owner_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
 project_id uuid references public.projects(id) on delete set null
);
alter table public.listing_money_links enable row level security;
grant select,insert,update,delete on public.listing_money_links to authenticated;
create policy listing_money_links_owner on public.listing_money_links for all to authenticated
 using(owner_id=(select auth.uid())) with check(
  owner_id=(select auth.uid()) and exists(select 1 from public.marketplace_listings l where l.id=listing_id and l.owner_id=(select auth.uid()))
  and (project_id is null or exists(select 1 from public.projects p where p.id=project_id and p.owner_id=(select auth.uid())))
 );
create index listing_money_links_owner_idx on public.listing_money_links(owner_id);
create index listing_money_links_project_idx on public.listing_money_links(project_id);
insert into public.listing_money_links(listing_id,owner_id,project_id)
 select l.id,l.owner_id,case when p.owner_id=l.owner_id then p.id else null end
 from public.marketplace_listings l left join public.projects p on p.id=l.workspace_project_id where l.owner_id is not null;
update public.marketplace_listings set workspace_project_id=null where workspace_project_id is not null;
alter table public.marketplace_listings add constraint marketplace_project_is_private check(workspace_project_id is null);

-- Both writes succeed or neither does. Invoker RLS remains in force throughout.
create function public.save_marketplace_offer(p_offer jsonb,p_listing_id uuid default null,p_project_id uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result_id uuid; uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in to save a listing'; end if;
 if p_project_id is not null and not exists(select 1 from public.projects where id=p_project_id and owner_id=uid) then raise exception 'Choose a project you own'; end if;
 if length(trim(coalesce(p_offer->>'title',''))) not between 1 and 160 then raise exception 'Enter a title of up to 160 characters'; end if;
 if length(coalesce(p_offer->>'summary',''))>5000 then raise exception 'Description is too long'; end if;
 if coalesce(p_offer->>'currency_code','AUD')<>'AUD' then raise exception 'New listings currently use AUD'; end if;
 if coalesce((p_offer->>'is_published')::boolean,false) and length(trim(coalesce(p_offer->>'summary','')))=0 then raise exception 'Add a description before publishing'; end if;
 if p_listing_id is not null then
  select id into result_id from public.marketplace_listings where id=p_listing_id and owner_id=uid for update;
  if result_id is null then raise exception 'Listing not found or not owned by you'; end if;
 else
  insert into public.marketplace_listings(owner_id,kind,title,category,summary,price_label,price_cents,pricing_mode,is_published)
   values(uid,'product',trim(p_offer->>'title'),'General','','Free',0,'free',false) returning id into result_id;
 end if;
 update public.marketplace_listings set
  title=trim(p_offer->>'title'), summary=trim(coalesce(p_offer->>'summary','')), description=trim(coalesce(p_offer->>'summary','')),
  kind=p_offer->>'kind', category=coalesce(nullif(trim(p_offer->>'category'),''),'General'),
  pricing_mode=p_offer->>'pricing_mode',price_cents=(p_offer->>'price_cents')::integer,
  price_label=case p_offer->>'pricing_mode' when 'free' then 'Free' when 'quote' then 'Price on request'
   else case when p_offer->>'pricing_mode'='from' then 'From ' else '' end || 'A$' || to_char((p_offer->>'price_cents')::numeric/100,'FM9999999990.00') end,
  currency_code='AUD', tax_rate_basis_points=0,
  seller_type=coalesce(p_offer->>'seller_type','personal'),
  delivery_method=coalesce(p_offer->>'delivery_method','arrange'),
  item_condition=coalesce(p_offer->>'item_condition','not_applicable'),
  location_label=left(trim(coalesce(p_offer->>'location_label','')),150),
  fulfillment_notes=left(trim(coalesce(p_offer->>'fulfillment_notes','')),2000),
  return_policy=left(trim(coalesce(p_offer->>'return_policy','')),2000),
  template_payload=coalesce(p_offer->'template_payload','{}'::jsonb),
  is_published=coalesce((p_offer->>'is_published')::boolean,false)
 where id=result_id;
 insert into public.listing_money_links(listing_id,owner_id,project_id) values(result_id,uid,p_project_id)
 on conflict(listing_id) do update set project_id=excluded.project_id;
 return result_id;
end; $$;
revoke all on function public.save_marketplace_offer(jsonb,uuid,uuid) from public,anon;
grant execute on function public.save_marketplace_offer(jsonb,uuid,uuid) to authenticated;

-- Repeated Save is a bookmark, never an implicit extra unit or financial entry.
create function public.save_marketplace_item(p_listing_id uuid,p_project_id uuid default null,p_note text default null,p_date timestamptz default null)
returns uuid language plpgsql security invoker set search_path='' as $$
declare result_id uuid; uid uuid:=auth.uid();
begin
 if uid is null then raise exception 'Sign in to save an item'; end if;
 if not exists(select 1 from public.marketplace_listings where id=p_listing_id and is_published) then raise exception 'This listing is unavailable'; end if;
 if p_project_id is not null and not exists(select 1 from public.projects where id=p_project_id and owner_id=uid) then raise exception 'Choose a project you own'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text || p_listing_id::text || coalesce(p_project_id::text,''),0));
 select id into result_id from public.cart_items where owner_id=uid and listing_id=p_listing_id
  and linked_project_id is not distinct from p_project_id and status='draft' order by created_at limit 1 for update;
 if result_id is not null then return result_id; end if;
 insert into public.cart_items(owner_id,listing_id,linked_project_id,quantity,status,booking_note,booking_date)
 values(uid,p_listing_id,p_project_id,1,'draft',p_note,p_date) returning id into result_id;
 return result_id;
end; $$;
revoke all on function public.save_marketplace_item(uuid,uuid,text,timestamptz) from public,anon;
grant execute on function public.save_marketplace_item(uuid,uuid,text,timestamptz) to authenticated;

-- A seller's record of income is private and cannot be attributed to another seller's listing.
create function public.check_marketplace_money_link() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.linked_listing_id is not null and (tg_op='INSERT' or new.linked_listing_id is distinct from old.linked_listing_id or new.direction is distinct from old.direction) then
  if new.direction='in' and not exists(select 1 from public.marketplace_listings where id=new.linked_listing_id and owner_id=auth.uid()) then raise exception 'Choose one of your own listings for income'; end if;
 end if;
 return new;
end; $$;
revoke all on function public.check_marketplace_money_link() from public,anon,authenticated;
create trigger marketplace_money_link before insert or update on public.financial_transactions for each row execute function public.check_marketplace_money_link();
-- Draft image metadata is visible only to the owner, like the draft listing.
drop policy "Public can read listing images" on public.listing_images;
create policy listing_images_visible on public.listing_images for select using(exists(select 1 from public.marketplace_listings l where l.id=listing_id and (l.is_published or l.owner_id=auth.uid())));

-- Enforce publication requirements even when a client skips the editor RPC.
alter table public.marketplace_listings add constraint marketplace_publishable
 check(not is_published or (length(trim(title)) between 1 and 160 and length(trim(summary)) between 1 and 5000));
alter table public.marketplace_listings add constraint marketplace_template_object check(jsonb_typeof(template_payload)='object');
-- An authenticated account must not upload into another seller's listing folder.
drop policy "Authenticated users can upload listing images" on storage.objects;
create policy listing_images_upload_owner on storage.objects for insert to authenticated with check(
 bucket_id='listing-images' and exists(select 1 from public.marketplace_listings l where l.id::text=split_part(name,'/',1) and l.owner_id=(select auth.uid()))
);

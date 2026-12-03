-- Verify purchases and protect reviewer content at the database boundary.
-- The private trigger cannot be called through PostgREST.
create or replace function flow_private.guard_listing_review()
returns trigger language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid();
begin
  if actor is null then
    if current_setting('role',true) in ('authenticated','anon') then
      raise exception 'Sign in to review a purchase';
    end if;
    return new; -- trusted maintenance/service operations
  end if;
  if length(new.body)>4000 or length(coalesce(new.response_body,''))>4000 then
    raise exception 'Reviews and responses must be at most 4000 characters';
  end if;
  if tg_op='INSERT' then
    if new.reviewer_id<>actor or new.seller_id=actor or not exists (
      select 1 from public.commerce_orders o
      join public.commerce_order_items i on i.order_id=o.id
      join public.marketplace_listings l on l.id=i.listing_id
      where o.id=new.order_id and o.buyer_profile_id=actor
        and o.status='fulfilled' and o.payment_provider is distinct from 'mock'
        and i.listing_id=new.listing_id and i.seller_profile_id=new.seller_id
        and l.owner_id=new.seller_id
    ) then raise exception 'A completed purchase is required to review this listing'; end if;
    if new.response_body is not null or new.response_at is not null
      or new.conversation_thread_id is not null or new.conversation_message_id is not null
      or not new.is_visible then
      raise exception 'Invalid review fields';
    end if;
    new.created_at=now();
  else
    if (to_jsonb(new)-array['body','rating','response_body','response_at','updated_at'])
      is distinct from (to_jsonb(old)-array['body','rating','response_body','response_at','updated_at']) then
      raise exception 'Review identity and purchase cannot be changed';
    end if;
    if actor=old.seller_id then
      if (new.body,new.rating) is distinct from (old.body,old.rating) then
        raise exception 'Sellers can only change their response';
      end if;
      new.response_body=nullif(btrim(new.response_body),'');
      new.response_at=case when new.response_body is null then null else now() end;
    elsif actor=old.reviewer_id and old.response_body is null then
      if (new.response_body,new.response_at) is distinct from (old.response_body,old.response_at) then
        raise exception 'Only the seller can respond';
      end if;
    else raise exception 'This review cannot be edited'; end if;
  end if;
  new.updated_at=now();
  return new;
end $$;
revoke all on function flow_private.guard_listing_review() from public,anon,authenticated;
create trigger guard_listing_review before insert or update on public.listing_reviews
  for each row execute function flow_private.guard_listing_review();

-- Only purchase parties can read order items; support the eligibility lookup.
create index if not exists commerce_order_items_order_listing_idx
  on public.commerce_order_items(order_id,listing_id);

-- Clients cannot forge the denormalised trust totals on their own listings or
-- business profile. Invoker context lets the existing trusted rating trigger
-- maintain these values without allowing a direct authenticated table update.
create or replace function flow_private.guard_marketplace_totals()
returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if current_user in ('anon','authenticated') then
    if tg_table_name='marketplace_listings' then
      if tg_op='INSERT' then
        new.review_count=0; new.rating_sum=0;
      elsif (new.review_count,new.rating_sum) is distinct from (old.review_count,old.rating_sum) then
        raise exception 'Review totals are maintained by Flow';
      end if;
    else
      if tg_op='INSERT' then
        new.total_sales=0; new.total_review_count=0; new.total_rating_sum=0;
        new.member_since=(select created_at::date from public.profiles where id=auth.uid());
      elsif (new.total_sales,new.total_review_count,new.total_rating_sum,new.member_since)
        is distinct from (old.total_sales,old.total_review_count,old.total_rating_sum,old.member_since) then
        raise exception 'Seller totals and membership date are maintained by Flow';
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function flow_private.guard_marketplace_totals() from public,anon,authenticated;
create trigger guard_marketplace_totals before insert or update on public.marketplace_listings
  for each row execute function flow_private.guard_marketplace_totals();
create trigger guard_seller_totals before insert or update on public.business_profiles
  for each row execute function flow_private.guard_marketplace_totals();

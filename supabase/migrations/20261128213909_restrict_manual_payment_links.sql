-- Payment provenance is written only by trusted backend processing, never by a buyer.
revoke all on function public.link_order_payment(uuid,text,text) from public,anon,authenticated;
grant execute on function public.link_order_payment(uuid,text,text) to service_role;
-- Orders are read-only for clients. Future checkout must create and reconcile them server-side.
revoke insert,update,delete,truncate,references,trigger on public.commerce_orders,public.commerce_order_items from anon,authenticated;

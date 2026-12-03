-- Remove sellerless demonstration listings from public browse without deleting data.
update public.marketplace_listings set is_published = false
where owner_id is null and is_published;

-- These integrations are undeployed prototypes. Keep their data/schema for a
-- future implementation, but disable the currently unused client entry points.
revoke execute on function public.create_integration_api_key(text,text[],timestamptz) from public,anon,authenticated;
revoke execute on function public.store_oauth_tokens(text,text,text,timestamptz,text,text,text) from public,anon,authenticated;
revoke all on public.connected_integrations, public.integration_api_keys,
  public.webhook_endpoints, public.webhook_deliveries, public.ai_actions from anon,authenticated;

-- Enforce limits on Storage itself; client checks alone do not bound uploads.
update storage.buckets set public=false, file_size_limit=10485760,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif']
where id in ('message-media','dm-media');
update storage.buckets set public=false, file_size_limit=26214400,
  allowed_mime_types=array['image/jpeg','image/png','image/webp','image/gif',
    'video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4',
    'audio/ogg','audio/webm','audio/wav','audio/x-wav','audio/aac','audio/flac']
where id='post-media';

-- No existing listing photos at rollout. Future uploads use five-minute signed URLs.
update storage.buckets set public=false where id='listing-images';

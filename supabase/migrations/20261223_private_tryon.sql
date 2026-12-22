-- Phase 2: try-on results are private and expire; the shopper's photo is never stored.
alter table public.tryon_jobs add column if not exists result_path text;
alter table public.tryon_jobs add column if not exists expires_at timestamptz;
alter table public.tryon_jobs add column if not exists checks jsonb;
create index if not exists tryon_jobs_expiry on public.tryon_jobs (expires_at) where result_path is not null;
create index if not exists tryon_jobs_recent on public.tryon_jobs (created_at desc);

-- results made before this date: private too, found by their file name
update public.tryon_jobs set result_path = regexp_replace(result_url, '^.*/tryon-output/', '')
 where result_path is null and result_url like '%/object/public/tryon-output/%';

update storage.buckets set public = false where id = 'tryon-output';
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
 values ('lab-private', 'lab-private', false, 10485760, array['image/jpeg','image/png','image/webp'])
 on conflict (id) do update set public = false;

-- delete expired looks every hour, even when nobody visits the shop
create extension if not exists pg_cron;
select cron.schedule('tryon-purge', '17 * * * *',
  $$select net.http_get('https://dyebqusoqifnfdsbhrci.supabase.co/functions/v1/tryon?purge=1')$$);

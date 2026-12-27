alter table public.platform_settings add column entry_intro jsonb not null
  default '{"mode":"login","revision":"initial"}'::jsonb;
grant select(entry_intro) on public.platform_settings to anon, authenticated;

-- Only the brand function issues upload tickets and temporary read links.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('tnb-intro','tnb-intro',false,20971520,array['video/mp4']);

alter table public.library_item_content add column if not exists has_file boolean generated always as (nullif(file_path,'') is not null and watermark_status='ready') stored;
grant select(has_file) on public.library_item_content to anon,authenticated;
notify pgrst, 'reload schema';

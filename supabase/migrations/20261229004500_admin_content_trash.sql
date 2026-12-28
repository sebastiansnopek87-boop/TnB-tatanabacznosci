create or replace function public.tnb_content_bin_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.deleted_at is not null and (new.deleted_at is not null or new.status <> 'draft') then
    raise exception 'already_removed';
  end if;
  if new.deleted_at is not null then
    if tg_table_name='site_pages' then
      if old.system_key is not null then raise exception 'system_page'; end if;
    elsif tg_table_name='meetings' then
      if old.cancelled_at is null and exists(select from public.meeting_registrations where meeting_id=old.id and status in ('pending','approved')) then
        raise exception 'active_participants';
      end if;
      new.registration_open:=false;
    end if;
  end if;
  return new;
end $$;
alter table public.site_pages add column deleted_at timestamptz,
 add constraint site_pages_bin_hidden check (deleted_at is null or status='archived');
create trigger tnb_content_bin before update on public.site_pages
for each row execute function public.tnb_content_bin_guard();
alter table public.podcast_episodes add column deleted_at timestamptz,
 add constraint podcast_episodes_bin_hidden check (deleted_at is null or status='archived');
create trigger tnb_content_bin before update on public.podcast_episodes
for each row execute function public.tnb_content_bin_guard();
alter table public.meetings add column deleted_at timestamptz,
 add constraint meetings_bin_hidden check (deleted_at is null or status='archived');
create trigger tnb_content_bin before update on public.meetings
for each row execute function public.tnb_content_bin_guard();

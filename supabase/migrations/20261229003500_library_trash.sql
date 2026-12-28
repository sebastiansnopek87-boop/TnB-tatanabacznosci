alter table public.library_items add column if not exists deleted_at timestamptz;
alter table public.library_items add constraint library_trash_hidden check (deleted_at is null or status='archived');

-- A stale editor must not overwrite an item already in the bin.
create or replace function public.library_trash_guard() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.deleted_at is not null and (new.deleted_at is not null or new.status <> 'draft') then
    raise exception 'library_item_trashed';
  end if;
  return new;
end $$;
create trigger library_trash_guard before update on public.library_items
for each row execute function public.library_trash_guard();

update public.library_items set deleted_at=now()
where deleted_at is null and status='archived' and slug in
('test-zakupu-etap-21','test-e24-1-bezplatny','test-e24-1-zalogowani','test-e24-1-premium','tnb-test-15-minut-razem','tnb-test-po-trudnej-rozmowie');

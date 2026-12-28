alter table public.library_requests add column if not exists browser_token_hash text;
create unique index if not exists library_browser_hash on public.library_requests(browser_token_hash) where browser_token_hash is not null;

create or replace function public.tnb_library_notice() returns trigger
language plpgsql security definer set search_path='' as $$
declare label text; kind text;
begin
  if tg_table_name = 'library_requests' then
    if new.mode not in ('form_download','email') then return new; end if;
    label := 'Bezpłatny odbiór · ' || new.item_title;
    kind := 'free';
  else
    if new.is_test or new.environment = 'sandbox' or new.paid_at is null or new.status <> 'paid' then return new; end if;
    label := 'Opłacono zamówienie ' || coalesce(new.order_number::text,'') || ' · ' ||
      coalesce((select title from public.library_items where id=new.item_id),'Biblioteka');
    kind := 'paid';
  end if;
  insert into public.tnb_alerts(user_id,event_key,message)
    select user_id, 'library:' || kind || ':' || new.id || ':' || user_id, left(label,240)
    from public.user_roles where role='admin'
    on conflict(event_key) do nothing;
  if new.user_id is not null then
    insert into public.tnb_alerts(user_id,event_key,message)
      values(new.user_id,'library:' || kind || ':' || new.id || ':' || new.user_id,
        left(label || '. Sprawdź Moje materiały.',240))
      on conflict(event_key) do nothing;
  end if;
  return new;
end $$;
revoke all on function public.tnb_library_notice() from public,anon,authenticated;
drop trigger if exists tnb_free_notice on public.library_requests;
create trigger tnb_free_notice after insert on public.library_requests for each row execute function public.tnb_library_notice();
drop trigger if exists tnb_paid_notice on public.library_orders;
create trigger tnb_paid_notice after insert or update of status,paid_at on public.library_orders for each row execute function public.tnb_library_notice();
notify pgrst,'reload schema';

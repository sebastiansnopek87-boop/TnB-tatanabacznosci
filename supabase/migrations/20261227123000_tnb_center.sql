-- Only the authenticated Edge handler can access subscription and delivery data.
create table public.tnb_alerts (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 event_key text unique not null, message text not null, created_at timestamptz not null default now(), seen boolean not null default false
);
create index tnb_alert_user on public.tnb_alerts(user_id,created_at desc);
create table public.tnb_devices (
 endpoint text primary key, user_id uuid not null references auth.users on delete cascade,
 keys jsonb not null, muted boolean not null default false
);
create index tnb_device_user on public.tnb_devices(user_id);
create table public.tnb_push_jobs (
 id uuid primary key default gen_random_uuid(), endpoint text references public.tnb_devices on delete cascade,
 user_id uuid not null references auth.users on delete cascade, created_at timestamptz default now(),
 attempts int default 0, available_at timestamptz default now()
);
create table public.tnb_webpush_keys(id int primary key check(id=1), pair jsonb not null);
alter table public.tnb_alerts enable row level security;
alter table public.tnb_devices enable row level security;
alter table public.tnb_push_jobs enable row level security;
alter table public.tnb_webpush_keys enable row level security;
revoke all on public.tnb_alerts, public.tnb_devices, public.tnb_push_jobs, public.tnb_webpush_keys from public,anon,authenticated;
grant all on public.tnb_alerts, public.tnb_devices, public.tnb_push_jobs, public.tnb_webpush_keys to service_role;

create function public.tnb_enqueue_notice() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.tnb_push_jobs(user_id,endpoint) select new.user_id,endpoint from public.tnb_devices where user_id=new.user_id and not muted;
 return new;
end $$;
create trigger push_meeting after insert on public.tnb_alerts for each row execute function public.tnb_enqueue_notice();
create trigger push_comment after insert on public.community_inbox for each row execute function public.tnb_enqueue_notice();

create function public.tnb_apply_room() returns trigger language plpgsql set search_path='' as $$
declare room text;
begin
 select default_meeting_link into room from public.consult_settings where id=1 for share;
 if room is null then return new; end if;
 if tg_table_name='meetings' then
   if new.kind='online' then new.online_link=room; end if;
 else new.meeting_link=room;
 end if;
 return new;
end $$;
create trigger set_shared_booking before insert on public.consult_bookings for each row execute function public.tnb_apply_room();
create trigger set_shared_event before insert or update of online_link,kind on public.meetings for each row execute function public.tnb_apply_room();

create function public.tnb_share_zoom() returns trigger language plpgsql set search_path='' as $$
begin
 if new.default_meeting_link is not distinct from old.default_meeting_link then return new; end if;
 update public.consult_bookings set meeting_link=new.default_meeting_link,
   link_notice=case when coalesce(email,'')<>'' and (meeting_link is not null or reminder_status<>'pending' or starts_at<=now()+interval '1 hour') then gen_random_uuid() end,link_attempts=0
 where status='booked' and ends_at>now() and meeting_link is distinct from new.default_meeting_link;
 update public.meetings set online_link=new.default_meeting_link
 where kind='online' and cancelled_at is null and coalesce(ends_at,starts_at+interval '1 hour')>now()
 and online_link is distinct from new.default_meeting_link;
 return new;
end $$;
create trigger share_zoom after update of default_meeting_link on public.consult_settings for each row execute function public.tnb_share_zoom();

create function public.tnb_call_notice() returns trigger language plpgsql set search_path='' as $$
declare msg text;
begin
 if new.user_id is null or new.status<>'booked' then return new; end if;
 if tg_op='INSERT' then msg:='Zarezerwowano rozmowę 1:1';
 elsif new.starts_at is distinct from old.starts_at then msg:='Nowy termin rozmowy 1:1';
 elsif new.meeting_link is distinct from old.meeting_link and (old.meeting_link is not null or old.reminder_status<>'pending') then msg:='Zmieniono link Zoom. Otwórz aktualny link w kalendarzu';
 else return new; end if;
 insert into public.tnb_alerts(user_id,event_key,message) values(new.user_id,gen_random_uuid()::text,msg||' · '||to_char(new.starts_at at time zone 'Europe/Warsaw','DD.MM.YYYY HH24:MI'));
 return new;
end $$;
create trigger call_notice after insert or update of meeting_link,starts_at on public.consult_bookings for each row execute function public.tnb_call_notice();

create function public.tnb_event_notice() returns trigger language plpgsql set search_path='' as $$
begin
 if new.user_id is null or new.status<>'approved' then return new; end if;
 if tg_op='UPDATE' and old.status='approved' and (new.room_notice is null or new.room_notice is not distinct from old.room_notice) then return new; end if;
 insert into public.tnb_alerts(user_id,event_key,message)
 select new.user_id,gen_random_uuid()::text,case when new.room_notice is null then 'Potwierdzono udział' else 'Zmieniono link Zoom' end||' · '||title||' · '||to_char(starts_at at time zone 'Europe/Warsaw','DD.MM.YYYY HH24:MI')
 from public.meetings where id=new.meeting_id and status='published' and cancelled_at is null;
 return new;
end $$;
create trigger event_notice after insert or update of room_notice,status on public.meeting_registrations for each row execute function public.tnb_event_notice();

create function public.tnb_tick_alerts() returns void language plpgsql set search_path='' as $$
begin
 insert into public.tnb_alerts(user_id,event_key,message)
 select user_id,'call-'||id||'-'||extract(epoch from starts_at),'Rozmowa 1:1 o '||to_char(starts_at at time zone 'Europe/Warsaw','HH24:MI')||'. Sprawdź link w kalendarzu.'
 from public.consult_bookings where status='booked' and user_id is not null and starts_at>now() and starts_at<=now()+interval '1 hour'
 on conflict(event_key) do nothing;
 insert into public.tnb_alerts(user_id,event_key,message)
 select r.user_id,'event-'||r.id||'-'||extract(epoch from m.starts_at),m.title||' · '||to_char(m.starts_at at time zone 'Europe/Warsaw','DD.MM HH24:MI')
 from public.meeting_registrations r join public.meetings m on m.id=r.meeting_id where r.status='approved' and r.user_id is not null and m.status='published' and m.cancelled_at is null and m.starts_at>now() and m.starts_at<=now()+interval '1 hour'
 on conflict(event_key) do nothing;
 delete from public.tnb_push_jobs where created_at<now()-interval '1 hour' or attempts>=4;
end $$;
create function public.tnb_claim_jobs() returns setof public.tnb_push_jobs language sql set search_path='' as $$
 update public.tnb_push_jobs set attempts=attempts+1,available_at=now()+interval '2 minutes'
 where id in (select id from public.tnb_push_jobs where available_at<=now() and attempts<4 order by created_at limit 40 for update skip locked) returning *
$$;
revoke all on function public.tnb_claim_jobs(),public.tnb_tick_alerts(),public.tnb_event_notice(),public.tnb_call_notice(),public.tnb_share_zoom(),public.tnb_apply_room(),public.tnb_enqueue_notice() from public,anon,authenticated;
grant execute on function public.tnb_claim_jobs(),public.tnb_tick_alerts() to service_role;

do $$ begin
 if exists(select from pg_namespace where nspname='cron') and exists(select from pg_namespace where nspname='net') and to_regprocedure('public.get_tnb_cron_secret()') is not null then
  perform cron.schedule('tnb-center-minute','* * * * *',$job$
    select public.tnb_tick_alerts();
    select net.http_post(url:='https://pmdfiipontreuclfumdh.supabase.co/functions/v1/tnb-alerts',
      headers:=jsonb_build_object('Authorization','Bearer '||public.get_tnb_cron_secret(),'Content-Type','application/json'),
      body:='{"action":"tick"}'::jsonb,timeout_milliseconds:=45000)
    where exists(select from public.tnb_push_jobs where available_at<=now());
  $job$);
 end if;
end $$;

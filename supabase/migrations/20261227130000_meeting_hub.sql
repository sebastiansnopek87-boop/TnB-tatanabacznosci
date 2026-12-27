alter table public.consult_settings add column buffer_minutes int not null default 15 check(buffer_minutes between 0 and 120);
alter table public.meetings add column registration_from timestamptz, add column registration_until timestamptz,
 add column featured_home boolean not null default false, add column remind_day boolean not null default true,
 add column remind_quarter boolean not null default true, add column remind_start boolean not null default true;
alter table public.meeting_registrations add column guest_key uuid;
drop index public.meeting_registrations_email_uniq;
create unique index meeting_registrations_email_uniq on public.meeting_registrations(meeting_id,lower(email)) where email<>'';
create unique index tnb_reg_user on public.meeting_registrations(meeting_id,user_id) where status in ('pending','approved');
create unique index tnb_reg_guest on public.meeting_registrations(meeting_id,guest_key) where status in ('pending','approved');
create function public.tnb_deadline() returns trigger language plpgsql set search_path='' as $$
declare m public.meetings;
begin
 select * into m from public.meetings where id=new.meeting_id for update;
 if m.kind='online' and (not m.registration_open or m.status<>'published' or m.cancelled_at is not null or m.registration_from>now() or coalesce(m.registration_until,m.starts_at)<=now()) then raise exception 'closed_window'; end if;
 return new;
end $$;
create trigger registration_window before insert on public.meeting_registrations for each row execute function public.tnb_deadline();

create function public.tnb_schedule() returns trigger language plpgsql set search_path='' as $$
declare gap interval; finish timestamptz;
begin
 if tg_table_name='meetings' then
  if tg_op='UPDATE' and old.kind='online' and new.kind<>old.kind and exists(select from public.meeting_registrations where meeting_id=new.id) then raise exception 'fixed_kind'; end if;
  if new.kind<>'online' then return new; end if;
  new.user_can_cancel=false; new.join_open_minutes=60; new.requires_approval=false; new.requires_login=false;
  if new.registration_from>=coalesce(new.registration_until,new.starts_at) or new.registration_until>new.starts_at then raise exception 'bad_dates'; end if;
  if new.status<>'published' or new.cancelled_at is not null then return new; end if;
  if new.online_link is null then raise exception 'no_zoom'; end if;
 elsif new.status<>'booked' then return new;
 end if;
 finish=coalesce(new.ends_at,new.starts_at+interval '1 hour');
 if finish<=now() then return new; end if;
 select buffer_minutes*interval '1 minute' into gap from public.consult_settings where id=1 for share;
 perform pg_advisory_xact_lock(8776123);
 if exists(select from public.consult_bookings where status='booked' and id<>new.id and starts_at<finish+gap and ends_at+gap>new.starts_at)
 or exists(select from public.meetings where kind='online' and status='published' and cancelled_at is null and id<>new.id and starts_at<finish+gap and coalesce(ends_at,starts_at+interval '1 hour')+gap>new.starts_at)
 then raise exception 'room_busy'; end if;
 return new;
end $$;
create trigger zz_schedule before insert or update of starts_at,ends_at,kind,status,registration_from,registration_until on public.meetings for each row execute function public.tnb_schedule();
create trigger zz_schedule before insert or update of starts_at,ends_at,status on public.consult_bookings for each row execute function public.tnb_schedule();

create table public.tnb_mail_tasks(
 id uuid primary key default gen_random_uuid(), event text not null, ref uuid not null, slot timestamptz not null,
 dedup text unique, attempts int not null default 0, state text not null default 'waiting', available timestamptz not null default now());
alter table public.tnb_mail_tasks enable row level security;
revoke all on public.tnb_mail_tasks from public,anon,authenticated;
grant all on public.tnb_mail_tasks to service_role;
create index task_due on public.tnb_mail_tasks(available) where state='waiting';
create function public.tnb_claim_mail() returns setof public.tnb_mail_tasks language sql set search_path='' as $$
 update public.tnb_mail_tasks set available=now()+interval '4 minutes'
 where id in(select id from public.tnb_mail_tasks where state='waiting' and available<=now() order by available limit 80 for update skip locked) returning *
$$;
create function public.tnb_change_event() returns trigger language plpgsql set search_path='' as $$
declare cancelled boolean; label text;
begin
 if tg_table_name='consult_bookings' then
  if old.status='booked' and new.status like 'cancelled%' and new.user_id is not null then
   insert into public.tnb_alerts(user_id,event_key,message) values(new.user_id,gen_random_uuid()::text,'Odwołano rozmowę 1:1 · '||to_char(new.starts_at at time zone 'Europe/Warsaw','DD.MM HH24:MI'));
  end if;
  return new;
 end if;
 cancelled=new.cancelled_at is not null;
 if new.kind<>'online' or old.cancelled_at is not null or (not cancelled and old.starts_at=new.starts_at) then return new; end if;
 label=case when cancelled then 'Odwołano' else 'Nowy termin' end;
 insert into public.tnb_alerts(user_id,event_key,message)
 select user_id,gen_random_uuid()::text,label||' · '||new.title||' · '||to_char(new.starts_at at time zone 'Europe/Warsaw','DD.MM.YYYY HH24:MI')
 from public.meeting_registrations where meeting_id=new.id and status in('approved','pending') and user_id is not null;
 insert into public.tnb_mail_tasks(event,ref,slot)
 select case when cancelled then 'meeting_cancelled' else 'meeting_rescheduled' end,id,new.starts_at
 from public.meeting_registrations where meeting_id=new.id and status in('approved','pending') and email<>'';
 return new;
end $$;
create trigger tnb_change_event after update of cancelled_at,starts_at on public.meetings for each row execute function public.tnb_change_event();
create trigger tnb_cancel_call after update of status on public.consult_bookings for each row execute function public.tnb_change_event();

alter function public.tnb_tick_alerts() rename to tnb_hour_alerts;
create function public.tnb_tick_alerts() returns void language plpgsql set search_path='' as $$
begin
 perform public.tnb_hour_alerts();
 with sessions as (
 select id,user_id,starts_at,created_at,email,'Rozmowa 1:1' as title,true as day_alert,true as quarter,true as at_start,'call' as typ from public.consult_bookings where status='booked'
 union all
 select r.id,r.user_id,m.starts_at,r.created_at,r.email,m.title,m.remind_day,m.remind_quarter,m.remind_start,'event'
 from public.meeting_registrations r join public.meetings m on m.id=r.meeting_id where m.kind='online' and r.status='approved' and m.status='published' and m.cancelled_at is null
 ), due as (
 select s.*,n,typ||id||'-'||extract(epoch from starts_at)||'-'||n as k from sessions s cross join (values(1440),(15),(0)) d(n)
 where case n when 1440 then day_alert when 15 then quarter else at_start end
 and starts_at-n*interval '1 minute' between greatest(created_at,now()-interval '5 minutes') and now()
 ), queued as (
 insert into public.tnb_mail_tasks(event,ref,slot,dedup) select typ||'_day',id,starts_at,k from due where n=1440 and email<>'' on conflict do nothing
 )
 insert into public.tnb_alerts(user_id,event_key,message)
 select user_id,k,title||case n when 1440 then ' · jutro o ' when 15 then ' · za kwadrans, godz. ' else ' · zaczynamy o ' end||to_char(starts_at at time zone 'Europe/Warsaw','HH24:MI')
 from due where user_id is not null on conflict do nothing;
 insert into public.tnb_mail_tasks(event,ref,slot,dedup)
 select 'meeting_report',id,starts_at,'report'||id||extract(epoch from starts_at) from public.meetings where kind='online' and status='published' and cancelled_at is null and starts_at between now()+interval '55 minutes' and now()+interval '1 hour' on conflict do nothing;
end $$;
revoke all on function public.tnb_change_event(),public.tnb_tick_alerts(),public.tnb_claim_mail(),public.tnb_schedule(),public.tnb_deadline() from public,anon,authenticated;
grant execute on function public.tnb_tick_alerts(),public.tnb_claim_mail() to service_role;
CREATE OR REPLACE FUNCTION public.tnb_due_rooms()
 RETURNS TABLE(id uuid, email text, access_token text, starts_at timestamp with time zone, room_notice uuid, room_attempts integer, due boolean, direct_link text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r.id,r.email::text,r.access_token::text,m.starts_at,r.room_notice,r.room_attempts,
    m.starts_at<=now()+interval '1 hour' and m.starts_at is distinct from r.reminded_start,
    case when now()>=m.starts_at-m.join_open_minutes*interval '1 minute' then m.online_link::text end
  from public.meeting_registrations r join public.meetings m on m.id=r.meeting_id
  where r.email<>'' and r.status='approved' and m.status='published' and m.kind='online' and m.cancelled_at is null
    and coalesce(m.ends_at,m.starts_at+interval '1 hour')>now()
    and (r.room_notice is not null or (m.starts_at>now() and m.starts_at<=now()+interval '1 hour'
         and m.starts_at is distinct from r.reminded_start))
  order by m.starts_at,r.id limit 100
$function$
;

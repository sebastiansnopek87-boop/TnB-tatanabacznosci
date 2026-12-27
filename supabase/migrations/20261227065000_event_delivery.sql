alter table public.meeting_registrations
  add column room_notice uuid,
  add column room_attempts integer not null default 0,
  add column reminded_start timestamptz;

create function public.tnb_room_edited() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.online_link is distinct from old.online_link and new.kind='online'
     and new.status='published' and new.cancelled_at is null
     and coalesce(new.ends_at,new.starts_at + interval '1 hour')>now() then
    update public.meeting_registrations set room_notice=gen_random_uuid(), room_attempts=0
    where meeting_id=new.id and status='approved';
  elsif new.starts_at is distinct from old.starts_at then
    update public.meeting_registrations set room_attempts=0, reminded_start=null where meeting_id=new.id;
  end if;
  return new;
end $$;
revoke all on function public.tnb_room_edited() from public, anon, authenticated;
create trigger tnb_room_change after update of online_link,starts_at on public.meetings
for each row execute function public.tnb_room_edited();

create function public.tnb_due_rooms() returns table(
  id uuid, email text, access_token text, starts_at timestamptz,
  room_notice uuid, room_attempts integer, due boolean, direct_link text
) language sql stable security invoker set search_path='' as $$
  select r.id,r.email::text,r.access_token::text,m.starts_at,r.room_notice,r.room_attempts,
    m.starts_at<=now()+interval '1 hour' and m.starts_at is distinct from r.reminded_start,
    case when now()>=m.starts_at-m.join_open_minutes*interval '1 minute' then m.online_link::text end
  from public.meeting_registrations r join public.meetings m on m.id=r.meeting_id
  where r.status='approved' and m.status='published' and m.kind='online' and m.cancelled_at is null
    and coalesce(m.ends_at,m.starts_at+interval '1 hour')>now()
    and (r.room_notice is not null or (m.starts_at>now() and m.starts_at<=now()+interval '1 hour'
         and m.starts_at is distinct from r.reminded_start))
  order by m.starts_at,r.id limit 30
$$;
revoke all on function public.tnb_due_rooms() from public, anon, authenticated;
grant execute on function public.tnb_due_rooms() to service_role;

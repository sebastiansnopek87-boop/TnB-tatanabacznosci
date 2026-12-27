-- Keep strings non-null for existing clients. Empty means the visitor omitted the field.
alter table public.consult_bookings
 drop constraint if exists consult_bookings_first_name_check,
 drop constraint if exists consult_bookings_last_name_check,
 drop constraint if exists consult_bookings_topic_check,
 drop constraint if exists consult_bookings_reason_check,
 drop constraint if exists consult_bookings_question_check,
 add constraint consult_bookings_first_name_check check (char_length(first_name)<=60),
 add constraint consult_bookings_last_name_check check (char_length(last_name)<=80),
 add constraint consult_bookings_topic_check check (char_length(topic)<=150),
 add constraint consult_bookings_reason_check check (char_length(reason)<=2000),
 add constraint consult_bookings_question_check check (char_length(question)<=2000);

-- Anonymous no-email requests must not share the empty-string e-mail quota.
create table if not exists public.consult_guest_limits (
 bucket text primary key, expires_at timestamptz not null, attempts integer not null
);
alter table public.consult_guest_limits enable row level security;
revoke all on public.consult_guest_limits from public, anon, authenticated;
grant select,insert,update,delete on public.consult_guest_limits to service_role;
create or replace function public.consume_consult_guest_limit(p_bucket text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
 delete from public.consult_guest_limits where expires_at <= now();
 insert into public.consult_guest_limits as g (bucket,expires_at,attempts)
 values(p_bucket,now()+interval '1 hour',1)
 on conflict (bucket) do update set attempts=g.attempts+1 where g.attempts<3
 returning attempts into n;
 return coalesce(n<=3,false);
end;
$$;
revoke all on function public.consume_consult_guest_limit(text) from public, anon, authenticated;
grant execute on function public.consume_consult_guest_limit(text) to service_role;

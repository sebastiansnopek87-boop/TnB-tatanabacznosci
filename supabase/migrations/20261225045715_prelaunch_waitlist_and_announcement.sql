-- Independent, consent-bound waitlist. No newsletter addresses are imported.
create table public.prelaunch_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email=lower(trim(email)) and length(email)<=255),
  first_name text not null check (length(trim(first_name)) between 2 and 100),
  status text not null default 'pending' check (status in ('pending','active','unsubscribed')),
  consent_text text not null,
  consent_version text not null,
  consent_given_at timestamptz not null default now(),
  confirmation_requested_at timestamptz not null default now(),
  confirm_token uuid unique default gen_random_uuid(),
  confirmed_at timestamptz,
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  unsubscribed_at timestamptz,
  ip_hash text,
  launch_state text not null default 'waiting' check (launch_state in ('waiting','sending','sent','failed')),
  launch_attempted_at timestamptz,
  launch_sent_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.prelaunch_subscribers enable row level security;
revoke all on public.prelaunch_subscribers from public, anon, authenticated;
grant select (id,email,first_name,status,consent_text,consent_version,consent_given_at,confirmed_at,unsubscribed_at,launch_state,launch_attempted_at,launch_sent_at,created_at) on public.prelaunch_subscribers to authenticated;
grant all on public.prelaunch_subscribers to service_role;
create policy "Admins read only non-token waitlist fields" on public.prelaunch_subscribers for select to authenticated using (public.has_role(auth.uid(),'admin'::public.app_role));
create index prelaunch_ready_idx on public.prelaunch_subscribers (created_at,id) where status='active' and launch_state='waiting';
create index prelaunch_ip_limit_idx on public.prelaunch_subscribers (ip_hash,confirmation_requested_at);
create table public.prelaunch_release (
 id integer primary key check(id=1), opened_at timestamptz
);
alter table public.prelaunch_release enable row level security;
revoke all on public.prelaunch_release from public, anon, authenticated;
grant all on public.prelaunch_release to service_role;
insert into public.prelaunch_release (id) values (1);

create function public.tnb_record_prelaunch_opening() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.maintenance_enabled and not new.maintenance_enabled then
   update public.prelaunch_release set opened_at=coalesce(opened_at,now()) where id=1;
 end if;
 return new;
end $$;
revoke all on function public.tnb_record_prelaunch_opening() from public, anon, authenticated;
create trigger tnb_prelaunch_on_open after update of maintenance_enabled on public.platform_settings
for each row when (old.maintenance_enabled is distinct from new.maintenance_enabled) execute function public.tnb_record_prelaunch_opening();

-- Serialize concurrent signups by IP and address. Suppress duplicate emails and
-- store the exact, launch-only consent. The client never receives the token.
create function public.tnb_prelaunch_subscribe(p_email text,p_first_name text,p_ip_hash text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.prelaunch_subscribers%rowtype;
begin
 if not exists(select 1 from public.platform_settings where id=1 and maintenance_enabled) then
   return jsonb_build_object('result','closed');
 end if;
 if p_first_name is null or length(trim(p_first_name)) not between 2 and 100 or p_email is null or p_email <> lower(trim(p_email)) or length(p_email)>255 then
   return jsonb_build_object('result','invalid');
 end if;
 if p_ip_hash is not null then
   perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('prelaunch-ip:'||p_ip_hash,0));
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('prelaunch-email:'||p_email,0));
 select * into r from public.prelaunch_subscribers where email=p_email for update;
 if found and (r.status='active' or r.launch_state='sent' or r.confirmation_requested_at>now()-interval '5 minutes') then
   return jsonb_build_object('result','pending');
 end if;
 if p_ip_hash is not null and (select count(*) from public.prelaunch_subscribers where ip_hash=p_ip_hash and confirmation_requested_at>now()-interval '1 hour')>=5 then
   return jsonb_build_object('result','rate_limit');
 end if;
 insert into public.prelaunch_subscribers(email,first_name,status,consent_text,consent_version,ip_hash)
 values(p_email,trim(p_first_name),'pending','Wyrażam zgodę na otrzymanie wiadomości e-mail o uruchomieniu Tata Na Baczności. Zgodę mogę wycofać w każdej chwili.','2026-12-25-prelaunch-v1',p_ip_hash)
 on conflict(email) do update set first_name=excluded.first_name,status='pending',
 consent_text=excluded.consent_text,consent_version=excluded.consent_version,consent_given_at=now(),
 confirmation_requested_at=now(),confirm_token=gen_random_uuid(),confirmed_at=null,unsubscribed_at=null,unsubscribe_token=gen_random_uuid(),ip_hash=excluded.ip_hash
 returning * into r;
 return jsonb_build_object('result','send','id',r.id,'confirm_token',r.confirm_token,'unsubscribe_token',r.unsubscribe_token);
end $$;
revoke all on function public.tnb_prelaunch_subscribe(text,text,text) from public,anon,authenticated;
grant execute on function public.tnb_prelaunch_subscribe(text,text,text) to service_role;

-- Atomic one-recipient claim: bounded cron calls, no duplicate automatic sends.
-- Inflight or failed SMTP attempts require review; SMTP may accept before a timeout.
create function public.tnb_prelaunch_claim() returns setof public.prelaunch_subscribers
language sql security definer set search_path='' as $$
 update public.prelaunch_subscribers s set launch_state='sending',launch_attempted_at=now()
 where s.id=(select x.id from public.prelaunch_subscribers x
 where x.status='active' and x.launch_state='waiting'
 and exists(select 1 from public.prelaunch_release where id=1 and opened_at is not null)
 and exists(select 1 from public.platform_settings where id=1 and not maintenance_enabled)
 order by x.created_at,x.id for update skip locked limit 1)
 returning s.*;
$$;
revoke all on function public.tnb_prelaunch_claim() from public,anon,authenticated;
grant execute on function public.tnb_prelaunch_claim() to service_role;

create function public.tnb_prelaunch_cron_authorized(p_secret text) returns boolean
language sql security definer set search_path='' as $$
 select coalesce(length(p_secret)>=24 and exists(select 1 from vault.decrypted_secrets where name='TNB_CRON_SECRET' and decrypted_secret=p_secret),false)
$$;
revoke all on function public.tnb_prelaunch_cron_authorized(text) from public,anon,authenticated;
grant execute on function public.tnb_prelaunch_cron_authorized(text) to service_role;

-- Existing Vault credential; secret never included in the repository or response.
select cron.schedule('tnb-prelaunch-announcement','* * * * *',$job$
 select net.http_post(
 url:='https://pmdfiipontreuclfumdh.supabase.co/functions/v1/tnb-newsletter',
 headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||(select decrypted_secret from vault.decrypted_secrets where name='TNB_CRON_SECRET' limit 1)),
 body:='{"action":"processPrelaunch"}'::jsonb,
 timeout_milliseconds:=55000)
 where exists(select 1 from public.platform_settings where id=1 and not maintenance_enabled)
 and exists(select 1 from public.prelaunch_release where id=1 and opened_at is not null)
 and exists(select 1 from public.prelaunch_subscribers where status='active' and launch_state='waiting');
$job$);

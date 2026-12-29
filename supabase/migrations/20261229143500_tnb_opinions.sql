create table public.tnb_episode_opinions(
 id uuid primary key default gen_random_uuid(), episode_id uuid not null references public.podcast_episodes(id) on delete cascade,
 user_id uuid references auth.users(id) on delete set null, guest_name text, guest_email text,
 signature text not null check(length(signature) between 2 and 50),
 body text not null check(length(body) between 2 and 1500),
 stars smallint check(stars between 1 and 5), state text not null default 'pending' check(state in ('pending','published','hidden')),
 ip_hash text, created_at timestamptz not null default now(), account_requested boolean not null default false
);
create index tnb_opinions_list on public.tnb_episode_opinions(episode_id,state,created_at desc);
create index tnb_opinions_rate on public.tnb_episode_opinions(ip_hash,created_at);
create index tnb_opinions_user on public.tnb_episode_opinions(user_id);
alter table public.tnb_episode_opinions enable row level security;
revoke all on public.tnb_episode_opinions from public,anon,authenticated;
grant select,insert,update,delete on public.tnb_episode_opinions to service_role;
alter table public.tnb_cart_orders add column account_requested boolean not null default false;
create function public.tnb_purchase_record() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.stage='paid' and old.stage='pending' and not new.is_test and new.total>0 and new.billing->>'kind' in ('receipt','company') then
 new.documents:=coalesce(new.documents,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
 'type',case when new.billing->>'kind'='company' then 'Projekt faktury firmowej' else 'Potwierdzenie niefiskalne' end,
 'at',now(),'number',case when new.billing->>'kind'='company' then 'PROJEKT/' else 'TNB/P/' end||new.receipt_no,
 'internal',true,'delivery',coalesce((new.delivery->>'fee')::integer,0)));
 end if;
 return new;
end $$;
revoke all on function public.tnb_purchase_record() from public,anon,authenticated;
create trigger tnb_purchase_record before update of stage on public.tnb_cart_orders for each row execute function public.tnb_purchase_record();
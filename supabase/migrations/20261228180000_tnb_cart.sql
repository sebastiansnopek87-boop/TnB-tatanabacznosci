alter table public.library_requests add column if not exists account_requested boolean not null default false;
create table public.tnb_cart_settings(
 id boolean primary key default true check(id),
 revision int not null default 1,
 methods jsonb not null
);
insert into public.tnb_cart_settings(methods) values
('[{"id":"courier","name":"Kurier","fee":1999,"enabled":true,"point":false},{"id":"locker","name":"Automat paczkowy","fee":1599,"enabled":true,"point":true},{"id":"pickup","name":"Odbiór osobisty","fee":0,"enabled":true,"point":false}]');
create table public.tnb_cart_orders(
 id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now(),
 request_id uuid not null unique, user_id uuid references auth.users(id) on delete set null,
 email text not null, buyer text not null, lines jsonb not null, delivery jsonb,
 total integer not null check(total>0), is_test boolean not null default true check(is_test),
 token_hash text not null unique, ip_hash text, mail_status text not null default 'pending'
);
create index tnb_cart_owner on public.tnb_cart_orders(user_id,created_at desc);
create index tnb_cart_rate on public.tnb_cart_orders(created_at desc);
alter table public.tnb_cart_orders enable row level security;
alter table public.tnb_cart_settings enable row level security;
revoke all on public.tnb_cart_orders,public.tnb_cart_settings from public,anon,authenticated;
grant all on public.tnb_cart_orders,public.tnb_cart_settings to service_role;
notify pgrst,'reload schema';

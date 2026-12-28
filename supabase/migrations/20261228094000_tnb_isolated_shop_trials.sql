-- No real orders, entitlements, provider settings, email or accounting triggers here.
create table public.tnb_shop_trials (
  id boolean primary key default true check(id),
  revision integer not null default 0,
  state jsonb not null default '{}'::jsonb check(jsonb_typeof(state)='object'),
  updated_at timestamptz not null default now()
);
alter table public.tnb_shop_trials enable row level security;
revoke all on public.tnb_shop_trials from public,anon,authenticated;
grant select,update on public.tnb_shop_trials to service_role;
insert into public.tnb_shop_trials(id,revision,state) values (true,1,'{"seller":{"name":"Fundacja Tata na Baczności • TEST","address":"ul. Przykładowa 0, 00-000 Miasto Testowe","email":"fundacja@example.invalid","nip":"0000000000","regon":"000000000","krs":"0000000000","account":"00000000000000000000000000"},"orders":[],"code":"TNB10","percent":10,"products":[{"id":"pdf","name":"Próbny poradnik TnB","kind":"PDF","activity":"Odpłatna","price":1900,"stock":0,"variant":"","enabled":true},{"id":"book","name":"Książka TnB","kind":"Książka","activity":"Gospodarcza","price":4900,"stock":5,"variant":"Miękka oprawa","enabled":true},{"id":"cup","name":"Kubek TnB","kind":"Gadżet","activity":"Gospodarcza","price":3500,"stock":3,"variant":"Czarny","enabled":true},{"id":"free","name":"Karta rozmowy","kind":"PDF","activity":"Nieodpłatna","price":0,"stock":0,"variant":"","enabled":true}]}');
create table public.tnb_shop_trial_log (
  revision integer primary key,
  actor uuid not null,
  operation text not null,
  created_at timestamptz not null default now()
);
alter table public.tnb_shop_trial_log enable row level security;
revoke all on public.tnb_shop_trial_log from public,anon,authenticated;
grant select,insert on public.tnb_shop_trial_log to service_role;
create function public.save_tnb_shop_trial(expected integer, next_state jsonb, operator_id uuid, operation_name text)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v integer;
begin
  if not exists(select 1 from public.user_roles where user_id=operator_id and role='superadmin')
    or not exists(select 1 from public.user_roles where user_id=operator_id and role='admin')
    then raise exception 'admin required'; end if;
  update public.tnb_shop_trials set revision=revision+1,state=next_state,updated_at=now()
    where id and revision=expected returning revision into v;
  if v is not null then
    insert into public.tnb_shop_trial_log(revision,actor,operation) values(v,operator_id,operation_name);
  end if;
  return v;
end $$;
revoke all on function public.save_tnb_shop_trial(integer,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.save_tnb_shop_trial(integer,jsonb,uuid,text) to service_role;
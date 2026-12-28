alter table public.tnb_cart_settings add column blik text not null default '',add column placement jsonb not null default '{}',add column gateways jsonb not null default '{}';
alter table public.tnb_cart_orders add column payment text not null default 'bank' check(payment in ('bank','blik','payu','p24')),
 add column gateway_key uuid,add column gateway_ref text,add column gateway_event text unique,
 add column parcel jsonb not null default '[]', add column documents jsonb not null default '[]',add column payment_url text;
create unique index tnb_order_gateway on public.tnb_cart_orders(payment,gateway_ref) where gateway_ref is not null;
create function public.tnb_gateway_save(g text, credentials jsonb, rev int) returns uuid language plpgsql security definer set search_path='' as $$
declare k uuid;
begin
 if g not in ('payu','p24') then raise exception 'unknown'; end if;
 select vault.create_secret(credentials::text,'tnb_live_'||g||'_'||gen_random_uuid()) into k;
 update public.tnb_cart_settings set gateways=gateways||jsonb_build_object(g,k), revision=revision+1 where id and revision=rev;
 if not found then raise exception 'conflict';end if;
 return k;
end $$;
create function public.tnb_gateway_get(k uuid,g text) returns jsonb language sql security definer set search_path='' as $$
 select decrypted_secret::jsonb from vault.decrypted_secrets where id=k and g in ('p24','payu') and starts_with(name,'tnb_live_'||g||'_')
$$;
revoke all on function public.tnb_gateway_get(uuid,text), public.tnb_gateway_save(text,jsonb,int) from public,anon,authenticated;
grant execute on function public.tnb_gateway_get(uuid,text), public.tnb_gateway_save(text,jsonb,int) to service_role;
CREATE OR REPLACE FUNCTION public.tnb_transfer_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare c public.tnb_cart_settings; l jsonb; p jsonb; n int; pos int; delta int:=0;
begin
 if new.is_test then raise exception 'test checkout retired'; end if;
 if tg_op='INSERT' then
   select * into strict c from public.tnb_cart_settings where id for update;
   if new.stage<>'pending' or not c.sales_open or c.merchant is null or new.config_version is distinct from c.revision or new.seller is distinct from c.merchant then raise exception 'sales unavailable'; end if;
   if new.payment='blik' then new.seller=jsonb_set(new.seller,'{account}',to_jsonb(c.blik));end if;
   delta:=-1;
 elsif old.stage=new.stage then return new;
 else
   if new.payment in ('p24','payu') and new.stage='paid' then
     if old.gateway_key is null or old.gateway_ref is null or new.gateway_event is null or new.operator_id is not null then raise exception 'gateway verification required';end if;
   elsif old.is_test or new.operator_id is null or not exists(select 1 from public.user_roles where role='superadmin' and user_id=new.operator_id) then raise exception 'operator missing'; end if;
   if not ((old.stage='pending' and new.stage in ('paid','cancelled')) or (old.stage='paid' and new.stage in ('shipped','refunded')) or (old.stage='shipped' and new.stage='refunded')) then raise exception 'invalid transition'; end if;
   if new.stage='paid' and (new.paid_on is null or nullif(trim(new.bank_ref),'') is null) then raise exception 'payment missing'; end if;
   if new.stage='cancelled' then
     delta:=1;
     select * into strict c from public.tnb_cart_settings where id for update;
   end if;
 end if;
 if delta<>0 and new.delivery is not null then
   for l in select value from jsonb_array_elements(new.lines) loop
     if (l->>'physical')::boolean then
       select value,(ordinality-1)::integer into p,pos from jsonb_array_elements(c.goods) with ordinality where value->>'id'=l->>'id';
       if not found then
         if delta<0 then raise exception 'unknown product'; end if;
         continue;
       end if;
       n:=(p->>'stock')::int+delta*(l->>'qty')::int;
       if n<0 or (delta<0 and (p->>'price'<>l->>'price' or not (p->>'enabled')::boolean)) then raise exception 'stock changed'; end if;
       c.goods:=jsonb_set(c.goods,array[pos::text,'stock'],to_jsonb(n));
     end if;
   end loop;
   update public.tnb_cart_settings set goods=c.goods,revision=revision+1 where id;
 end if;
 new.last_change:=now();
 return new;
end $function$
;
create function public.tnb_parcel_notice() returns trigger language plpgsql security definer set search_path='' as $$
declare step jsonb:=new.parcel->-1;
begin
 if new.parcel is distinct from old.parcel and new.user_id is not null and new.stage=old.stage then
 insert into public.tnb_alerts(user_id,event_key,message) values(new.user_id,'sale:buyer:'||new.id||':parcel:'||jsonb_array_length(new.parcel), (step->>'label')||' · TNB-'||new.receipt_no||' · '||coalesce(step->>'number','')) on conflict(event_key) do nothing;
 end if;return new;
end $$;
revoke all on function public.tnb_parcel_notice() from public,anon,authenticated;
create trigger tnb_parcel_notice after update of parcel on public.tnb_cart_orders for each row execute function public.tnb_parcel_notice();
update public.library_items set status='archived',purchasable=false where slug in ('tnb-test-15-minut-razem','tnb-test-po-trudnej-rozmowie') and status='draft';
update public.tnb_cart_settings set goods='[
{"id":"d34d94c1-3a39-4540-a991-58ca6082a101","name":"Dziennik wspólnych wypraw · książka","price":3900,"stock":0,"enabled":false,"sector":"library","activity":"paid"},
{"id":"d34d94c1-3a39-4540-a991-58ca6082a102","name":"Kubek TnB","price":2900,"stock":0,"enabled":false,"sector":"shop","activity":"business"},
{"id":"d34d94c1-3a39-4540-a991-58ca6082a103","name":"Czapka TnB","price":4900,"stock":0,"enabled":false,"sector":"shop","activity":"business"},
{"id":"d34d94c1-3a39-4540-a991-58ca6082a104","name":"7 rozmów z dzieckiem · karty TXT","price":500,"stock":1,"enabled":false,"sector":"library","activity":"paid"},
{"id":"d34d94c1-3a39-4540-a991-58ca6082a105","name":"Rodzinny planer tygodnia · TXT","price":500,"stock":1,"enabled":false,"sector":"shop","activity":"business"}
]',revision=revision+1 where id and goods='[]' and not sales_open;
notify pgrst,'reload schema';
update public.tnb_shop_trials set state=jsonb_build_object('orders','[]'::jsonb,'products','[]'::jsonb,'seller','{}'::jsonb,'code','','percent',0) where state->'seller'->>'name'='Fundacja Tata na Baczności • TEST';
revoke all on public.tnb_shop_trials from service_role,anon,authenticated,public;
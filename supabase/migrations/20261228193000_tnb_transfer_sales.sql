alter table public.tnb_cart_settings
 add column merchant jsonb, add column sales_open boolean not null default false,
 add column goods jsonb not null default '[]';
alter table public.tnb_cart_orders drop constraint tnb_cart_orders_is_test_check,
 add column stage text not null default 'archive',
 add column receipt_no bigint generated always as identity,
 add column seller jsonb, add column rules jsonb,
 add column config_version int, add column paid_on timestamptz, add column operator_id uuid,
 add column bank_ref text, add column last_change timestamptz not null default now(),
 add column token_until timestamptz,
 add constraint tnb_cart_real_check check (
 (is_test and stage='archive') or
 (not is_test and stage in ('pending','paid','shipped','cancelled','refunded') and seller is not null and rules is not null and config_version is not null)
 );
create unique index tnb_cart_bank_ref on public.tnb_cart_orders(lower(bank_ref)) where bank_ref is not null;
create unique index tnb_cart_receipt_no on public.tnb_cart_orders(receipt_no);
create table public.tnb_cart_ledger(
 id bigint generated always as identity primary key,
 order_id uuid references public.tnb_cart_orders(id) not null,
 stage text not null, created_at timestamptz default now(), actor uuid,
 amount integer not null, unique(order_id,stage)
);
alter table public.tnb_cart_ledger enable row level security;
revoke all on public.tnb_cart_ledger from public,anon,authenticated;
grant select on public.tnb_cart_ledger to service_role;
grant usage,select on sequence public.tnb_cart_orders_receipt_no_seq to service_role;

create function public.tnb_transfer_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare c public.tnb_cart_settings; l jsonb; p jsonb; n int; pos int; delta int:=0;
begin
 if new.is_test then raise exception 'test checkout retired'; end if;
 if tg_op='INSERT' then
   select * into strict c from public.tnb_cart_settings where id for update;
   if new.stage<>'pending' or not c.sales_open or c.merchant is null or new.config_version is distinct from c.revision or new.seller is distinct from c.merchant then raise exception 'sales unavailable'; end if;
   delta:=-1;
 elsif old.stage=new.stage then return new;
 else
   if old.is_test or new.operator_id is null or not exists(select 1 from public.user_roles where role='superadmin' and user_id=new.operator_id) then raise exception 'operator missing'; end if;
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
end $$;
create function public.tnb_transfer_record() returns trigger language plpgsql security definer set search_path='' as $$
declare msg text; ref text; caption text;
begin
 if new.is_test then return new; end if;
 if tg_op='UPDATE' and old.stage=new.stage then return new; end if;
 ref:='TNB-'||new.receipt_no;
 caption:=case new.stage when 'pending' then 'Nowe zamówienie' when 'paid' then 'Wpłata potwierdzona' when 'shipped' then 'Przesyłka nadana' when 'cancelled' then 'Zamówienie anulowane' else 'Zwrot potwierdzony' end;
 msg:=caption||' · '||ref||' · '||replace((new.total/100.0)::numeric(14,2)::text,'.',',')||' zł · '||left(new.lines->0->>'name',90);
 insert into public.tnb_cart_ledger(order_id,stage,actor,amount) values(new.id,new.stage,new.operator_id,case new.stage when 'paid' then new.total when 'refunded' then -new.total else 0 end);
 insert into public.tnb_alerts(user_id,event_key,message)
 select user_id,'sale:office:'||new.id||':'||new.stage||':'||user_id,msg from public.user_roles where role='superadmin' on conflict(event_key) do nothing;
 if new.user_id is not null and not exists(select from public.user_roles where user_id=new.user_id and role='superadmin') then
   insert into public.tnb_alerts(user_id,event_key,message) values(new.user_id,'sale:buyer:'||new.id||':'||new.stage,msg) on conflict(event_key) do nothing;
 end if;
 return new;
end $$;
revoke all on function public.tnb_transfer_guard(),public.tnb_transfer_record() from public,anon,authenticated;
create trigger tnb_transfer_guard before insert or update of stage on public.tnb_cart_orders for each row execute function public.tnb_transfer_guard();
create trigger tnb_transfer_record after insert or update of stage on public.tnb_cart_orders for each row execute function public.tnb_transfer_record();
notify pgrst,'reload schema';

create function public.tnb_transfer_totals() returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('paid',coalesce(sum(amount) filter(where stage='paid'),0),'returns',-coalesce(sum(amount) filter(where stage='refunded'),0),'balance',coalesce(sum(amount),0),'pending',(select coalesce(sum(total),0) from public.tnb_cart_orders where stage='pending' and not is_test)) from public.tnb_cart_ledger
$$;
revoke all on function public.tnb_transfer_totals() from public,anon,authenticated;
grant execute on function public.tnb_transfer_totals() to service_role;

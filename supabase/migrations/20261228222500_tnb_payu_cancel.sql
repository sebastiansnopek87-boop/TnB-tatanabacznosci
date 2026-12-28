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
   if new.payment in ('p24','payu') and (new.stage='paid' or (new.stage='cancelled' and old.gateway_ref is not null)) then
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
end $function$;

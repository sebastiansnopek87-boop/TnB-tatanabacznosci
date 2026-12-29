alter table public.library_items
 add column sector text not null default 'library' check(sector in ('library','shop')),
 add column activity text not null default 'business' check(activity in ('business','paid'));
grant select(sector) on public.library_items to anon,authenticated;
update public.library_items i set sector=c.placement->i.id::text->>'sector',activity=c.placement->i.id::text->>'activity'
from public.tnb_cart_settings c where c.id and c.placement ? i.id::text and i.deleted_at is null;
create or replace function public.tnb_save_library_product(p_id uuid,p_meta jsonb,p_body text,p_url text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare m public.library_items; k uuid;
begin
 if p_id is not null then
   select * into strict m from public.library_items where id=p_id for update;
 else
   m.sector:='library'; m.activity:='business'; m.subtitle:=''; m.sales_description:=''; m.audience:=''; m.reader_value:='';
 end if;
 m:=jsonb_populate_record(m,p_meta);
 if m.status='published' and m.purchasable and not exists(select 1 from public.library_item_content where item_id=p_id and watermark_status='ready' and file_path like 'files/'||p_id::text||'/%') then raise exception 'pdf_required'; end if;
 if p_id is null then
   insert into public.library_items(sector,activity,title,slug,summary,category,kind,access,status,author_name,price_amount,purchasable,payment_product_id,delivery_method,free_delivery,subtitle,sales_description,audience,reader_value) values (m.sector,m.activity,m.title,m.slug,m.summary,m.category,m.kind,m.access,m.status,m.author_name,m.price_amount,m.purchasable,m.payment_product_id,m.delivery_method,m.free_delivery,m.subtitle,m.sales_description,m.audience,m.reader_value) returning id into k;
 else
   update public.library_items set sector=m.sector,activity=m.activity,title=m.title,
   slug=m.slug,
   summary=m.summary,
   category=m.category,
   kind=m.kind,
   access=m.access,
   status=m.status,
   author_name=m.author_name,
   price_amount=m.price_amount,
   purchasable=m.purchasable,
   payment_product_id=m.payment_product_id,
   delivery_method=m.delivery_method,
   free_delivery=m.free_delivery,
   subtitle=m.subtitle,
   sales_description=m.sales_description,
   audience=m.audience,
   reader_value=m.reader_value where id=p_id returning id into k;
 end if;
 insert into public.library_item_content as c(item_id,body,external_url,updated_at,body_updated_at)
 values(k,p_body,nullif(p_url,''),now(),now())
 on conflict(item_id) do update set body=excluded.body,external_url=excluded.external_url,updated_at=now(),
 body_updated_at=case when c.body is distinct from excluded.body then now() else c.body_updated_at end;
 return k;
end $$;
revoke all on function public.tnb_save_library_product(uuid,jsonb,text,text) from public, anon, authenticated;
grant execute on function public.tnb_save_library_product(uuid,jsonb,text,text) to service_role;

alter table public.tnb_cart_orders drop constraint tnb_cart_orders_payment_check, drop constraint tnb_cart_orders_total_check,
 add constraint tnb_cart_orders_payment_check check(payment in ('bank','blik','payu','p24','free')),
 add constraint tnb_cart_orders_total_check check((total>0 and payment<>'free') or (total=0 and payment='free'));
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
   if new.payment='free' then
     if new.total<>0 or new.delivery is null or (new.delivery->>'fee')::int is distinct from 0
       or jsonb_array_length(new.lines)=0 or exists(select from jsonb_array_elements(new.lines) v where (v->>'price')::int is distinct from 0 or (v->>'physical')::boolean is not true or (v->>'qty')::int not between 1 and 20)
       or not exists(select from jsonb_array_elements(c.methods) m where (m->>'enabled')::boolean and (m->>'fee')::int=0 and m->>'name'=new.delivery->>'method')
     then raise exception 'invalid free order';end if;
     new.stage:='paid';
     new.paid_on:=null;
   end if;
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
end $function$
 ;
CREATE OR REPLACE FUNCTION public.tnb_transfer_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare msg text; ref text; caption text;
begin
 if new.is_test then return new; end if;
 if tg_op='UPDATE' and old.stage=new.stage then return new; end if;
 ref:='TNB-'||new.receipt_no;
 caption:=case new.stage when 'pending' then 'Nowe zamówienie' when 'paid' then case when new.payment='free' then 'Zamówienie bezpłatne' else 'Wpłata potwierdzona' end when 'shipped' then 'Przesyłka nadana' when 'cancelled' then 'Zamówienie anulowane' else 'Zwrot potwierdzony' end;
 msg:=caption||' · '||ref||' · '||replace((new.total/100.0)::numeric(14,2)::text,'.',',')||' zł · '||left(new.lines->0->>'name',90);
 insert into public.tnb_cart_ledger(order_id,stage,actor,amount) values(new.id,new.stage,new.operator_id,case new.stage when 'paid' then new.total when 'refunded' then -new.total else 0 end);
 insert into public.tnb_alerts(user_id,event_key,message)
 select user_id,'sale:office:'||new.id||':'||new.stage||':'||user_id,msg from public.user_roles where role='superadmin' on conflict(event_key) do nothing;
 if new.user_id is not null and not exists(select from public.user_roles where user_id=new.user_id and role='superadmin') then
   insert into public.tnb_alerts(user_id,event_key,message) values(new.user_id,'sale:buyer:'||new.id||':'||new.stage,msg) on conflict(event_key) do nothing;
 end if;
 return new;
end $function$
 ;

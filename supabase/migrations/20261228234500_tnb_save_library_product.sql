create or replace function public.tnb_save_library_product(p_id uuid,p_meta jsonb,p_body text,p_url text)
returns uuid language plpgsql security invoker set search_path='' as $$
declare m public.library_items; k uuid;
begin
 if p_id is not null then
   select * into strict m from public.library_items where id=p_id for update;
 else
   m.subtitle:=''; m.sales_description:=''; m.audience:=''; m.reader_value:='';
 end if;
 m:=jsonb_populate_record(m,p_meta);
 if m.status='published' and m.purchasable and not exists(select 1 from public.library_item_content where item_id=p_id and watermark_status='ready' and file_path like 'files/'||p_id::text||'/%') then raise exception 'pdf_required'; end if;
 if p_id is null then
   insert into public.library_items(title,slug,summary,category,kind,access,status,author_name,price_amount,purchasable,payment_product_id,delivery_method,free_delivery,subtitle,sales_description,audience,reader_value) values (m.title,m.slug,m.summary,m.category,m.kind,m.access,m.status,m.author_name,m.price_amount,m.purchasable,m.payment_product_id,m.delivery_method,m.free_delivery,m.subtitle,m.sales_description,m.audience,m.reader_value) returning id into k;
 else
   update public.library_items set title=m.title,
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

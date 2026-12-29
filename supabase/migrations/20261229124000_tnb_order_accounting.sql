alter table public.tnb_cart_settings add column billing_config jsonb not null default '{}';
alter table public.tnb_cart_orders add column billing jsonb;
create table public.tnb_sales_entries (
 order_id uuid references public.tnb_cart_orders(id) on delete restrict,
 event_type text check(event_type in ('paid','refunded')),
 booked_at timestamptz not null, gross bigint not null, positions jsonb not null,
 primary key(order_id,event_type)
);
alter table public.tnb_sales_entries enable row level security;
revoke all on public.tnb_sales_entries from public,anon,authenticated,service_role;
grant select on public.tnb_sales_entries to service_role;
create function public.tnb_book_payment() returns trigger language plpgsql security definer set search_path='' as $$
declare
 b jsonb:=new.billing; cfg jsonb:=new.rules->'billing';
 pos jsonb:=new.lines; item jsonb; rows_json jsonb:='[]'; rate text;
 amount bigint; tax bigint; running bigint:=0; nr text;
begin
 if new.is_test or new.total<=0 or new.stage not in ('paid','refunded') or new.stage=old.stage then return new; end if;
 if coalesce((new.delivery->>'fee')::int,0)>0 then
 pos:=pos||jsonb_build_array(jsonb_build_object('id','shipping','name','Dostawa · '||(new.delivery->>'method'),'price',new.delivery->'fee','qty',1)); end if;
 insert into public.tnb_sales_entries values(new.id,new.stage,case when new.stage='paid' then coalesce(new.paid_on,now()) else now() end,
 case when new.stage='paid' then new.total else -new.total end,pos) on conflict do nothing;
 if new.stage<>'paid' or b is null or b->>'kind' is distinct from 'consumer' or cfg->>'enabled' is distinct from 'true'
 or new.paid_on is null or length(coalesce(new.seller->>'nip',''))<>10 then return new; end if;
 begin
 for item in select value from jsonb_array_elements(pos) loop
 rate:=cfg->'rates'->>(item->>'id');
 if rate is null or rate not in ('23','8','5','0','zw') or (rate='zw' and coalesce(cfg->>'basis','')='') then return new; end if;
 amount:=(item->>'qty')::bigint*(item->>'price')::bigint;
 running:=running+amount;
 tax:=case when rate='zw' then 0 else round(amount::numeric*rate::int/(100+rate::int)) end;
 rows_json:=rows_json||jsonb_build_array(jsonb_build_object('name',item->>'name','price',item->'price','qty',item->'qty','gross',amount,'rate',rate,'net',amount-tax,'vat',tax));
 end loop;
 if running<>new.total then return new;end if;
 nr:=public.tnb_issue_consumer(new.id,(cfg->>'approvedBy')::uuid,
 jsonb_build_object('seller',jsonb_build_object('name',new.seller->>'name','address',new.seller->>'address','nip',new.seller->>'nip'),
 'buyer',b->>'name','address',b->>'address','sale',(new.paid_on at time zone 'Europe/Warsaw')::date,'rows',rows_json,'total',new.total,
 'basis',case when rows_json @> '[{"rate":"zw"}]' then cfg->>'basis' else '' end),
 jsonb_build_object('total',new.total,'lines',new.lines,'seller',new.seller,'delivery',new.delivery,'documents',new.documents));
 exception when others then
  raise warning 'Invoice issuance pending, order %, SQLSTATE %',new.id,sqlstate;
 end;
 return new;
end $$;
revoke all on function public.tnb_book_payment() from public,anon,authenticated;
create trigger tnb_book_payment after update of stage on public.tnb_cart_orders for each row execute function public.tnb_book_payment();
create function public.tnb_sales_month(period_pl text) returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('date',e.booked_at at time zone 'Europe/Warsaw','ref','TNB-'||o.receipt_no,
 'type',e.event_type,'amount',e.gross,'payment',o.payment,'documents',(select string_agg(d->>'number',', ') from jsonb_array_elements(o.documents) d)) order by e.booked_at,o.receipt_no),'[]'::jsonb)
 from public.tnb_sales_entries e join public.tnb_cart_orders o on o.id=e.order_id
 where to_char(e.booked_at at time zone 'Europe/Warsaw','YYYY-MM')=period_pl and not o.is_test
$$;
revoke all on function public.tnb_sales_month(text) from public,anon,authenticated;
grant execute on function public.tnb_sales_month(text) to service_role;

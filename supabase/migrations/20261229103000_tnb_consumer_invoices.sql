create table public.tnb_consumer_invoices (
 order_id uuid primary key references public.tnb_cart_orders(id) on delete restrict,
 issued_by uuid not null, issued_at timestamptz not null default now(),
 year_pl integer not null, serial_no integer not null, document jsonb not null,
 unique(year_pl,serial_no)
);
alter table public.tnb_consumer_invoices enable row level security;
revoke all on public.tnb_consumer_invoices from public,anon,authenticated,service_role;
create function public.tnb_issue_consumer(p_order uuid,p_admin uuid,p_payload jsonb,p_expected jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare
 o public.tnb_cart_orders%rowtype;
 yr int:=extract(year from now() at time zone 'Europe/Warsaw');
 seq int; num text; doc jsonb;
begin
 select * into o from public.tnb_cart_orders where id=p_order and is_test=false for update;
 if not found or o.stage not in ('paid','shipped') or o.total<=0 or o.paid_on is null or
 jsonb_build_object('total',o.total,'lines',o.lines,'seller',o.seller,'delivery',o.delivery,'documents',o.documents) is distinct from p_expected
 or exists(select 1 from jsonb_array_elements(o.documents) d where d->>'type'='Faktura') then return null; end if;
 perform pg_advisory_xact_lock(421912,yr);
 select coalesce(max(serial_no),0)+1 into seq from public.tnb_consumer_invoices where year_pl=yr;
 num:='TNB/K/'||yr||'/'||seq;
 doc:=jsonb_build_object('type','Faktura','at',now(),'number',num,'invoice',p_payload);
 insert into public.tnb_consumer_invoices(order_id,issued_by,year_pl,serial_no,document) values(p_order,p_admin,yr,seq,doc);
 update public.tnb_cart_orders set documents=o.documents||jsonb_build_array(doc) where id=p_order;
 return num;
end $$;
revoke all on function public.tnb_issue_consumer(uuid,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.tnb_issue_consumer(uuid,uuid,jsonb,jsonb) to service_role;
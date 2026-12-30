-- Kody rabatowe koszyka i reklamacje zamówień.
-- Rabat jest procentowy i obniża ceny pozycji, więc suma, faktura, ewidencja i płatność liczą się jak dotąd z pozycji zamówienia.
-- Użycia kodu liczy się z zamówień: nie ma osobnego licznika, który trzeba zajmować i zwalniać.

-- Obiekty po wcześniejszych próbach.
do $$
declare f record;
begin
 for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('tnb_promo_use','tnb_promo_consume','tnb_promo_consume_code','tnb_promo_check','tnb_promo_setup','tnb_promo_release') loop
  execute 'drop function '||f.sig||' cascade';
 end loop;
end $$;

create table if not exists public.tnb_promo_codes(
 code text primary key check(code ~ '^[A-Z0-9_-]{3,24}$'),
 percent int not null check(percent between 1 and 90),
 max_uses int check(max_uses is null or max_uses>0),
 valid_until timestamptz,
 active boolean not null default true,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.tnb_promo_codes enable row level security;
revoke all on public.tnb_promo_codes from public,anon,authenticated;
grant all on public.tnb_promo_codes to service_role;

alter table public.tnb_cart_orders
 add column if not exists promo_code text,
 add column if not exists complaints jsonb not null default '[]';
create index if not exists tnb_cart_promo on public.tnb_cart_orders(promo_code) where promo_code is not null;

-- Kod sprawdzany jest jeszcze raz w chwili zapisu zamówienia, z blokadą wiersza: dwa zakupy naraz nie przekroczą limitu.
create or replace function public.tnb_promo_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.tnb_promo_codes;
begin
 if new.promo_code is null then return new; end if;
 select * into p from public.tnb_promo_codes where code=new.promo_code for update;
 if not found or not p.active or p.valid_until<now() or p.percent is distinct from (new.rules->'promo'->>'percent')::int then raise exception 'promo_unavailable'; end if;
 if p.max_uses is not null and (select count(*) from public.tnb_cart_orders where promo_code=p.code and stage not in ('cancelled','refunded'))>=p.max_uses then raise exception 'promo_limit'; end if;
 return new;
end $$;
revoke all on function public.tnb_promo_guard() from public,anon,authenticated;
drop trigger if exists tnb_promo_guard on public.tnb_cart_orders;
create trigger tnb_promo_guard before insert on public.tnb_cart_orders for each row execute function public.tnb_promo_guard();

create or replace function public.tnb_promo_list() returns table(code text,percent int,max_uses int,valid_until timestamptz,active boolean,used bigint) language sql stable security definer set search_path='' as $$
 select p.code,p.percent,p.max_uses,p.valid_until,p.active,(select count(*) from public.tnb_cart_orders o where o.promo_code=p.code and o.stage not in ('cancelled','refunded'))
 from public.tnb_promo_codes p order by p.created_at desc
$$;
revoke all on function public.tnb_promo_list() from public,anon,authenticated;
grant execute on function public.tnb_promo_list() to service_role;

-- Otwarcie i zakończenie reklamacji w jednym kroku, z blokadą zamówienia. Zwraca ok albo powód odmowy.
create or replace function public.tnb_complaint(p_order uuid,p_state text,p_note text) returns text language plpgsql security definer set search_path='' as $$
declare o public.tnb_cart_orders; pending boolean;
begin
 select * into o from public.tnb_cart_orders where id=p_order and not is_test for update;
 if not found or o.stage not in ('paid','shipped','refunded') then return 'stage'; end if;
 pending:=jsonb_array_length(o.complaints)>0 and o.complaints->-1->>'resolved_at' is null;
 if p_state='open' then
  if pending then return 'already_open'; end if;
  update public.tnb_cart_orders set complaints=o.complaints||jsonb_build_array(jsonb_build_object('at',now(),'note',p_note)) where id=p_order;
 elsif p_state='resolved' then
  if not pending then return 'not_open'; end if;
  update public.tnb_cart_orders set complaints=(o.complaints-(-1))||jsonb_build_array((o.complaints->-1)||jsonb_build_object('resolved_at',now(),'answer',p_note)) where id=p_order;
 else return 'state'; end if;
 return 'ok';
end $$;
revoke all on function public.tnb_complaint(uuid,text,text) from public,anon,authenticated;
grant execute on function public.tnb_complaint(uuid,text,text) to service_role;

-- Strażnik zamówień porównuje cenę z magazynu z ceną pozycji sprzed rabatu (list). Reszta funkcji zostaje taka, jaka jest w bazie.
do $$
declare d text:=pg_get_functiondef('public.tnb_transfer_guard()'::regprocedure);
 was text:=$t$p->>'price'<>l->>'price'$t$; want text:=$t$p->>'price'<>coalesce(l->>'list',l->>'price')$t$;
begin
 if position(want in d)>0 then return; end if;
 if position(was in d)=0 then raise exception 'tnb_transfer_guard ma inną treść niż w repozytorium, sprawdź porównanie ceny'; end if;
 execute replace(d,was,want);
end $$;
notify pgrst,'reload schema';

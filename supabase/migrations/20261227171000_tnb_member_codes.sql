-- Account ownership stays on auth.users.id. Never reuse a previous public code.
create table public.tnb_code_history(
 code text primary key, user_id uuid not null, replaced_at timestamptz not null default now()
);
alter table public.tnb_code_history enable row level security;
revoke all on public.tnb_code_history from public,anon,authenticated;
grant select on public.tnb_code_history to service_role;
alter table public.user_identities add column initials_pending boolean not null default false;
create function public.tnb_initials(m jsonb) returns text language sql immutable set search_path='' as $$
 with parts as (
  select coalesce(nullif(btrim(m->>'first_name'),''),nullif(btrim(m->>'given_name'),'')) a,
         coalesce(nullif(btrim(m->>'last_name'),''),nullif(btrim(m->>'family_name'),'')) b
 )
 select case when a is not null and b is not null then
 upper(translate(left(a,1)||left(b,1),'ąćęłńóśźżĄĆĘŁŃÓŚŹŻ','ACELNOSZZACELNOSZZ')) end from parts
$$;
create or replace function public.tnb_identity_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare initials text; prefix text; candidate text; suffix text; attempt int;
begin
 if tg_op='DELETE' then raise exception 'tnb_id_permanent'; end if;
 if tg_op='UPDATE' then
   new.user_id:=old.user_id; new.tnb_id:=old.tnb_id; new.initials_pending:=old.initials_pending;
   new.created_at:=old.created_at; new.updated_at:=now();
   if old.tnb_id ~ '^TNB[A-Z]{2}-[0-9]{6}$' and not old.initials_pending then return new; end if;
 end if;
 select public.tnb_initials(raw_user_meta_data) into initials from auth.users where id=new.user_id;
 if not found then raise exception 'unknown_user'; end if;
 new.initials_pending:=coalesce(initials,'') !~ '^[A-Z]{2}$';
 if new.initials_pending then initials:='XX'; end if;
 prefix:='TNB'||initials||'-';
 if tg_op='UPDATE' and left(old.tnb_id,6)=prefix then return new; end if;
 perform pg_advisory_xact_lock(752314,hashtext(prefix));
 for attempt in 1..128 loop
   suffix:=case when attempt=1 and tg_op='UPDATE' and old.initials_pending then right(old.tnb_id,6)
      else lpad(floor(random()*1000000)::int::text,6,'0') end;
   candidate:=prefix||suffix;
   if not exists(select from public.user_identities where tnb_id=candidate)
    and not exists(select from public.tnb_code_history where code=candidate) then
    if tg_op='UPDATE' then
      insert into public.tnb_code_history(code,user_id) values(old.tnb_id,old.user_id);
    end if;
    new.tnb_id:=candidate; return new;
   end if;
 end loop;
 raise exception 'tnb_code_unavailable';
end $$;
create trigger tnb_assign_code before insert on public.user_identities for each row execute function public.tnb_identity_guard();
update public.user_identities set tnb_id=tnb_id where tnb_id !~ '^TNB[A-Z]{2}-[0-9]{6}$';
alter table public.user_identities add constraint tnb_member_code check(tnb_id ~ '^TNB[A-Z]{2}-[0-9]{6}$');
create function public.tnb_sync_member() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   insert into public.user_identities(user_id,display_mode)
   values(new.id,case when nullif(btrim(new.raw_user_meta_data->>'nick'),'') is null and public.tnb_initials(new.raw_user_meta_data) is not null then 'full_name' else 'nick' end)
   on conflict(user_id) do nothing;
 elsif public.tnb_initials(new.raw_user_meta_data) is distinct from public.tnb_initials(old.raw_user_meta_data) then
   update public.user_identities set tnb_id=tnb_id where user_id=new.id and initials_pending;
 end if;
 return new;
end $$;
revoke all on function public.tnb_initials(jsonb),public.tnb_identity_guard(),public.tnb_sync_member() from public,anon,authenticated;
create trigger tnb_member_sync after insert or update of raw_user_meta_data on auth.users for each row execute function public.tnb_sync_member();
insert into public.user_identities(user_id) select id from auth.users u where not exists(select from public.user_identities i where i.user_id=u.id) on conflict(user_id) do nothing;

-- Replace only the original boilerplate. Preserve all custom copy and publication flags.
update public.platform_settings
set maintenance_message='Jestem Sebastian. Po 18 latach w mundurze wciąż uczę się najtrudniejszej roli. Jestem tatą trójki dzieci. W TnB porozmawiamy o tym, czego często nie mówimy nawet najbliższym.', updated_at=now()
where id=1 and maintenance_enabled and maintenance_message='Już wkrótce otworzymy Tata Na Baczności. Zostaw imię i adres e-mail, a poinformujemy Cię o premierze.';

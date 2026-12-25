create table tnb_social.activities(
 id uuid primary key default gen_random_uuid(), title text not null check(length(btrim(title)) between 3 and 100),
 description text not null check(length(btrim(description)) between 5 and 600),
 category text not null check(category in ('event','initiative','talk','challenge')),
 starts date not null, archived boolean not null default false, owner_id uuid default auth.uid()
);
create table tnb_social.participants(
 activity uuid references tnb_social.activities on delete cascade, member uuid references auth.users on delete cascade,
 progress integer not null default 0 check(progress between 0 and 30), primary key(activity,member)
);
create index participant_member on tnb_social.participants(member);
alter table tnb_social.activities enable row level security;
alter table tnb_social.participants enable row level security;
insert into tnb_social.activities(title,description,category,starts) values('30 dni świadomego ojcostwa','Wybierz codziennie jedno zadanie. Możesz dołączyć w dowolnym momencie i wracać do wyzwania we własnym tempie.','challenge',current_date);
create function public.social_activity(op text,args jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a uuid:=(args->>'id')::uuid; admin boolean:=public.has_role(auth.uid(),'admin'); cat text;
begin
 if u is null then raise exception 'login'; end if;
 if op='list' then
 return jsonb_build_object('admin',admin,'items',coalesce((select jsonb_agg(to_jsonb(x) order by x.starts,x.id) from (
 select t.id,t.title,t.description,t.category,t.starts,p.progress,(select count(*) from tnb_social.participants z where z.activity=t.id) as participants
 from tnb_social.activities t left join tnb_social.participants p on p.activity=t.id and p.member=u where not t.archived
 and (t.category<>'event' or t.starts>=(now() at time zone 'Europe/Warsaw')::date or admin or p.member is not null)
 ) x),'[]'));
 elsif op='create' and admin and args->>'category' in ('event','initiative','talk') then
 insert into tnb_social.activities(title,description,category,starts) values(btrim(args->>'title'),btrim(args->>'description'),args->>'category',(args->>'starts')::date);
 elsif op='archive' and admin then
 update tnb_social.activities set archived=true where id=a and category<>'challenge';
 else
 select category into cat from tnb_social.activities where id=a and not archived for share;
 if not found then raise exception 'unavailable'; end if;
 if op='join' then
 insert into tnb_social.participants(activity,member) values(a,u) on conflict do nothing;
 elsif op='leave' then delete from tnb_social.participants where activity=a and member=u and cat<>'challenge';
 elsif op='progress' and cat='challenge' then
 update tnb_social.participants set progress=progress+1 where activity=a and member=u and progress=(args->>'step')::integer and progress<30;
 if not found then raise exception 'refresh'; end if;
 else raise exception 'forbidden'; end if;
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.social_activity(text,jsonb) from public,anon;
grant execute on function public.social_activity(text,jsonb) to authenticated;

alter table public.community_comments add column moderated boolean not null default false;
create policy filter_hidden on public.community_comments as restrictive for select to anon,authenticated using(not moderated);
create table tnb_social.flags(id uuid primary key default gen_random_uuid(),comment_id uuid references public.community_comments on delete cascade,reporter uuid references auth.users on delete cascade,reason text not null check(length(btrim(reason)) between 3 and 500),created_at timestamptz not null default now(),resolved boolean default false);
create unique index one_active_flag on tnb_social.flags(comment_id,reporter) where not resolved;
create index flags_by_comment on tnb_social.flags(comment_id);
create index flags_by_reporter on tnb_social.flags(reporter);
create table tnb_social.decisions(actor uuid,kind text,target uuid,decision text,at timestamptz default clock_timestamp());
create index decisions_recent on tnb_social.decisions(at desc);
alter table tnb_social.flags enable row level security;
alter table tnb_social.decisions enable row level security;

create function tnb_social.protect_visibility() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then new.moderated=false;
 elsif new.moderated<>old.moderated and current_user in ('authenticated','anon') then raise exception 'forbidden'; end if;
 return new;
end $$;
create trigger protect_visibility before insert or update on public.community_comments for each row execute function tnb_social.protect_visibility();
create function tnb_social.audit_visibility() returns trigger language plpgsql security definer set search_path='' as $$
declare hidden boolean;
begin
 if tg_table_name='community_comments' then
 if old.moderated=new.moderated then return new; end if;
 hidden:=new.moderated;
 else
 if old.status=new.status then return new; end if;
 hidden:=new.status='hidden';
 end if;
 insert into tnb_social.decisions values(auth.uid(),tg_table_name,new.id,case when hidden then 'hide' else 'restore' end,clock_timestamp());
 return new;
end $$;
create trigger audit_visibility after update on public.community_comments for each row execute function tnb_social.audit_visibility();
create trigger audit_visibility after update on public.community_posts for each row execute function tnb_social.audit_visibility();
CREATE OR REPLACE FUNCTION public.community_set_author()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.author_id := auth.uid();
    IF NEW.author_id IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
    n := public.tnb_display_name(NEW.author_id);
    IF n IS NULL THEN RAISE EXCEPTION 'display_name_missing' USING ERRCODE = 'P0001'; END IF;
    NEW.author_name := n;
    NEW.created_at := now();
    IF TG_TABLE_NAME = 'community_posts' THEN
      NEW := jsonb_populate_record(NEW, jsonb_build_object('status', 'published'));
    END IF;
  ELSE
    NEW.author_id := OLD.author_id; NEW.created_at := OLD.created_at;
    IF coalesce(current_setting('tnb.resign', true),'') <> 'on' THEN NEW.author_name := OLD.author_name; END IF;
    IF TG_TABLE_NAME = 'community_comments' THEN
      NEW := jsonb_populate_record(NEW, jsonb_build_object('post_id', to_jsonb(OLD)->>'post_id'));
    ELSIF (to_jsonb(NEW)->>'status') IS DISTINCT FROM (to_jsonb(OLD)->>'status') THEN
      IF NOT (public.has_role(auth.uid(), 'admin') OR (public.has_role(auth.uid(),'moderator') AND OLD.author_id<>auth.uid())) THEN
        NEW := jsonb_populate_record(NEW, jsonb_build_object('status', to_jsonb(OLD)->>'status'));
      END IF;
    END IF;
    IF NEW.body IS DISTINCT FROM OLD.body THEN NEW.updated_at := now(); ELSE NEW.updated_at := OLD.updated_at; END IF;
  END IF;
  RETURN NEW;
END $function$
;
CREATE OR REPLACE FUNCTION public.community_feed(_sort text, _only_mine boolean, _offset integer, _limit integer)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id and not c.moderated and not tnb_social.blocked(auth.uid(),c.author_id)) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
  )
  SELECT b.id, CASE WHEN auth.uid() IS NULL THEN NULL ELSE b.author_id END, b.author_name, b.body, b.status, b.visibility, b.sector,
    b.created_at, b.updated_at, b.cc, b.rc, b.me
  FROM base b
  ORDER BY
    CASE WHEN _sort = 'active' THEN b.cc + b.rc END DESC NULLS LAST,
    CASE WHEN _sort = 'oldest' THEN b.created_at END ASC,
    b.created_at DESC, b.id
  OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50)
$function$
;
CREATE OR REPLACE FUNCTION public.community_feed_filtered(_sort text, _only_mine boolean, _offset integer, _limit integer, _sector text, _author text)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id and not c.moderated and not tnb_social.blocked(auth.uid(),c.author_id)) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
      AND (_sector IS NULL OR p.sector = _sector)
      AND (case when _author='::followed' then exists(select from tnb_social.links l where l.owner=auth.uid() and l.peer=p.author_id and not l.blocked) else _author IS NULL OR p.author_name = _author end)
  )
  SELECT b.id, CASE WHEN auth.uid() IS NULL THEN NULL ELSE b.author_id END, b.author_name, b.body, b.status, b.visibility, b.sector,
    b.created_at, b.updated_at, b.cc, b.rc, b.me
  FROM base b
  ORDER BY
    CASE WHEN _sort = 'active' THEN b.cc + b.rc END DESC NULLS LAST,
    CASE WHEN _sort = 'oldest' THEN b.created_at END ASC,
    b.created_at DESC, b.id
  OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50)
$function$
;
CREATE OR REPLACE FUNCTION public.community_post_stats(_post uuid)
 RETURNS TABLE(comments bigint, reactions bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id and not c.moderated), (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id)
  FROM community_posts p WHERE p.id = _post AND p.status = 'published' AND p.visibility = 'public'
$function$
;
CREATE OR REPLACE FUNCTION public.community_mail_target(recipient uuid, comment_ref uuid)
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select p.id from public.community_comments c join public.community_posts p on p.id=c.post_id
 join public.community_preferences pref on pref.user_id=recipient and pref.email
 where not c.moderated and not tnb_social.blocked(recipient,c.author_id) and not tnb_social.blocked(recipient,p.author_id) and c.id=comment_ref and p.status='published' and c.author_id<>recipient and
 (p.author_id=recipient or exists(select from public.community_comments original where original.id=c.reply_to and original.author_id=recipient)
 or exists(select from public.community_marks m where m.user_id=recipient and m.kind='watch' and m.post_id=p.id))
$function$
;
create function public.social_moderate(op text,args jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); target_id uuid:=(args->>'id')::uuid; kind_key text:=args->>'kind'; admin boolean:=public.has_role(auth.uid(),'admin'); off_n int:=least(100000,greatest(0,(args->>'offset')::int)); 
begin
 if u is null then raise exception 'login'; end if;
 if op='report' then
 if not exists(select from public.community_comments c join public.community_posts p on p.id=c.post_id where c.id=target_id and not c.moderated and p.status='published' and c.author_id<>u and not tnb_social.blocked(u,c.author_id) and not tnb_social.blocked(u,p.author_id)) then raise exception 'unavailable'; end if;
 insert into tnb_social.flags(comment_id,reporter,reason) values(target_id,u,btrim(args->>'reason')) on conflict do nothing;
 return '{}'::jsonb;
 end if;
 if not (admin or public.has_role(u,'moderator')) then raise exception 'forbidden'; end if;
 if op='dashboard' then
 return jsonb_build_object('posts',(select count(*) from public.community_posts where created_at>now()-interval '30 days'),
 'comments',(select count(*) from public.community_comments where created_at>now()-interval '30 days'),
 'reactions',(select count(*) from public.community_reactions where created_at>now()-interval '30 days'),
 'items',coalesce((select jsonb_agg(x) from (
 select * from (
 select 'comment' as kind,c.id,c.body,c.moderated hidden, f.reason,f.id as flag,coalesce(f.created_at,c.updated_at) stamp from public.community_comments c left join tnb_social.flags f on f.comment_id=c.id and not f.resolved where f.id is not null or c.moderated
 union all select 'post',p.id,p.body,p.status='hidden',r.reason,r.id,coalesce(r.created_at,p.updated_at) from public.community_posts p left join public.community_reports r on r.post_id=p.id and r.status='open' where r.id is not null or p.status='hidden'
 ) entries order by (flag is not null) desc,stamp desc,id,flag limit 20 offset off_n) x),'[]'),
 'history',coalesce((select jsonb_agg(x) from (select d.at,d.kind,d.decision,d.target,public.tnb_display_name(d.actor) as actor from tnb_social.decisions d order by d.at desc limit 25) x),'[]'));
 elsif op in ('hide','restore') then
 if kind_key='post' then update public.community_posts set status=case when op='hide' then 'hidden' else 'published' end where id=target_id and (admin or author_id<>u) and (status='hidden')=(op='restore');
 elsif kind_key='comment' then update public.community_comments set moderated=(op='hide') where id=target_id and (admin or author_id<>u) and moderated=(op='restore');
 else raise exception 'unknown'; end if;
 if not found then raise exception 'stale'; end if;
 elsif op='resolve' then
 if kind_key='post' then update public.community_reports set status='resolved' where id=target_id and status='open';
 elsif kind_key='comment' then update tnb_social.flags set resolved=true where id=target_id and not resolved;
 else raise exception 'unknown'; end if;
 if not found then raise exception 'stale'; end if;
 insert into tnb_social.decisions(actor,kind,target,decision) values(u,kind_key,target_id,op);
 else raise exception 'unknown'; end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.social_moderate(text,jsonb) from public,anon;
grant execute on function public.social_moderate(text,jsonb) to authenticated;
create or replace function tnb_social.reply_allowed(target uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.community_comments where id=target and not moderated and not tnb_social.blocked(auth.uid(),author_id))
$$;

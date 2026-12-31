-- Migracja: weryfikacja dwuskładnikowa użytkownika (e-mail / TOTP) i treści prawne
-- Tabele prywatne, RPC service_role, brak RLS dla klienta

-- ============================================================================
-- 1. Tabela ustawień 2FA użytkownika
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_2fa_settings (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  method text NOT NULL DEFAULT 'none' CHECK (method IN ('none','email','totp')),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  verified_email text,
  responsibility_acknowledged_at timestamptz,
  responsibility_notice_version text,
  updated_at timestamptz NOT NULL DEFAULT now(),

  -- email wymaga verified_email; none/totp nie może go mieć
  CHECK ((method = 'email') = (verified_email IS NOT NULL)),
  -- potwierdzenie odpowiedzialności tylko przy method='none'
  CHECK (
    (method = 'none' AND responsibility_acknowledged_at IS NOT NULL)
    OR (method <> 'none' AND responsibility_acknowledged_at IS NULL)
  )
);

ALTER TABLE public.user_2fa_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_2fa_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_2fa_settings TO service_role;

-- ============================================================================
-- 2. Tabela wyzwań 2FA (kody e-mail)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_2fa_challenges (
  session_id uuid NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('login','enroll')),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL DEFAULT gen_random_uuid(),
  settings_revision uuid NOT NULL,
  recipient text NOT NULL,
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),

  PRIMARY KEY (session_id, purpose)
);

ALTER TABLE public.user_2fa_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_2fa_challenges FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_2fa_challenges TO service_role;

CREATE INDEX IF NOT EXISTS idx_user_2fa_challenges_user ON public.user_2fa_challenges(user_id);
CREATE INDEX IF NOT EXISTS idx_user_2fa_challenges_expires ON public.user_2fa_challenges(expires_at);

-- ============================================================================
-- 3. Tabela potwierdzeń e-mail sesji (login 2FA)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_2fa_email_confirmations (
  session_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  settings_revision uuid NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_2fa_email_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_2fa_email_confirmations FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_2fa_email_confirmations TO service_role;

-- ============================================================================
-- 3b. Rejestr wydań kodów 2FA (do rate limitingu, niezależny od wyzwań)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.user_2fa_issue_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('login','enroll')),
  session_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_2fa_issue_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_2fa_issue_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.user_2fa_issue_log TO service_role;

CREATE INDEX IF NOT EXISTS idx_user_2fa_issue_log_user_time ON public.user_2fa_issue_log(user_id, created_at);

-- ============================================================================
-- 3c. Funkcja sprawdzająca gotowość sesji 2FA (defense-in-depth dla RLS)
-- ============================================================================
-- Zwraca true, gdy użytkownik nie ma ustawień 2FA (brak wiersza = none),
-- lub gdy jego sesja jest gotowa według zapisanej metody.
-- Funkcja jest SECURITY DEFINER, aby mogła odczytać tabele 2FA mimo RLS.
CREATE OR REPLACE FUNCTION public.tnb_2fa_session_ready()
RETURNS boolean
LANGUAGE sql SECURITY DEFINER STABLE
SET search_path = public
AS $$
  WITH s AS (
    SELECT method, revision FROM public.user_2fa_settings WHERE user_id = auth.uid()
  )
  SELECT
    NOT EXISTS (SELECT 1 FROM s)
    OR EXISTS (
      SELECT 1 FROM s
      WHERE method = 'none'
         OR (method = 'totp' AND (auth.jwt() ->> 'aal') = 'aal2')
         OR EXISTS (
           SELECT 1 FROM public.user_2fa_email_confirmations c
           WHERE c.session_id = COALESCE((auth.jwt() ->> 'session_id')::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
             AND c.user_id = auth.uid()
             AND c.settings_revision = s.revision
         )
    );
$$;

REVOKE EXECUTE ON FUNCTION public.tnb_2fa_session_ready() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_2fa_session_ready() TO service_role, authenticated;

-- ============================================================================
-- 3d. Wzmocnienie polityk i funkcji tożsamości kontrolą gotowości sesji 2FA
-- ============================================================================
DROP POLICY IF EXISTS "Own identity readable" ON public.user_identities;
CREATE POLICY "Own identity readable" ON public.user_identities FOR SELECT TO authenticated
  USING (public.tnb_2fa_session_ready() AND (user_id = auth.uid() OR (public.has_role(auth.uid(), 'admin') AND public.admin_mfa_state() IN ('off', 'verified'))));

CREATE OR REPLACE FUNCTION public.ensure_my_identity() RETURNS TABLE(tnb_id text, display_mode text, display_name text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.tnb_2fa_session_ready() THEN RAISE EXCEPTION 'session_not_ready'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_identities WHERE user_id = auth.uid()) THEN
    SELECT raw_user_meta_data INTO m FROM auth.users WHERE id = auth.uid();
    INSERT INTO user_identities (user_id, tnb_id, display_mode) VALUES (auth.uid(), tnb_new_id(),
      CASE WHEN NULLIF(btrim(coalesce(m->>'nick','')),'') IS NULL AND NULLIF(btrim(concat_ws(' ', m->>'first_name', m->>'last_name')),'') IS NOT NULL THEN 'full_name' ELSE 'nick' END)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN QUERY SELECT i.tnb_id, i.display_mode, tnb_display_name(auth.uid()) FROM user_identities i WHERE i.user_id = auth.uid();
END $$;

CREATE OR REPLACE FUNCTION public.set_my_display_mode(_mode text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT public.tnb_2fa_session_ready() THEN RAISE EXCEPTION 'session_not_ready'; END IF;
  IF _mode NOT IN ('nick','full_name') THEN RAISE EXCEPTION 'invalid_mode'; END IF;
  PERFORM ensure_my_identity();
  UPDATE user_identities SET display_mode = _mode WHERE user_id = auth.uid();
  n := tnb_display_name(auth.uid());
  IF n IS NULL THEN RAISE EXCEPTION 'display_name_missing' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('tnb.resign', 'on', true);
  UPDATE community_posts SET author_name = n WHERE author_id = auth.uid() AND author_name IS DISTINCT FROM n;
  UPDATE community_comments SET author_name = n WHERE author_id = auth.uid() AND author_name IS DISTINCT FROM n;
  PERFORM set_config('tnb.resign', 'off', true);
  RETURN n;
END $$;

-- RESTRICTIVE polityki na community_posts: odczyt publicznych postów bez 2FA,
-- posty społecznościowe (visibility='community') i wszystkie zapisy wymagają gotowości sesji
DROP POLICY IF EXISTS "Require ready session for posts" ON public.community_posts;
CREATE POLICY "Require ready session for posts select" ON public.community_posts
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING ((status = 'published' AND visibility = 'public') OR public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for posts insert" ON public.community_posts
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for posts update" ON public.community_posts
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.tnb_2fa_session_ready())
  WITH CHECK (public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for posts delete" ON public.community_posts
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.tnb_2fa_session_ready());

-- RESTRICTIVE polityki na community_comments: odczyt komentarzy tylko publicznych postów bez 2FA,
-- zapis i usuwanie wymagają gotowości sesji
DROP POLICY IF EXISTS "Require ready session for comments" ON public.community_comments;
CREATE POLICY "Require ready session for comments select" ON public.community_comments
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = post_id AND p.status = 'published' AND p.visibility = 'public') OR public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for comments insert" ON public.community_comments
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for comments update" ON public.community_comments
  AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (public.tnb_2fa_session_ready())
  WITH CHECK (public.tnb_2fa_session_ready());
CREATE POLICY "Require ready session for comments delete" ON public.community_comments
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.tnb_2fa_session_ready());

-- RESTRICTIVE polityki na community_reactions: odczyt i zapis reakcji wymagają gotowości sesji 2FA
DROP POLICY IF EXISTS "Require ready session for reactions select" ON public.community_reactions;
CREATE POLICY "Require ready session for reactions select" ON public.community_reactions
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (public.tnb_2fa_session_ready());
DROP POLICY IF EXISTS "Require ready session for reactions insert" ON public.community_reactions;
CREATE POLICY "Require ready session for reactions insert" ON public.community_reactions
  AS RESTRICTIVE FOR INSERT TO authenticated
  WITH CHECK (public.tnb_2fa_session_ready());
DROP POLICY IF EXISTS "Require ready session for reactions delete" ON public.community_reactions;
CREATE POLICY "Require ready session for reactions delete" ON public.community_reactions
  AS RESTRICTIVE FOR DELETE TO authenticated
  USING (public.tnb_2fa_session_ready());

-- Wzmocnienie polityki site_pages: administrator wymaga gotowości sesji 2FA
DROP POLICY IF EXISTS "Admins manage pages" ON public.site_pages;
CREATE POLICY "Admins manage pages" ON public.site_pages FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin') AND public.tnb_2fa_session_ready())
  WITH CHECK (public.has_role(auth.uid(), 'admin') AND public.tnb_2fa_session_ready());

-- community_feed i community_feed_filtered: sesja bez gotowości 2FA widzi tylko posty publiczne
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
      CASE WHEN public.tnb_2fa_session_ready() THEN EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) ELSE false END AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL OR NOT public.tnb_2fa_session_ready() THEN p.status = 'published' AND p.visibility = 'public'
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
$function$;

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
      CASE WHEN public.tnb_2fa_session_ready() THEN EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) ELSE false END AS me
    FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND CASE
      WHEN auth.uid() IS NULL OR NOT public.tnb_2fa_session_ready() THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
      AND (_sector IS NULL OR p.sector = _sector)
      AND (case when _author='::followed' then public.tnb_2fa_session_ready() and exists(select from tnb_social.links l where l.owner=auth.uid() and l.peer=p.author_id and not l.blocked) else _author IS NULL OR p.author_name = _author end)
  )
  SELECT b.id, CASE WHEN auth.uid() IS NULL THEN NULL ELSE b.author_id END, b.author_name, b.body, b.status, b.visibility, b.sector,
    b.created_at, b.updated_at, b.cc, b.rc, b.me
  FROM base b
  ORDER BY
    CASE WHEN _sort = 'active' THEN b.cc + b.rc END DESC NULLS LAST,
    CASE WHEN _sort = 'oldest' THEN b.created_at END ASC,
    b.created_at DESC, b.id
  OFFSET greatest(_offset, 0) LIMIT least(greatest(_limit, 1), 50)
$function$;

-- community_search: sesja bez gotowości 2FA znajduje tylko posty publiczne
CREATE OR REPLACE FUNCTION public.community_search(_q text)
 RETURNS TABLE(kind text, id uuid, label text, snippet text, sector text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH q AS (SELECT '%' || replace(replace(replace(left(btrim(_q), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pat),
  vis AS (
    SELECT p.* FROM community_posts p
    WHERE not tnb_social.blocked(auth.uid(),p.author_id) AND p.status = 'published' AND ((auth.uid() IS NOT NULL AND public.tnb_2fa_session_ready()) OR p.visibility = 'public')
  )
  (SELECT 'post', v.id, v.author_name, left(v.body, 160), v.sector FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.body ILIKE q.pat ORDER BY v.created_at DESC LIMIT 8)
  UNION ALL
  (SELECT 'user', NULL::uuid, v.author_name, count(*)::text, NULL FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.author_name ILIKE q.pat GROUP BY v.author_name ORDER BY count(*) DESC LIMIT 5)
$function$;

-- community_poll_result: sesja bez gotowości 2FA widzi wyniki tylko postów publicznych,
-- pole mine (głos użytkownika) jest ukryte bez gotowości sesji
CREATE OR REPLACE FUNCTION public.community_poll_result(target uuid)
 RETURNS TABLE(question text, yes_count bigint, no_count bigint, mine boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select p.poll_question,count(*) filter(where v.answer),count(*) filter(where not v.answer),
 CASE WHEN public.tnb_2fa_session_ready() THEN bool_or(v.answer) filter(where v.user_id=auth.uid()) ELSE NULL END
 from public.community_posts p left join public.community_votes v on v.post_id=p.id
 where not tnb_social.blocked(auth.uid(),p.author_id) and auth.uid() is not null
 and (public.tnb_2fa_session_ready() or p.visibility = 'public')
 and p.id=target and p.status='published' and p.poll_question is not null group by p.id
$function$;

-- social_profile: wszystkie operacje wymagają gotowości sesji 2FA
CREATE OR REPLACE FUNCTION public.social_profile(op text, args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v uuid:=(args->>'peer')::uuid; g text:=args->>'group'; result jsonb;
begin
 if u is null then raise exception 'login'; end if;
 if not public.tnb_2fa_session_ready() then raise exception 'session_not_ready'; end if;
 if op='save' then
 insert into tnb_social.profiles(uid,bio,listed) values(u,btrim(args->>'bio'),(args->>'listed')::boolean)
 on conflict(uid) do update set bio=excluded.bio,listed=excluded.listed;
 if not (args->>'listed')::boolean then delete from tnb_social.links where peer=u and not blocked; end if;
 elsif op='group' then
 if g is null or g not in ('ogolne','ojcostwo','malzenstwo','mundur','meskie_rozmowy','rozwoj','sport_zdrowie','wiara') then raise exception 'bad group'; end if;
 insert into tnb_social.profiles(uid,bio,listed) values(u,'',false) on conflict do nothing;
 update tnb_social.profiles set groups=case when (args->>'on')::boolean then array_append(array_remove(groups,g),g) else array_remove(groups,g) end where uid=u;
 elsif op in ('block','follow','remove') then
 if v is null or v=u then raise exception 'bad user'; end if;
 perform pg_advisory_xact_lock(hashtextextended(least(u,v)::text||greatest(u,v)::text,0));
 if op='remove' then delete from tnb_social.links where owner=u and peer=v;
 else
 if op='follow' and (tnb_social.blocked(u,v) or not exists(select from tnb_social.profiles where uid=v and listed for share)) then raise exception 'private'; end if;
 if op='block' then delete from tnb_social.links where owner=v and peer=u and not blocked; end if;
 insert into tnb_social.links values(u,v,op='block') on conflict(owner,peer) do update set blocked=excluded.blocked;
 end if;
 elsif op='person' then
 select jsonb_build_object('bio',bio,'following',exists(select from tnb_social.links where owner=u and peer=v and not blocked)) into result from tnb_social.profiles where uid=v and listed and not tnb_social.blocked(u,v);
 return coalesce(result,'{}'::jsonb);
 elsif op='mine' then
 return jsonb_build_object('profile',(select jsonb_build_object('bio',bio,'listed',listed,'groups',groups) from tnb_social.profiles where uid=u),
 'links',coalesce((select jsonb_agg(jsonb_build_object('peer',peer,'blocked',blocked,'name',case when blocked then null else public.tnb_display_name(peer) end)) from tnb_social.links where owner=u),'[]'),
 'staff',public.has_role(u,'admin') or public.has_role(u,'moderator'));
 else raise exception 'bad action'; end if;
 return '{}'::jsonb;
end $$;
REVOKE EXECUTE ON FUNCTION public.social_profile(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.social_profile(text,jsonb) TO authenticated;

-- social_moderate: SECURITY DEFINER — wszystkie operacje moderacyjne i zgłoszenia wymagają gotowości sesji 2FA
CREATE OR REPLACE FUNCTION public.social_moderate(op text,args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); target_id uuid:=(args->>'id')::uuid; kind_key text:=args->>'kind'; admin boolean:=public.has_role(auth.uid(),'admin'); off_n int:=least(100000,greatest(0,(args->>'offset')::int));
begin
 if u is null then raise exception 'login'; end if;
 if not public.tnb_2fa_session_ready() then raise exception 'session_not_ready'; end if;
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
REVOKE EXECUTE ON FUNCTION public.social_moderate(text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.social_moderate(text,jsonb) TO authenticated;

-- ============================================================================
-- 4. Funkcje RPC (service_role only)
-- ============================================================================

-- Stan 2FA użytkownika dla danej sesji
CREATE OR REPLACE FUNCTION public.tnb_2fa_state(
  _user_id uuid,
  _session_id uuid,
  _aal text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_method text := 'none';
  v_revision uuid;
  v_resp_ack timestamptz;
  v_notice_version text;
  v_email_confirmed boolean := false;
  v_state text;
BEGIN
  SELECT method, revision, responsibility_acknowledged_at, responsibility_notice_version
    INTO v_method, v_revision, v_resp_ack, v_notice_version
    FROM public.user_2fa_settings WHERE user_id = _user_id;

  IF v_method IS NULL THEN
    v_method := 'none';
    v_state := 'ready';
  ELSIF v_method = 'totp' THEN
    v_state := CASE WHEN _aal = 'aal2' THEN 'ready' ELSE 'totp_required' END;
  ELSIF v_method = 'email' THEN
    SELECT EXISTS(
      SELECT 1 FROM public.user_2fa_email_confirmations
      WHERE session_id = _session_id AND user_id = _user_id
        AND settings_revision = v_revision
    ) INTO v_email_confirmed;
    v_state := CASE WHEN v_email_confirmed THEN 'ready' ELSE 'email_required' END;
  ELSE
    v_state := 'ready';
  END IF;

  RETURN jsonb_build_object(
    'method', v_method,
    'state', v_state,
    'responsibility_acknowledged_at', v_resp_ack,
    'responsibility_notice_version', v_notice_version
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tnb_2fa_state(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_2fa_state(uuid, uuid, text) TO service_role;

-- Wydanie kodu 2FA e-mail
CREATE OR REPLACE FUNCTION public.tnb_2fa_issue(
  _user_id uuid,
  _session_id uuid,
  _aal text DEFAULT NULL,
  _purpose text DEFAULT 'login',
  _code_hash text DEFAULT NULL,
  _recipient text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings record;
  v_state text;
  v_recent_count integer;
  v_hour_count integer;
  v_auth_email text;
  v_new_challenge_id uuid := gen_random_uuid();
BEGIN
  SELECT * INTO v_settings FROM public.user_2fa_settings WHERE user_id = _user_id;
  IF NOT FOUND THEN
    v_settings.method := 'none'; v_settings.revision := NULL;
  END IF;

  -- Stan gotowości sesji
  SELECT state INTO v_state FROM jsonb_to_record(
    public.tnb_2fa_state(_user_id, _session_id, _aal)
  ) AS t(state text);

  -- Uprorządkuj wygasłe wyzwania i stary rejestr wydań
  DELETE FROM public.user_2fa_challenges WHERE expires_at <= now() AND consumed_at IS NULL;
  DELETE FROM public.user_2fa_issue_log WHERE created_at < now() - interval '1 hour';

  -- Rate limiting: 1 kod/min, 5/godz (wszystkie sesje) — z trwałego rejestru wydań
  SELECT count(*) INTO v_recent_count
    FROM public.user_2fa_issue_log
    WHERE user_id = _user_id AND created_at > now() - interval '1 minute';
  IF v_recent_count >= 1 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited', 'retry_after', 60);
  END IF;

  SELECT count(*) INTO v_hour_count
    FROM public.user_2fa_issue_log
    WHERE user_id = _user_id AND created_at > now() - interval '1 hour';
  IF v_hour_count >= 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'rate_limited_hourly', 'retry_after', 3600);
  END IF;

  IF _purpose = 'login' THEN
    -- login tylko gdy email_required; adresuje na verified_email
    IF v_settings.method <> 'email' OR v_state <> 'email_required' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'not_applicable');
    END IF;
    IF _recipient IS NULL OR _recipient <> v_settings.verified_email THEN
      RETURN jsonb_build_object('ok', false, 'error', 'recipient_mismatch');
    END IF;
  ELSIF _purpose = 'enroll' THEN
    -- enroll w sesji ready LUB email_required (odzyskiwanie po zmianie adresu auth)
    IF v_state NOT IN ('ready', 'email_required') THEN
      RETURN jsonb_build_object('ok', false, 'error', 'session_not_ready');
    END IF;
    SELECT email INTO v_auth_email FROM auth.users WHERE id = _user_id;
    IF v_auth_email IS NULL OR _recipient IS NULL OR _recipient <> v_auth_email THEN
      RETURN jsonb_build_object('ok', false, 'error', 'recipient_mismatch');
    END IF;
    -- Jeśli metoda to już email i adres się nie zmienił, enroll nie ma sensu
    IF v_settings.method = 'email' AND v_settings.verified_email = v_auth_email THEN
      RETURN jsonb_build_object('ok', false, 'error', 'already_enrolled');
    END IF;
  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_purpose');
  END IF;

  -- Zastąp poprzednie wyzwanie dla tej sesji/celu (upsert)
  INSERT INTO public.user_2fa_challenges (session_id, purpose, user_id, challenge_id, settings_revision, recipient, code_hash, expires_at)
  VALUES (_session_id, _purpose, _user_id, v_new_challenge_id, COALESCE(v_settings.revision, gen_random_uuid()), _recipient, _code_hash, now() + interval '10 minutes')
  ON CONFLICT (session_id, purpose) DO UPDATE
    SET challenge_id = v_new_challenge_id,
        settings_revision = EXCLUDED.settings_revision,
        recipient = EXCLUDED.recipient,
        code_hash = EXCLUDED.code_hash,
        expires_at = EXCLUDED.expires_at,
        attempts = 0,
        consumed_at = NULL,
        created_at = now();

  -- Zapisz wydanie w trwałym rejestrze (rate limiting niezależny od wygaśnięcia wyzwań)
  INSERT INTO public.user_2fa_issue_log (user_id, purpose, session_id)
  VALUES (_user_id, _purpose, _session_id);

  RETURN jsonb_build_object('ok', true, 'challenge_id', v_new_challenge_id);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tnb_2fa_issue(uuid, uuid, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_2fa_issue(uuid, uuid, text, text, text, text) TO service_role;

-- Weryfikacja kodu 2FA e-mail
CREATE OR REPLACE FUNCTION public.tnb_2fa_verify(
  _user_id uuid,
  _session_id uuid,
  _aal text DEFAULT NULL,
  _purpose text DEFAULT 'login',
  _challenge_id uuid DEFAULT NULL,
  _code_hash text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_challenge record;
  v_settings record;
  v_state text;
BEGIN
  SELECT * INTO v_settings FROM public.user_2fa_settings WHERE user_id = _user_id;
  IF NOT FOUND THEN
    v_settings.method := 'none'; v_settings.revision := NULL;
  END IF;

  SELECT state INTO v_state FROM jsonb_to_record(
    public.tnb_2fa_state(_user_id, _session_id, _aal)
  ) AS t(state text);

  -- Zablokuj wiersz wyzwania
  -- Uprorządkuj wygasłe wyzwania przed odczytem
  DELETE FROM public.user_2fa_challenges WHERE expires_at <= now() AND consumed_at IS NULL;

  SELECT * INTO v_challenge
    FROM public.user_2fa_challenges
    WHERE session_id = _session_id AND purpose = _purpose AND user_id = _user_id
      AND challenge_id = _challenge_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'no_challenge');
  END IF;

  -- Dla enroll: odrzuć nieaktualne wyzwanie, którego rewizja nie zgadza się z bieżącymi ustawieniami
  IF _purpose = 'enroll' AND v_settings.revision IS NOT NULL AND v_challenge.settings_revision <> v_settings.revision THEN
    RETURN jsonb_build_object('ok', false, 'error', 'stale_challenge');
  END IF;

  -- Sprawdź warunki
  IF v_challenge.consumed_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'already_used');
  END IF;
  IF v_challenge.expires_at <= now() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'expired');
  END IF;
  IF v_challenge.attempts >= 3 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'blocked');
  END IF;

  -- Sprawdź hash kodu
  IF v_challenge.code_hash <> _code_hash THEN
    -- Błędny kod: zapisz próbę
    UPDATE public.user_2fa_challenges
      SET attempts = attempts + 1
      WHERE session_id = _session_id AND purpose = _purpose AND challenge_id = _challenge_id;
    RETURN jsonb_build_object('ok', false, 'error', 'wrong_code', 'attempts_remaining', 3 - (v_challenge.attempts + 1));
  END IF;

  -- Kod poprawny: zużyj i usuń hash
  UPDATE public.user_2fa_challenges
    SET consumed_at = now(), code_hash = ''
    WHERE session_id = _session_id AND purpose = _purpose AND challenge_id = _challenge_id;

  IF _purpose = 'login' THEN
    -- Zapisz potwierdzenie sesji
    INSERT INTO public.user_2fa_email_confirmations (session_id, user_id, settings_revision)
    VALUES (_session_id, _user_id, v_challenge.settings_revision)
    ON CONFLICT (session_id) DO UPDATE
      SET settings_revision = EXCLUDED.settings_revision, confirmed_at = now();
  ELSIF _purpose = 'enroll' THEN
    -- Aktywuj metodę email z nową rewizją
    INSERT INTO public.user_2fa_settings (user_id, method, revision, verified_email, responsibility_acknowledged_at, responsibility_notice_version)
    VALUES (_user_id, 'email', gen_random_uuid(), v_challenge.recipient, NULL, NULL)
    ON CONFLICT (user_id) DO UPDATE
      SET method = 'email',
          verified_email = EXCLUDED.verified_email,
          revision = gen_random_uuid(),
          responsibility_acknowledged_at = NULL,
          responsibility_notice_version = NULL,
          updated_at = now();

    -- Potwierdź bieżącą sesję dla nowej rewizji
    INSERT INTO public.user_2fa_email_confirmations (session_id, user_id, settings_revision)
    SELECT _session_id, _user_id, revision FROM public.user_2fa_settings WHERE user_id = _user_id
    ON CONFLICT (session_id) DO UPDATE
      SET settings_revision = EXCLUDED.settings_revision, confirmed_at = now();
  END IF;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tnb_2fa_verify(uuid, uuid, text, text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_2fa_verify(uuid, uuid, text, text, uuid, text) TO service_role;

-- Zmiana metody 2FA
CREATE OR REPLACE FUNCTION public.tnb_2fa_set_method(
  _user_id uuid,
  _session_id uuid,
  _aal text DEFAULT NULL,
  _method text DEFAULT 'none',
  _notice_version text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings record;
  v_state text;
  v_auth_email text;
BEGIN
  SELECT * INTO v_settings FROM public.user_2fa_settings WHERE user_id = _user_id;
  IF NOT FOUND THEN
    v_settings.method := 'none'; v_settings.revision := NULL;
  END IF;

  SELECT state INTO v_state FROM jsonb_to_record(
    public.tnb_2fa_state(_user_id, _session_id, _aal)
  ) AS t(state text);

  -- Wymagaj sesji ready według dotychczasowej metody
  IF v_state <> 'ready' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'session_not_ready');
  END IF;

  IF _method = 'totp' THEN
    -- Wymagaj AAL2 i zweryfikowanego czynnika TOTP (sprawdza edge)
    IF _aal <> 'aal2' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'totp_aal2_required');
    END IF;
    INSERT INTO public.user_2fa_settings (user_id, method, revision, verified_email, responsibility_acknowledged_at, responsibility_notice_version)
    VALUES (_user_id, 'totp', gen_random_uuid(), NULL, NULL, NULL)
    ON CONFLICT (user_id) DO UPDATE
      SET method = 'totp',
          verified_email = NULL,
          revision = gen_random_uuid(),
          responsibility_acknowledged_at = NULL,
          responsibility_notice_version = NULL,
          updated_at = now();
    RETURN jsonb_build_object('ok', true, 'method', 'totp');

  ELSIF _method = 'none' THEN
    -- Wymagaj jawnego potwierdzenia wersji ostrzeżenia
    IF _notice_version IS NULL OR _notice_version = '' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'notice_version_required');
    END IF;
    -- Zmiana metody na none: zawsze nowa rewizja (zmiana metody = zmiana rewizji)
    INSERT INTO public.user_2fa_settings (user_id, method, revision, verified_email, responsibility_acknowledged_at, responsibility_notice_version)
    VALUES (_user_id, 'none', gen_random_uuid(), NULL, now(), _notice_version)
    ON CONFLICT (user_id) DO UPDATE
      SET method = 'none',
          verified_email = NULL,
          revision = gen_random_uuid(),
          responsibility_acknowledged_at = now(),
          responsibility_notice_version = EXCLUDED.responsibility_notice_version,
          updated_at = now();
    RETURN jsonb_build_object('ok', true, 'method', 'none');

  ELSIF _method = 'email' THEN
    -- email wymaga weryfikacji kodem przez enroll; tu tylko zwracamy błąd
    RETURN jsonb_build_object('ok', false, 'error', 'email_requires_enrollment');

  ELSE
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_method');
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.tnb_2fa_set_method(uuid, uuid, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.tnb_2fa_set_method(uuid, uuid, text, text, text) TO service_role;

-- ============================================================================
-- 5. Kolumna legal_approved w site_pages
-- ============================================================================
ALTER TABLE public.site_pages ADD COLUMN IF NOT EXISTS legal_approved boolean NOT NULL DEFAULT false;

-- ============================================================================
-- 6. Wersje robocze treści prawnych (draft, legal_approved=false)
-- ============================================================================
-- Regulamin — sekcja o bezpieczeństwie konta
-- Nowa strona: INSERT z treścią w kolumnach głównych, status='draft'.
-- Istniejąca opublikowana strona: treść trafia do kolumny draft, opublikowana pozostaje bez zmian.
-- Istniejąca wersja robocza: aktualizacja kolumn głównych.
DO $$
DECLARE
  v_existing record;
  v_draft jsonb;
  v_2fa_section jsonb;
BEGIN
  SELECT * INTO v_existing FROM public.site_pages WHERE system_key = 'regulamin';

  v_draft := jsonb_build_object(
    'slug', 'regulamin',
    'title', 'Regulamin serwisu Tata Na Baczności',
    'intro', 'Regulamin określa zasady korzystania z serwisu tatanabacznosci.pl, w tym zasady bezpieczeństwa konta użytkownika.',
    'sections', '[
    {
      "id": "sec01",
      "kind": "text",
      "eyebrow": "§ 1",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Postanowienia ogólne",
      "body": "Niniejszy regulamin określa zasady świadczenia usług przez serwis tatanabacznosci.pl (dalej: TNB lub serwis), w tym zasady zakładania i prowadzenia konta użytkownika, korzystania z treści oraz bezpieczeństwa danych użytkownika. Korzystając z serwisu, użytkownik akceptuje postanowienia niniejszego regulaminu.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "sec02",
      "kind": "text",
      "eyebrow": "§ 2",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Konto użytkownika i jego bezpieczeństwo",
      "body": "Użytkownik jest zobowiązany do zachowania w poufności danych logowania (adres e-mail i hasło) oraz do nieudostępniania ich osobom trzecim. Użytkownik ponosi odpowiedzialność za wszelkie działania podjęte z użyciem jego konta, chyba że udowodni, że dostęp do konta został uzyskany przez osobę nieuprawnioną bez jego winy. Użytkownik zobowiązany jest do niezwłocznego zgłoszenia administratorowi serwisu każdego podejrzenia nieuprawnionego dostępu do konta lub naruszenia bezpieczeństwa danych logowania.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "sec03",
      "kind": "text",
      "eyebrow": "§ 3",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Weryfikacja dwuskładnikowa (2FA)",
      "body": "Serwis udostępnia użytkownikowi dobrowolną możliwość włączenia weryfikacji dwuskładnikowej (2FA) w jednej z dwóch form: kodu jednorazowego wysyłanego na adres e-mail konta albo kodu jednorazowego generowanego przez aplikację autoryzującą (np. Google Authenticator, Authy). Użytkownik samodzielnie wybiera metodę 2FA w panelu Moje TNB → Ustawienia konta. Włączenie 2FA zwiększa bezpieczeństwo konta i utrudnia nieuprawniony dostęp w przypadku przejęcia danych logowania. Jeżeli użytkownik nie wybierze żadnej metody 2FA, serwis wyświetla mu czytelną informację o zwiększonym ryzyku nieuprawnionego dostępu do konta. W takim przypadku użytkownik przejmuje odpowiedzialność za ewentualne włamanie na jego konto i dostęp nieuprawnionej osoby, z zastrzeżeniem przysługujących mu praw konsumenckich oraz przepisów obowiązującego prawa. Rezygnacja z 2FA nie ogranicza ustawowych praw użytkownika ani obowiązków serwisu TNB w zakresie ochrony danych osobowych.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "sec04",
      "kind": "text",
      "eyebrow": "§ 4",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Obowiązki użytkownika w zakresie bezpieczeństwa",
      "body": "Użytkownik zobowiązany jest do: (1) stosowania hasła o odpowiedniej sile, niewielokrotnie używanego w innych serwisach; (2) niezwłocznego powiadomienia serwisu o każdym podejrzeniu naruszenia bezpieczeństwa konta lub danych osobowych; (3) korzystania z konta wyłącznie w sposób zgodny z prawem i niniejszym regulaminem; (4) zachowania ostrożności przy korzystaniu z urządzeń współdzielonych. Serwis stosuje techniczne i organizacyjne środki bezpieczeństwa w celu ochrony danych użytkowników, w tym szyfrowanie transmisji, kontrolę uprawnień, monitoring zdarzeń bezpieczeństwa oraz kopie zapasowe.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "sec05",
      "kind": "text",
      "eyebrow": "§ 5",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Odpowiedzialność serwisu",
      "body": "Serwis TNB dokłada najwyższej staranności w celu zapewnienia bezpieczeństwa danych użytkowników i stosuje odpowiednie środki techniczne oraz organizacyjne. Serwis nie ponosi odpowiedzialności za skutki nieuprawnionego dostępu do konta użytkownika wynikające z nieprzestrzegania przez użytkownika obowiązków określonych w niniejszym regulaminie, w tym z nieudostępnienia odpowiedniej ochrony danych logowania lub rezygnacji z weryfikacji dwuskładnikowej. Powyższe nie wyłącza ani nie ogranicza odpowiedzialności serwisu wynikającej z bezpośrednio stosowanych przepisów prawa.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "sec06",
      "kind": "text",
      "eyebrow": "§ 6",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Zgłaszanie incydentów bezpieczeństwa",
      "body": "Użytkownik może zgłaszać incydenty bezpieczeństwa i podejrzenia nieuprawnionego dostępu pisząc na adres kontakt@tatanabacznosci.pl. Serwis zobowiązuje się do rozpatrzenia zgłoszenia w rozsądnym czasie i podjęcia adekwatnych działań naprawczych. W przypadku stwierdzenia naruszenia ochrony danych osobowych serwis postępuje zgodnie z obowiązującymi przepisami, w tym RODO.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    }
  ]'::jsonb,
    'seo_title', 'Regulamin serwisu Tata Na Baczności',
    'seo_description', 'Regulamin serwisu tatanabacznosci.pl: zasady konta, bezpieczeństwo, 2FA, obowiązki użytkownika.'
  );

  v_2fa_section := jsonb_set(jsonb_set(v_draft->'sections'->2, '{id}', '"tnb2faregulamin"'), '{eyebrow}', '""');

  IF NOT FOUND THEN
    -- Nowa strona: wstaw z treścią w kolumnach głównych
    INSERT INTO public.site_pages (slug, system_key, title, intro, sections, seo_title, seo_description, status, legal_approved, created_by)
    VALUES (
      'regulamin', 'regulamin',
      v_draft->>'title', v_draft->>'intro',
      (v_draft->'sections'),
      v_draft->>'seo_title', v_draft->>'seo_description',
      'draft', false, NULL
    )
    ON CONFLICT (slug) DO NOTHING;
    IF NOT FOUND THEN
      INSERT INTO public.site_pages (slug, system_key, title, intro, sections, seo_title, seo_description, status, legal_approved, created_by)
      VALUES (
        'regulamin-' || gen_random_uuid()::text, 'regulamin',
        v_draft->>'title', v_draft->>'intro',
        (v_draft->'sections'),
        v_draft->>'seo_title', v_draft->>'seo_description',
        'draft', false, NULL
      );
    END IF;
  ELSE
    -- Istniejąca strona (niezależnie od statusu): zachowaj treść, dodaj sekcję 2FA do draftu
    UPDATE public.site_pages
      SET draft = COALESCE(v_existing.draft, jsonb_build_object('slug', v_existing.slug, 'title', v_existing.title, 'intro', v_existing.intro, 'seo_title', v_existing.seo_title, 'seo_description', v_existing.seo_description, 'sections', v_existing.sections))
                 || jsonb_build_object('sections', COALESCE(COALESCE(v_existing.draft, '{}'::jsonb)->'sections', v_existing.sections) || jsonb_build_array(v_2fa_section)),
          draft_updated_at = now(), updated_at = now()
      WHERE system_key = 'regulamin';
  END IF;
END $$;

-- Polityka prywatności — sekcja o danych 2FA i odpowiedzialności
DO $$
DECLARE
  v_existing record;
  v_draft jsonb;
  v_2fa_section jsonb;
BEGIN
  SELECT * INTO v_existing FROM public.site_pages WHERE system_key = 'polityka-prywatnosci';

  v_draft := jsonb_build_object(
    'slug', 'polityka-prywatnosci',
    'title', 'Polityka prywatności serwisu Tata Na Baczności',
    'intro', 'Polityka prywatności opisuje zasady przetwarzania danych osobowych w serwisie tatanabacznosci.pl, w tym danych związanych z bezpieczeństwem konta.',
    'sections', '[
    {
      "id": "pp01",
      "kind": "text",
      "eyebrow": "Rozdział 1",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Administrator danych i kontakt",
      "body": "Administratorem danych osobowych jest podmiot prowadzący serwis tatanabacznosci.pl (dalej: TNB lub administrator). W sprawach ochrony danych osobowych można skontaktować się pisząc na adres kontakt@tatanabacznosci.pl.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp02",
      "kind": "text",
      "eyebrow": "Rozdział 2",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Cele i kategorie przetwarzanych danych",
      "body": "Serwis przetwarza dane osobowe użytkowników w następujących celach: (1) prowadzenie konta użytkownika — adres e-mail, imię, nazwisko, nick, numer telefonu (opcjonalnie), avatar; (2) uwierzytelnianie i bezpieczeństwo konta — dane logowania, wybrana metoda weryfikacji dwuskładnikowej (2FA: e-mail lub aplikacja Authenticator), fakt i data potwierdzenia odpowiedzialności za rezygnację z 2FA, skróty (hash) jednorazowych kodów weryfikacyjnych wraz z datą wygaśnięcia i liczbą prób; (3) realizacja zamówień i dostaw — dane zamówienia, adres dostawy, dane faktury; (4) komunikacja — wiadomości e-mail, zgłoszenia kontaktowe; (5) newsletter — adres e-mail i zgoda. Skróty jednorazowych kodów weryfikacyjnych 2FA są usuwane natychmiast po ich użyciu; niewykorzystane skróty są usuwane podczas kolejnej operacji 2FA po upływie ich ważności (10 minut). Wydania kodów są uwzględniane w limicie przez godzinę. Starsze wpisy rejestru są usuwane przy kolejnym żądaniu wydania kodu.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp03",
      "kind": "text",
      "eyebrow": "Rozdział 3",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Podstawy prawne przetwarzania",
      "body": "Przetwarzanie danych odbywa się na podstawie: (1) art. 6 ust. 1 lit. b RODO — wykonanie umowy i świadczenie usług; (2) art. 6 ust. 1 lit. f RODO — prawnie uzasadniony interes administratora w zapewnieniu bezpieczeństwa konta i serwisu, w tym zapobieganie nieuprawnionemu dostępowi; (3) art. 6 ust. 1 lit. a RODO — zgoda użytkownika (np. newsletter). Potwierdzenie przez użytkownika informacji o odpowiedzialności za rezygnację z 2FA nie stanowi zgody w rozumieniu RODO — jest informacją o zwiększonym ryzyku, służącą ochronie użytkownika.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp04",
      "kind": "text",
      "eyebrow": "Rozdział 4",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Odbiorcy danych i podmioty przetwarzające",
      "body": "Dane osobowe mogą być przekazywane dostawcom usług przetwarzających dane w imieniu administratora, w tym: dostawcy infrastruktury chmurowej (Supabase), dostawcy płatności, dostawcy dostawy paczek (InPost), dostawcy usług e-mail (SMTP). Każdy podmiot przetwarzający działa na podstawie umowy powierzenia i stosuje odpowiednie środki bezpieczeństwa.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp05",
      "kind": "text",
      "eyebrow": "Rozdział 5",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Okres przechowywania danych",
      "body": "Dane konta użytkownika są przechowywane przez okres trwania konta. Dane zamówień i faktur są przechowywane przez okres wymagany przepisami prawa (do 5 lat). Skróty jednorazowych kodów weryfikacyjnych 2FA są usuwane natychmiast po użyciu; niewykorzystane skróty są usuwane podczas kolejnej operacji po upływie ważności (10 minut). Wydania kodów są uwzględniane w limicie przez godzinę. Starsze wpisy rejestru są usuwane przy kolejnym żądaniu wydania kodu. Potwierdzenie odpowiedzialności za rezygnację z 2FA jest przechowywane wraz z ustawieniami konta do momentu zmiany metody. Dane newslettera są przechowywane do momentu wypisania.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp06",
      "kind": "text",
      "eyebrow": "Rozdział 6",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Prawa użytkownika",
      "body": "Użytkownikowi przysługują prawa wynikające z RODO: prawo dostępu do danych, sprostowania, usunięcia, ograniczenia przetwarzania, przenoszenia danych, sprzeciwu oraz wycofania zgody (gdy ma zastosowanie). Użytkownik ma również prawo wniesienia skargi do Prezesa Urzędu Ochrony Danych Osobowych (UODO). Korzystanie z praw nie wpływa na prawność przetwarzania danych osobowych dokonanego przed ich wykonaniem.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    },
    {
      "id": "pp07",
      "kind": "text",
      "eyebrow": "Rozdział 7",
      "layout": "right",
      "display": "full",
      "decorative": false,
      "heading": "Bezpieczeństwo konta i odpowiedzialność użytkownika",
      "body": "Serwis stosuje techniczne i organizacyjne środki bezpieczeństwa: szyfrowanie transmisji (TLS), kontrolę uprawnień opartą na rolach (RBAC), polityki RLS w bazie danych, monitoring zdarzeń bezpieczeństwa, automatyczne kopie zapasowe oraz procedury awaryjne. Użytkownik ma możliwość włączenia weryfikacji dwuskładnikowej (2FA) metodą e-mail lub aplikacji Authenticator. Jeżeli użytkownik nie włączy 2FA, przejmuje on odpowiedzialność za ewentualne włamanie na jego konto i dostęp nieuprawnionej osoby, co nie ogranicza jego ustawowych praw ani obowiązków serwisu w zakresie ochrony danych osobowych. Użytkownik zobowiązany jest do ochrony swoich danych logowania i niezwłocznego zgłaszania incydentów bezpieczeństwa.",
      "image": null,
      "imageAlt": "",
      "caption": "",
      "quoteAuthor": "",
      "buttons": [],
      "items": [],
      "hidden": false,
      "optional": false
    }
  ]'::jsonb,
    'seo_title', 'Polityka prywatności serwisu Tata Na Baczności',
    'seo_description', 'Zasady przetwarzania danych osobowych w tatanabacznosci.pl: cele, kategorie, podstawy, odbiorcy, retencja, prawa użytkownika, 2FA.'
  );

  v_2fa_section := jsonb_set(
    jsonb_set(
      jsonb_set(v_draft->'sections'->6, '{id}', '"tnb2faprywatnosc"'),
      '{eyebrow}', '""'),
    '{body}',
    to_jsonb('Serwis stosuje techniczne i organizacyjne środki bezpieczeństwa: szyfrowanie transmisji (TLS), kontrolę uprawnień opartą na rolach (RBAC), polityki RLS w bazie danych, monitoring zdarzeń bezpieczeństwa, automatyczne kopie zapasowe oraz procedury awaryjne. W zakresie bezpieczeństwa konta serwis przetwarza: wybraną metodę weryfikacji dwuskładnikowej (2FA: e-mail lub aplikacja Authenticator), fakt i datę potwierdzenia odpowiedzialności za rezygnację z 2FA oraz skróty (hash) jednorazowych kodów weryfikacyjnych z datą wygaśnięcia i liczbą prób. Przetwarzanie tych danych odbywa się na podstawie prawnie uzasadnionego interesu administratora (art. 6 ust. 1 lit. f RODO) w zapewnieniu bezpieczeństwa konta i serwisu. Skróty kodów są usuwane natychmiast po użyciu; niewykorzystane skróty są usuwane podczas kolejnej operacji po upływie ważności (10 minut). Wydania kodów są uwzględniane w limicie przez godzinę. Starsze wpisy rejestru są usuwane przy kolejnym żądaniu wydania kodu. Potwierdzenie odpowiedzialności jest przechowywane do zmiany metody 2FA. Użytkownik ma możliwość włączenia 2FA metodą e-mail lub aplikacji Authenticator. Jeżeli użytkownik nie włączy 2FA, przejmuje on odpowiedzialność za ewentualne włamanie na jego konto i dostęp nieuprawnionej osoby, co nie ogranicza jego ustawowych praw ani obowiązków serwisu w zakresie ochrony danych osobowych. Użytkownik zobowiązany jest do ochrony swoich danych logowania i niezwłocznego zgłaszania incydentów bezpieczeństwa.'::text));

  IF NOT FOUND THEN
    -- Nowa strona: wstaw z treścią w kolumnach głównych
    INSERT INTO public.site_pages (slug, system_key, title, intro, sections, seo_title, seo_description, status, legal_approved, created_by)
    VALUES (
      'polityka-prywatnosci', 'polityka-prywatnosci',
      v_draft->>'title', v_draft->>'intro',
      (v_draft->'sections'),
      v_draft->>'seo_title', v_draft->>'seo_description',
      'draft', false, NULL
    )
    ON CONFLICT (slug) DO NOTHING;
    IF NOT FOUND THEN
      INSERT INTO public.site_pages (slug, system_key, title, intro, sections, seo_title, seo_description, status, legal_approved, created_by)
      VALUES (
        'polityka-prywatnosci-' || gen_random_uuid()::text, 'polityka-prywatnosci',
        v_draft->>'title', v_draft->>'intro',
        (v_draft->'sections'),
        v_draft->>'seo_title', v_draft->>'seo_description',
        'draft', false, NULL
      );
    END IF;
  ELSE
    -- Istniejąca strona (niezależnie od statusu): zachowaj treść, dodaj sekcję 2FA do draftu
    UPDATE public.site_pages
      SET draft = COALESCE(v_existing.draft, jsonb_build_object('slug', v_existing.slug, 'title', v_existing.title, 'intro', v_existing.intro, 'seo_title', v_existing.seo_title, 'seo_description', v_existing.seo_description, 'sections', v_existing.sections))
                 || jsonb_build_object('sections', COALESCE(COALESCE(v_existing.draft, '{}'::jsonb)->'sections', v_existing.sections) || jsonb_build_array(v_2fa_section)),
          draft_updated_at = now(), updated_at = now()
      WHERE system_key = 'polityka-prywatnosci';
  END IF;
END $$;

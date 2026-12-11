# Punkt odniesienia przed wdrożeniem pg_temp

Odczyt wyłącznie read-only z produkcyjnego Supabase `pmdfiipontreuclfumdh`, region eu-west-3, Postgres 17.11, 2026-12-11. Nie wykonano żadnych zmian produkcyjnych.

## Potwierdzenia PR #102

- PR #102 jest scalony do `main`; merge commit: `ba889d6856505001cac0dbd852bbae33bd7e0475`.
- CI dla PR head `1b3030880b12d3428b065c8cb7896e83bcf34606`: Build i Supabase migration replay zakończone sukcesem (run IDs `46575120282`, `46575120287`).
- Migracja repozytorium: `20261201043000_harden_security_definer_temp_search_path.sql`.

## Blokada: drift historii migracji

Porównanie nazw i wersji plików `supabase/migrations` na `main` z historią produkcyjną wykazało:

- Repozytorium: 72 pliki SQL.
- Produkcja: 71 wpisów.
- W repozytorium brak potwierdzenia w produkcji dla: `20261125190000_checkout_idempotency`, `20261129100000_library_delivery_outbox`, `20261201043000_harden_security_definer_temp_search_path`.
- Produkcja ma wpisy `20261201025809_checkout_idempotency` i `20261201025817_library_delivery_outbox`, których wersje różnią się od repozytorium, choć nazwy migracji są takie same.

Nie wolno wdrażać migracji #102 przed porównaniem treści migracji checkout/outbox i wyjaśnieniem rozbieżności wersji. Nie należy ręcznie oznaczać migracji jako wykonanej ani przepisywać historii bez potwierdzenia równoważności SQL. To jest aktualny blocker wdrożenia.

## Funkcje objęte migracją — stan przed zmianą

Odczytano wszystkie 19 wskazanych funkcji, każda jest `SECURITY DEFINER`:

- `public.admin_media_objects()` — `["search_path=public, storage"]`
- `public.article_comment_guard()` — `["search_path=public"]`
- `public.article_is_public(_article uuid)` — `["search_path=public"]`
- `public.article_poll_open(_article uuid, _opt integer)` — `["search_path=public"]`
- `public.article_stats(_article uuid)` — `["search_path=public"]`
- `public.community_feed(_sort text, _only_mine boolean, _offset integer, _limit integer)` — `["search_path=public"]`
- `public.community_feed_filtered(_sort text, _only_mine boolean, _offset integer, _limit integer, _sector text, _author text)` — `["search_path=public"]`
- `public.community_post_stats(_post uuid)` — `["search_path=public"]`
- `public.community_post_visible(_post uuid)` — `["search_path=public"]`
- `public.community_search(_q text)` — `["search_path=public"]`
- `public.community_sector_counts()` — `["search_path=public"]`
- `public.community_set_author()` — `["search_path=public"]`
- `public.ensure_identities(_ids uuid[])` — `["search_path=public"]`
- `public.ensure_my_identity()` — `["search_path=public"]`
- `public.has_role(_user_id uuid, _role app_role)` — `["search_path=public"]`
- `public.library_can_read(_item uuid)` — `["search_path=public"]`
- `public.meeting_capacity_guard()` — `["search_path=public"]`
- `public.set_my_display_mode(_mode text)` — `["search_path=public"]`
- `public.tnb_display_name(_uid uuid)` — `["search_path=public"]`

### Pełne definicje produkcyjne

### public.admin_media_objects()

- `proconfig`: `["search_path=public, storage"]`

```sql
CREATE OR REPLACE FUNCTION public.admin_media_objects()
 RETURNS TABLE(bucket_id text, name text, created_at timestamp with time zone, size bigint, mimetype text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'storage'
AS $function$
  SELECT o.bucket_id, o.name, o.created_at,
         COALESCE((o.metadata->>'size')::bigint, 0), COALESCE(o.metadata->>'mimetype', '')
  FROM storage.objects o
  WHERE o.bucket_id IN ('library-files','podcast-files','meeting-images','page-images','media')
    AND o.name NOT LIKE '%.emptyFolderPlaceholder'
$function$
```

### public.article_comment_guard()

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.article_comment_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n text; svc boolean := coalesce(auth.role(),'') = 'service_role';
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF svc AND auth.uid() IS NULL THEN
      -- Guest comment created by the server: never public before e-mail confirmation.
      NEW.author_id := NULL; NEW.status := 'pending_email'; NEW.created_at := now(); NEW.updated_at := now();
      RETURN NEW;
    END IF;
    NEW.author_id := auth.uid();
    IF NEW.author_id IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
    IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = NEW.author_id AND email_confirmed_at IS NOT NULL) THEN
      RAISE EXCEPTION 'email_unconfirmed' USING ERRCODE = 'P0001'; END IF;
    n := tnb_display_name(NEW.author_id);
    IF n IS NULL THEN RAISE EXCEPTION 'display_name_missing' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM article_comments WHERE author_id = NEW.author_id AND created_at > now() - interval '20 seconds') THEN
      RAISE EXCEPTION 'comment_too_fast' USING ERRCODE = 'P0001'; END IF;
    IF EXISTS (SELECT 1 FROM article_comments WHERE author_id = NEW.author_id AND article_id = NEW.article_id AND btrim(body) = btrim(NEW.body)) THEN
      RAISE EXCEPTION 'comment_duplicate' USING ERRCODE = 'P0001'; END IF;
    IF (SELECT count(*) FROM article_comments WHERE author_id = NEW.author_id AND created_at > now() - interval '1 hour') >= 30 THEN
      RAISE EXCEPTION 'comment_too_fast' USING ERRCODE = 'P0001'; END IF;
    NEW.author_name := n; NEW.status := 'visible'; NEW.created_at := now(); NEW.updated_at := now();
  ELSE
    NEW.author_id := OLD.author_id; NEW.article_id := OLD.article_id; NEW.created_at := OLD.created_at;
    IF coalesce(current_setting('tnb.resign', true),'') <> 'on' AND NOT svc THEN NEW.author_name := OLD.author_name; END IF;
    IF NEW.status IS DISTINCT FROM OLD.status AND NOT (svc OR has_role(auth.uid(),'admin')) THEN NEW.status := OLD.status; END IF;
    IF NEW.body IS DISTINCT FROM OLD.body THEN
      IF OLD.author_id IS NULL OR OLD.author_id IS DISTINCT FROM auth.uid() THEN NEW.body := OLD.body; NEW.updated_at := OLD.updated_at;
      ELSE NEW.updated_at := now(); END IF;
    ELSE NEW.updated_at := OLD.updated_at; END IF;
  END IF;
  RETURN NEW;
END $function$
```

### public.article_is_public(_article uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.article_is_public(_article uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM articles WHERE id = _article AND status = 'published' AND published_at IS NOT NULL AND published_at <= now())
$function$
```

### public.article_poll_open(_article uuid, _opt integer)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.article_poll_open(_article uuid, _opt integer)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM article_polls p WHERE p.article_id = _article AND p.active AND _opt < jsonb_array_length(p.options)) AND article_is_public(_article)
$function$
```

### public.article_stats(_article uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.article_stats(_article uuid)
 RETURNS TABLE(kind text, key text, n bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT 'reaction', type, count(*) FROM article_reactions WHERE article_id = _article AND (article_is_public(_article) OR has_role(auth.uid(),'admin')) GROUP BY type
  UNION ALL
  SELECT 'poll', option_index::text, count(*) FROM article_poll_votes WHERE article_id = _article AND (article_is_public(_article) OR has_role(auth.uid(),'admin')) GROUP BY option_index
  UNION ALL
  SELECT 'comments', 'visible', count(*) FROM article_comments WHERE article_id = _article AND status = 'visible' AND (article_is_public(_article) OR has_role(auth.uid(),'admin'))
$function$
```

### public.community_feed(_sort text, _only_mine boolean, _offset integer, _limit integer)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_feed(_sort text, _only_mine boolean, _offset integer, _limit integer)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE CASE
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
```

### public.community_feed_filtered(_sort text, _only_mine boolean, _offset integer, _limit integer, _sector text, _author text)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_feed_filtered(_sort text, _only_mine boolean, _offset integer, _limit integer, _sector text, _author text)
 RETURNS TABLE(id uuid, author_id uuid, author_name text, body text, status text, visibility text, sector text, created_at timestamp with time zone, updated_at timestamp with time zone, comments bigint, reactions bigint, reacted boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT p.*,
      (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id) AS cc,
      (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id) AS rc,
      EXISTS (SELECT 1 FROM community_reactions r WHERE r.post_id = p.id AND r.user_id = auth.uid()) AS me
    FROM community_posts p
    WHERE CASE
      WHEN auth.uid() IS NULL THEN p.status = 'published' AND p.visibility = 'public'
      WHEN _only_mine THEN p.author_id = auth.uid()
      ELSE p.status = 'published' END
      AND (_sector IS NULL OR p.sector = _sector)
      AND (_author IS NULL OR p.author_name = _author)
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
```

### public.community_post_stats(_post uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_post_stats(_post uuid)
 RETURNS TABLE(comments bigint, reactions bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT (SELECT count(*) FROM community_comments c WHERE c.post_id = p.id), (SELECT count(*) FROM community_reactions r WHERE r.post_id = p.id)
  FROM community_posts p WHERE p.id = _post AND p.status = 'published' AND p.visibility = 'public'
$function$
```

### public.community_post_visible(_post uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_post_visible(_post uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM public.community_posts p WHERE p.id = _post
    AND (p.status = 'published' OR p.author_id = auth.uid() OR public.has_role(auth.uid(), 'admin')))
$function$
```

### public.community_search(_q text)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_search(_q text)
 RETURNS TABLE(kind text, id uuid, label text, snippet text, sector text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH q AS (SELECT '%' || replace(replace(replace(left(btrim(_q), 80), '\', '\\'), '%', '\%'), '_', '\_') || '%' AS pat),
  vis AS (
    SELECT p.* FROM community_posts p
    WHERE p.status = 'published' AND (auth.uid() IS NOT NULL OR p.visibility = 'public')
  )
  (SELECT 'post', v.id, v.author_name, left(v.body, 160), v.sector FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.body ILIKE q.pat ORDER BY v.created_at DESC LIMIT 8)
  UNION ALL
  (SELECT 'user', NULL::uuid, v.author_name, count(*)::text, NULL FROM vis v, q
    WHERE char_length(btrim(_q)) >= 2 AND v.author_name ILIKE q.pat GROUP BY v.author_name ORDER BY count(*) DESC LIMIT 5)
$function$
```

### public.community_sector_counts()

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.community_sector_counts()
 RETURNS TABLE(sector text, posts bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT p.sector, count(*) FROM community_posts p
  WHERE p.status = 'published' AND p.visibility = 'public' GROUP BY p.sector
$function$
```

### public.community_set_author()

- `proconfig`: `["search_path=public"]`

```sql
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
      IF NOT public.has_role(auth.uid(), 'admin') THEN
        NEW := jsonb_populate_record(NEW, jsonb_build_object('status', to_jsonb(OLD)->>'status'));
      END IF;
    END IF;
    IF NEW.body IS DISTINCT FROM OLD.body THEN NEW.updated_at := now(); ELSE NEW.updated_at := OLD.updated_at; END IF;
  END IF;
  RETURN NEW;
END $function$
```

### public.ensure_identities(_ids uuid[])

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.ensure_identities(_ids uuid[])
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  INSERT INTO user_identities (user_id, tnb_id) SELECT u.id, tnb_new_id() FROM auth.users u
  WHERE u.id = ANY(_ids) AND NOT EXISTS (SELECT 1 FROM user_identities i WHERE i.user_id = u.id)
  ON CONFLICT (user_id) DO NOTHING
$function$
```

### public.ensure_my_identity()

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.ensure_my_identity()
 RETURNS TABLE(tnb_id text, display_mode text, display_name text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE m jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM user_identities WHERE user_id = auth.uid()) THEN
    SELECT raw_user_meta_data INTO m FROM auth.users WHERE id = auth.uid();
    INSERT INTO user_identities (user_id, tnb_id, display_mode) VALUES (auth.uid(), tnb_new_id(),
      CASE WHEN NULLIF(btrim(coalesce(m->>'nick','')),'') IS NULL AND NULLIF(btrim(concat_ws(' ', m->>'first_name', m->>'last_name')),'') IS NOT NULL THEN 'full_name' ELSE 'nick' END)
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN QUERY SELECT i.tnb_id, i.display_mode, tnb_display_name(auth.uid()) FROM user_identities i WHERE i.user_id = auth.uid();
END $function$
```

### public.has_role(_user_id uuid, _role app_role)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL
     AND _user_id = auth.uid()
     AND EXISTS (
       SELECT 1
       FROM public.user_roles
       WHERE user_id = auth.uid()
         AND role = _role
     )
$function$
```

### public.library_can_read(_item uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.library_can_read(_item uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (SELECT 1 FROM library_items i WHERE i.id = _item AND (
    public.has_role(auth.uid(), 'admin') OR (i.status = 'published' AND (
      i.access = 'public'
      OR (i.access = 'members' AND auth.uid() IS NOT NULL)
      OR (i.access = 'premium' AND auth.uid() IS NOT NULL AND EXISTS (
        SELECT 1 FROM library_orders o WHERE o.item_id = i.id
          AND (o.user_id = auth.uid() OR lower(o.buyer_email) = lower(coalesce(auth.jwt()->>'email','-')))
          AND o.paid_at IS NOT NULL AND o.access_revoked_at IS NULL
          AND o.status IN ('paid','refund_pending','refunded')))))))
$function$
```

### public.meeting_capacity_guard()

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.meeting_capacity_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE cap integer; taken integer;
BEGIN
  IF NEW.status NOT IN ('pending','approved') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.status IN ('pending','approved') THEN RETURN NEW; END IF;
  SELECT capacity INTO cap FROM public.meetings WHERE id = NEW.meeting_id FOR UPDATE;
  IF cap IS NULL THEN RETURN NEW; END IF;
  SELECT count(*) INTO taken FROM public.meeting_registrations WHERE meeting_id = NEW.meeting_id AND status IN ('pending','approved') AND id <> NEW.id;
  IF taken >= cap THEN RAISE EXCEPTION 'meeting_full' USING ERRCODE = 'P0001'; END IF;
  RETURN NEW;
END $function$
```

### public.set_my_display_mode(_mode text)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.set_my_display_mode(_mode text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE n text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF _mode NOT IN ('nick','full_name') THEN RAISE EXCEPTION 'invalid_mode'; END IF;
  PERFORM ensure_my_identity();
  UPDATE user_identities SET display_mode = _mode WHERE user_id = auth.uid();
  n := tnb_display_name(auth.uid());
  IF n IS NULL THEN RAISE EXCEPTION 'display_name_missing' USING ERRCODE = 'P0001'; END IF;
  PERFORM set_config('tnb.resign', 'on', true);
  UPDATE community_posts SET author_name = n WHERE author_id = auth.uid() AND author_name IS DISTINCT FROM n;
  UPDATE community_comments SET author_name = n WHERE author_id = auth.uid() AND author_name IS DISTINCT FROM n;
  UPDATE article_comments SET author_name = n WHERE author_id = auth.uid() AND author_name IS DISTINCT FROM n;
  PERFORM set_config('tnb.resign', 'off', true);
  RETURN n;
END $function$
```

### public.tnb_display_name(_uid uuid)

- `proconfig`: `["search_path=public"]`

```sql
CREATE OR REPLACE FUNCTION public.tnb_display_name(_uid uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT left(CASE WHEN coalesce(i.display_mode,'nick') = 'full_name'
    THEN NULLIF(btrim(concat_ws(' ', NULLIF(btrim(u.raw_user_meta_data->>'first_name'),''), NULLIF(btrim(u.raw_user_meta_data->>'last_name'),''))),'')
    ELSE NULLIF(btrim(coalesce(u.raw_user_meta_data->>'nick','')),'') END, 60)
  FROM auth.users u LEFT JOIN public.user_identities i ON i.user_id = u.id WHERE u.id = _uid
$function$
```

## Dokładny SQL migracji

Źródło: plik migracji z `main` PR #102. To dokładny zestaw zmian, który zostanie wykonany po zgodzie i rozwiązaniu driftu.

```sql
ALTER FUNCTION public.has_role(uuid, public.app_role) SET search_path = public, pg_temp;
ALTER FUNCTION public.community_set_author() SET search_path = public, pg_temp;
ALTER FUNCTION public.community_post_visible(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.community_feed(text, boolean, integer, integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.community_post_stats(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.community_feed_filtered(text, boolean, integer, integer, text, text) SET search_path = public, pg_temp;
ALTER FUNCTION public.community_sector_counts() SET search_path = public, pg_temp;
ALTER FUNCTION public.community_search(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.library_can_read(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.meeting_capacity_guard() SET search_path = public, pg_temp;
ALTER FUNCTION public.admin_media_objects() SET search_path = public, storage, pg_temp;
ALTER FUNCTION public.tnb_display_name(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_my_identity() SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_identities(uuid[]) SET search_path = public, pg_temp;
ALTER FUNCTION public.set_my_display_mode(text) SET search_path = public, pg_temp;
ALTER FUNCTION public.article_is_public(uuid) SET search_path = public, pg_temp;
ALTER FUNCTION public.article_comment_guard() SET search_path = public, pg_temp;
ALTER FUNCTION public.article_poll_open(uuid, integer) SET search_path = public, pg_temp;
ALTER FUNCTION public.article_stats(uuid) SET search_path = public, pg_temp;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    CROSS JOIN LATERAL unnest(coalesce(p.proconfig, ARRAY[]::text[])) cfg
    WHERE n.nspname = 'public'
      AND p.prosecdef
      AND cfg LIKE 'search_path=%'
      AND split_part(cfg, '=', 2) <> '""'
      AND split_part(cfg, '=', 2) !~ '(^|,[[:space:]]*)pg_temp[[:space:]]*$'
  ) THEN
    RAISE EXCEPTION 'A public SECURITY DEFINER function has pg_temp before the end of search_path';
  END IF;
END
$$;
```

## Gotowy SQL rollbacku

Rollback przywraca pierwotne wartości `search_path` z produkcyjnego `proconfig`. Migracja nie zmienia treści definicji funkcji, więc nie ma potrzeby odtwarzania ich ciał.

```sql
ALTER FUNCTION public.admin_media_objects() SET search_path = public, storage;
ALTER FUNCTION public.article_comment_guard() SET search_path = public;
ALTER FUNCTION public.article_is_public(uuid) SET search_path = public;
ALTER FUNCTION public.article_poll_open(uuid, integer) SET search_path = public;
ALTER FUNCTION public.article_stats(uuid) SET search_path = public;
ALTER FUNCTION public.community_feed(text, boolean, integer, integer) SET search_path = public;
ALTER FUNCTION public.community_feed_filtered(text, boolean, integer, integer, text, text) SET search_path = public;
ALTER FUNCTION public.community_post_stats(uuid) SET search_path = public;
ALTER FUNCTION public.community_post_visible(uuid) SET search_path = public;
ALTER FUNCTION public.community_search(text) SET search_path = public;
ALTER FUNCTION public.community_sector_counts() SET search_path = public;
ALTER FUNCTION public.community_set_author() SET search_path = public;
ALTER FUNCTION public.ensure_identities(uuid[]) SET search_path = public;
ALTER FUNCTION public.ensure_my_identity() SET search_path = public;
ALTER FUNCTION public.has_role(uuid, public.app_role) SET search_path = public;
ALTER FUNCTION public.library_can_read(uuid) SET search_path = public;
ALTER FUNCTION public.meeting_capacity_guard() SET search_path = public;
ALTER FUNCTION public.set_my_display_mode(text) SET search_path = public;
ALTER FUNCTION public.tnb_display_name(uuid) SET search_path = public;
```

## Kolejność wdrożenia po zgodzie

1. Rozwiązać drift historii migracji; sprawdzić zawartość obu migracji checkout/outbox z wersjami produkcyjnymi. Zatrzymać się, jeśli nie można dowieść równoważności.
2. Tuż przed wdrożeniem ponownie odczytać definicje i `proconfig` 19 funkcji oraz potwierdzić, że stan nie zmienił się względem tego pliku.
3. Wykonać migrację `20261201043000_harden_security_definer_temp_search_path` jako pojedynczą transakcję przez mechanizm migracji Supabase.
4. Sprawdzić każdą z 19 funkcji; `pg_temp` musi być ostatnim elementem, a `admin_media_objects` musi zachować `storage` przed `pg_temp`.
5. W transakcji z `SET LOCAL ROLE anon` utworzyć tymczasową tabelę `community_posts` z markerem, wywołać `community_feed`, policzyć marker jako `shadow_rows_visible` i zakończyć `ROLLBACK`. Oczekiwane: `0`.
6. Porównać działanie RPC dla `anon` i `authenticated` z baseline: `community_feed`, `article_stats`, `library_can_read` oraz inne objęte migracją RPC. Nie wykonywać zapisów biznesowych.
7. Ponownie uruchomić security advisors i porównać kategorie/liczności z baseline poniżej.
8. Zapisać wyniki do raportu wdrożeniowego `docs/operations/tnb-security-definer-pg-temp-deploy-2026-12-11.md`.

## Test shadowingu — scenariusz do wykonania po zgodzie

Test wymaga użycia istniejącego UUID opublikowanego posta z produkcji, pobranego w kroku 5. Marker musi mieć ten sam UUID, by wykryć shadowing dla rekordu, który normalnie zwróciłby `community_feed`.

```sql
BEGIN;
SET LOCAL ROLE anon;
CREATE TEMP TABLE community_posts (LIKE public.community_posts INCLUDING ALL);
-- Wstawić marker z tym samym UUID co istniejący publiczny post.
-- Następnie wywołać community_feed i sprawdzić, że marker nie jest widoczny.
-- Całość zakończyć ROLLBACK.
ROLLBACK;
```

Nie uruchomiono testu na produkcji w fazie przygotowania.


## Baseline RPC przed wdrożeniem

Read-only odczyt wykonany w transakcjach zakończonych `ROLLBACK`, osobno jako `anon` i `authenticated`, z UUID testowym `00000000-0000-0000-0000-000000000001` dla argumentów obiektowych:

| Rola | RPC | Wynik bazowy |
|---|---|---|
| anon | community_feed('newest', false, 0, 3) | 0 wierszy |
| anon | article_stats(test UUID) | 1 wiersz (agregat) |
| anon | library_can_read(test UUID) | false |
| authenticated | community_feed('newest', false, 0, 3) | 0 wierszy |
| authenticated | article_stats(test UUID) | 1 wiersz (agregat) |
| authenticated | library_can_read(test UUID) | false |

Te wyniki są punktem porównania po wdrożeniu. To test kontrolny z pustym/nieistniejącym UUID; przed końcowym odbiorem trzeba dodatkowo wykonać odczyty na rzeczywistym publicznym rekordzie, jeśli istnieje.

## Baseline Supabase security advisors

Odczyt 2026-12-11 przed wdrożeniem:

- `anon_security_definer_function_executable`: 8.
- `authenticated_security_definer_function_executable`: 13.
- `rls_enabled_no_policy`: 5 tabel (instagram_secret, library_checkout_sessions, library_delivery_outbox, payment_webhook_events, youtube_secret).
- `extension_in_public`: 1 (`pg_net`).
- `auth_leaked_password_protection`: 1 (wyłączona ochrona haseł wyciekłych).

Poprzedni raport bezpieczeństwa projektu wskazywał te same kategorie i liczności. Ta migracja zmienia wyłącznie ustawienia `search_path`; nie zmienia grantów ani RLS. Liczności ostrzeżeń o wykonywalności SECURITY DEFINER nie muszą się zmienić.

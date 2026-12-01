-- Prevent temporary-schema objects from shadowing application relations
-- inside SECURITY DEFINER routines. PostgreSQL searches pg_temp first for
-- relations when it is not explicitly placed at the end of search_path.
ALTER FUNCTION public.has_role(uuid, public.app_role)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_set_author()
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_post_visible(uuid)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_feed(text, boolean, integer, integer)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_post_stats(uuid)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_feed_filtered(text, boolean, integer, integer, text, text)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_sector_counts()
  SET search_path = public, pg_temp;
ALTER FUNCTION public.community_search(text)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.library_can_read(uuid)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.meeting_capacity_guard()
  SET search_path = public, pg_temp;
ALTER FUNCTION public.admin_media_objects()
  SET search_path = public, storage, pg_temp;
ALTER FUNCTION public.tnb_display_name(uuid)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_my_identity()
  SET search_path = public, pg_temp;
ALTER FUNCTION public.ensure_identities(uuid[])
  SET search_path = public, pg_temp;
ALTER FUNCTION public.set_my_display_mode(text)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.article_is_public(uuid)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.article_comment_guard()
  SET search_path = public, pg_temp;
ALTER FUNCTION public.article_poll_open(uuid, integer)
  SET search_path = public, pg_temp;
ALTER FUNCTION public.article_stats(uuid)
  SET search_path = public, pg_temp;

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

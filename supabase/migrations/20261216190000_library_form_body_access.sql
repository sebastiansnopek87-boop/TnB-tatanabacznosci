-- Form-delivered public materials must not expose their body through PostgREST.
-- Preserve the existing premium-role authorization from 0012_library.sql.
-- The delivery Edge Function uses service_role after validating the submitted form token.
CREATE OR REPLACE FUNCTION public.library_can_read(_item uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SECURITY DEFINER
 SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.library_items i
    WHERE i.id = _item
      AND (
        public.has_role(auth.uid(), 'admin')
        OR (
          i.status = 'published'
          AND (
            (
              i.access = 'public'
              AND coalesce(i.free_delivery, 'direct') = 'direct'
            )
            OR (i.access = 'members' AND auth.uid() IS NOT NULL)
            OR (
              i.access = 'premium'
              AND public.has_role(auth.uid(), 'premium')
            )
          )
        )
      )
  );
$$;

GRANT EXECUTE ON FUNCTION public.library_can_read(uuid) TO anon, authenticated;

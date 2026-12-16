-- Restrict browser reads to the public library contract.
-- RLS policies remain unchanged; service_role retains backend/admin access.
ALTER TABLE public.library_item_content
  ADD COLUMN has_file boolean GENERATED ALWAYS AS (file_path IS NOT NULL) STORED;

REVOKE SELECT ON TABLE public.library_items FROM anon, authenticated;
GRANT SELECT (
  id, slug, title, summary, category, kind, cover_url, status, access,
  author_name, published_at, updated_at, price_amount, currency,
  delivery_method, purchasable, free_delivery, subtitle,
  sales_description, audience, reader_value
) ON public.library_items TO anon, authenticated;

REVOKE SELECT ON TABLE public.library_item_content FROM anon, authenticated;
GRANT SELECT (
  item_id, body, file_name, external_url, updated_at, has_file
) ON public.library_item_content TO anon, authenticated;

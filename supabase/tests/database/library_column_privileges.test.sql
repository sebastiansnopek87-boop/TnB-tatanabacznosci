-- pgTAP guardrails for least-privilege library reads.
BEGIN;
SELECT plan(18);

SELECT has_column('public', 'library_item_content', 'has_file', 'reader-safe file presence flag exists');
SELECT ok(
  NOT has_table_privilege('anon', 'public.library_items', 'SELECT'),
  'anon has no table-wide SELECT on library items'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.library_items', 'SELECT'),
  'authenticated has no table-wide SELECT on library items'
);
SELECT ok(
  NOT has_table_privilege('anon', 'public.library_item_content', 'SELECT'),
  'anon has no table-wide SELECT on library content'
);
SELECT ok(
  NOT has_table_privilege('authenticated', 'public.library_item_content', 'SELECT'),
  'authenticated has no table-wide SELECT on library content'
);

SELECT ok(
  has_column_privilege('anon', 'public.library_items', 'id', 'SELECT')
  AND has_column_privilege('anon', 'public.library_items', 'status', 'SELECT')
  AND has_column_privilege('anon', 'public.library_items', 'price_amount', 'SELECT')
  AND has_column_privilege('anon', 'public.library_items', 'free_delivery', 'SELECT')
  AND has_column_privilege('anon', 'public.library_items', 'reader_value', 'SELECT'),
  'anon can read the complete public catalogue contract'
);
SELECT ok(
  has_column_privilege('authenticated', 'public.library_items', 'id', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_items', 'status', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_items', 'price_amount', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_items', 'free_delivery', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_items', 'reader_value', 'SELECT'),
  'authenticated can read the complete public catalogue contract'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_items', 'payment_product_id', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_items', 'payment_product_id', 'SELECT'),
  'payment provider product id is not readable by browser roles'
);

SELECT ok(
  has_column_privilege('anon', 'public.library_item_content', 'body', 'SELECT')
  AND has_column_privilege('anon', 'public.library_item_content', 'has_file', 'SELECT')
  AND has_column_privilege('anon', 'public.library_item_content', 'file_name', 'SELECT')
  AND has_column_privilege('anon', 'public.library_item_content', 'external_url', 'SELECT'),
  'anon can read the reader-safe content contract'
);
SELECT ok(
  has_column_privilege('authenticated', 'public.library_item_content', 'body', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_item_content', 'has_file', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_item_content', 'file_name', 'SELECT')
  AND has_column_privilege('authenticated', 'public.library_item_content', 'external_url', 'SELECT'),
  'authenticated can read the reader-safe content contract'
);

SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'file_path', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'file_path', 'SELECT'),
  'final Storage path is not readable by browser roles'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'original_path', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'original_path', 'SELECT'),
  'original Storage path is not readable by browser roles'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'watermark_status', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'watermark_status', 'SELECT'),
  'watermark status is not readable by browser roles'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'watermark_error', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'watermark_error', 'SELECT'),
  'watermark errors are not readable by browser roles'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'watermark_source', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'watermark_source', 'SELECT'),
  'watermark source is not readable by browser roles'
);
SELECT ok(
  NOT has_column_privilege('anon', 'public.library_item_content', 'pdf_generated_at', 'SELECT')
  AND NOT has_column_privilege('authenticated', 'public.library_item_content', 'pdf_generated_at', 'SELECT'),
  'PDF processing timestamp is not readable by browser roles'
);

SELECT ok(
  has_table_privilege('service_role', 'public.library_items', 'SELECT')
  AND has_table_privilege('service_role', 'public.library_item_content', 'SELECT'),
  'service_role retains backend access to both library tables'
);

SELECT * FROM finish();
ROLLBACK;

-- Read-only, deterministic catalog snapshot for checkout idempotency and delivery outbox.
-- No row data, secret values, cron command text, or vault credentials are emitted.
WITH target_tables AS (
  SELECT c.oid, n.nspname, c.relname, c.relrowsecurity
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public'
    AND c.relname IN ('library_orders', 'library_checkout_sessions', 'library_delivery_outbox')
),
target_functions AS (
  SELECT p.oid, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS identity_args
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname IN (
      'enqueue_paid_order_delivery',
      'claim_library_delivery_outbox',
      'finish_library_delivery_outbox',
      'get_tnb_cron_secret'
    )
),
snapshot AS (
  SELECT '01_TABLE_COLUMNS'::text AS section,
         format('%I.%I.%I', t.nspname, t.relname, a.attname) AS object_name,
         jsonb_build_object(
           'type', format_type(a.atttypid, a.atttypmod),
           'not_null', a.attnotnull,
           'default', pg_get_expr(d.adbin, d.adrelid)
         ) AS definition
  FROM target_tables t
  JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum > 0 AND NOT a.attisdropped
  LEFT JOIN pg_attrdef d ON d.adrelid = t.oid AND d.adnum = a.attnum

  UNION ALL
  SELECT '02_RELATIONS', format('%I.%I', t.nspname, t.relname),
    jsonb_build_object(
      'rls_enabled', t.relrowsecurity,
      'constraints', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', c.conname, 'definition', pg_get_constraintdef(c.oid, true)) ORDER BY c.conname)
        FROM pg_constraint c WHERE c.conrelid = t.oid
      ), '[]'::jsonb),
      'indexes', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', i.relname, 'definition', pg_get_indexdef(i.oid)) ORDER BY i.relname)
        FROM pg_index x JOIN pg_class i ON i.oid = x.indexrelid WHERE x.indrelid = t.oid
      ), '[]'::jsonb),
      'policies', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('name', p.policyname, 'command', p.cmd, 'roles', p.roles, 'using', p.qual, 'with_check', p.with_check) ORDER BY p.policyname)
        FROM pg_policies p WHERE p.schemaname = t.nspname AND p.tablename = t.relname
      ), '[]'::jsonb),
      'table_grants', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('grantee', g.grantee, 'privilege', g.privilege_type, 'grantable', g.is_grantable) ORDER BY g.grantee, g.privilege_type)
        FROM information_schema.role_table_grants g
        WHERE g.table_schema = t.nspname AND g.table_name = t.relname
          AND g.grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
      ), '[]'::jsonb)
    )
  FROM target_tables t

  UNION ALL
  SELECT '03_FUNCTIONS', format('%I.%I(%s)', f.nspname, f.proname, f.identity_args),
    jsonb_build_object(
      'definition', pg_get_functiondef(f.oid),
      'security_definer', p.prosecdef,
      'proconfig', p.proconfig,
      'routine_grants', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('grantee', g.grantee, 'privilege', g.privilege_type, 'grantable', g.is_grantable) ORDER BY g.grantee, g.privilege_type)
        FROM information_schema.routine_privileges g
        WHERE g.routine_schema = f.nspname AND g.routine_name = f.proname
          AND g.grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
      ), '[]'::jsonb)
    )
  FROM target_functions f JOIN pg_proc p ON p.oid = f.oid

  UNION ALL
  SELECT '04_TRIGGERS', format('%I.%I', n.nspname, c.relname),
    jsonb_agg(jsonb_build_object('name', tr.tgname, 'definition', pg_get_triggerdef(tr.oid, true)) ORDER BY tr.tgname)
  FROM pg_trigger tr
  JOIN pg_class c ON c.oid = tr.tgrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT tr.tgisinternal AND n.nspname = 'public'
    AND c.relname IN ('library_orders', 'library_checkout_sessions', 'library_delivery_outbox')
  GROUP BY n.nspname, c.relname

  UNION ALL
  SELECT '05_CRON_JOBS', 'cron.job',
    COALESCE(jsonb_agg(jsonb_build_object('jobname', j.jobname, 'schedule', j.schedule, 'active', j.active) ORDER BY j.jobname), '[]'::jsonb)
  FROM cron.job j
  WHERE j.jobname ILIKE '%library%delivery%' OR j.jobname ILIKE '%tnb%'

  UNION ALL
  SELECT '06_VAULT_SECRET_NAMES', 'vault.secrets',
    COALESCE(jsonb_agg(jsonb_build_object('name', s.name) ORDER BY s.name), '[]'::jsonb)
  FROM vault.secrets s
  WHERE s.name = 'TNB_CRON_SECRET'
)
SELECT section || E'\t' || object_name || E'\t' || definition::text
FROM snapshot
ORDER BY section, object_name;

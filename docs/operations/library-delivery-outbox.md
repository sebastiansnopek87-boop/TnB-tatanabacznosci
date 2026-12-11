# Library delivery outbox operations

This guide applies only to the TNB project. It is an operator procedure for the
transactional queue introduced by
`20261129100000_library_delivery_outbox.sql`.

## Event model

A transition from a null `paid_at` to a non-null `paid_at` inserts two rows in
the same database transaction:

- `order_paid`: payment confirmation notification.
- `order_access_delivered` for an account order, or `order_guest_access`
  for a guest order: access-link delivery notification.

The unique constraint on `(order_id, event_key)` makes enqueueing idempotent.
The queue is private to `service_role`; do not grant browser roles access.

## Status meanings

| Status | Meaning | Operator action |
| --- | --- | --- |
| `pending` | Enqueued and waiting for its availability time | No action unless queue age exceeds the normal processing window |
| `processing` | Claimed under a five-minute worker lease | Check worker/cron health if it remains here |
| `retry` | A failure known to have happened before SMTP hand-off | Automatic bounded retry; monitor attempts |
| `sent` | SMTP transport accepted the message and returned successfully | This is not proof of inbox delivery |
| `simulated` | Test mode rendered/logged the message; no live email was sent | Do not report as delivered |
| `skipped` | Delivery was intentionally unnecessary or disabled | Inspect the associated log reason if unexpected |
| `needs_review` | Result may be ambiguous, including SMTP hand-off or an expired worker lease | Investigate before any resend |
| `dead_letter` | Safe pre-SMTP failures exhausted the retry limit | Fix the underlying cause, then use an approved recovery procedure |

A worker lease older than five minutes is moved to `needs_review`, not retried.
This is deliberate: after a worker crash, the SMTP server may already have
accepted the message even if the application did not record the response.

## Read-only monitoring

Queue volume by status and event:

```sql
select event_key, status, count(*) as rows,
       min(created_at) as oldest_created_at,
       max(attempts) as max_attempts
from public.library_delivery_outbox
group by event_key, status
order by event_key, status;
```

Rows requiring investigation:

```sql
select id, order_id, event_key, status, attempts,
       locked_at, locked_by, last_error, created_at, updated_at
from public.library_delivery_outbox
where status in ('needs_review', 'dead_letter')
order by updated_at asc;
```

Queue rows that appear stuck in processing:

```sql
select id, order_id, event_key, attempts, locked_at, locked_by
from public.library_delivery_outbox
where status = 'processing'
  and locked_at < now() - interval '5 minutes'
order by locked_at asc;
```

Cron registration and recent run metadata:

```sql
select jobid, jobname, schedule, active
from cron.job
where jobname = 'tnb-library-delivery-outbox';

-- Activate only after both matching Edge Functions are deployed and tested.
-- Harmonogram utwórz ręcznie dopiero po wdrożeniu i przetestowaniu Edge Function:
-- SELECT cron.schedule('tnb-library-delivery-outbox', '* * * * *',
--   $SELECT net.http_post(
--     url := 'https://pmdfiipontreuclfumdh.supabase.co/functions/v1/tnb-orders',
--     headers := jsonb_build_object('Content-Type','application/json',
--       'Authorization','Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='TNB_CRON_SECRET' LIMIT 1)),
--     body := jsonb_build_object('action','processDeliveryOutbox'),
--     timeout_milliseconds := 110000
--   );$);
```

These queries are observational. Run them against the TNB database only.

## Handling an incident

1. Check the cron registration and Supabase logs for `tnb-orders`.
2. Inspect the matching `email_notification_log` row using the outbox
   `order_id` and the deterministic key `event_key || '-' || order_id`.
3. For `sent`, confirm the recorded provider message ID where available.
   Do not equate SMTP acceptance with inbox placement.
4. For `simulated`, correct the environment/configuration before treating the
   message as a customer delivery.
5. For `needs_review`, establish whether the provider accepted the message
   using provider-side evidence. Do not blindly reset the outbox row or resend.
6. For `dead_letter`, fix the pre-SMTP cause first. Recovery must preserve
   duplicate protection and be recorded in the order event log.
7. If evidence is insufficient to establish whether a message was accepted,
   leave the row in `needs_review` and contact the customer through a separate,
   verified channel before any manual resend.

## Safety constraints

- Never expose outbox rows, checkout redirect URLs, or private delivery payloads
  to `anon` or `authenticated`.
- Never automatically retry an SMTP failure or an unknown result after SMTP
  hand-off.
- Never mark a simulated message as sent.
- Never resolve an ambiguous payment or delivery by creating a second checkout.
- Do not manually edit queue status or invoke the claim/finish RPCs from a
  browser session.
- The cron job must use the TNB Vault secret and the TNB `tnb-orders` function.
  Do not copy its credential or endpoint into another project.


## Production observation — 2026-12-11 (read-only)

The production registration was inspected without changing it. The job remains
active by explicit operator decision.

| Field | Observed value |
| --- | --- |
| Job name | `tnb-library-delivery-outbox` |
| Job ID | `3` |
| Schedule | `* * * * *` (every minute) |
| Active | `true` |
| Target | TNB `tnb-orders` Edge Function |
| Action | `processDeliveryOutbox` |
| Deployed Edge Function | `tnb-orders` v2 |
| Function updated_at | `2026-12-09 08:07:49 UTC` |
| Cron runs recorded | `3421` |
| Failed cron runs recorded | `0` |
| Outbox rows | `0` |
| Orders with non-null `paid_at` | `0` |
| Job creator / registration time | Not established; `cron.job` exposes neither field |

The latest 20 rows in `cron.job_run_details` were all `succeeded`, with
`return_message = '1 row'`. In the preceding 24-hour observation window,
`net._http_response` contained 360 HTTP 200 responses with the worker's
empty-queue result:
`{"claimed":0,"sent":0,"simulated":0,"skipped":0,"needsReview":0}`.
This means the scheduled invocation and worker route responded successfully;
it does not establish that a real paid-order delivery has been exercised.

The deployed v2 source explicitly handles `input.action ===
"processDeliveryOutbox"`, verifies the cron bearer credential, and calls the
outbox worker. No secret value was read or recorded. The job was left active;
no `cron.alter_job` was run.

### Read-only verification queries

Job registration (the command is inspected separately with its Authorization
value redacted before recording):

```sql
select jobid, jobname, schedule, active, username, database
from cron.job
where jobname = 'tnb-library-delivery-outbox';
```

Recent runs and total failures:

```sql
select jobid, status, return_message, start_time, end_time
from cron.job_run_details
where jobid = (
  select jobid from cron.job
  where jobname = 'tnb-library-delivery-outbox'
)
order by start_time desc
limit 20;

select count(*) filter (
         where status not in ('succeeded', 'running')
       ) as failed_runs,
       count(*) as total_runs
from cron.job_run_details
where jobid = (
  select jobid from cron.job
  where jobname = 'tnb-library-delivery-outbox'
);
```

HTTP responses during the preceding 24 hours (response bodies only; no
request headers or personal data):

```sql
select status_code, content_type, content, timed_out, error_msg, created
from net._http_response
where created >= now() - interval '24 hours'
order by created desc;
```

Queue and paid-order counts:

```sql
select status, count(*)
from public.library_delivery_outbox
group by status;

select count(*) as paid_orders
from public.library_orders
where paid_at is not null;
```

The function deployment metadata was read from the Supabase Edge Functions
management API; the deployed source was inspected for the action dispatch.
The cron history and repository history do not establish who registered the
production job or when. The migration deliberately does not create it, and
this runbook says registration must follow Edge Function deployment and
testing. Do not infer the job creator from `cron.job.username`: that is the
execution database role, not an authenticated record of the original actor.

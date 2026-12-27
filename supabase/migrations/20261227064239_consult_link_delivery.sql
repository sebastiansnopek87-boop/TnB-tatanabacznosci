alter table public.consult_bookings
 add column if not exists link_notice uuid,
 add column if not exists link_attempts integer not null default 0,
 add column if not exists reminder_attempts integer not null default 0;
do $$ declare j bigint; begin
 select jobid into j from cron.job where jobname='tnb-consult-reminders';
 if j is not null then perform cron.alter_job(j,schedule:='* * * * *'); end if;
exception when undefined_table or invalid_schema_name then null;
end $$;

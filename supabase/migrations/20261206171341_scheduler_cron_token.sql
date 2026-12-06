-- Gives the pg_cron jobs their own token. The edge functions accept only the exact
-- SUPABASE_SERVICE_ROLE_KEY they run with, and the vault copy ai-stats-ingest-service-role is a valid
-- service-role JWT but not that exact key, so the 2026-12-06 17:00 UTC ingest run was refused with 401.
--
-- The jobs keep sending that JWT in Authorization, which the gateway's verify_jwt check needs, and now
-- also send the token from the vault secret ai-stats-cron-token in x-cron-token. The functions hold
-- only its SHA-256, as the edge function secret AI_STATS_CRON_TOKEN_SHA256, set separately to the
-- digest this query prints (see "Who can call it" in docs/operations/database-storage.md):
--   select encode(extensions.digest(decrypted_secret, 'sha256'), 'hex')
--   from vault.decrypted_secrets where name = 'ai-stats-cron-token';
do $$
declare
  job record;
  token_header constant text := $h$'Content-Type', 'application/json',
    'x-cron-token', (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'ai-stats-cron-token'
      order by created_at desc
      limit 1
    ),$h$;
begin
  if not exists (select 1 from vault.secrets where name = 'ai-stats-cron-token') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'ai-stats-cron-token',
      'Scheduler token for the AI Stats edge functions, sent as x-cron-token. The functions hold only its SHA-256.'
    );
  end if;

  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  for job in
    select jobid, command from cron.job
    where jobname in ('ingest_artificialanalysis_every_12h', 'archive-aa-fetch-payloads')
      and command not like '%x-cron-token%'
  loop
    if job.command not like '%''Content-Type'', ''application/json'',%' then
      raise exception 'cron job % has an unexpected command', job.jobid;
    end if;
    perform cron.alter_job(
      job.jobid,
      command := replace(job.command, '''Content-Type'', ''application/json'',', token_header)
    );
  end loop;
end;
$$;

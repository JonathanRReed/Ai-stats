-- NOT APPLIED. Review before applying; see "Full backups" in docs/operations/database-storage.md.
-- Requires the ai-dex-backup function from the same revision (done markers, exact-key auth, pruning)
-- to be deployed first, and the auth probe in that doc to return 400, not 401, with the vault token.
--
-- Weekly full backup of every public and private table into the private ai-dex-backup bucket:
--   Sunday 05:31 UTC  ai-dex-backup-export  schema dump plus one export chain per table, run id = UTC date
--   Sunday 07:41 UTC  ai-dex-backup-verify  verifies every chunk of that run, then, only if the run is
--                                           complete, every chunk verified and every table unchanged
--                                           since the start, keeps the newest 4 runs
-- Both send the same credentials as the Artificial Analysis and archive cron jobs: the vault-held
-- service-role JWT for the gateway and the scheduler token ai-stats-cron-token in x-cron-token.
-- Every table except private.backup_manifest is exported, whatever its primary key; a table without one
-- fails its export and keeps the run from counting as complete. The kickoff records the run's starting
-- snapshot (pg_snapshot_xmin) and each table's write counters, and each table's done marker says whether
-- the table stayed unchanged since then. 05:31 falls after the 04:17 share purge and the 05:00 ingest
-- and well before the 09:00 ingest and 09:23 archive, the scheduled jobs that write these tables. A cache
-- refreshed on demand during the run marks that table changed, and the run then is not pruned from.
-- Chunks are 500 rows, except aa_fetches at 12, which keeps each call small.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron')
    or not exists (select 1 from pg_extension where extname = 'pg_net')
  then
    return;
  end if;
  if not exists (select 1 from cron.job where jobname = 'ai-dex-backup-export') then
    perform cron.schedule(
      'ai-dex-backup-export',
      '31 5 * * 0',
      $job$
with run as (
  select to_char(now() at time zone 'utc', 'YYYY-MM-DD') as id,
    pg_snapshot_xmin(pg_current_snapshot())::text as snapshot_xmin
), calls as (
  select jsonb_build_object('mode', 'schema', 'run', run.id) as body from run
  union all
  select jsonb_build_object(
    'mode', 'export', 'run', run.id, 'schema', n.nspname, 'table', c.relname, 'chain', true,
    'limit', case when n.nspname = 'public' and c.relname = 'aa_fetches' then 12 else 500 end,
    'snapshot_xmin', run.snapshot_xmin,
    'changes_at_start', coalesce(s.n_tup_ins + s.n_tup_upd + s.n_tup_del, 0)
  )
  from run, pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  left join pg_stat_user_tables s on s.relid = c.oid
  where c.relkind = 'r' and n.nspname in ('public', 'private')
    and not (n.nspname = 'private' and c.relname = 'backup_manifest')
)
select net.http_post(
  url := 'https://bgbqdzmgxkwstjihgeef.supabase.co/functions/v1/ai-dex-backup',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-token', (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'ai-stats-cron-token'
      order by created_at desc
      limit 1
    ),
    'Authorization', 'Bearer ' || (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'ai-stats-ingest-service-role'
      order by created_at desc
      limit 1
    )
  ),
  body := calls.body,
  timeout_milliseconds := 120000
)
from calls;
$job$
    );
  end if;
  if not exists (select 1 from cron.job where jobname = 'ai-dex-backup-verify') then
    perform cron.schedule(
      'ai-dex-backup-verify',
      '41 7 * * 0',
      $job$
select net.http_post(
  url := 'https://bgbqdzmgxkwstjihgeef.supabase.co/functions/v1/ai-dex-backup',
  headers := jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-token', (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'ai-stats-cron-token'
      order by created_at desc
      limit 1
    ),
    'Authorization', 'Bearer ' || (
      select decrypted_secret
      from vault.decrypted_secrets
      where name = 'ai-stats-ingest-service-role'
      order by created_at desc
      limit 1
    )
  ),
  body := jsonb_build_object(
    'mode', 'verify', 'run', to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
    'offset', 0, 'chain', true, 'prune', true, 'keep', 4
  ),
  timeout_milliseconds := 120000
);
$job$
    );
  end if;
end;
$$;

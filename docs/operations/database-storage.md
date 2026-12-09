# Ai-dex database storage

The Ai-dex project runs on the Supabase free plan, which caps each project database at 500 MB. Migration `20261125172100_drop_unused_benchmark_observation_indexes` also drops three `benchmark_observations` indexes that no query uses (about 200 MB).

## Benchmark observations

Artificial Analysis rows that follow the standard shape are stored once per run of identical values:

- `benchmark_observation_series`: one row per model, benchmark version and source key prefix.
- `benchmark_observation_metadata`: each distinct metadata object, without its `observed_at` field.
- `benchmark_observation_runs`: one row per run of identical value, source URL and metadata, with the id, `observed_at` and `ingested_at` of every observation in arrays.

A `before insert` trigger on `benchmark_observations` folds new standard rows into their run, so `scripts/sync-intelligence-data.mjs` keeps upserting as before. Rows that are not a plain append stay in `benchmark_observations`: other sources, rows that do not match the standard key and metadata format, and out-of-order rows. A re-send of a folded key with a changed value is stored as a plain row with the original id and `ingested_at`, which is what the upsert would have left, and the original stays in its run.

Read every observation from `benchmark_observation_history_v1`. `latest_benchmark_observations_v1` reads both tables and returns the same rows as before.

Migration `20261125173057_store_unchanged_aa_observations_once` folds the existing rows. It checks that every folded row rebuilds exactly before it deletes the plain copy, and a failed check rolls the whole fold back. Run it outside the benchmark sync (37 minutes past 1, 7, 13 and 19 UTC). Postgres only returns the freed space to the plan after a rewrite, so run this afterwards, on its own:

```sql
vacuum full public.benchmark_observations;
```

`scripts/aa-observation-folding.test.ts` checks the history view against a control table that gets the same upserts without the trigger.

## Artificial Analysis fetch payloads

`archive-aa-fetches` moves `data` and `raw` from `aa_fetches` rows older than a day into the private `aa-fetch-archive` bucket. It uploads the payload, downloads it again and compares the SHA-256 before it clears the columns. The newest successful language fetch always stays inline because `scripts/build-intelligence-input.mjs` reads it. The cron job `archive-aa-fetch-payloads` runs it four times a day, six rows a run. It accepts only the exact service-role key, the same check as `ai-dex-backup` (see [Who can call it](#who-can-call-it)). For a backlog, call it repeatedly with `{"limit": 6}` until `remaining` is 0, then run `vacuum full public.aa_fetches;`.

Each archived row keeps `payload_object_path`, `payload_sha256` and `payload_bytes`. The object is gzipped JSON:

```json
{"data": ..., "raw": ..., "data_is_sql_null": false, "raw_is_sql_null": false}
```

To restore a row, download the object, check its SHA-256 against `payload_sha256`, then set `data` and `raw` from it (SQL `null` where the flag is true) and clear the four `payload_*` columns in the same update.

## Source snapshot retention

`supabase/migrations/20261209190000_prune_source_snapshots.sql` has not been applied. It schedules pruning daily at 03:50 UTC. For each source, the function keeps the active cache row, the three most recently published other rows, and every row created, fetched or published in the last seven days. Pruning takes the same per-source advisory lock as staging and promotion.

1. Record the counts and sizes below. Take a verified backup before applying the migration. A direct backup of the affected table avoids loading large chunks into the backup Edge Function:

   ```sh
   pg_dump --format=custom --table=private.source_snapshots --file=source-snapshots.dump "$PROD_DB_URL"
   pg_restore --data-only --file=/dev/null source-snapshots.dump
   ```

   Both commands should exit successfully. Keep the dump with the change record.
2. Apply the retention migration as the database owner. Verify that the following query returns one active job with schedule `50 3 * * *`:

   ```sql
   select jobname, schedule, active from cron.job where jobname = 'prune-source-snapshots';
   ```
3. From an owner session, run `select * from private.prune_source_snapshots();` once. It returns the deleted row count and stored payload bytes per source. Run the measurements again. The December 9, 2026 sample would remove 481 of 556 rows and leave 75 rows with 23.2 MB of payload, down from 167.1 MB.
4. In a quiet window, run `vacuum full private.source_snapshots;` as a standalone statement. It takes an exclusive table lock. Expect `VACUUM`, then recheck relation and database size. Daily pruning lets Postgres reuse space without further table rewrites.

```sql
select source_key, count(*) as rows, sum(pg_column_size(payload)) as payload_bytes
from private.source_snapshots
group by rollup (source_key)
order by source_key nulls last;

select pg_total_relation_size('private.source_snapshots') as relation_bytes,
       pg_database_size(current_database()) as database_bytes;
```

To roll back a source, choose a known-good retained row and restore its payload and pointer in one reviewed transaction. Take `pg_advisory_xact_lock(hashtextextended(source_key, 0))` for that source before reading or changing the pointer. Keep the original observation and fetch timestamps. The promotion RPC rejects older evidence. For a pruned row, recover it from the backup into private history and restore the pointer in the same transaction so pruning cannot remove the restored row.

## Full backups

`ai-dex-backup` writes every `public` and `private` table to the private `ai-dex-backup` bucket as gzipped NDJSON, one `to_jsonb` row per line, plus `schema.json.gz` with columns, constraints, indexes, views, functions, triggers, policies, sequences and cron jobs. `private.backup_manifest` records the row count and SHA-256 of each chunk, and the `verify` mode downloads each chunk and checks both. Call it with the service-role token from SQL through `net.http_post`, one chunk per call, passing the `next` object of each export result as the following call's body:

```json
{"mode": "export", "run": "2026-12-06", "schema": "public", "table": "aa_fetches", "limit": 12, "snapshot_xmin": "73994", "changes_at_start": 60}
{"mode": "verify", "run": "2026-12-06", "offset": 0}
```

Add `"chain": true` to let each call start the next one itself. Run ids must start with a `YYYY-MM-DD` date. Every table except `private.backup_manifest` is exported, whatever its primary key: the export pages through all key columns in order, so composite keys such as `benchmark_observation_runs (series_id, first_observed_at)` work. Key columns may be `bigint`, `integer`, `smallint`, `uuid`, `text`, `boolean` or `timestamptz`; a table with another key type, or no primary key, fails its export and keeps the run from counting as complete. When a table's last chunk is stored, the export mode also writes `<run>/_done/<schema>.<table>.json`.

### One consistent snapshot

Chunks are read over several minutes, so the run proves instead that no table changed while it ran. The kickoff records, in one statement, the oldest transaction still running (`snapshot_xmin`) and each table's insert, update and delete count from `pg_stat_user_tables` (`changes_at_start`), and every export call of the run carries both. When a table's last chunk is stored, its done marker records whether the table is unchanged: no row version newer than `snapshot_xmin`, the same row count as was exported, and the same write count. Postgres publishes write counts a few seconds late, so the verify pass reads them again and requires each table's count to still equal its start. If all of that holds, every chunk shows its table as it was when the run started, and the tables together are one consistent snapshot. A table that changed is named in the verify result and nothing is pruned; the backup is still there, but restore it knowing that table may not match the others.

To run a backup by hand, run the export job's SQL from `supabase/migrations/20261204120000_schedule_ai_dex_backup.sql` as it stands, so every call starts from the same snapshot. Export calls without `snapshot_xmin` and `changes_at_start` are refused.

### Who can call it

The function accepts only `Authorization: Bearer <key>` where the key is exactly the `SUPABASE_SERVICE_ROLE_KEY` it runs with, compared in constant time (`supabase/functions/_shared/service-caller.ts`, shared with `archive-aa-fetches` and `ingest-artificialanalysis`). It never decodes token claims, so a forged token that says `role: service_role` is refused, and a missing key refuses everyone. `supabase/config.toml` pins `verify_jwt = true` for all three functions so the gateway's signature check stays on as a second layer. Each function imports `../_shared/service-caller.ts`: `supabase functions deploy <name>` bundles it, and any other deploy path must upload that file with the function.

The cron jobs below, `archive-aa-fetch-payloads` and the Artificial Analysis ingestion job all send the vault secret `ai-stats-ingest-service-role`. Before scheduling, and before deploying this check to the other two functions, confirm it is that exact key; every function in the project gets the same `SUPABASE_SERVICE_ROLE_KEY`, so this one probe covers all three. This probe changes nothing; `400` with `unknown mode` means the key matches, `401` means the scheduled calls would be refused:

```sql
select net.http_post(
  url := 'https://bgbqdzmgxkwstjihgeef.supabase.co/functions/v1/ai-dex-backup',
  headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (
    select decrypted_secret from vault.decrypted_secrets
    where name = 'ai-stats-ingest-service-role' order by created_at desc limit 1)),
  body := '{"mode": "probe"}'::jsonb
);
-- a few seconds later
select status_code, content from net._http_response order by created desc limit 1;
```

### Retention

A verify call with `"prune": true` prunes when it reaches the end of the manifest, and only if the run is a complete, verified backup: at least one chunk, every chunk `verify_ok`, `schema.json.gz` present, a done marker for every `public` and `private` table except `private.backup_manifest`, and every table unchanged since the run's one starting snapshot (see above). It then keeps the newest `keep` runs (default 4, at most 52), removes every object of the older runs from the bucket and deletes their manifest rows. The run being verified is always kept, so at least one complete backup survives any prune. Objects outside a dated run prefix are never touched. The decision is the pure function `planRetention` in `supabase/functions/ai-dex-backup/retention.ts`; `scripts/ai-dex-backup.test.ts` covers it and the wiring.

The run of 2026-11-21 has no done markers, so it never counts as complete itself, but it is pruned once newer runs fill the `keep` slots.

### Schedule (not applied)

`supabase/migrations/20261204120000_schedule_ai_dex_backup.sql` adds two cron jobs, and has not been applied:

- `ai-dex-backup-export`, Sundays 05:31 UTC: the schema dump plus one export chain per table, 500 rows a chunk (12 for `aa_fetches`), run id = the UTC date. 05:31 comes after the 04:17 share purge and the 05:00 ingest and well before the 09:00 ingest and the 09:23 archive, so no scheduled job writes during the run. A run took about 10 minutes on 2026-11-21.
- `ai-dex-backup-verify`, Sundays 07:41 UTC: verifies that run with `"prune": true, "keep": 4`.

If the exports have not finished by 07:41, the run counts as incomplete and nothing is pruned; rerun the verify call by hand once they have. Deploy the function from the same revision and run the probe above before applying it. Check the outcome in the function logs, which print `{"run": ..., "retention": ...}` at the end of each verify pass, or with:

```sql
select run_id, count(*) as chunks, count(*) filter (where verify_ok) as verified, sum(row_count) as rows
from private.backup_manifest group by run_id order by run_id desc;
```

## Restore drill

Restore one run into a local Supabase stack (or a scratch project) and prove it matches the backup. Never point the target at the production project. Production is only read: the bucket, the manifest and a schema-only dump.

Tools: Supabase CLI, `psql`, `jq`, `gunzip`, `sha256sum`. `PROD_DB_URL` is the production connection string; keep it in the local environment only.

1. Pick the newest complete run (all chunks verified, see the query above) and download it:

   ```sh
   export RUN=2026-12-06 PGTZ=UTC
   mkdir -p ~/ai-dex-restore && cd ~/ai-dex-restore
   supabase link --project-ref bgbqdzmgxkwstjihgeef
   supabase storage cp -r "ss:///ai-dex-backup/$RUN" "./$RUN" --experimental
   ls "$RUN"   # expect schema.json.gz, _done and one <schema>.<table> folder per table
   jq -r '"\(.snapshot_xmin) \(.consistent)"' "$RUN"/_done/*.json | sort -u   # expect exactly one line, ending in true
   ```

   More than one line means the tables started from different snapshots or one changed during the run; `jq . "$RUN"/_done/*.json` names which.

2. Check every chunk against the manifest. Any output line is a failure:

   ```sh
   psql "$PROD_DB_URL" -c "\copy (select object_path, row_count, sha256_raw from private.backup_manifest where run_id = '$RUN' order by object_path) to 'manifest.csv' csv"
   while IFS=, read -r path rows sha; do
     [ "$(gunzip -c "$path" | sha256sum | cut -d' ' -f1)" = "$sha" ] || echo "SHA MISMATCH $path"
     [ "$(gunzip -c "$path" | wc -l)" -eq "$rows" ] || echo "ROW MISMATCH $path"
   done < manifest.csv
   ```

3. Start an empty target and give it the schema. Run this in a scratch folder, not in this repository, so `supabase start` does not apply this repository's migrations:

   ```sh
   mkdir -p ~/ai-dex-restore/stack && cd ~/ai-dex-restore/stack
   supabase init && supabase start
   export TARGET=postgresql://postgres:postgres@127.0.0.1:54322/postgres
   case "$TARGET" in *bgbqdzmgxkwstjihgeef*) echo "target is production, stop"; exit 1;; esac
   cd ~/ai-dex-restore
   supabase db dump --db-url "$PROD_DB_URL" --schema public,private -f schema.sql
   psql "$TARGET" -v ON_ERROR_STOP=1 -f schema.sql
   ```

   If production itself is gone, build the schema from this repository's SQL instead (`supabase/*.sql`, then `supabase/migrations/` in order) and use step 6 to see what differs from `schema.json.gz`.

4. Load every table. `session_replication_role = replica` turns off triggers (the `benchmark_observations` fold trigger must not run again) and foreign key checks during the load. The CSV quote and delimiter are control characters that never appear in the NDJSON, so the JSON is read byte for byte:

   ```sh
   for dir in "$RUN"/*.*/; do
     t=$(basename "$dir")
     psql "$TARGET" -v ON_ERROR_STOP=1 <<SQL
   set session_replication_role = replica;
   create temp table _restore (j jsonb);
   \copy _restore (j) from program 'gunzip -c $dir*.ndjson.gz' with (format csv, quote e'\x01', delimiter e'\x02')
   insert into $t overriding system value select (jsonb_populate_record(null::$t, j)).* from _restore;
   SQL
   done
   gunzip -c "$RUN/schema.json.gz" | jq -r '.sequences[]? | select(.last_value != null) | "select setval(\u0027\(.schema).\(.name)\u0027, \(.last_value));"' | psql "$TARGET" -v ON_ERROR_STOP=1
   ```

   A table with a generated column fails here; leave that column out of the insert list for that table.

5. Compare the data. Each table is read back in primary key order, every key column in turn, as `to_jsonb` text, which is exactly what the export wrote, so the hashes must match. Any output line is a failure:

   ```sh
   for dir in "$RUN"/*.*/; do
     t=$(basename "$dir")
     pk=$(psql "$TARGET" -Atc "select string_agg(format('t.%I', a.attname), ', ' order by k.ord) from pg_index i cross join lateral unnest(i.indkey::int2[]) with ordinality k(attnum, ord) join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum where i.indisprimary and i.indrelid = '$t'::regclass")
     want=$(gunzip -c "$dir"*.ndjson.gz | sha256sum | cut -d' ' -f1)
     got=$(psql "$TARGET" -Atc "select to_jsonb(t)::text from $t t order by $pk" | sha256sum | cut -d' ' -f1)
     [ "$want" = "$got" ] || echo "DATA MISMATCH $t"
   done
   ```

   On a mismatch, compare `sort`ed output of both sides: if those match, only the text key order differs (a collation difference), not the data.

6. Compare the schema with what the backup recorded:

   ```sh
   gunzip -c "$RUN/schema.json.gz" | jq -r '.columns[] | "\(.schema).\(.table).\(.column) \(.type)"' | sort > backup-columns.txt
   psql "$TARGET" -Atc "select table_schema || '.' || table_name || '.' || column_name || ' ' || data_type from information_schema.columns where table_schema in ('public', 'private')" | sort > restored-columns.txt
   diff backup-columns.txt restored-columns.txt
   ```

   Also check that every table in `schema.json.gz` under `row_counts_at_capture` has a folder in the run, except `private.backup_manifest`, which the export skips.

7. Record the date, run id, how long each step took and every mismatch in the change record, then `supabase stop --no-backup` in the stack folder and delete `~/ai-dex-restore`.

-- Applied to Ai-dex on 2026-12-09 as version 20261209225715, after backup run
-- 2026-12-09-source-snapshots. See "Source snapshot retention" in
-- docs/operations/database-storage.md.
create function private.prune_source_snapshots()
returns table(source_key text, removed_rows bigint, removed_payload_bytes bigint)
language plpgsql security invoker set search_path = '' as $$
declare
  source text;
  cutoff timestamptz := pg_catalog.now() - interval '7 days';
begin
  for source in
    select distinct s.source_key from private.source_snapshots s order by s.source_key
  loop
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(source, 0));
    return query
      with active as (
        select c.snapshot_id from public.source_snapshot_cache c
      ), rollback_rows as (
        select s.id
        from private.source_snapshots s
        where s.source_key = source and s.status = 'published'
          and s.id not in (select a.snapshot_id from active a)
        order by s.published_at desc nulls last, s.id desc
        limit 3
      ), removed as (
        delete from private.source_snapshots s
        where s.source_key = source
          and greatest(s.created_at, s.fetched_at, s.published_at) < cutoff
          and s.id not in (select a.snapshot_id from active a)
          and s.id not in (select r.id from rollback_rows r)
        returning pg_catalog.pg_column_size(s.payload) as payload_bytes
      )
      select source, count(*), coalesce(sum(r.payload_bytes), 0) from removed r;
  end loop;
end;
$$;

revoke all on function private.prune_source_snapshots() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_catalog.pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'prune-source-snapshots',
      '50 3 * * *',
      'select * from private.prune_source_snapshots()'
    );
  end if;
end;
$$;

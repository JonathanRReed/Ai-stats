import { expect, test } from 'bun:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('prunes old snapshots while keeping active, recent and rollback evidence', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema private;
      create table public.intelligence_sources (source_key text primary key);
      insert into public.intelligence_sources values ('main'), ('small');
    `);
    await db.exec(await readFile('supabase/migrations/20261002032322_validated_source_snapshots.sql', 'utf8'));
    await db.exec(await readFile('supabase/migrations/20261209190000_prune_source_snapshots.sql', 'utf8'));
    await db.transaction(async tx => {
      await tx.exec(`
        insert into private.source_snapshots
          (source_key, content_hash, payload, record_count, created_at, fetched_at, published_at, status)
        select source, repeat(hash, 64), jsonb_build_object('name', name), 1,
          now() - created * interval '1 day', now() - fetched * interval '1 day',
          now() - published * interval '1 day', case when published is null then 'staged' else 'published' end
        from (values
          ('main',  'a', 'active',             90, 90, 90),
          ('main',  'b', 'recently-published', 70, 70,  1),
          ('main',  'c', 'second-published',    8,  8,  8),
          ('main',  'd', 'older-id-tie',        9,  9,  9),
          ('main',  'e', 'newer-id-tie',        9,  9,  9),
          ('main',  'f', 'recently-created',    6, 30, null),
          ('main',  '0', 'recently-fetched',   30,  6, null),
          ('main',  '1', 'at-cutoff',           7,  7, null),
          ('main',  '2', 'expired-stage',      30, 30, null),
          ('small', '3', 'one',                20, 20, 20),
          ('small', '4', 'two',                30, 30, 30)
        ) as fixture(source, hash, name, created, fetched, published);
        insert into public.source_snapshot_cache
          (source_key, snapshot_id, content_hash, fetched_at, published_at, payload, record_count)
        select source_key, id, content_hash, fetched_at, published_at, payload, record_count
        from private.source_snapshots where payload->>'name' = 'active';
      `);
      const bytes = await tx.query<{ bytes: number }>(`
        select sum(pg_column_size(payload)) as bytes from private.source_snapshots
        where payload->>'name' in ('older-id-tie', 'expired-stage')
      `);
      const prune = `
        select source_key, removed_rows, removed_payload_bytes from private.prune_source_snapshots()
        order by source_key
      `;
      expect((await tx.query(prune)).rows).toEqual([
        { source_key: 'main', removed_rows: 2, removed_payload_bytes: bytes.rows[0].bytes },
        { source_key: 'small', removed_rows: 0, removed_payload_bytes: 0 },
      ]);
      const remaining = await tx.query<{ name: string }>(`
        select payload->>'name' as name from private.source_snapshots order by source_key, name
      `);
      expect(remaining.rows.map(row => row.name)).toEqual([
        'active', 'at-cutoff', 'newer-id-tie', 'recently-created', 'recently-fetched',
        'recently-published', 'second-published', 'one', 'two',
      ]);
      expect((await tx.query(prune)).rows).toEqual([
        { source_key: 'main', removed_rows: 0, removed_payload_bytes: 0 },
        { source_key: 'small', removed_rows: 0, removed_payload_bytes: 0 },
      ]);
    });
  } finally {
    await db.close();
  }
}, 20000);

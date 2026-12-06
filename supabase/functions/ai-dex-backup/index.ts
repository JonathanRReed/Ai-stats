import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import postgres from "npm:postgres@3.4.5";
import { createClient } from "npm:@supabase/supabase-js@2";
import { CRON_TOKEN_HEADER, isAuthorizedCaller } from "../_shared/service-caller.ts";
import {
  doneMarkerPath,
  EXCLUDED_TABLES,
  isRunId,
  missingFromRun,
  parseKeepRuns,
  planRetention,
  schemaDumpPath,
  snapshotProblems,
  type DoneMarker,
} from "./retention.ts";

// Exports every public and private table to the private ai-dex-backup bucket as gzipped NDJSON
// (one to_jsonb row per line) and verifies each object against private.backup_manifest.
// Only the exact service-role key or the scheduler's token is accepted (see ../_shared/service-caller.ts); verify_jwt stays on too.
// A verify pass with "prune": true that finds the run complete and fully verified then deletes all but
// the newest "keep" runs (see retention.ts).
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const BUCKET = "ai-dex-backup";
const SCHEMAS = ["public", "private"];
const SELF = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ai-dex-backup`;
const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { prepare: false, max: 1, idle_timeout: 5 });
const storage = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
}).storage;

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha256 = async (bytes: Uint8Array<ArrayBuffer>) => hex(await crypto.subtle.digest("SHA-256", bytes));
async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// Forwards the caller's own credentials, so a chain started by the scheduler token keeps it.
function chainNext(incoming: Headers, body: unknown) {
  const headers: Record<string, string> = { Authorization: incoming.get("Authorization") ?? "", "Content-Type": "application/json" };
  const cronToken = incoming.get(CRON_TOKEN_HEADER);
  if (cronToken) headers[CRON_TOKEN_HEADER] = cronToken;
  EdgeRuntime.waitUntil(
    fetch(SELF, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }).then((r) => r.text()).catch(() => undefined),
  );
}

type KeyColumn = { col: string; type: string };

// Every primary key column, in key order. Tables without a primary key cannot be paged and fail here,
// which leaves them without a done marker so the run never counts as complete.
async function tableInfo(schema: string, table: string): Promise<KeyColumn[]> {
  if (!SCHEMAS.includes(schema)) throw new Error("schema not allowed");
  if (EXCLUDED_TABLES.includes(`${schema}.${table}`)) throw new Error(`${schema}.${table} is not exported`);
  const rows = await sql`
    select a.attname as col, format_type(a.atttypid, a.atttypmod) as type
    from pg_index i
    join pg_class c on c.oid = i.indrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indisprimary and n.nspname = ${schema} and c.relname = ${table} and c.relkind = 'r'
    order by k.ord`;
  if (rows.length === 0) throw new Error(`no primary key for ${schema}.${table}`);
  return rows as unknown as KeyColumn[];
}

const KEY_TYPES = ["bigint", "integer", "smallint", "uuid", "text", "boolean", "timestamp with time zone"];

// The value is bound as text first. Bound straight to a timestamptz parameter, postgres.js would turn
// it into a JavaScript Date and drop the microseconds, and the page would repeat its boundary row.
function castKey(type: string, value: string) {
  const v = sql`cast(${value} as text)`;
  switch (type) {
    case "bigint": return sql`cast(${v} as bigint)`;
    case "integer": return sql`cast(${v} as integer)`;
    case "smallint": return sql`cast(${v} as smallint)`;
    case "uuid": return sql`cast(${v} as uuid)`;
    case "text": return sql`cast(${v} as text)`;
    case "boolean": return sql`cast(${v} as boolean)`;
    case "timestamp with time zone": return sql`cast(${v} as timestamptz)`;
  }
  throw new Error(`unsupported key type ${type}`);
}

const list = (parts: unknown[]) => parts.reduce((acc, part) => sql`${acc}, ${part}`);

// A single-column key travels as a string, as before; a composite key as an array of strings.
function parseAfter(value: unknown, columns: number): string[] | null {
  if (value === undefined || value === null) return null;
  const key = Array.isArray(value) ? value : [value];
  if (key.length !== columns || !key.every((v) => typeof v === "string")) {
    throw new Error(`after must hold ${columns} key value${columns === 1 ? "" : "s"}`);
  }
  return key as string[];
}
const encodeKey = (key: string[] | null) => (key === null ? null : key.length === 1 ? key[0] : JSON.stringify(key));

function parseStart(b: any) {
  if (typeof b.snapshot_xmin !== "string" || !/^\d+$/.test(b.snapshot_xmin)) {
    throw new Error("snapshot_xmin must be the run's pg_snapshot_xmin as text");
  }
  const changes = b.changes_at_start;
  if (!(typeof changes === "number" && Number.isSafeInteger(changes) && changes >= 0) && !(typeof changes === "string" && /^\d+$/.test(changes))) {
    throw new Error("changes_at_start must be the table's insert, update and delete count when the run started");
  }
  return { snapshotXmin: b.snapshot_xmin as string, changesAtStart: String(changes) };
}

// The run starts from one moment: the kickoff records the oldest transaction still running then
// (snapshot_xmin) and each table's write counters. A table is unchanged since that moment when no
// row version is newer than snapshot_xmin, its write counters have not moved, and it still holds
// exactly the rows exported. Then every chunk, whenever it was read, shows the table as it was at the
// start, so all tables of the run together form one consistent snapshot.
async function checkUnchanged(schema: string, table: string, start: ReturnType<typeof parseStart>, exportedRows: string) {
  const startXid = (BigInt(start.snapshotXmin) % 4294967296n).toString();
  const [rows] = await sql`
    select count(*)::text as total,
      count(*) filter (where age(t.xmin) <= age(cast(${startXid} as xid)))::text as newer
    from ${sql(schema)}.${sql(table)} t`;
  const [stats] = await sql`
    select (n_tup_ins + n_tup_upd + n_tup_del)::text as changes
    from pg_stat_user_tables where schemaname = ${schema} and relname = ${table}`;
  const problems: string[] = [];
  if (rows.newer !== "0") problems.push(`${rows.newer} rows written after the start`);
  if (rows.total !== exportedRows) problems.push(`${rows.total} rows now, ${exportedRows} exported`);
  if (!stats) problems.push("no write counters");
  else if (stats.changes !== start.changesAtStart) problems.push(`write counter ${start.changesAtStart} to ${stats.changes}`);
  return { consistent: problems.length === 0, note: problems.join(", ") || undefined };
}

async function markTableDone(run: string, schema: string, table: string, chunks: number, start: ReturnType<typeof parseStart>) {
  const [sum] = await sql`
    select coalesce(sum(row_count), 0)::text as rows from private.backup_manifest
    where run_id = ${run} and schema_name = ${schema} and table_name = ${table} and chunk < ${chunks}`;
  const check = await checkUnchanged(schema, table, start, sum.rows);
  const marker = {
    run, schema, table, chunks, rows: Number(sum.rows), snapshot_xmin: start.snapshotXmin,
    changes_at_start: start.changesAtStart, consistent: check.consistent, note: check.note, finished_at: new Date().toISOString(),
  };
  const body = new TextEncoder().encode(JSON.stringify(marker));
  const { error } = await storage.from(BUCKET).upload(doneMarkerPath(run, schema, table), body, {
    contentType: "application/json",
    upsert: true,
  });
  if (error) throw new Error(`upload failed: ${error.message}`);
  return check;
}

async function exportChunk(b: any) {
  const { run, schema, table, limit } = b;
  if (!isRunId(run)) throw new Error("run must start with a YYYY-MM-DD date");
  const start = parseStart(b);
  const chunk: number = b.chunk ?? 0;
  const key = await tableInfo(schema, table);
  for (const k of key) if (!KEY_TYPES.includes(k.type)) throw new Error(`unsupported key type ${k.type}`);
  const after = parseAfter(b.after, key.length);
  const cols = key.map((k) => sql`t.${sql(k.col)}`);
  const where = after === null ? sql`true` : sql`(${list(cols)}) > (${list(key.map((k, i) => castKey(k.type, after[i])))})`;
  const rows = await sql`
    select array[${list(key.map((k) => sql`t.${sql(k.col)}::text`))}] as k, to_jsonb(t)::text as j
    from ${sql(schema)}.${sql(table)} t
    where ${where}
    order by ${list(cols)}
    limit ${limit}`;
  if (rows.length === 0) {
    return { done: true, rows: 0, ...(await markTableDone(run, schema, table, chunk, start)) };
  }
  const raw = new TextEncoder().encode(rows.map((r) => r.j).join("\n") + "\n");
  const sha = await sha256(raw);
  const gz = await pipe(raw, new CompressionStream("gzip"));
  const path = `${run}/${schema}.${table}/${String(chunk).padStart(5, "0")}.ndjson.gz`;
  const { error } = await storage.from(BUCKET).upload(path, gz, { contentType: "application/gzip", upsert: true });
  if (error) throw new Error(`upload failed: ${error.message}`);
  const lastKey = rows[rows.length - 1].k as string[];
  await sql`
    insert into private.backup_manifest
      (run_id, schema_name, table_name, chunk, after_key, last_key, row_count, raw_bytes, gz_bytes, sha256_raw, object_path)
    values (${run}, ${schema}, ${table}, ${chunk}, ${encodeKey(after)}, ${encodeKey(lastKey)}, ${rows.length}, ${raw.byteLength}, ${gz.byteLength}, ${sha}, ${path})
    on conflict (run_id, schema_name, table_name, chunk) do update set
      after_key = excluded.after_key, last_key = excluded.last_key, row_count = excluded.row_count,
      raw_bytes = excluded.raw_bytes, gz_bytes = excluded.gz_bytes, sha256_raw = excluded.sha256_raw,
      object_path = excluded.object_path, created_at = now(), verified_at = null, verify_ok = null, verify_note = null`;
  const next = { ...b, chunk: chunk + 1, after: key.length === 1 ? lastKey[0] : lastKey };
  if (rows.length < limit) {
    return { done: true, rows: rows.length, ...(await markTableDone(run, schema, table, chunk + 1, start)) };
  }
  return { done: false, rows: rows.length, next };
}

async function verifyOne(b: any) {
  const offset: number = b.offset ?? 0;
  const [m] = await sql`
    select * from private.backup_manifest where run_id = ${b.run}
    order by schema_name, table_name, chunk offset ${offset} limit 1`;
  if (!m) return { done: true };
  let ok = false;
  let note = "";
  const { data, error } = await storage.from(BUCKET).download(m.object_path);
  if (error || !data) {
    note = `download failed: ${error?.message ?? "no data"}`;
  } else {
    const gz = new Uint8Array(await data.arrayBuffer());
    const raw = await pipe(gz, new DecompressionStream("gzip"));
    const sha = await sha256(raw);
    let lines = 0;
    for (let i = 0; i < raw.length; i++) if (raw[i] === 10) lines++;
    ok = sha === m.sha256_raw && lines === m.row_count && gz.byteLength === Number(m.gz_bytes);
    note = `sha ${sha === m.sha256_raw ? "match" : "MISMATCH"}, lines ${lines}/${m.row_count}, gz ${gz.byteLength}/${m.gz_bytes}`;
  }
  await sql`
    update private.backup_manifest set verified_at = now(), verify_ok = ${ok}, verify_note = ${note}
    where run_id = ${m.run_id} and schema_name = ${m.schema_name} and table_name = ${m.table_name} and chunk = ${m.chunk}`;
  return { done: false, ok, note, next: { ...b, offset: offset + 1 } };
}

// Runs only after a verify pass reaches the end of the manifest. Nothing is deleted unless this run has
// at least one chunk, every chunk verified, its schema dump, and a done marker for every table that
// shows the table unchanged since the run's one starting snapshot.
async function finishRun(run: string, keep: number) {
  const [m] = await sql`
    select count(*)::int as chunks, count(*) filter (where verify_ok is true)::int as verified
    from private.backup_manifest where run_id = ${run}`;
  if (m.chunks === 0 || m.verified !== m.chunks) {
    return { pruned: false, reason: `${m.verified}/${m.chunks} chunks verified` };
  }
  const tables = await sql`
    select n.nspname || '.' || c.relname as name
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r' and n.nspname in ('public', 'private')
    order by 1`;
  const expected = tables.map((t) => t.name as string).filter((name) => !EXCLUDED_TABLES.includes(name));
  const objects = await sql`select name from storage.objects where bucket_id = ${BUCKET}`;
  const names = objects.map((o) => o.name as string);
  const missing = missingFromRun(run, names, expected);
  if (missing.length > 0) return { pruned: false, reason: `run incomplete, missing ${missing.join(", ")}` };
  const markers: Record<string, DoneMarker | null> = {};
  for (const name of expected) {
    const dot = name.indexOf(".");
    const { data } = await storage.from(BUCKET).download(doneMarkerPath(run, name.slice(0, dot), name.slice(dot + 1)));
    try {
      markers[name] = data ? JSON.parse(await data.text()) : null;
    } catch {
      markers[name] = null;
    }
  }
  const counters = await sql`
    select schemaname || '.' || relname as name, (n_tup_ins + n_tup_upd + n_tup_del)::text as changes
    from pg_stat_user_tables where schemaname in ('public', 'private')`;
  const changesNow = Object.fromEntries(counters.map((c) => [c.name as string, c.changes as string]));
  const problems = snapshotProblems(markers, changesNow);
  if (problems.length > 0) return { pruned: false, reason: `run is not one consistent snapshot: ${problems.join("; ")}` };
  const plan = planRetention(names, run, keep);
  for (let i = 0; i < plan.paths.length; i += 100) {
    const { error } = await storage.from(BUCKET).remove(plan.paths.slice(i, i + 100));
    if (error) throw new Error(`remove failed: ${error.message}`);
  }
  if (plan.prunedRuns.length > 0) {
    await sql`delete from private.backup_manifest where run_id in ${sql(plan.prunedRuns)}`;
  }
  return { pruned: true, keep, kept_runs: plan.keptRuns, pruned_runs: plan.prunedRuns, objects_removed: plan.paths.length };
}

async function dumpSchema(run: string) {
  if (!isRunId(run)) throw new Error("run must start with a YYYY-MM-DD date");
  const [info] = await sql`
    select jsonb_build_object(
      'captured_at', now(),
      'server_version', current_setting('server_version'),
      'columns', (select jsonb_agg(jsonb_build_object('schema', table_schema, 'table', table_name, 'column', column_name,
          'position', ordinal_position, 'type', data_type, 'udt', udt_name, 'nullable', is_nullable, 'default', column_default)
          order by table_schema, table_name, ordinal_position)
        from information_schema.columns where table_schema in ('public', 'private')),
      'constraints', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'table', c.relname, 'name', k.conname,
          'def', pg_get_constraintdef(k.oid)) order by n.nspname, c.relname, k.conname)
        from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
        where n.nspname in ('public', 'private')),
      'indexes', (select jsonb_agg(jsonb_build_object('schema', schemaname, 'name', indexname, 'def', indexdef) order by schemaname, indexname)
        from pg_indexes where schemaname in ('public', 'private')),
      'views', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'name', c.relname, 'kind', c.relkind,
          'def', pg_get_viewdef(c.oid, true)) order by n.nspname, c.relname)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('v', 'm') and n.nspname in ('public', 'private')),
      'functions', (select jsonb_agg(jsonb_build_object('schema', n.nspname, 'name', p.proname, 'def', pg_get_functiondef(p.oid))
          order by n.nspname, p.proname)
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        left join pg_depend d on d.objid = p.oid and d.deptype = 'e'
        where n.nspname in ('public', 'private') and p.prokind in ('f', 'p') and d.objid is null),
      'triggers', (select jsonb_agg(jsonb_build_object('table', c.relname, 'name', t.tgname, 'def', pg_get_triggerdef(t.oid)))
        from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
        where not t.tgisinternal and n.nspname in ('public', 'private')),
      'policies', (select jsonb_agg(to_jsonb(p)) from pg_policies p where schemaname in ('public', 'private')),
      'sequences', (select jsonb_agg(jsonb_build_object('schema', schemaname, 'name', sequencename, 'last_value', last_value))
        from pg_sequences where schemaname in ('public', 'private')),
      'row_counts_at_capture', (select jsonb_object_agg(n.nspname || '.' || c.relname, c.reltuples::bigint)
        from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname in ('public', 'private')),
      'cron_jobs', (select jsonb_agg(jsonb_build_object('name', jobname, 'schedule', schedule, 'command', command)) from cron.job)
    ) as doc`;
  const raw = new TextEncoder().encode(JSON.stringify(info.doc, null, 1));
  const gz = await pipe(raw, new CompressionStream("gzip"));
  const path = schemaDumpPath(run);
  const { error } = await storage.from(BUCKET).upload(path, gz, { contentType: "application/gzip", upsert: true });
  if (error) throw new Error(`upload failed: ${error.message}`);
  return { path, raw_bytes: raw.byteLength, gz_bytes: gz.byteLength, sha256_raw: await sha256(raw) };
}

Deno.serve(async (req) => {
  if (!(await isAuthorizedCaller(req.headers, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), Deno.env.get("AI_STATS_CRON_TOKEN_SHA256")))) {
    return new Response("Unauthorized", { status: 401 });
  }
  try {
    const b = await req.json();
    if (b.mode === "init") {
      const { data } = await storage.getBucket(BUCKET);
      if (!data) {
        const { error } = await storage.createBucket(BUCKET, { public: false });
        if (error) throw new Error(`bucket: ${error.message}`);
      }
      return json({ ok: true, bucket: BUCKET });
    }
    if (b.mode === "schema") return json(await dumpSchema(b.run));
    if (b.mode === "export") {
      const r = await exportChunk(b);
      if (!r.done && b.chain) chainNext(req.headers, r.next);
      return json(r);
    }
    if (b.mode === "verify") {
      const keep = b.prune === true ? parseKeepRuns(b.keep) : 0;
      const r: Record<string, unknown> = await verifyOne(b);
      if (!r.done && b.chain) chainNext(req.headers, r.next);
      if (r.done && b.prune === true) {
        r.retention = await finishRun(b.run, keep);
        console.log(JSON.stringify({ run: b.run, retention: r.retention }));
      }
      return json(r);
    }
    return json({ error: "unknown mode" }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

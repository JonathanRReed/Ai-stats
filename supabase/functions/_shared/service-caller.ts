// Shared by the service-only edge functions (ai-dex-backup, archive-aa-fetches,
// ingest-artificialanalysis). A token is accepted only when it is byte-for-byte the
// SUPABASE_SERVICE_ROLE_KEY the function runs with. Claims are never decoded, so a forged or
// unsigned token that says role=service_role is refused. The gateway's verify_jwt check (pinned in
// supabase/config.toml) stays on as a second layer, but this check does not rely on it.
// Each function imports this file as ../_shared/service-caller.ts, so a deploy must bundle it.

/** Compares two strings without returning early, so the time taken does not reveal a matching prefix. */
export function timingSafeEqual(actual: string, expected: string): boolean {
  const a = new TextEncoder().encode(actual);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) diff |= (a[i] ?? 0) ^ b[i];
  return diff === 0;
}

/** True only for `Bearer <serviceRoleKey>`. A missing or empty key refuses every caller. */
export function isServiceCaller(authorization: string, serviceRoleKey: string | undefined): boolean {
  if (!serviceRoleKey) return false;
  if (!authorization.startsWith("Bearer ")) return false;
  return timingSafeEqual(authorization.slice(7), serviceRoleKey);
}

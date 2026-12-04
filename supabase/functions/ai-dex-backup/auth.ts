// The backup job reads every table and writes the private bucket, so only the project's own
// service-role key may call it. The gateway's verify_jwt check (pinned in supabase/config.toml)
// stays on as a second layer, but this check does not rely on it: a token is accepted only when it
// is byte-for-byte the SUPABASE_SERVICE_ROLE_KEY this function runs with. Claims are never decoded,
// so a forged or unsigned token that says role=service_role is refused.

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

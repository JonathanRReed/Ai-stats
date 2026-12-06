// Shared by the service-only edge functions (ai-dex-backup, archive-aa-fetches,
// ingest-artificialanalysis). A token is accepted only when it is byte-for-byte the
// SUPABASE_SERVICE_ROLE_KEY the function runs with, or when the request carries the scheduler's own
// token in the x-cron-token header and its SHA-256 matches AI_STATS_CRON_TOKEN_SHA256. The token
// lives only in the vault secret ai-stats-cron-token, which the pg_cron jobs send next to their
// service-role JWT (the gateway still needs a JWT in Authorization). Claims are never decoded, so a forged or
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

export const CRON_TOKEN_HEADER = "x-cron-token";

/**
 * True for `Authorization: Bearer <serviceRoleKey>`, or for an x-cron-token header whose SHA-256 hex
 * digest equals cronTokenSha256. A missing or malformed digest only disables the scheduler token.
 * Always await it: a pending promise is truthy.
 */
export async function isAuthorizedCaller(
  headers: Headers,
  serviceRoleKey: string | undefined,
  cronTokenSha256: string | undefined,
): Promise<boolean> {
  if (isServiceCaller(headers.get("Authorization") ?? "", serviceRoleKey)) return true;
  const token = headers.get(CRON_TOKEN_HEADER) ?? "";
  if (!token || !cronTokenSha256 || !/^[0-9a-f]{64}$/.test(cronTokenSha256)) return false;
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return timingSafeEqual(Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join(""), cronTokenSha256);
}

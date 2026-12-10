import { DJANGO_BASE_URL, DJANGO_ENDPOINTS } from '@/config/endpoints';

export type AuthTokens = { access: string; refresh: string };
type RefreshEntry = { promise: Promise<AuthTokens | null>; expires: number };
const shared = globalThis as typeof globalThis & { __txgTokenRefreshes?: Map<string, RefreshEntry>; __txgRevokedRefreshes?: Map<string, number> };
const refreshes = shared.__txgTokenRefreshes ??= new Map<string, RefreshEntry>();
const revoked = shared.__txgRevokedRefreshes ??= new Map<string, number>();
const allowed = (refresh: string, tokens: AuthTokens | null) =>
  revoked.has(refresh) || (tokens && revoked.has(tokens.refresh)) ? null : tokens;

/** Share rotation across all API routes, including slightly delayed retries. */
export function refreshAuthTokens(refresh: string): Promise<AuthTokens | null> {
  const now = Date.now();
  for (const [key, entry] of refreshes) if (entry.expires <= now) refreshes.delete(key);
  for (const [key, expires] of revoked) if (expires <= now) revoked.delete(key);
  if (revoked.has(refresh)) return Promise.resolve(null);
  const current = refreshes.get(refresh);
  if (current) return current.promise.then(tokens => allowed(refresh, tokens));
  const entry: RefreshEntry = { expires: Infinity, promise: Promise.resolve(null) };
  entry.promise = (async () => {
    try {
      const response = await fetch(`${DJANGO_BASE_URL}${DJANGO_ENDPOINTS.AUTH.TOKEN_REFRESH}`, {
        method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh }),
      });
      if (!response.ok) return null;
      const data: unknown = await response.json();
      if (!data || typeof data !== 'object') return null;
      const tokens = data as Record<string, unknown>;
      return typeof tokens.access === 'string' && typeof tokens.refresh === 'string'
        ? { access: tokens.access, refresh: tokens.refresh } : null;
    } catch { return null; }
    finally { entry.expires = Date.now() + 10000; }
  })();
  refreshes.set(refresh, entry);
  return entry.promise.then(tokens => allowed(refresh, tokens));
}

/** Invalidate cached rotations from this token and cached successors. */
export function forgetAuthRefresh(refresh: string) {
  revoked.set(refresh, Date.now() + 30000);
  refreshes.delete(refresh);
}

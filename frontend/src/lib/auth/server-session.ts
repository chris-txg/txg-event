import { NextResponse } from 'next/server';
import { DJANGO_BASE_URL, DJANGO_ENDPOINTS } from '@/config/endpoints';
import { clearAuthCookies, getServerAuthTokens } from './cookies';
import { forgetAuthRefresh, refreshAuthTokens } from './token-refresh';

function isAllowedOrigin(origin: string, request: Request): boolean {
  const configured = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (configured.includes(origin)) {
    return true;
  }

  const url = new URL(request.url);
  if (origin === url.origin) {
    return true;
  }

  // Only trust forwarded host/proto fallback when ALLOWED_ORIGINS is not explicitly configured
  if (configured.length === 0) {
    const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host = forwardedHost || request.headers.get('host')?.split(',')[0]?.trim();
    const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
    const proto = forwardedProto || url.protocol.replace(/:$/, '');
    if (host && origin === `${proto}://${host}`) {
      return true;
    }
  }

  return false;
}

export function validateAuthWrite(request: Request): NextResponse | null {
  const origin = request.headers.get('origin');
  if ((origin && !isAllowedOrigin(origin, request)) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ detail: 'Cross-origin requests are not allowed.' }, { status: 403 });
  }
  if (!request.headers.get('content-type')?.includes('application/json')) {
    return NextResponse.json({ detail: 'Use a JSON request.' }, { status: 415 });
  }
  return null;
}

/** Both interfaces end the same browser session through the existing API. */
export async function logoutSharedSession(): Promise<NextResponse> {
  const stored = await getServerAuthTokens();
  let rotated: Awaited<ReturnType<typeof refreshAuthTokens>> = null;
  const blacklist = (access: string, refresh: string) => fetch(`${DJANGO_BASE_URL}${DJANGO_ENDPOINTS.AUTH.LOGOUT}`, {
    method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${access}` },
    body: JSON.stringify({ refresh }),
  });
  try {
    if (stored.refresh) {
      const response = stored.access ? await blacklist(stored.access, stored.refresh) : null;
      if (!response || !response.ok) {
        rotated = await refreshAuthTokens(stored.refresh);
        if (rotated) await blacklist(rotated.access, rotated.refresh);
      }
    }
  } catch { /* Backend outages must not prevent clearing the browser session. */ }
  finally {
    if (stored.refresh) forgetAuthRefresh(stored.refresh);
    if (rotated) forgetAuthRefresh(rotated.refresh);
  }
  return clearAuthCookies(NextResponse.json({ message: 'Signed out.' }, { headers: { 'Cache-Control': 'no-store' } }));
}

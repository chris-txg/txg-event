import { NextResponse } from 'next/server';
import { DJANGO_BASE_URL, DJANGO_ENDPOINTS } from '@/config/endpoints';
import { clearAuthCookies, getServerAuthTokens } from './cookies';
import { forgetAuthRefresh, refreshAuthTokens } from './token-refresh';

export function validateAuthWrite(request: Request): NextResponse | null {
  const origin = request.headers.get('origin');
  if ((origin && origin !== new URL(request.url).origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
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

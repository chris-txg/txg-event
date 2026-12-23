import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_BASE_URL, DJANGO_ENDPOINTS, PORTAL_RECORD_ID_PATTERN } from '@/config/endpoints';
import { clearAuthCookies, getServerAuthTokens, setAuthCookies } from '@/lib/auth/cookies';
import { refreshAuthTokens } from '@/lib/auth/token-refresh';
import { logoutSharedSession, validateAuthWrite } from '@/lib/auth/server-session';

type Tokens = { access: string; refresh: string };
type RouteContext = { params: Promise<{ path: string[] }> };
const resourcePattern = /^(users|customers|event-managers|vendors)(\/(schema|[a-f0-9-]{36})(\/(status|password))?)?$/;
const marketplaceSetupPattern = new RegExp(`^marketplace-setup(?:/(?:host-pricing|(?:partner-plans|services-and-specialties)(?:/${PORTAL_RECORD_ID_PATTERN})?))?$`);
const planDetailPattern = new RegExp(`^marketplace-setup/partner-plans/${PORTAL_RECORD_ID_PATTERN}$`);
const sectionPattern = /^(?:event-projects|vendor-inquiries|surveys|survey-responses|activity-logs|payments)(?:\/[a-f0-9-]{36})?$|^reports$|^(?:survey-pricing|coupons)(?:\/(?:schema|[a-f0-9-]{36}(?:\/schema)?))?$/;

async function backend(path: string, method: string, body: string | undefined, access?: string) {
  const response = await fetch(`${DJANGO_BASE_URL}${path}`, {
    method, body, cache: 'no-store', signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(access ? { Authorization: `Bearer ${access}` } : {}) },
  });
  const data: unknown = response.headers.get('content-type')?.includes('application/json') ? await response.json() : { detail: 'The portal service returned an unexpected response.' };
  return { status: response.status, ok: response.ok, data };
}
function tokensFrom(value: unknown): Tokens | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  return typeof data.access === 'string' && typeof data.refresh === 'string' ? { access: data.access, refresh: data.refresh } : null;
}
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function handlePortalRequest(request: NextRequest, context: RouteContext) {
  const { path: segments } = await context.params;
  const path = segments.join('/');
  if (!['login', 'logout', 'session', 'dashboard', 'password'].includes(path) && !resourcePattern.test(path) && !marketplaceSetupPattern.test(path) && !sectionPattern.test(path)) return json({ detail: 'Not found.' }, 404);
  if (request.method === 'DELETE' && !planDetailPattern.test(path)) return json({ detail: 'Method not allowed.' }, 405);
  if (request.method !== 'GET') {
    const invalid = validateAuthWrite(request);
    if (invalid) return invalid;
  }
  try {
    let body: string | undefined;
    if (request.method === 'POST' || request.method === 'PATCH') {
      const parsed: unknown = await request.json();
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return json({ detail: 'Provide a JSON object.' }, 400);
      body = JSON.stringify(parsed);
    }
    const endpoint = `${DJANGO_ENDPOINTS.ADMIN_PORTAL.ROOT}${path}/${request.nextUrl.search}`;
    if (path === 'login') {
      if (request.method !== 'POST') return json({ detail: 'Method not allowed.' }, 405);
      const result = await backend(endpoint, 'POST', body);
      if (!result.ok) return json(result.data, result.status);
      const data = result.data as Record<string, unknown>;
      const tokens = tokensFrom(data.tokens);
      if (!tokens) return json({ detail: 'The portal service returned invalid credentials.' }, 502);
      return setAuthCookies(json({ user: data.user }), tokens);
    }
    if (path === 'logout') {
      if (request.method !== 'POST') return json({ detail: 'Method not allowed.' }, 405);
      return logoutSharedSession();
    }
    const stored = await getServerAuthTokens();
    let rotated: Tokens | null = null;
    let access = stored.access;
    if (!access && stored.refresh) { rotated = await refreshAuthTokens(stored.refresh); access = rotated?.access ?? null; }

    if (!access) return clearAuthCookies(json({ detail: 'Sign in to continue.' }, 401));
    let result = await backend(endpoint, request.method, body, access);
    if (result.status === 401 && stored.refresh && !rotated) {
      rotated = await refreshAuthTokens(stored.refresh);
      if (rotated) result = await backend(endpoint, request.method, body, rotated.access);
    }
    const response = json(result.data, result.status);
    if (result.status === 401) return clearAuthCookies(response);
    return rotated ? setAuthCookies(response, rotated) : response;
  } catch (error) {
    return json({ detail: error instanceof SyntaxError ? 'Invalid JSON request.' : 'The admin portal service is unavailable. Please try again.' }, error instanceof SyntaxError ? 400 : 502);
  }
}

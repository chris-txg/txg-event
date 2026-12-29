import { NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS, PORTAL_RECORD_ID_PATTERN } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';
import { validateAuthWrite } from '@/lib/auth/server-session';

const subscriptionIdPattern = new RegExp(`^${PORTAL_RECORD_ID_PATTERN}$`);

export async function POST(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const invalid = validateAuthWrite(request);
  if (invalid) return invalid;

  const { path = [] } = await context.params;
  const [id, action] = path;
  let endpoint: string;
  if (path.length === 0) {
    endpoint = DJANGO_ENDPOINTS.PARTNER_SUBSCRIPTIONS.SELECT;
  } else if (path.length === 2 && subscriptionIdPattern.test(id) && (action === 'sync' || action === 'cancel' || action === 'verify' || action === 'activate')) {
    endpoint = DJANGO_ENDPOINTS.PARTNER_SUBSCRIPTIONS.ACTION(id, action);
  } else {
    return NextResponse.json({ detail: 'Not found.' }, { status: 404 });
  }
  let body = '{}';
  if (path.length === 0 || action === 'verify') {
    try {
      body = JSON.stringify(await request.json());
    } catch {
      return NextResponse.json({ detail: 'Invalid JSON request.' }, { status: 400 });
    }
  }
  const result = await djangoFetch(endpoint, { method: 'POST', body, cache: 'no-store' });
  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to update your plan.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

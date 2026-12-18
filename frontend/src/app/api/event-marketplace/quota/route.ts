import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET(request: NextRequest) {
  const result = await djangoFetch(DJANGO_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, {
    cache: 'no-store',
    signal: request.signal,
  });
  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to load your monthly allowance.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

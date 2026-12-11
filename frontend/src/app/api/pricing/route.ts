import { NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET() {
  const result = await djangoFetch(DJANGO_ENDPOINTS.PRICING, { cache: 'no-store' });
  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to load pricing.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

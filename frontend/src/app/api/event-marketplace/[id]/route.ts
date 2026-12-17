import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await djangoFetch(DJANGO_ENDPOINTS.EVENT_MARKETPLACE_DETAIL(id), {
    cache: 'no-store',
    signal: request.signal,
  });
  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to load event details.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

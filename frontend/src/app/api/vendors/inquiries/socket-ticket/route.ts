import { NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function POST() {
  const result = await djangoFetch<{ ticket: string }>(DJANGO_ENDPOINTS.VENDORS.INQUIRY_SOCKET_TICKET, {
    method: 'POST',
    cache: 'no-store',
  });

  return NextResponse.json(result.ok ? result.data : result.error, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

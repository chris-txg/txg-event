import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET(request: NextRequest) {
  const query = new URLSearchParams();
  for (const name of ['page', 'search', 'city', 'date_from', 'date_to']) {
    const value = request.nextUrl.searchParams.get(name);
    if (value) query.set(name, value);
  }
  for (const category of request.nextUrl.searchParams.getAll('category')) {
    if (category) query.append('category', category);
  }
  const result = await djangoFetch(`${DJANGO_ENDPOINTS.EVENT_MARKETPLACE}?${query}`, {
    cache: 'no-store',
    signal: request.signal,
  });

  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to load marketplace events.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

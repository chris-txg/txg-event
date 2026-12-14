import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET(request: NextRequest) {
  try {
    const endpoint = DJANGO_ENDPOINTS.VENDORS.EVENT_MANAGERS(request.nextUrl.searchParams.toString());
    const res = await djangoFetch(endpoint, { method: 'GET', requiresAuth: false });
    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to fetch event managers' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

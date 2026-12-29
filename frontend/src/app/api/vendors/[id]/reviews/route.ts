import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const queryString = request.nextUrl.searchParams.toString();

    const res = await djangoFetch(DJANGO_ENDPOINTS.VENDORS.REVIEWS(id, queryString), {
      method: 'GET',
      requiresAuth: false,
      cache: 'no-store',
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to load reviews' });
    return NextResponse.json(payload, {
      status: res.status,
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

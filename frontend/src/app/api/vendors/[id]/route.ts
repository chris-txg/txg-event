import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await djangoFetch(DJANGO_ENDPOINTS.VENDORS.DETAIL(id), {
      method: 'GET',
      requiresAuth: true,
      cache: 'no-store',
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Vendor not found' });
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

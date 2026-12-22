import { NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function GET() {
  try {
    const res = await djangoFetch(DJANGO_ENDPOINTS.PROJECTS.PENDING_REVIEWS, {
      method: 'GET',
      requiresAuth: true,
      cache: 'no-store',
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to load pending reviews' });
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

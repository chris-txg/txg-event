import { NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function POST() {
  try {
    const res = await djangoFetch(DJANGO_ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ, {
      method: 'POST',
      requiresAuth: true,
      body: JSON.stringify({}),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to mark notifications read.' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

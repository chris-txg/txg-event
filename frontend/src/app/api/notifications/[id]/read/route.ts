import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function PATCH(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const res = await djangoFetch(DJANGO_ENDPOINTS.NOTIFICATIONS.MARK_READ(id), {
      method: 'PATCH',
      requiresAuth: true,
      body: JSON.stringify({}),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to mark notification read.' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

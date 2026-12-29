import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; reviewId: string }> }
) {
  try {
    const { id, reviewId } = await params;
    const body = await request.json();

    const res = await djangoFetch(DJANGO_ENDPOINTS.PROJECTS.REVIEW_DETAIL(id, reviewId), {
      method: 'PATCH',
      requiresAuth: true,
      body: JSON.stringify(body),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to update review' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

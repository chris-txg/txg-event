import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; replyId: string }> }
) {
  try {
    const { id, replyId } = await params;
    const body = await request.json();

    const res = await djangoFetch(DJANGO_ENDPOINTS.VENDORS.INQUIRY_QUOTATION_ACTION(id, replyId), {
      method: 'PATCH',
      requiresAuth: true,
      body: JSON.stringify(body),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to update quotation.' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const result = await djangoFetch(DJANGO_ENDPOINTS.HOST_EVENT_CREDIT_ORDER_VERIFY(id), {
    method: 'POST',
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  return NextResponse.json(
    result.ok ? result.data : result.error ?? { detail: 'Unable to verify payment.' },
    {
      status: result.status,
      headers: { 'Cache-Control': 'private, no-store' },
    }
  );
}

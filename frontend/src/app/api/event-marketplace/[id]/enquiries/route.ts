import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await djangoFetch(DJANGO_ENDPOINTS.EVENT_MARKETPLACE_ENQUIRIES(id), {
    method: 'POST',
    body: await request.text(),
    cache: 'no-store',
    signal: request.signal,
  });
  return NextResponse.json(result.ok ? result.data : result.error ?? { detail: 'Unable to send your enquiry.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

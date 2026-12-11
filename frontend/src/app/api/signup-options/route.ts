import { NextResponse } from 'next/server';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function GET() {
  const result = await djangoFetch(DJANGO_ENDPOINTS.SIGNUP_OPTIONS, { requiresAuth: false, cache: 'no-store' });
  return NextResponse.json(result.ok ? result.data : { detail: 'Unable to load signup options.' }, {
    status: result.status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

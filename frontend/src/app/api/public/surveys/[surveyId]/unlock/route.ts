import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

/**
 * POST /api/public/surveys/[surveyId]/unlock
 * Proxies private survey unlock / OTP verification to Django:
 * POST /api/public/surveys/<surveyId>/unlock/
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ surveyId: string }> }
) {
  try {
    const { surveyId } = await params;
    if (!surveyId || typeof surveyId !== 'string' || surveyId.trim() === '') {
      return NextResponse.json({ detail: 'Survey ID is required.' }, { status: 400 });
    }

    let jsonBody: unknown;
    try {
      jsonBody = await request.json();
    } catch {
      return NextResponse.json(
        { detail: 'Invalid JSON payload provided.' },
        { status: 400 }
      );
    }

    const res = await djangoFetch(DJANGO_ENDPOINTS.PUBLIC_SURVEYS.UNLOCK(surveyId), {
      method: 'POST',
      requiresAuth: true,
      cache: 'no-store',
      body: JSON.stringify(jsonBody),
    });

    if (res.status === 204) {
      return new NextResponse(null, { status: 204 });
    }

    const payload = res.ok
      ? res.data
      : (res.error ?? { detail: 'Failed to verify survey access.' });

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

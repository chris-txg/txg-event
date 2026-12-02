import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ surveyId: string }> }
) {
  try {
    const { surveyId } = await params;
    const body = await request.json();

    const res = await djangoFetch(DJANGO_ENDPOINTS.CHATBOT.CHAT(surveyId), {
      method: 'POST',
      requiresAuth: true,
      body: JSON.stringify(body),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to query Survey AI Analyst' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

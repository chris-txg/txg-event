import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ surveyId: string; sessionId: string }> }
) {
  try {
    const { surveyId, sessionId } = await params;
    const res = await djangoFetch(DJANGO_ENDPOINTS.CHATBOT.SESSION_DETAIL(surveyId, sessionId), {
      method: 'GET',
      requiresAuth: true,
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to load chat session' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ surveyId: string; sessionId: string }> }
) {
  try {
    const { surveyId, sessionId } = await params;
    const res = await djangoFetch(DJANGO_ENDPOINTS.CHATBOT.SESSION_DETAIL(surveyId, sessionId), {
      method: 'DELETE',
      requiresAuth: true,
    });

    if (res.status === 204) {
      return new NextResponse(null, { status: 204 });
    }
    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to delete chat session' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

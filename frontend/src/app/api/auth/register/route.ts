import { NextRequest, NextResponse } from 'next/server';
import { DJANGO_BASE_URL, DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function POST(request: NextRequest) {
  try {
    const payload = await request.json();

    const res = await fetch(`${DJANGO_BASE_URL}${DJANGO_ENDPOINTS.AUTH.REGISTER}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const isJson = res.headers.get('content-type')?.includes('application/json');
    const data = isJson ? await res.json() : await res.text();

    if (!res.ok) {
      return NextResponse.json(
        typeof data === 'string' ? { detail: data } : data,
        { status: res.status }
      );
    }

    return NextResponse.json({ user: data.user, message: data.message }, { status: res.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Internal server error' },
      { status: 500 }
    );
  }
}

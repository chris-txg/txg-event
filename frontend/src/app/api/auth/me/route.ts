import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { User } from '@/features/authentication/types/auth.types';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function GET() {
  try {
    const res = await djangoFetch<User>(DJANGO_ENDPOINTS.AUTH.ME, {
      method: 'GET',
      requiresAuth: true,
      cache: 'no-store',
    });

    if (!res.ok || !res.data) {
      return NextResponse.json(
        { user: null },
        {
          status: res.status === 503 ? 503 : 200,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      );
    }

    return NextResponse.json(
      { user: res.data },
      { status: 200, headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { user: null, detail: err instanceof Error ? err.message : 'Service unavailable' },
      { status: 503 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();

    const res = await djangoFetch<User>(DJANGO_ENDPOINTS.AUTH.ME, {
      method: 'PATCH',
      body: JSON.stringify(body),
      requiresAuth: true,
    });

    if (!res.ok) {
      return NextResponse.json(res.error || { detail: 'Update failed' }, {
        status: res.status,
      });
    }

    return NextResponse.json({ user: res.data }, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Internal error' },
      { status: 500 }
    );
  }
}

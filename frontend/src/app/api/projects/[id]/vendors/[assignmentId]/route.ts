import { NextRequest, NextResponse } from 'next/server';
import { djangoFetch } from '@/lib/api/django-client';
import { DJANGO_ENDPOINTS } from '@/config/endpoints';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; assignmentId: string }> }
) {
  try {
    const { id, assignmentId } = await params;
    const body = await request.json();

    const res = await djangoFetch(DJANGO_ENDPOINTS.PROJECTS.VENDOR_DETAIL(id, assignmentId), {
      method: 'PATCH',
      requiresAuth: true,
      body: JSON.stringify(body),
    });

    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to update vendor assignment' });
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
  { params }: { params: Promise<{ id: string; assignmentId: string }> }
) {
  try {
    const { id, assignmentId } = await params;
    const res = await djangoFetch(DJANGO_ENDPOINTS.PROJECTS.VENDOR_DETAIL(id, assignmentId), {
      method: 'DELETE',
      requiresAuth: true,
    });

    if (res.status === 204) {
      return new NextResponse(null, { status: 204 });
    }
    const payload = res.ok ? res.data : (res.error ?? { detail: 'Failed to remove vendor assignment' });
    return NextResponse.json(payload, { status: res.status });
  } catch (error) {
    return NextResponse.json(
      { detail: error instanceof Error ? error.message : 'Internal Server Error' },
      { status: 500 }
    );
  }
}

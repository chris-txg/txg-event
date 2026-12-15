import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';

export async function POST(request: Request) {
  const body = await request.text();
  const result = await djangoFetch(DJANGO_ENDPOINTS.AUTH.RESEND_VERIFICATION, {
    method: 'POST',
    body,
    requiresAuth: false,
  });
  return Response.json(result.ok ? result.data : result.error, { status: result.status });
}

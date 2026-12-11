import { DJANGO_ENDPOINTS } from '@/config/endpoints';
import { djangoFetch } from '@/lib/api/django-client';
import { validateAuthWrite } from '@/lib/auth/server-session';

export async function PATCH(request: Request) {
  const invalid = validateAuthWrite(request);
  if (invalid) return invalid;

  const body = await request.text();
  const result = await djangoFetch(DJANGO_ENDPOINTS.AUTH.PROFILE_EVENT_MANAGER, {
    method: 'PATCH',
    body,
    requiresAuth: true,
  });

  return Response.json(result.ok ? result.data : result.error ?? { detail: 'Unable to update your profile.' }, {
    status: result.status,
  });
}

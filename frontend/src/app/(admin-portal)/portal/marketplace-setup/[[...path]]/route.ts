import { NextResponse } from 'next/server';
import { redirectPortalPage } from '@/admin-portal/server/redirect-page';
import { APP_ROUTES } from '@/config/endpoints';

const destinations = new Map([
  ['', APP_ROUTES.ADMIN_PORTAL_HOST_PRICING],
  ['host-pricing', APP_ROUTES.ADMIN_PORTAL_HOST_PRICING],
  ['partner-plans', APP_ROUTES.ADMIN_PORTAL_PARTNER_PLANS],
  ['services-and-specialties', APP_ROUTES.ADMIN_PORTAL_SERVICES_AND_SPECIALTIES],
]);

export async function GET(request: Request, context: { params: Promise<{ path?: string[] }> }) {
  const { path = [] } = await context.params;
  const pathname = destinations.get(path.join('/'));
  if (!pathname) return new NextResponse(null, { status: 404 });
  return redirectPortalPage(request, pathname);
}

import { NextResponse, type NextRequest } from 'next/server';
import { COOKIE_NAMES } from '@/lib/auth/cookies';
import { APP_ROUTES } from '@/config/endpoints';

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const hasSession =
    request.cookies.has(COOKIE_NAMES.SESSION_ACTIVE) ||
    request.cookies.has(COOKIE_NAMES.ACCESS_TOKEN) ||
    request.cookies.has(COOKIE_NAMES.REFRESH_TOKEN);

  const isProtectedPath =
    pathname === APP_ROUTES.PRICING ||
    pathname === APP_ROUTES.CHOOSE_PLAN ||
    pathname === APP_ROUTES.EVENT_MARKETPLACE ||
    pathname.startsWith(`${APP_ROUTES.EVENT_MARKETPLACE}/`) ||
    pathname.startsWith('/profile') ||
    pathname.startsWith('/services') ||
    pathname.startsWith('/projects') ||
    pathname.startsWith('/surveys') ||
    pathname.startsWith('/analytics') ||
    pathname.startsWith('/vendors') ||
    pathname.startsWith('/vendor-projects') ||
    pathname.startsWith('/inquiries') ||
    pathname.startsWith('/notifications');
  const isAuthPath =
    pathname.startsWith('/login') ||
    pathname.startsWith('/register') ||
    pathname.startsWith('/forgot-password') ||
    pathname.startsWith('/reset-password');
  const isLandingPath = pathname === '/';

  // Keep the shared login available for administrator sign-in even when a
  // customer/vendor session exists in this browser.
  if (pathname === APP_ROUTES.LOGIN) return NextResponse.next();

  if (isProtectedPath && !hasSession) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = APP_ROUTES.LOGIN;
    loginUrl.search = '';
    loginUrl.searchParams.set('redirect', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if ((isLandingPath || isAuthPath) && hasSession) {
    const servicesUrl = request.nextUrl.clone();
    servicesUrl.pathname = APP_ROUTES.SERVICES;
    return NextResponse.redirect(servicesUrl);
  }

  return NextResponse.next();
}

// Next.js 16 export compatibility
export default proxy;
export { proxy as middleware };

export const config = {
  matcher: [
    '/',
    '/pricing',
    '/choose-plan',
    '/event-marketplace/:path*',
    '/profile/:path*',
    '/services/:path*',
    '/projects/:path*',
    '/surveys/:path*',
    '/analytics/:path*',
    '/vendors/:path*',
    '/vendor-projects/:path*',
    '/inquiries/:path*',
    '/notifications/:path*',
    '/login',
    '/register/:path*',
    '/forgot-password',
    '/reset-password',
  ],
};

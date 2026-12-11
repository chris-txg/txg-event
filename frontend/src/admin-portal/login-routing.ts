import { APP_ROUTES } from '@/config/endpoints';

export function isAdminPortalUser(user: { user_type?: string; is_superuser?: boolean } | null | undefined): boolean {
  return user?.is_superuser === true || user?.user_type === 'ADMIN' || user?.user_type === 'ADMIN_STAFF';
}

export function postLoginDestination(user: { user_type?: string; is_superuser?: boolean }, redirect?: string | null): string {
  let target: URL | null = null;
  if (redirect?.startsWith('/') && !redirect.startsWith('//')) {
    try {
      const parsed = new URL(redirect, 'https://internal.invalid');
      if (parsed.origin === 'https://internal.invalid') target = parsed;
    } catch { /* Use the role's default destination for malformed paths. */ }
  }
  const portalPath = target && (target.pathname === APP_ROUTES.ADMIN_PORTAL || target.pathname.startsWith(`${APP_ROUTES.ADMIN_PORTAL}/`));
  if (isAdminPortalUser(user)) {
    return target && portalPath && target.pathname !== APP_ROUTES.ADMIN_PORTAL_LOGIN
      ? `${target.pathname}${target.search}${target.hash}` : APP_ROUTES.ADMIN_PORTAL;
  }
  return target && !portalPath && target.pathname !== APP_ROUTES.LOGIN
    ? `${target.pathname}${target.search}${target.hash}` : APP_ROUTES.SERVICES;
}

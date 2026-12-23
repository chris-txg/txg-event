import { APP_ROUTES } from '@/config/endpoints';

const workspacePaths = [
  APP_ROUTES.SERVICES, APP_ROUTES.PROJECTS, APP_ROUTES.PRICING, APP_ROUTES.PROFILE,
  APP_ROUTES.SURVEYS, APP_ROUTES.ANALYTICS, APP_ROUTES.VENDORS, APP_ROUTES.VENDOR_PROJECTS,
  APP_ROUTES.INQUIRIES, APP_ROUTES.EVENT_MARKETPLACE, APP_ROUTES.NOTIFICATIONS, '/reports',
];

export function isPartnerAccount(user?: { user_type?: string } | null) {
  return user?.user_type === 'EVENT_MANAGER' || user?.user_type === 'VENDOR';
}

export function partnerWorkspaceDestination(returnTo?: string | null) {
  if (!returnTo?.startsWith('/')) return APP_ROUTES.SERVICES;

  try {
    const target = new URL(returnTo, 'https://internal.invalid');
    if (target.origin === 'https://internal.invalid' && workspacePaths.some(path => target.pathname === path || target.pathname.startsWith(`${path}/`))) {
      return `${target.pathname}${target.search}${target.hash}`;
    }
  } catch {
    return APP_ROUTES.SERVICES;
  }

  return APP_ROUTES.SERVICES;
}

export function choosePlanPath(returnTo?: string | null) {
  const destination = partnerWorkspaceDestination(returnTo);
  if (destination === APP_ROUTES.SERVICES) return APP_ROUTES.CHOOSE_PLAN;
  return `${APP_ROUTES.CHOOSE_PLAN}?${new URLSearchParams({ returnTo: destination })}`;
}

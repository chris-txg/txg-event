import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import type { ResourceKey } from './types';

export const portalRoot = APP_ROUTES.ADMIN_PORTAL;
export const portalLogin = APP_ROUTES.LOGIN;
export const portalAlternateLogin = APP_ROUTES.ADMIN_PORTAL_LOGIN;
export const portalApiRoot = BFF_ENDPOINTS.ADMIN_PORTAL.ROOT;
export const modules: { key: ResourceKey; title: string; description: string }[] = [
  { key: 'users', title: 'Administrators', description: 'Superadmins and admin staff' },
  { key: 'customers', title: 'Event Hosts', description: 'Event Host accounts and profiles' },
  { key: 'event-managers', title: 'Event Managers', description: 'Event Manager accounts and studios' },
  { key: 'vendors', title: 'Service Providers', description: 'Service Provider accounts and businesses' },
];
export const resourceUrl = (key: string, id?: string) => `${portalRoot}/${encodeURIComponent(key)}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const resourceEditUrl = (key: string, id: string) => `${resourceUrl(key, id)}/edit`;
export const resourceApi = (key: string, id?: string) => `${encodeURIComponent(key)}${id ? `/${encodeURIComponent(id)}` : ''}`;
export function isResourceKey(value: string): value is ResourceKey {
  return modules.some(module => module.key === value);
}

export const portalSections = [
  { key: 'event-projects', title: 'Event Projects', superuser: false },
  { key: 'vendor-inquiries', title: 'Vendor Inquiries', superuser: false },
  { key: 'surveys', title: 'Surveys', superuser: false },
  { key: 'survey-responses', title: 'Survey Responses', superuser: false },
  { key: 'survey-pricing', title: 'Survey Pricing', superuser: true },
  { key: 'payments', title: 'Payments', superuser: true },
  { key: 'coupons', title: 'Coupons', superuser: true },
  { key: 'reports', title: 'Reports', superuser: false },
  { key: 'activity-logs', title: 'Activity Logs', superuser: true },
  { key: 'settings', title: 'Settings', superuser: false },
] as const;

export type PortalSectionKey = (typeof portalSections)[number]['key'];
export const isPortalSection = (value: string): value is PortalSectionKey => portalSections.some(section => section.key === value);
export const isSurveySetting = (value: string) => value === 'survey-pricing' || value === 'coupons';

import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import type { ResourceKey } from './types';

export const portalRoot = APP_ROUTES.ADMIN_PORTAL;
export const portalLogin = APP_ROUTES.LOGIN;
export const portalAlternateLogin = APP_ROUTES.ADMIN_PORTAL_LOGIN;
export const portalApiRoot = BFF_ENDPOINTS.ADMIN_PORTAL.ROOT;
export const modules: { key: ResourceKey; title: string; description: string }[] = [
  { key: 'users', title: 'Users', description: 'Administrators, superusers and internal staff' },
  { key: 'customers', title: 'Customers', description: 'Customer accounts and profiles' },
  { key: 'vendors', title: 'Vendors', description: 'Vendor accounts and businesses' },
];
export const resourceUrl = (key: string, id?: string) => `${portalRoot}/${encodeURIComponent(key)}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const resourceEditUrl = (key: string, id: string) => `${resourceUrl(key, id)}/edit`;
export const resourceApi = (key: string, id?: string) => `${encodeURIComponent(key)}${id ? `/${encodeURIComponent(id)}` : ''}`;
export function isResourceKey(value: string): value is ResourceKey {
  return modules.some(module => module.key === value);
}

import { bffFetch } from '@/lib/api/bff-client';
import { portalApiRoot, resourceApi } from './config';
import type { EditorData, ResourceKey } from './types';

export class PortalError extends Error {
  constructor(public status: number, public payload: unknown) {
    super(
      typeof payload === 'object' && payload !== null && 'detail' in payload && typeof payload.detail === 'string'
        ? payload.detail
        : errorText(payload),
    );
  }
}
export function errorText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(errorText).join(' ');
  if (value && typeof value === 'object') return Object.values(value).map(errorText).join(' ');
  return 'Unable to complete this request. Please try again.';
}
export async function portalFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const result = await bffFetch<T>(`${portalApiRoot}/${path}`, { ...options, cache: 'no-store' });
  if (!result.ok || !result.data) throw new PortalError(result.status, result.error);
  return result.data;
}
export function updateAccountStatus(resource: ResourceKey, id: string, active: boolean): Promise<EditorData> {
  return portalFetch<EditorData>(`${resourceApi(resource, id)}/status`, {
    method: 'POST',
    body: JSON.stringify({ is_active: active }),
  });
}
export const portalKeys = {
  all: ['admin-portal'] as const,
  session: ['admin-portal', 'session'] as const,
  scope: (identity: string) => ['admin-portal', identity] as const,
};

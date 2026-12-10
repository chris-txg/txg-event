import { bffFetch } from '@/lib/api/bff-client';
import { portalApiRoot } from './config';

export class PortalError extends Error {
  constructor(public status: number, public payload: unknown) {
    super(errorText(payload));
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
export const portalKeys = {
  all: ['admin-portal'] as const,
  session: ['admin-portal', 'session'] as const,
  scope: (identity: string) => ['admin-portal', identity] as const,
};

import type { UserType } from '@/features/authentication/types/auth.types';

export type ResourceKey = 'users' | 'customers' | 'event-managers' | 'vendors';
export type FieldValue = string | boolean | string[];
export type FormValues = Record<string, Record<string, FieldValue>>;
export interface PortalUser {
  id: string; username: string; name: string; email: string;
  first_name: string; last_name: string; is_verified: boolean;
  user_type: UserType; is_staff: boolean; is_superuser: boolean;
}
export interface Choice { value: string; label: string }
export interface PortalField {
  name: string; label: string; type: string; required: boolean;
  help_text: string; choices: Choice[]; value: FieldValue;
}
export interface FormSection { key: string; title: string; fields: PortalField[] }
export interface EditorData {
  resource: ResourceKey; title: string; singular: string; id: string | null;
  editable: boolean; sections: FormSection[]; can_change_status: boolean;
  account: (PortalUser & { is_active: boolean }) | null;
  record: RecordDetails | null;
  details: { label: string; value: string }[];
}
export interface ListData {
  resource: ResourceKey; title: string; singular: string; headers: string[];
  can_create: boolean;
  rows: ResourceRow[]; filters: Choice[];
  page: number; pages: number; total: number;
}
export interface ResourceRow {
  id: string; name: string; values: string[]; editable: boolean;
  can_change_status: boolean; is_active: boolean;
}
export type RevenueMode = 'live' | 'test' | 'mock' | 'unknown';
export interface RevenueSource {
  kind: 'partner-subscriptions' | 'host-credit-orders' | 'survey-payments';
  label: string;
  amounts: { currency: string; mode: RevenueMode; amount: string }[];
  paid: number;
  pending: number;
  failed: number;
}
export interface DashboardRevenue {
  sources: RevenueSource[];
  partner_refund_references: number;
  date_from?: string | null;
  date_to?: string | null;
}
export interface DashboardData {
  counts: { resource: ResourceKey; title: string; count: number }[];
  recent: Record<Exclude<ResourceKey, 'users'>, { id: string; name: string; email: string; is_active: boolean }[]>;
  revenue?: DashboardRevenue;
}


export interface DetailField {
  label: string; value: string; kind: 'text' | 'email' | 'phone' | 'url' | 'multiline';
}
export interface RecordDetails {
  name: string; type_label: string; sections: { title: string; fields: DetailField[] }[];
}

import type { EventVendorStatus } from '@/features/vendors/types/vendor.types';

export type MarketplaceEvent = {
  id: string;
  project_name: string;
  created_at: string;
  event_category: string;
  event_city: string;
  event_state: string;
  event_country: string;
  proposed_date: string | null;
  estimated_budget_range: string;
  currency: string;
  expected_attendance: string;
  already_assigned: boolean;
  existing_assignment_id: string | null;
  existing_assignment_status: EventVendorStatus | null;
};

export type MarketplaceQuota = {
  has_active_plan: boolean;
  monthly_limit: number | null;
  used: number;
  remaining: number | null;
  period_end: string | null;
};

export type MarketplaceSubmission = {
  id: string;
  status: EventVendorStatus;
  quota: MarketplaceQuota;
};

export type MarketplaceEventDetail = MarketplaceEvent & {
  project_description: string;
  event_segment: string;
  event_subcategory: string;
  event_locality: string;
  event_format: string;
  duration: string;
  required_services: string[];
};

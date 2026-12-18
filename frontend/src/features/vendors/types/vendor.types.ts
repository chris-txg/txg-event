import type { PartnerCategory } from '@/features/authentication/types/auth.types';

export interface VendorDirectoryItem {
  id: string;
  business_name: string;
  categories: PartnerCategory[];
  category_display: string;
  description: string | null;
  city: string;
  state: string;
  country: string;
  website?: string | null;
  phone_number?: string | null;
  is_verified_vendor: boolean;
  years_in_business: number;
  service_radius_km: number;
  avatar?: string | null;
  created_at: string;
}

export type EventManagerDirectoryItem = Pick<VendorDirectoryItem, 'id' | 'business_name' | 'city' | 'categories' | 'description'>;

export interface DirectoryFilters {
  search?: string;
  category?: string;
  city?: string;
  page?: number;
  page_size?: number;
}

export interface VendorDirectoryFilters extends DirectoryFilters {
  is_verified?: string;
}

export type InquiryStatus = 'NEW' | 'VIEWED' | 'RESPONDED' | 'DECLINED' | 'CLOSED';

export interface VendorInquiryReply {
  id: string;
  sender_name: string;
  is_vendor_reply: boolean;
  body: string;
  created_at: string;
}

export interface VendorInquiry {
  id: string;
  vendor_id: string;
  vendor_business_name: string;
  vendor_category: string;
  vendor_phone?: string;
  project_id?: string | null;
  project_name?: string | null;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  event_date?: string | null;
  estimated_guests?: number | null;
  estimated_budget?: string;
  message: string;
  status: InquiryStatus;
  status_display: string;
  vendor_notes: string;
  unread_for_vendor: boolean;
  unread_for_sender: boolean;
  vendor_last_read_at?: string | null;
  sender_last_read_at?: string | null;
  replies?: VendorInquiryReply[];
  created_at: string;
  updated_at: string;
}

export interface CreateVendorInquiryPayload {
  project_id?: string | null;
  sender_name: string;
  sender_email: string;
  sender_phone: string;
  event_date?: string | null;
  estimated_guests?: number | null;
  estimated_budget?: string;
  message: string;
}

export type EventVendorStatus =
  | 'SHORTLISTED'
  | 'INQUIRY_SENT'
  | 'QUOTED'
  | 'CONFIRMED'
  | 'DECLINED'
  | 'COMPLETED';

export interface EventVendorAssignment {
  id: string;
  project_id: string;
  vendor_id: string;
  vendor_name: string;
  vendor_category: string;
  vendor_city: string;
  is_verified_vendor: boolean;
  vendor_phone?: string;
  vendor_email?: string;
  service_type: string;
  status: EventVendorStatus;
  status_display: string;
  agreed_budget?: string | number | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface EventVendorBudgetSummary {
  project_id: string;
  project_name: string;
  estimated_budget_range?: string;
  total_allocated_budget: number;
  total_vendors_count: number;
  confirmed_vendors_count: number;
  by_service_type: Record<
    string,
    {
      count: number;
      confirmed_count: number;
      allocated_budget: number;
    }
  >;
}

export interface VendorProjectAssignment {
  id: string;
  project_id: string;
  project_name: string;
  project_created_at: string;
  event_city: string;
  event_country: string;
  proposed_date?: string | null;
  event_format?: string;
  organiser_name?: string;
  service_type: string;
  status: EventVendorStatus;
  status_display: string;
  agreed_budget?: string | number | null;
  proposed_quote?: string | number | null;
  marketplace_message?: string;
  marketplace_submitted_at?: string | null;
  created_by?: string | null;
  recipient_id?: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface VendorProjectDetail extends VendorProjectAssignment {
  event_segment?: string;
  event_category?: string;
  event_subcategory?: string;
  project_description?: string;
  event_objective?: string;
  designation?: string;
  event_state?: string;
  event_locality?: string;
  duration?: string;
  expected_attendance?: string | number | null;
  target_audience?: string;
  required_services?: string[];
}

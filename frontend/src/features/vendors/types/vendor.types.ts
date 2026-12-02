export interface VendorDirectoryItem {
  id: string;
  business_name: string;
  business_category: string;
  category_display: string;
  description: string;
  city: string;
  state: string;
  country: string;
  website?: string | null;
  is_verified_vendor: boolean;
  years_in_business: number;
  service_radius_km: number;
  avatar?: string | null;
  created_at: string;
}

export interface VendorDirectoryFilters {
  search?: string;
  category?: string;
  city?: string;
  is_verified?: string;
  page?: number;
  page_size?: number;
}

export type InquiryStatus = 'NEW' | 'VIEWED' | 'RESPONDED' | 'DECLINED' | 'CLOSED';

export interface VendorInquiry {
  id: string;
  vendor_id: string;
  vendor_business_name: string;
  vendor_category: string;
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

export const VENDOR_CATEGORY_LABELS: Record<string, string> = {
  VENUE: 'Venue & Spaces',
  CATERING: 'Catering & Hospitality',
  AV_TECH: 'Audio-Visual & Tech',
  DECOR: 'Decor & Styling',
  PHOTOGRAPHY: 'Photography & Media',
  ENTERTAINMENT: 'Entertainment & Talent',
  LOGISTICS: 'Logistics & Transport',
  SECURITY: 'Security & Crowd Mgmt',
  MARKETING: 'Marketing & PR',
  OTHER: 'Other Services',
};

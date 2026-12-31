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
  average_rating?: number | string | null;
  rating_count?: number;
  avatar?: string | null;
  created_at: string;
  can_send_inquiry?: boolean;
  has_pending_project_request?: boolean;
  accepted_project_ids?: string[];
  pending_project_ids?: string[];
  declined_project_ids?: string[];
  assigned_project_ids?: string[];
  project_inquiry_map?: Record<string, string>;
  latest_inquiry_id?: string | null;
}

export type EventManagerDirectoryItem = Pick<
  VendorDirectoryItem,
  'id' | 'business_name' | 'city' | 'categories' | 'description' | 'average_rating' | 'rating_count'
>;

export interface PartnerReview {
  id: string;
  assignment_id: string;
  project_id: string;
  project_name: string;
  event_category: string;
  service_type: string;
  vendor_profile_id: string;
  partner_id: string;
  partner_name: string;
  partner_type: string;
  reviewer_name: string;
  rating: number;
  tags: string[];
  comment: string;
  can_edit: boolean;
  editable_until: string;
  created_at: string;
  updated_at: string;
}

export interface PartnerReviewInput {
  assignment_id: string;
  rating: number;
  tags?: string[];
  comment?: string;
}

export interface VendorReviewsSummaryResponse {
  vendor_id: string;
  average_rating: number | null;
  rating_count: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
  top_tags: Array<{ tag: string; count: number }>;
  count: number;
  current_page: number;
  total_pages: number;
  results: PartnerReview[];
}

export interface PendingReviewEventGroup {
  project_id: string;
  project_name: string;
  proposed_date: string | null;
  pending_count: number;
  partners: Array<{
    assignment_id: string;
    vendor_id: string;
    vendor_name: string;
    partner_type: string;
    service_type: string;
    status: EventVendorStatus;
  }>;
}

export interface PendingReviewsResponse {
  total_pending_count: number;
  events: PendingReviewEventGroup[];
}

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

export type QuotationStatus = 'PENDING' | 'ACCEPTED' | 'DECLINED' | 'CANCELLED' | 'SUPERSEDED' | '';

export interface QuotationBudgetExceededError {
  code: 'BUDGET_EXCEEDED';
  can_increase_budget: boolean;
  detail: string;
  quotation_amount: number;
  target_budget?: number;
  other_allocated_budget?: number;
  projected_total_budget?: number;
  remaining_budget?: number;
  shortfall?: number;
  minimum_required_budget?: number;
}

export interface QuotationLineItem {
  name: string;
  qty: number;
  unit: string;
  rate: number;
  amount?: number;
}

export type QuotationGstType = 'cgst_sgst' | 'igst';
export type HostGstPreference = 'inclusive' | 'exclusive';

export interface StructuredQuotationPayload {
  title: string;
  valid_until?: string | null;
  items: QuotationLineItem[];
  discount_type: 'flat' | 'percent';
  discount_value: number;
  gst_rate: number;
  gst_type?: QuotationGstType;
  cgst_rate?: number | null;
  sgst_rate?: number | null;
  gst_included_preference?: HostGstPreference | null;
  is_gst_counter_quote?: boolean;
  credit_amount?: number;
  payment_terms: string;
  advance_percent: number;
  delivery_timeline?: string;
  cancellation_policy?: string;
  inclusions: string[];
  exclusions: string[];
  notes?: string;
}

export interface StructuredQuotationDetails extends StructuredQuotationPayload {
  quote_ref: string;
  items: Array<Required<QuotationLineItem>>;
  subtotal: number;
  discount_amount: number;
  gst_type?: QuotationGstType;
  gst_amount: number;
  cgst_rate?: number;
  cgst_amount?: number;
  sgst_rate?: number;
  sgst_amount?: number;
  igst_rate?: number;
  igst_amount?: number;
  gross_total?: number;
  credit_amount?: number;
  vendor_gst_number?: string | null;
  grand_total: number;
  advance_amount: number;
  balance_amount: number;
  delivery_timeline: string;
  cancellation_policy: string;
  inclusions: string[];
  exclusions: string[];
  notes: string;
}

export interface VendorInquiryReply {
  id: string;
  sender_name: string;
  is_vendor_reply: boolean;
  body: string;
  quotation_amount?: string | number | null;
  quotation_details?: StructuredQuotationDetails | null;
  quotation_status?: QuotationStatus;
  quotation_responded_at?: string | null;
  created_at: string;
}

export interface BudgetFitContext {
  target_budget: number;
  other_allocated_budget: number;
  remaining_budget: number;
  currency?: string;
}

export interface VendorInquiry {
  id: string;
  vendor_id: string;
  vendor_business_name: string;
  vendor_category: string;
  vendor_gst_number?: string | null;
  vendor_phone?: string;
  project_id?: string | null;
  project_name?: string | null;
  project_event_state?: string | null;
  is_read_only?: boolean;
  read_only_reason?: string;
  sender_name: string;
  sender_email: string;
  sender_phone?: string;
  event_date?: string | null;
  estimated_guests?: number | null;
  estimated_budget?: string;
  budget_fit_context?: BudgetFitContext | null;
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
  sender_phone?: string;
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
  partner_id?: string;
  partner_type?: string;
  vendor_id: string;
  inquiry_id?: string | null;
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
  proposed_quote?: string | number | null;
  marketplace_message?: string;
  marketplace_submitted_at?: string | null;
  created_by?: string | null;
  confirmed_by?: string | null;
  confirmed_at?: string | null;
  recipient_id?: string | null;
  notes: string;
  can_rate?: boolean;
  review?: PartnerReview | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectBudgetChangeEntry {
  old_budget: string;
  new_budget: string;
  old_target: number;
  new_target: number;
  delta: number;
  reason: string;
  changed_at: string;
}

export interface EventVendorBudgetSummary {
  project_id: string;
  project_name: string;
  project_status?: string;
  currency?: string;
  estimated_budget_range?: string;
  initial_budget_range?: string;
  budget_change_history?: ProjectBudgetChangeEntry[];
  completed_at?: string | null;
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
  project_status?: string;
  project_status_display?: string;
  project_created_at: string;
  event_city: string;
  event_country: string;
  proposed_date?: string | null;
  event_end_date?: string | null;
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

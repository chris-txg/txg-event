import { bffFetch, BffResponse } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { PaginatedResponse } from '@/features/surveys/types/survey.types';
import {
  CreateVendorInquiryPayload,
  DirectoryFilters,
  EventManagerDirectoryItem,
  EventVendorAssignment,
  EventVendorBudgetSummary,
  EventVendorStatus,
  InquiryStatus,
  PartnerReview,
  PartnerReviewInput,
  PendingReviewsResponse,
  StructuredQuotationPayload,
  VendorDirectoryFilters,
  VendorDirectoryItem,
  VendorInquiry,
  VendorInquiryReply,
  VendorProjectAssignment,
  VendorProjectDetail,
  VendorReviewsSummaryResponse,
} from '@/features/vendors/types/vendor.types';

function directoryParams(filters?: DirectoryFilters) {
  const params = new URLSearchParams();
  if (filters?.search) params.set('search', filters.search);
  if (filters?.category) params.set('category', filters.category);
  if (filters?.city) params.set('city', filters.city);
  if (filters?.page) params.set('page', String(filters.page));
  if (filters?.page_size) params.set('page_size', String(filters.page_size));
  return params;
}

export const vendorClientService = {
  async getVendors(
    filters?: VendorDirectoryFilters
  ): Promise<BffResponse<PaginatedResponse<VendorDirectoryItem> | VendorDirectoryItem[]>> {
    const params = directoryParams(filters);
    if (filters?.is_verified) params.set('is_verified', filters.is_verified);

    return bffFetch<PaginatedResponse<VendorDirectoryItem> | VendorDirectoryItem[]>(
      BFF_ENDPOINTS.VENDORS.LIST(params.toString()),
      { method: 'GET' }
    );
  },

  async getEventManagers(filters?: DirectoryFilters): Promise<BffResponse<PaginatedResponse<EventManagerDirectoryItem>>> {
    return bffFetch<PaginatedResponse<EventManagerDirectoryItem>>(
      BFF_ENDPOINTS.VENDORS.EVENT_MANAGERS(directoryParams(filters).toString()),
      { method: 'GET' }
    );
  },

  async getVendorById(vendorId: string): Promise<BffResponse<VendorDirectoryItem>> {
    return bffFetch<VendorDirectoryItem>(BFF_ENDPOINTS.VENDORS.DETAIL(vendorId), {
      method: 'GET',
      cache: 'no-store',
    });
  },

  async sendInquiry(
    vendorId: string,
    payload: CreateVendorInquiryPayload
  ): Promise<BffResponse<VendorInquiry>> {
    return bffFetch<VendorInquiry>(BFF_ENDPOINTS.VENDORS.INQUIRE(vendorId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getInquiries(
    options?: { status?: string; unread?: boolean; signal?: AbortSignal }
  ): Promise<BffResponse<PaginatedResponse<VendorInquiry> | VendorInquiry[]>> {
    const params = new URLSearchParams();
    if (options?.status && options.status !== 'ALL') params.set('status', options.status);
    if (options?.unread) params.set('unread', 'true');
    return bffFetch<PaginatedResponse<VendorInquiry> | VendorInquiry[]>(
      BFF_ENDPOINTS.VENDORS.INQUIRIES(params.toString()),
      { method: 'GET', signal: options?.signal }
    );
  },

  async updateInquiry(
    inquiryId: string,
    payload: {
      status?: InquiryStatus;
      vendor_notes?: string;
      unread_for_vendor?: boolean;
      unread_for_sender?: boolean;
    }
  ): Promise<BffResponse<VendorInquiry>> {
    return bffFetch<VendorInquiry>(BFF_ENDPOINTS.VENDORS.INQUIRY_DETAIL(inquiryId), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async replyToInquiry(
    inquiryId: string,
    body: string,
    quotationAmount?: number | string | null,
    budgetOptions?: { increase_budget?: boolean; new_budget?: number | string | null },
    quotationDetails?: StructuredQuotationPayload | null
  ): Promise<BffResponse<VendorInquiryReply>> {
    const payload: Record<string, unknown> = { body };
    if (quotationDetails) {
      payload.quotation_details = quotationDetails;
    }
    if (quotationAmount !== undefined && quotationAmount !== null && String(quotationAmount).trim() !== '') {
      payload.quotation_amount = quotationAmount;
    }
    if (budgetOptions?.increase_budget) {
      payload.increase_budget = true;
      if (budgetOptions.new_budget !== undefined && budgetOptions.new_budget !== null) {
        payload.new_budget = budgetOptions.new_budget;
      }
    }
    return bffFetch<VendorInquiryReply>(BFF_ENDPOINTS.VENDORS.INQUIRY_REPLY(inquiryId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async respondToQuotation(
    inquiryId: string,
    replyId: string,
    action: 'ACCEPT' | 'DECLINE' | 'CANCEL',
    options?: {
      increase_budget?: boolean;
      new_budget?: number | string | null;
      reason?: string;
    }
  ): Promise<
    BffResponse<{
      reply: VendorInquiryReply;
      project_id: string | null;
      agreed_budget: number | null;
      updated_event_budget?: number | null;
    }>
  > {
    const payload: Record<string, unknown> = { action };
    if (options?.increase_budget) {
      payload.increase_budget = true;
      if (options.new_budget !== undefined && options.new_budget !== null) {
        payload.new_budget = options.new_budget;
      }
    }
    if (options?.reason !== undefined) {
      payload.reason = options.reason;
    }
    return bffFetch(BFF_ENDPOINTS.VENDORS.INQUIRY_QUOTATION_ACTION(inquiryId, replyId), {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async getProjectVendors(
    projectId: string
  ): Promise<BffResponse<PaginatedResponse<EventVendorAssignment> | EventVendorAssignment[]>> {
    return bffFetch<PaginatedResponse<EventVendorAssignment> | EventVendorAssignment[]>(
      BFF_ENDPOINTS.PROJECTS.VENDORS(projectId),
      { method: 'GET' }
    );
  },

  async assignVendorToProject(
    projectId: string,
    payload: {
      vendor_id: string;
      category_id?: string;
      service_type?: string;
      status?: EventVendorStatus;
      agreed_budget?: number | string | null;
      notes?: string;
    }
  ): Promise<BffResponse<EventVendorAssignment>> {
    return bffFetch<EventVendorAssignment>(BFF_ENDPOINTS.PROJECTS.VENDORS(projectId), {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateProjectVendor(
    projectId: string,
    assignmentId: string,
    payload: {
      service_type?: string;
      status?: EventVendorStatus;
      agreed_budget?: number | string | null;
      notes?: string;
      increase_budget?: boolean;
      new_budget?: number | string | null;
      cancel_agreement?: boolean;
      cancellation_reason?: string;
    }
  ): Promise<BffResponse<EventVendorAssignment>> {
    return bffFetch<EventVendorAssignment>(
      BFF_ENDPOINTS.PROJECTS.VENDOR_DETAIL(projectId, assignmentId),
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async removeProjectVendor(projectId: string, assignmentId: string): Promise<BffResponse<void>> {
    return bffFetch<void>(BFF_ENDPOINTS.PROJECTS.VENDOR_DETAIL(projectId, assignmentId), {
      method: 'DELETE',
    });
  },

  async getProjectVendorBudgetSummary(
    projectId: string
  ): Promise<BffResponse<EventVendorBudgetSummary>> {
    return bffFetch<EventVendorBudgetSummary>(
      BFF_ENDPOINTS.PROJECTS.VENDOR_BUDGET_SUMMARY(projectId),
      { method: 'GET' }
    );
  },

  async getVendorAssignments(
    statusFilter?: string,
    filters?: { direction?: 'sent' | 'received'; search?: string; page?: number; pageSize?: number },
  ): Promise<BffResponse<PaginatedResponse<VendorProjectAssignment> | VendorProjectAssignment[]>> {
    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
    if (filters?.direction) params.set('direction', filters.direction);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.page) params.set('page', String(filters.page));
    if (filters?.pageSize) params.set('page_size', String(filters.pageSize));
    return bffFetch<PaginatedResponse<VendorProjectAssignment> | VendorProjectAssignment[]>(
      BFF_ENDPOINTS.VENDORS.ASSIGNMENTS(params.toString()),
      { method: 'GET' }
    );
  },

  async getVendorAssignmentDetail(
    assignmentId: string
  ): Promise<BffResponse<VendorProjectDetail>> {
    return bffFetch<VendorProjectDetail>(
      BFF_ENDPOINTS.VENDORS.ASSIGNMENT_DETAIL(assignmentId),
      { method: 'GET' }
    );
  },

  async respondToAssignment(
    assignmentId: string,
    status: 'CONFIRMED' | 'DECLINED'
  ): Promise<BffResponse<VendorProjectAssignment>> {
    return bffFetch<VendorProjectAssignment>(
      BFF_ENDPOINTS.VENDORS.ASSIGNMENT_DETAIL(assignmentId),
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  async submitProjectReviews(
    projectId: string,
    reviews: PartnerReviewInput[]
  ): Promise<BffResponse<{ reviews: PartnerReview[] }>> {
    return bffFetch<{ reviews: PartnerReview[] }>(
      BFF_ENDPOINTS.PROJECTS.REVIEWS(projectId),
      {
        method: 'POST',
        body: JSON.stringify({ reviews }),
      }
    );
  },

  async updateProjectReview(
    projectId: string,
    reviewId: string,
    payload: { rating: number; tags?: string[]; comment?: string }
  ): Promise<BffResponse<PartnerReview>> {
    return bffFetch<PartnerReview>(
      BFF_ENDPOINTS.PROJECTS.REVIEW_DETAIL(projectId, reviewId),
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  async getPendingReviews(): Promise<BffResponse<PendingReviewsResponse>> {
    return bffFetch<PendingReviewsResponse>(
      BFF_ENDPOINTS.PROJECTS.PENDING_REVIEWS,
      { method: 'GET', cache: 'no-store' }
    );
  },

  async getVendorReviews(
    vendorId: string,
    page = 1,
    pageSize = 10
  ): Promise<BffResponse<VendorReviewsSummaryResponse>> {
    const params = new URLSearchParams({
      page: String(page),
      page_size: String(pageSize),
    });
    return bffFetch<VendorReviewsSummaryResponse>(
      BFF_ENDPOINTS.VENDORS.REVIEWS(vendorId, params.toString()),
      { method: 'GET', cache: 'no-store' }
    );
  },
};

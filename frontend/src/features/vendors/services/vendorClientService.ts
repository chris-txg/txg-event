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
  VendorDirectoryFilters,
  VendorDirectoryItem,
  VendorInquiry,
  VendorInquiryReply,
  VendorProjectAssignment,
  VendorProjectDetail,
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
    options?: { status?: string; unread?: boolean }
  ): Promise<BffResponse<PaginatedResponse<VendorInquiry> | VendorInquiry[]>> {
    const params = new URLSearchParams();
    if (options?.status && options.status !== 'ALL') params.set('status', options.status);
    if (options?.unread) params.set('unread', 'true');
    return bffFetch<PaginatedResponse<VendorInquiry> | VendorInquiry[]>(
      BFF_ENDPOINTS.VENDORS.INQUIRIES(params.toString()),
      { method: 'GET' }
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
    body: string
  ): Promise<BffResponse<VendorInquiryReply>> {
    return bffFetch<VendorInquiryReply>(BFF_ENDPOINTS.VENDORS.INQUIRY_REPLY(inquiryId), {
      method: 'POST',
      body: JSON.stringify({ body }),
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
};

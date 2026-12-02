import { bffFetch, BffResponse } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { PaginatedResponse } from '@/features/surveys/types/survey.types';
import {
  CreateVendorInquiryPayload,
  EventVendorAssignment,
  EventVendorBudgetSummary,
  EventVendorStatus,
  InquiryStatus,
  VendorDirectoryFilters,
  VendorDirectoryItem,
  VendorInquiry,
} from '@/features/vendors/types/vendor.types';

export const vendorClientService = {
  async getVendors(
    filters?: VendorDirectoryFilters
  ): Promise<BffResponse<PaginatedResponse<VendorDirectoryItem> | VendorDirectoryItem[]>> {
    const params = new URLSearchParams();
    if (filters?.search) params.set('search', filters.search);
    if (filters?.category) params.set('category', filters.category);
    if (filters?.city) params.set('city', filters.city);
    if (filters?.is_verified) params.set('is_verified', filters.is_verified);
    if (filters?.page) params.set('page', String(filters.page));
    if (filters?.page_size) params.set('page_size', String(filters.page_size));

    return bffFetch<PaginatedResponse<VendorDirectoryItem> | VendorDirectoryItem[]>(
      BFF_ENDPOINTS.VENDORS.LIST(params.toString()),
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
    statusFilter?: string
  ): Promise<BffResponse<PaginatedResponse<VendorInquiry> | VendorInquiry[]>> {
    const params = new URLSearchParams();
    if (statusFilter && statusFilter !== 'ALL') params.set('status', statusFilter);
    return bffFetch<PaginatedResponse<VendorInquiry> | VendorInquiry[]>(
      BFF_ENDPOINTS.VENDORS.INQUIRIES(params.toString()),
      { method: 'GET' }
    );
  },

  async updateInquiry(
    inquiryId: string,
    payload: { status?: InquiryStatus; vendor_notes?: string }
  ): Promise<BffResponse<VendorInquiry>> {
    return bffFetch<VendorInquiry>(BFF_ENDPOINTS.VENDORS.INQUIRY_DETAIL(inquiryId), {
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
};

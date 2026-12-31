export type UserType = 'ADMIN' | 'ADMIN_STAFF' | 'CUSTOMER' | 'VENDOR' | 'EVENT_MANAGER' | 'PARTICIPANT';

export type PartnerCategory = { id: string; name: string };

export type VerificationStatus = 'PENDING' | 'VERIFIED' | 'REJECTED';

export interface CustomerProfile {
  id: string;
  user: string;
  company_name?: string | null;
  gst_number?: string | null;
  city?: string | null;
  created_at: string;
  updated_at: string;
}

export interface VendorProfile {
  id: string;
  user: string;
  business_name: string;
  categories: PartnerCategory[];
  city: string;
  description?: string | null;
  gst_number?: string | null;
  verification_status: VerificationStatus;
  is_verified_vendor?: boolean;
  years_in_business?: number;
  rating?: string | number;
  total_reviews?: number;
  is_available?: boolean;
  created_at: string;
  updated_at: string;
}

export interface User {
  id: string;
  email: string;
  username: string;
  first_name: string;
  last_name: string;
  user_type: UserType;
  phone?: string | null;
  phone_number?: string | null;
  is_verified: boolean;
  is_superuser?: boolean;
  is_staff?: boolean;
  customer_profile?: CustomerProfile | null;
  vendor_profile?: VendorProfile | null;
  event_manager_profile?: VendorProfile | null;
  created_at?: string;
}

export interface AuthTokens {
  access: string;
  refresh: string;
}

export interface AuthResponse {
  user: User;
  tokens?: AuthTokens;
  message?: string;
}

export interface SessionData {
  user: User | null;
  isAuthenticated: boolean;
}

export interface ApiErrorResponse {
  detail?: string;
  error?: string;
  errors?: Record<string, string[] | string>;
  [key: string]: unknown;
}

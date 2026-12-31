import { useQuery } from '@tanstack/react-query';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import type { PartnerCategory } from '@/features/authentication/types/auth.types';
import type { HostPricing } from '@/features/pricing/useDashboardPricing';
import { bffFetch } from '@/lib/api/bff-client';

export type SignupPartnerType = 'event_managers' | 'service_providers';

type SignupOptions = {
  host_pricing: HostPricing;
  partners: Record<SignupPartnerType, {
    categories: PartnerCategory[];
    plans: { id: string; name: string; price: string; billing_period_months: number }[];
    paid_plans_coming_soon?: boolean;
    automatic_plan?: { id: string; name: string; quotation_credits: number | null } | null;
  }>;
};

export const formatSignupPrice = (price: string) => new Intl.NumberFormat('en-IN', {
  style: 'currency', currency: 'INR', minimumFractionDigits: 0,
}).format(Number(price));

export function useSignupOptions() {
  return useQuery({
    queryKey: ['signup-options'],
    queryFn: async ({ signal }) => {
      const result = await bffFetch<SignupOptions>(BFF_ENDPOINTS.SIGNUP_OPTIONS, { signal, cache: 'no-store' });
      if (!result.ok || !result.data) throw new Error('Unable to load signup options. Please try again.');
      return result.data;
    },
  });
}

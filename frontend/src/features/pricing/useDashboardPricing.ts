import { useQuery } from '@tanstack/react-query';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { bffFetch } from '@/lib/api/bff-client';
import { isPartnerAccount } from './plan-routing';

export type HostPricing = { event_price: string; signup_credits: number };
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0 });
export const formatPricingAmount = (amount: string) => rupees.format(Number(amount));

type PartnerPlan = {
  id: string;
  name: string;
  price: string;
  billing_period_months: number;
  monthly_quote_limit: number | null;
  listing_placement: 'standard' | 'featured' | 'top';
};

export type RenewalMode = 'at_expiry' | 'instant';

export type PartnerSubscription = {
  id: string;
  plan_id: string;
  replaces_subscription_id: string | null;
  plan_name: string;
  price: string;
  billing_period_months: number;
  status: 'pending' | 'scheduled' | 'active' | 'past_due' | 'ended';
  renewal_mode?: RenewalMode | '';
  checkout_url: string;
  checkout_order: { order_id: string; key_id: string; amount: number; currency: string } | null;
  checkout_cancelled_at: string | null;
  refund_requested: boolean;
  is_recurring: boolean;
  is_one_time: boolean;
  is_plan_switch?: boolean;
  is_test: boolean;
  billing_cycles: number;
  paid_cycles: number;
  created_at: string;
  current_period_start?: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  replacement?: { kind: 'upgraded' | 'switched' | 'renewed'; plan_name: string; replaced_at: string } | null;
  expired?: boolean;
};

export type PartnerPricing = {
  kind: 'service_provider' | 'event_manager';
  plans: PartnerPlan[];
  current_subscription: (PartnerSubscription & { monthly_quote_limit?: number | null }) | null;
  pending_subscription: PartnerSubscription | null;
  scheduled_subscription?: PartnerSubscription | null;
  recent_subscriptions: PartnerSubscription[];
  has_valid_subscription: boolean;
  has_used_free_plan: boolean;
  paid_plans_coming_soon?: boolean;
  checkout_available: boolean;
};

type DashboardPricing = {
  kind: 'host';
  pricing: HostPricing;
  remaining_credits: number;
  event_creation_location_error?: string | null;
} | PartnerPricing;

export const dashboardPricingKey = (user?: { id: string; user_type: string } | null) => ['dashboard-pricing', user?.id, user?.user_type] as const;

export function hasValidPartnerPlan(pricing?: DashboardPricing) {
  if (!pricing || pricing.kind === 'host' || !pricing.has_valid_subscription) return false;
  const expiry = pricing.current_subscription?.current_period_end;
  if (!expiry || Date.parse(expiry) > Date.now()) return true;
  const scheduled = pricing.scheduled_subscription;
  return Boolean(scheduled?.current_period_start && scheduled.current_period_end &&
    Date.parse(scheduled.current_period_start) <= Date.now() && Date.parse(scheduled.current_period_end) > Date.now());
}

export async function fetchDashboardPricing(signal?: AbortSignal) {
  const timeout = AbortSignal.timeout(10_000);
  const result = await bffFetch<DashboardPricing>(BFF_ENDPOINTS.PRICING, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    cache: 'no-store',
  });
  if (!result.ok || !result.data) throw new Error('Unable to load pricing. Please try again.');
  return result.data;
}

export function useDashboardPricing(enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: dashboardPricingKey(user),
    enabled: enabled && (user?.user_type === 'CUSTOMER' || isPartnerAccount(user)),
    queryFn: ({ signal }) => fetchDashboardPricing(signal),
    staleTime: 15_000,
    retry: false,
    networkMode: 'always',
    refetchOnWindowFocus: true,
    refetchInterval: query => {
      const pricing = query.state.data;
      if (!pricing || pricing.kind === 'host') return false;
      if (pricing.pending_subscription) return 10_000;
      const subscription = pricing.current_subscription;
      if (!subscription) return false;
      const expiry = subscription.current_period_end;
      if (!pricing.has_valid_subscription || !expiry) return subscription.is_recurring ? 30_000 : false;
      return Math.min(30_000, Math.max(1000, Date.parse(expiry) - Date.now() + 100));
    },
  });
}

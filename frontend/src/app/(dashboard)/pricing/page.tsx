import { DashboardPricing } from '@/features/pricing/DashboardPricing';

// The dashboard renders pricing after checking the session in the browser.
export const instant = false;

export default function PricingPage() {
  return <DashboardPricing />;
}

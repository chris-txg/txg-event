'use client';

import Link from 'next/link';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { formatPricingAmount, useDashboardPricing } from './useDashboardPricing';
import { PartnerPlanPicker } from './PartnerPlanPicker';

export function HostPricingNotice() {
  const { data, isError } = useDashboardPricing();
  if (isError) return <Alert variant="warning">Event pricing is temporarily unavailable. <Link className="underline" href={APP_ROUTES.PRICING}>View event pricing</Link></Alert>;
  if (data?.kind !== 'host') return null;

  return <Alert variant="info" title="Event pricing" role="note">
    The signup allowance is {data.pricing.signup_credits} free event credits. The configured fee after credits is {formatPricingAmount(data.pricing.event_price)} per event.
    {' '}Checkout and credit redemption are coming later. <Link className="underline" href={APP_ROUTES.PRICING}>View event pricing</Link>
  </Alert>;
}

export function DashboardPricing() {
  const { user } = useAuth();
  const pricingQuery = useDashboardPricing();
  const isHost = user?.user_type === 'CUSTOMER';
  const isManager = user?.user_type === 'EVENT_MANAGER';
  const isPartner = isManager || user?.user_type === 'VENDOR';
  const pricing = pricingQuery.data;
  const title = isPartner ? isManager ? 'Event Manager Plans' : 'Service Provider Plans' : 'Event Pricing';

  return <div className="space-y-6">
    <header>
      <h1 className="text-2xl font-bold tracking-tight text-[#30232A] sm:text-3xl">{title}</h1>
      {isHost && <p className="mt-1 text-sm text-[#75666D]">Free signup credits and pay-per-event pricing for Event Hosts.</p>}
      {isPartner && <p className="mt-1 text-sm text-[#75666D]">New paid plans cover one plan period. Renew manually when your plan expires.</p>}
    </header>

    {!isHost && !isPartner && <Card>Pricing is available for Host and partner accounts.</Card>}
    {(isHost || isPartner) && pricingQuery.isPending && <Spinner className="py-8" />}
    {pricingQuery.isError && <Alert title="Unable to load pricing">
      <Button type="button" variant="outline" size="sm" onClick={() => { void pricingQuery.refetch(); }}>Try again</Button>
    </Alert>}

    {pricing?.kind === 'host' && <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <h2 className="text-base font-semibold text-[#421827]">Free signup credits</h2>
          <p className="mt-2 text-3xl font-bold text-[#421827]">{pricing.pricing.signup_credits}</p>
          <p className="mt-2 text-sm text-[#75666D]">Each signup credit will cover one event.</p>
        </Card>
        <Card>
          <h2 className="text-base font-semibold text-[#421827]">Price per event after credits</h2>
          <p className="mt-2 text-3xl font-bold text-[#421827]">{formatPricingAmount(pricing.pricing.event_price)}</p>
          <p className="mt-2 text-sm text-[#75666D]">{Number(pricing.pricing.event_price) === 0 ? 'Additional events are free at the current price.' : 'This fee applies to each additional event once the free credits are used.'}</p>
        </Card>
      </div>
      <Alert variant="info" role="note">Event checkout and credit redemption are coming later. Event creation is currently free.</Alert>
      <Link href={APP_ROUTES.PROJECT_NEW} className="inline-flex rounded-xl bg-[#762D46] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#542037]">Create an event</Link>
    </>}

    {pricing && pricing.kind !== 'host' && <PartnerPlanPicker pricing={pricing} variant="pricing" />}
  </div>;
}

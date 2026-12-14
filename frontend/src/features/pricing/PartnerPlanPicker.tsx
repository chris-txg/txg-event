'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { bffFetch } from '@/lib/api/bff-client';
import { dashboardPricingKey, formatPricingAmount, type PartnerPricing, type PartnerSubscription } from './useDashboardPricing';
import { SubscriptionHistory } from './SubscriptionHistory';

const placementLabels = { standard: 'Standard', featured: 'Featured', top: 'Top of category' };
const formatLimit = (value: number | null) => value === null ? 'Unlimited' : value.toLocaleString('en-IN');
const formatPeriod = (months: number) => months === 1 ? 'month' : `${months} months`;
const formatTerm = (months: number) => months === 1 ? '1 month' : formatPeriod(months);
const billingDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const subscriptionStatus = { pending: 'Pending', active: 'Active', past_due: 'Payment issue', ended: 'Ended' };
const noticeDuration = 5000;

type PlanAction = { planId: string; action: 'select'; testActivation?: boolean }
  | { subscriptionId: string; action: 'sync'; automatic?: boolean }
  | { subscriptionId: string; action: 'cancel' };

export function PartnerPlanPicker({ pricing, variant = 'choose-plan' }: {
  pricing: PartnerPricing;
  variant?: 'choose-plan' | 'pricing';
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [notice, setNotice] = useState('');
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const current = pricing.current_subscription;
  const pending = pricing.pending_subscription;
  const pendingId = pending?.id;
  const hasCurrentPaidPlan = current?.is_recurring || current?.is_one_time;
  const upgradingFromFree = pricing.has_valid_subscription && current?.status === 'active' && Number(current.price) === 0;
  const hasPaidPlans = pricing.plans.some(plan => Number(plan.price) > 0);
  const showTestNotice = pricing.test_activation_available && hasPaidPlans && !pricing.has_valid_subscription && !pending && !hasCurrentPaidPlan;

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), noticeDuration);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const { mutate, isPending, isError, error } = useMutation({
    mutationFn: async (action: PlanAction) => {
      const endpoint = action.action === 'select'
        ? BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.SELECT
        : BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.ACTION(action.subscriptionId, action.action);
      const result = await bffFetch<PartnerSubscription>(endpoint, {
        method: 'POST', body: JSON.stringify(action.action === 'select'
          ? { plan_id: action.planId, test_activation: action.testActivation }
          : {}),
      });
      if (!result.ok || !result.data) {
        const error = result.error as { detail?: unknown } | null;
        throw new Error(typeof error?.detail === 'string' ? error.detail : 'Unable to update your subscription. Please try again.');
      }
      return result.data;
    },
    onSuccess: async (subscription, action) => {
      await client.invalidateQueries({ queryKey: dashboardPricingKey(user) });
      setConfirmCancel(null);
      if (subscription.cancel_at_period_end) setNotice('Your subscription will end after the current billing period.');
      else if (subscription.is_test) setNotice(`${subscription.plan_name} is active for testing.`);
      else if (subscription.status === 'active') setNotice(`${subscription.plan_name} is active.`);
      else if (subscription.status === 'ended') setNotice(`${subscription.plan_name} has ended.`);
      else if (subscription.status === 'past_due') setNotice('Razorpay reported a payment issue.');
      else if (action.action === 'sync' && !action.automatic) setNotice('Razorpay is still awaiting payment.');
    },
  });

  useEffect(() => {
    if (!pendingId || isPending) return;

    function checkPaymentOnReturn() {
      if (document.visibilityState === 'visible' && pendingId) {
        mutate({ subscriptionId: pendingId, action: 'sync', automatic: true });
      }
    }

    document.addEventListener('visibilitychange', checkPaymentOnReturn);
    return () => document.removeEventListener('visibilitychange', checkPaymentOnReturn);
  }, [pendingId, isPending, mutate]);

  function submit(action: PlanAction) {
    setNotice('');
    mutate(action);
  }

  function cancelActions(subscription: PartnerSubscription) {
    if (confirmCancel !== subscription.id) return <Button type="button" variant="outline" size="sm" disabled={isPending}
      onClick={() => setConfirmCancel(subscription.id)}>{subscription.status === 'pending' ? 'Discard checkout' : 'Cancel subscription'}</Button>;

    return <div className="space-y-2">
      <p className="text-sm text-[#75666D]">{subscription.is_one_time
        ? 'This cancels the payment link. You can start a new checkout later.'
        : subscription.status === 'active'
          ? 'Your plan stays active through this billing period. Future renewals will stop.'
          : 'This ends the subscription and stops future payments.'}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={isPending} onClick={() => submit({ subscriptionId: subscription.id, action: 'cancel' })}>Confirm cancellation</Button>
        <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={() => setConfirmCancel(null)}>Keep subscription</Button>
      </div>
    </div>;
  }

  return <>
    {notice && <Alert variant="success" role="status">{notice}</Alert>}
    {isError && <Alert title="Subscription update failed">{error.message}</Alert>}
    {showTestNotice && <Alert variant="info" role="note">Choose “Continue for testing purpose” to activate a plan and open your workspace without payment.</Alert>}
    {!pricing.checkout_available && !pricing.test_activation_available && hasPaidPlans && <Alert variant="info" role="note">
      Paid checkout is temporarily unavailable.
    </Alert>}

    {current && <Card className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#75666D]">Current plan</p>
          <h2 className="mt-1 text-2xl font-bold text-[#421827]">{current.plan_name}</h2>
        </div>
        <span className="rounded-full bg-[#F4E5EA] px-3 py-1 text-xs font-semibold text-[#421827]">
          {current.status === 'active' && !pricing.has_valid_subscription ? 'Inactive' : subscriptionStatus[current.status]}
        </span>
      </div>
      <dl className="grid gap-4 rounded-2xl bg-[#FBF7F8] p-4 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-[#75666D]">Plan price</dt>
          <dd className="mt-1 font-semibold text-[#421827]">
            {formatPricingAmount(current.price)} {current.is_one_time
              ? `for ${formatTerm(current.billing_period_months)}`
              : `/ ${formatPeriod(current.billing_period_months)}`}
          </dd>
        </div>
        {variant === 'pricing' && <div>
          <dt className="text-[#75666D]">Quotations per month</dt>
          <dd className="mt-1 font-semibold text-[#421827]">
            {current.monthly_quote_limit === undefined ? 'Unavailable' : formatLimit(current.monthly_quote_limit)}
          </dd>
        </div>}
        <div>
          <dt className="text-[#75666D]">{!current.is_recurring || current.cancel_at_period_end ? 'Expiry date' : 'Current billing period ends'}</dt>
          <dd className="mt-1 font-semibold text-[#421827]">
            {current.current_period_end ? <time dateTime={current.current_period_end}>{billingDate.format(new Date(current.current_period_end))}</time>
              : 'Unavailable'}
          </dd>
        </div>
        <div>
          <dt className="text-[#75666D]">Billing</dt>
          <dd className="mt-1 font-semibold text-[#421827]">
            {current.is_test ? 'Test activation, no payment collected'
              : current.is_one_time ? 'One-time payment'
                : !current.is_recurring ? 'Free plan'
                : current.cancel_at_period_end ? 'Ends after the current period' : 'Recurring'}
          </dd>
        </div>
        {current.is_recurring && current.billing_cycles > 0 && <div>
          <dt className="text-[#75666D]">Paid billing cycles</dt>
          <dd className="mt-1 font-semibold text-[#421827]">{current.paid_cycles} of {current.billing_cycles}</dd>
        </div>}
      </dl>
      {current.is_recurring && <div className="flex flex-wrap items-start gap-2">
        <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => submit({ subscriptionId: current.id, action: 'sync' })}>Refresh status</Button>
        {!current.cancel_at_period_end && cancelActions(current)}
      </div>}
    </Card>}

    {pending && <Card className="space-y-3">
      <h2 className="text-xl font-bold text-[#421827]">{upgradingFromFree ? 'Upgrade pending' : 'Payment pending'} for {pending.plan_name}</h2>
      {upgradingFromFree && <p className="text-sm text-[#75666D]">Your free plan stays active through its expiry date or until payment is confirmed.</p>}
      {pending.is_one_time ? (
        <p className="text-sm text-[#75666D]">
          Pay {formatPricingAmount(pending.price)} for {formatTerm(pending.billing_period_months)} of access.
          {' '}Renew manually when the plan expires.
        </p>
      ) : (
        <p className="text-sm text-[#75666D]">
          {formatPricingAmount(pending.price)} every {formatPeriod(pending.billing_period_months)} for up to {pending.billing_cycles} payments. You can cancel future renewals.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        {pending.checkout_url && <a href={pending.checkout_url} target="_blank" rel="noopener noreferrer"
          className="inline-flex rounded-xl bg-[#762D46] px-4 py-2 text-sm font-semibold text-white hover:bg-[#542037]">Continue to Razorpay</a>}
        <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => submit({ subscriptionId: pending.id, action: 'sync' })}>Check payment status</Button>
        {cancelActions(pending)}
      </div>
    </Card>}

    {pricing.plans.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {pricing.plans.map(plan => {
        const free = Number(plan.price) === 0;
        const isCurrent = current?.plan_id === plan.id && free === (Number(current.price) === 0);
        const isCurrentPaidOrFree = isCurrent && !current.is_test;
        const freeAlreadyUsed = free && pricing.has_used_free_plan;
        const actionBlocked = isPending || Boolean(pending) || hasCurrentPaidPlan;
        const showTestAction = !free && pricing.test_activation_available && !pending && !hasCurrentPaidPlan && !isCurrent;
        const showStandardAction = free || pricing.checkout_available || !showTestAction || isCurrent;
        return <Card key={plan.id} className="flex h-full flex-col">
          <h2 className="text-xl font-bold text-[#421827]">{plan.name}</h2>
          <p className="mt-2 text-sm text-[#75666D]">
            <strong className="text-2xl text-[#421827]">{formatPricingAmount(plan.price)}</strong> for {formatTerm(plan.billing_period_months)}
          </p>
          <dl className="my-5 grow divide-y divide-[#F4E5EA] text-sm">
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-[#75666D]">Quotations per month</dt>
              <dd className="text-right font-semibold text-[#421827]">{formatLimit(plan.monthly_quote_limit)}</dd>
            </div>
            {variant === 'choose-plan' && <div className="flex justify-between gap-3 py-2">
              <dt className="text-[#75666D]">Listing placement</dt>
              <dd className="text-right font-semibold text-[#421827]">{placementLabels[plan.listing_placement]}</dd>
            </div>}
          </dl>
          <div className="flex flex-wrap gap-2">
            {showTestAction && <Button type="button" className="grow" disabled={isPending}
              onClick={() => submit({ planId: plan.id, action: 'select', testActivation: true })}>
              Continue for testing purpose
            </Button>}
            {showStandardAction && <Button type="button" className="grow"
              variant={showTestAction ? 'outline' : 'primary'}
              disabled={actionBlocked || isCurrentPaidOrFree || freeAlreadyUsed || (!free && !pricing.checkout_available)}
              onClick={() => submit({ planId: plan.id, action: 'select' })}>
              {isCurrentPaidOrFree || (isCurrent && !pricing.checkout_available) ? 'Current plan'
                : pending?.plan_id === plan.id ? 'Checkout started'
                  : freeAlreadyUsed ? 'Free plan already used'
                    : free ? 'Activate free plan' : upgradingFromFree ? 'Upgrade' : 'Start checkout'}
            </Button>}
          </div>
        </Card>;
      })}
    </div> : <Card>There are no active plans for this account type.</Card>}
    <SubscriptionHistory subscriptions={pricing.recent_subscriptions} />
  </>;
}

'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import type { MarketplaceQuota } from '@/features/projects/types/marketplace.types';
import { bffFetch } from '@/lib/api/bff-client';
import { loadRazorpayCheckout, type RazorpayPaymentResponse } from '@/lib/payments/razorpay-checkout';
import { dashboardPricingKey, formatPricingAmount, type PartnerPricing, type PartnerSubscription, type RenewalMode } from './useDashboardPricing';
import { SubscriptionHistory } from './SubscriptionHistory';
import { PlanExpiryWarning } from './PlanExpiryWarning';

const placementPriority = { standard: 0, featured: 1, top: 2 };
const formatLimit = (value: number | null) => value === null ? 'Unlimited' : value.toLocaleString('en-IN');
const formatPeriod = (months: number) => months === 1 ? 'month' : `${months} months`;
const formatTerm = (months: number) => months === 1 ? '1 month' : formatPeriod(months);
const billingDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const subscriptionStatus = { pending: 'Pending', scheduled: 'Renewal scheduled', active: 'Active', past_due: 'Payment issue', ended: 'Ended' };
const noticeDuration = 5000;
const confirmationRetryDelays = [0, 750, 1500, 3000, 5000, 8000];

type PlanAction = { planId: string; action: 'select'; replacesSubscriptionId?: string; renewalMode?: RenewalMode }
  | { subscriptionId: string; action: 'sync'; automatic?: boolean }
  | { subscriptionId: string; action: 'cancel' }
  | { subscriptionId: string; action: 'activate' }
  | { subscriptionId: string; action: 'verify'; payment: RazorpayPaymentResponse };

type PlanActionResult = Pick<PartnerSubscription,
  'plan_name' | 'status' | 'is_one_time' | 'is_plan_switch' | 'cancel_at_period_end' | 'checkout_cancelled_at' | 'refund_requested'
> & { pricing?: PartnerPricing };

async function requestPlanAction(action: PlanAction, signal?: AbortSignal) {
  const endpoint = action.action === 'select'
    ? BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.SELECT
    : BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.ACTION(action.subscriptionId, action.action);
  const body = action.action === 'select'
    ? { plan_id: action.planId, replaces_subscription_id: action.replacesSubscriptionId, renewal_mode: action.renewalMode }
    : action.action === 'verify' ? action.payment : {};
  return bffFetch<PlanActionResult>(endpoint, {
    method: 'POST', body: JSON.stringify(body), signal,
  });
}

async function updatePlan(action: PlanAction): Promise<PlanActionResult> {
  let nextAction = action;
  const confirming = action.action === 'verify';
  const delays = confirming ? confirmationRetryDelays : [0];

  for (const [index, delay] of delays.entries()) {
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const result = await requestPlanAction(nextAction, confirming ? AbortSignal.timeout(15_000) : undefined);
    const lastAttempt = index === delays.length - 1;
    if (result.ok && result.data) {
      if (!confirming || result.data.status !== 'pending' || lastAttempt) return result.data;
      // The signature was accepted. Reconcile the same order until the gateway reports payment.
      nextAction = { subscriptionId: action.subscriptionId, action: 'sync', automatic: true };
      continue;
    }
    const retryable = result.status === 0 || result.status === 408 || result.status === 429 || result.status >= 500;
    if (confirming && retryable) {
      if (!lastAttempt) continue;
      throw new Error('Payment confirmation is taking longer than expected. Check payment status again shortly.');
    }
    const error = result.error as { detail?: unknown } | null;
    throw new Error(typeof error?.detail === 'string' ? error.detail : 'Unable to update your subscription. Please try again.');
  }
  throw new Error('Unable to confirm payment. Check payment status again shortly.');
}

export function PartnerPlanPicker({ pricing, variant = 'choose-plan' }: {
  pricing: PartnerPricing;
  variant?: 'choose-plan' | 'pricing';
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const [notice, setNotice] = useState('');
  const [confirmCancel, setConfirmCancel] = useState<string | null>(null);
  const [confirmSwitch, setConfirmSwitch] = useState<string | null>(null);
  const [confirmActivation, setConfirmActivation] = useState<string | null>(null);
  const [pendingSelectPlan, setPendingSelectPlan] = useState<{
    planId: string;
    name: string;
    price: string;
    free: boolean;
    upgrading: boolean;
    switching?: boolean;
    renewalMode?: RenewalMode;
    replacesSubscriptionId?: string;
  } | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [submittedPaymentId, setSubmittedPaymentId] = useState<string | null>(null);
  const checkout = useRef<{ close?: () => void } | null>(null);
  const current = pricing.current_subscription;
  const quota = useQuery({
    queryKey: ['event-marketplace-quota', user?.id],
    enabled: variant === 'pricing' && Boolean(user?.id && current),
    queryFn: async ({ signal }) => {
      const result = await bffFetch<MarketplaceQuota>(BFF_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, { signal, cache: 'no-store' });
      if (!result.ok || !result.data) throw new Error('Unable to load your quotation allowance.');
      return result.data;
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: query => {
      const expiry = query.state.data?.period_end;
      return expiry ? Math.min(30_000, Math.max(1000, Date.parse(expiry) - Date.now() + 100)) : 30_000;
    },
  });
  const allowance = quota.data;
  const pending = pricing.pending_subscription;
  const scheduled = pricing.scheduled_subscription;
  const pendingId = pending?.id;
  const paymentSubmitted = Boolean(pendingId && submittedPaymentId === pendingId);
  const plans = variant === 'choose-plan'
    ? [...pricing.plans].sort((a, b) => placementPriority[b.listing_placement] - placementPriority[a.listing_placement])
    : pricing.plans;
  const hasCurrentPaidPlan = current?.is_recurring || current?.is_one_time;
  const canSwitchPaidPlan = current?.is_one_time && current.status === 'active' && pricing.has_valid_subscription;
  const renewalPlan = canSwitchPaidPlan && current.current_period_end
    ? pricing.plans.find(plan => plan.id === current.plan_id && Number(plan.price) > 0)
    : undefined;
  const expiredRenewal = current ? undefined : pricing.recent_subscriptions.find(subscription =>
    subscription.expired && subscription.is_one_time && subscription.paid_cycles > 0 && !subscription.refund_requested && !subscription.checkout_cancelled_at,
  );
  const upgradingFromFree = pricing.has_valid_subscription && current?.status === 'active' && Number(current.price) === 0;
  const hasPaidPlans = pricing.plans.some(plan => Number(plan.price) > 0);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), noticeDuration);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(() => () => {
    const activeCheckout = checkout.current;
    checkout.current = null;
    activeCheckout?.close?.();
  }, []);

  const { mutate, isPending, isError, error } = useMutation({
    mutationFn: updatePlan,
    onSuccess: async (subscription, action) => {
      const queryKey = dashboardPricingKey(user);
      if (subscription.status === 'active') {
        void client.invalidateQueries({ queryKey: ['event-marketplace-quota', user?.id] });
      }
      if (subscription.pricing) {
        await client.cancelQueries({ queryKey });
        client.setQueryData(queryKey, subscription.pricing);
      } else {
        await client.invalidateQueries({ queryKey });
      }
      setConfirmCancel(null);
      setConfirmSwitch(null);
      setConfirmActivation(null);
      setPendingSelectPlan(null);
      if (subscription.cancel_at_period_end) setNotice('Your subscription will end after the current billing period.');
      else if (subscription.status === 'scheduled') setNotice(subscription.is_plan_switch ? `Switch to ${subscription.plan_name} is scheduled.` : `${subscription.plan_name} renewal is scheduled.`);
      else if (subscription.status === 'active' && action.action === 'cancel' && subscription.is_one_time) setNotice('Payment was already complete. Your plan is active.');
      else if (subscription.status === 'active') setNotice(`${subscription.plan_name} is active.`);
      else if (subscription.checkout_cancelled_at) setNotice(subscription.refund_requested
        ? 'Payment cancelled. A refund has been requested.'
        : 'Payment cancelled. You can choose a plan whenever you’re ready.');
      else if (subscription.status === 'ended') setNotice(`${subscription.plan_name} has ended.`);
      else if (subscription.status === 'past_due') setNotice('Razorpay reported a payment issue.');
      else if (action.action === 'verify') setNotice('');
      else if (action.action === 'sync' && !action.automatic) setNotice('Razorpay is still awaiting payment.');
    },
    onError: () => {
      setPendingSelectPlan(null);
      setConfirmActivation(null);
    },
  });

  useEffect(() => {
    if (!pendingId || isPending || isCheckoutOpen) return;

    function checkPaymentOnReturn() {
      if (document.visibilityState === 'visible' && !checkout.current && pendingId) {
        mutate({ subscriptionId: pendingId, action: 'sync', automatic: true });
      }
    }

    document.addEventListener('visibilitychange', checkPaymentOnReturn);
    return () => document.removeEventListener('visibilitychange', checkPaymentOnReturn);
  }, [pendingId, isPending, isCheckoutOpen, mutate]);

  function submit(action: PlanAction) {
    setNotice('');
    setCheckoutError('');
    mutate(action);
  }

  async function openCheckout(subscription: PartnerSubscription) {
    const order = subscription.checkout_order;
    if (!order || checkout.current || paymentSubmitted) return;

    const activeCheckout: { close?: () => void } = {};
    checkout.current = activeCheckout;
    setIsCheckoutOpen(true);
    setCheckoutError('');
    setNotice('');

    function finishCheckout() {
      if (checkout.current !== activeCheckout) return false;
      checkout.current = null;
      setIsCheckoutOpen(false);
      return true;
    }

    try {
      const Razorpay = await loadRazorpayCheckout();
      if (checkout.current !== activeCheckout) return;
      let callbackHandled = false;
      const paymentModal = new Razorpay({
        key: order.key_id,
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
        name: 'Event Manager',
        description: subscription.plan_name,
        theme: { color: '#762D46' },
        modal: { ondismiss: finishCheckout },
        handler: payment => {
          if (callbackHandled) return;
          callbackHandled = true;
          finishCheckout();
          setSubmittedPaymentId(subscription.id);
          submit({ subscriptionId: subscription.id, action: 'verify', payment });
        },
      });
      activeCheckout.close = () => paymentModal.close?.();
      paymentModal.open();
    } catch (error) {
      if (finishCheckout()) setCheckoutError(error instanceof Error ? error.message : 'Unable to open Razorpay Checkout.');
    }
  }

  function cancelActions(subscription: PartnerSubscription) {
    const isPendingPayment = subscription.status === 'pending';
    const disabled = isPending || isCheckoutOpen;
    if (confirmCancel !== subscription.id) return <Button type="button" variant="outline" size="sm" disabled={disabled}
      onClick={() => setConfirmCancel(subscription.id)}>{isPendingPayment ? 'Cancel payment' : 'Cancel subscription'}</Button>;

    return <div className="space-y-2">
      <p className="text-sm text-[#75666D]">{subscription.checkout_order
        ? 'This closes the pending checkout. If Razorpay captures the payment after cancellation, we’ll request a refund.'
        : subscription.is_one_time
          ? 'This cancels the payment link. You can start a new checkout later.'
        : subscription.status === 'active'
          ? 'Your plan stays active through this billing period. Future renewals will stop.'
          : 'This ends the subscription and stops future payments.'}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" disabled={disabled} onClick={() => submit({ subscriptionId: subscription.id, action: 'cancel' })}>Confirm cancellation</Button>
        <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setConfirmCancel(null)}>
          {isPendingPayment ? 'Keep checkout' : 'Keep subscription'}
        </Button>
      </div>
    </div>;
  }

  return <>
    {notice && <Alert variant="success" role="status">{notice}</Alert>}
    {isError && <Alert title="Subscription update failed">{error.message}</Alert>}
    {!pricing.checkout_available && hasPaidPlans && <Alert variant="info" role="note">
      Paid checkout is temporarily unavailable.
    </Alert>}

    {variant === 'pricing' && current && pricing.has_valid_subscription && (
      <PlanExpiryWarning subscription={current} scheduled={scheduled} hasPendingPayment={Boolean(pending)} />
    )}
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
          <dt className="text-[#75666D]">Quotes remaining</dt>
          <dd className="mt-1 space-y-2 font-semibold text-[#421827]" aria-live="polite">
            {quota.isError ? (
              <div className="flex flex-wrap items-center gap-2">
                <span>Unavailable</span>
                <button type="button" className="text-xs underline" onClick={() => { void quota.refetch(); }}>Retry</button>
              </div>
            ) : !allowance ? 'Loading…' : !allowance.has_active_plan ? 'No active plan' : allowance.remaining === null ? 'Unlimited' : (
              <>
                <p className="tabular-nums">{formatLimit(allowance.remaining)} of {formatLimit(allowance.monthly_limit)}</p>
                {allowance.monthly_limit !== null && allowance.monthly_limit > 0 && (
                  <progress className="block h-2 w-full overflow-hidden rounded-full accent-[#762D46]" aria-label="Quotation and enquiry allowance used" value={allowance.used} max={allowance.monthly_limit} />
                )}
              </>
            )}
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
            {current.is_one_time ? 'One-time payment'
              : !current.is_recurring ? 'Free plan'
              : current.cancel_at_period_end ? 'Ends after the current period' : 'Recurring'}
          </dd>
        </div>
        {current.is_recurring && current.billing_cycles > 0 && <div>
          <dt className="text-[#75666D]">Paid billing cycles</dt>
          <dd className="mt-1 font-semibold text-[#421827]">{current.paid_cycles} of {current.billing_cycles}</dd>
        </div>}
      </dl>
      {renewalPlan && current && !scheduled && <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm"
          disabled={isPending || Boolean(pending) || !pricing.checkout_available}
          onClick={() => setPendingSelectPlan({
            planId: renewalPlan.id,
            name: renewalPlan.name,
            price: renewalPlan.price,
            free: false,
            upgrading: false,
            renewalMode: 'at_expiry',
            replacesSubscriptionId: current.id,
          })}>
          Renew Plan
        </Button>
      </div>}
      {current.is_recurring && <div className="flex flex-wrap items-start gap-2">
        <Button type="button" size="sm" variant="outline" disabled={isPending} onClick={() => submit({ subscriptionId: current.id, action: 'sync' })}>Refresh status</Button>
        {!current.cancel_at_period_end && cancelActions(current)}
      </div>}
    </Card>}

    {scheduled && <Card className="space-y-2">
      <h2 className="text-xl font-bold text-[#421827]">{scheduled.is_plan_switch ? 'Plan switch scheduled for' : 'Renewal scheduled for'} {scheduled.plan_name}</h2>
      <p className="text-sm text-[#75666D]">Payment received. Your next plan activates automatically on expiry, or you can activate it now.</p>
      <p className="text-sm font-semibold text-[#421827]">
        {scheduled.current_period_start && <time dateTime={scheduled.current_period_start}>{billingDate.format(new Date(scheduled.current_period_start))}</time>}
        {scheduled.current_period_end && <> – <time dateTime={scheduled.current_period_end}>{billingDate.format(new Date(scheduled.current_period_end))}</time></>}
      </p>
      <Button type="button" size="sm" disabled={isPending} onClick={() => setConfirmActivation(scheduled.id)}>Activate Now</Button>
    </Card>}

    {pending && <Card className="space-y-3">
      <h2 className="text-xl font-bold text-[#421827]">{pending.is_plan_switch ? 'Plan switch pending' : pending.renewal_mode ? 'Renewal pending' : pending.replaces_subscription_id ? 'Plan switch pending' : upgradingFromFree ? 'Upgrade pending' : 'Payment pending'} for {pending.plan_name}</h2>
      {upgradingFromFree && <p className="text-sm text-[#75666D]">Your free plan stays active through its expiry date or until payment is confirmed.</p>}
      {pending.renewal_mode === 'at_expiry' && <p className="text-sm text-[#75666D]">{current
        ? 'After payment, your next plan will be queued until expiry. You can activate it sooner.'
        : 'Your new plan starts as soon as payment is confirmed.'}</p>}
      {pending.renewal_mode === 'instant' && <p className="text-sm text-[#75666D]">Your quotes reset after payment and your remaining validity carries forward.</p>}
      {!pending.renewal_mode && current && pending.replaces_subscription_id === current.id && <p className="text-sm text-[#75666D]">
        {current.plan_name} stays active until its expiry date or until this payment is confirmed.
      </p>}
      {pending.is_one_time ? (
        <p className="text-sm text-[#75666D]">
          Pay {formatPricingAmount(pending.price)} for {formatTerm(pending.billing_period_months)} of access.
        </p>
      ) : (
        <p className="text-sm text-[#75666D]">
          {formatPricingAmount(pending.price)} every {formatPeriod(pending.billing_period_months)} for up to {pending.billing_cycles} payments. You can cancel future renewals.
        </p>
      )}
      <div className="flex flex-wrap items-start gap-2">
        {pending.checkout_order ? <Button type="button" disabled={isPending || isCheckoutOpen || paymentSubmitted}
          onClick={() => { void openCheckout(pending); }}>Pay with Razorpay</Button>
        : pending.checkout_url && <a href={pending.checkout_url} rel="noreferrer"
          className="inline-flex rounded-xl bg-[#762D46] px-4 py-2 text-sm font-semibold text-white hover:bg-[#542037]">Continue to Razorpay</a>}
        <Button type="button" size="sm" variant="outline" disabled={isPending || isCheckoutOpen} onClick={() => submit({ subscriptionId: pending.id, action: 'sync' })}>Check payment status</Button>
        {!paymentSubmitted && cancelActions(pending)}
      </div>
      {paymentSubmitted && <Alert variant="info" role="status">
        {isPending ? 'Payment submitted. Confirming your subscription…' : 'Payment submitted. Check payment status again if your plan is still pending.'}
      </Alert>}
      {checkoutError && <Alert title="Unable to open checkout">{checkoutError}</Alert>}
    </Card>}

    {plans.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {plans.map(plan => {
        const free = Number(plan.price) === 0;
        const isCurrent = current?.plan_id === plan.id && free === (Number(current.price) === 0);
        const freeAlreadyUsed = free && pricing.has_used_free_plan;
        const switchingPlan = !isCurrent && !free && canSwitchPaidPlan;
        const expiredPlanChange = free ? undefined : expiredRenewal;
        const renewingExpired = expiredPlanChange?.plan_id === plan.id;
        const switchingExpired = Boolean(expiredPlanChange && !renewingExpired);
        const blockedByCurrentPlan = hasCurrentPaidPlan && !switchingPlan;
        const actionBlocked = isPending || Boolean(pending || scheduled) || blockedByCurrentPlan || isCurrent
          || freeAlreadyUsed || (!free && !pricing.checkout_available);
        return <Card key={plan.id} className="flex h-full flex-col">
          <h2 className="text-xl font-bold text-[#421827]">{plan.name}</h2>
          <p className="mt-2 text-sm text-[#75666D]">
            <strong className="text-2xl text-[#421827]">{formatPricingAmount(plan.price)}</strong> for {formatTerm(plan.billing_period_months)}
          </p>
          <dl className="my-5 grow divide-y divide-[#F4E5EA] text-sm">
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-[#75666D]">Quotations per plan period</dt>
              <dd className="text-right font-semibold text-[#421827]">{formatLimit(plan.monthly_quote_limit)}</dd>
            </div>
          </dl>
          {switchingPlan && current && confirmSwitch === plan.id ? <div className="space-y-2">
            <p className="text-sm text-[#75666D]">
              Pay {formatPricingAmount(plan.price)} to queue {plan.name} until {current.plan_name} expires. You can activate the new plan earlier and keep your remaining validity.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={actionBlocked}
                onClick={() => submit({ planId: plan.id, action: 'select', replacesSubscriptionId: current.id, renewalMode: 'at_expiry' })}>
                Continue to payment
              </Button>
              <Button type="button" variant="outline" disabled={isPending} onClick={() => setConfirmSwitch(null)}>Keep current plan</Button>
            </div>
          </div> : <div className="flex flex-wrap gap-2">
            <Button type="button" className="grow"
              disabled={actionBlocked}
              onClick={() =>
                switchingPlan
                  ? setConfirmSwitch(plan.id)
                  : setPendingSelectPlan({
                      planId: plan.id,
                      name: plan.name,
                      price: plan.price,
                      free,
                      upgrading: upgradingFromFree,
                      switching: switchingExpired,
                      renewalMode: expiredPlanChange ? 'at_expiry' : undefined,
                      replacesSubscriptionId: expiredPlanChange?.id,
                    })
              }>
              {isCurrent ? 'Current plan'
                : pending?.plan_id === plan.id ? 'Checkout started'
                  : freeAlreadyUsed ? 'Free plan already used'
                    : scheduled ? 'Plan queued'
                      : blockedByCurrentPlan ? 'Current plan must end first'
                      : pending ? 'Checkout in progress'
                        : switchingPlan || switchingExpired ? 'Switch plan'
                          : renewingExpired ? 'Renew Plan' : free ? 'Activate free plan' : upgradingFromFree ? 'Upgrade' : 'Start checkout'}
            </Button>
          </div>}
        </Card>;
      })}
    </div> : <Card>There are no active plans for this account type.</Card>}
    <SubscriptionHistory subscriptions={pricing.recent_subscriptions} />

    <ConfirmActionModal
      open={Boolean(pendingSelectPlan)}
      variant="primary"
      title={
        pendingSelectPlan?.switching ? `Switch to ${pendingSelectPlan.name}?`
          : pendingSelectPlan?.renewalMode ? `Renew ${pendingSelectPlan.name}?`
          : pendingSelectPlan?.free
          ? `Activate ${pendingSelectPlan.name}?`
          : pendingSelectPlan?.upgrading
            ? `Upgrade to ${pendingSelectPlan.name}?`
            : `Start checkout for ${pendingSelectPlan?.name ?? 'plan'}?`
      }
      description={
        pendingSelectPlan?.renewalMode ? (
          <>
            Pay {formatPricingAmount(pendingSelectPlan.price)} for another plan period.{' '}
            {current
              ? 'Your renewal is queued until your current plan expires. You can activate it earlier whenever you are ready.'
              : 'Your new plan and fresh quote allowance start immediately after payment.'}
          </>
        ) : pendingSelectPlan?.free ? (
          <>
            Are you sure you want to activate the free plan{' '}
            <strong className="text-[#30232A]">{pendingSelectPlan.name}</strong>?
          </>
        ) : (
          <>
            Proceed to checkout for{' '}
            <strong className="text-[#30232A]">{pendingSelectPlan?.name}</strong> (
            {pendingSelectPlan ? formatPricingAmount(pendingSelectPlan.price) : ''})?
          </>
        )
      }
      confirmLabel={
        pendingSelectPlan?.renewalMode ? 'Continue to payment'
          : pendingSelectPlan?.free
          ? 'Yes, Activate Plan'
          : pendingSelectPlan?.upgrading
            ? 'Yes, Upgrade Plan'
            : 'Yes, Start Checkout'
      }
      isLoading={isPending}
      onCancel={() => setPendingSelectPlan(null)}
      onConfirm={() => {
        if (pendingSelectPlan) {
          submit({ planId: pendingSelectPlan.planId, action: 'select', renewalMode: pendingSelectPlan.renewalMode, replacesSubscriptionId: pendingSelectPlan.replacesSubscriptionId });
        }
      }}
    />
    <ConfirmActionModal
      open={Boolean(scheduled && confirmActivation === scheduled.id)}
      variant="primary"
      title={`Activate ${scheduled?.plan_name ?? 'queued plan'} now?`}
      description={<>Your current plan ends immediately and any unused quotes expire. Your fresh quote allowance starts now, and your new expiry date is preserved. No additional payment is required.</>}
      confirmLabel="Activate Now"
      isLoading={isPending}
      onCancel={() => setConfirmActivation(null)}
      onConfirm={() => {
        if (scheduled) submit({ subscriptionId: scheduled.id, action: 'activate' });
      }}
    />
  </>;
}

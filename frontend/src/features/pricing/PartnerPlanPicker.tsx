'use client';

import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import type { MarketplaceQuota } from '@/features/projects/types/marketplace.types';
import { bffFetch } from '@/lib/api/bff-client';
import { loadRazorpayCheckout, type RazorpayPaymentResponse } from '@/lib/payments/razorpay-checkout';
import {
  dashboardPricingKey,
  formatPricingAmount,
  type PartnerPricing,
  type PartnerSubscription,
  type RenewalMode,
} from './useDashboardPricing';
import { SubscriptionHistory } from './SubscriptionHistory';
import { PlanExpiryWarning } from './PlanExpiryWarning';

const placementPriority = { standard: 0, featured: 1, top: 2 };
const formatLimit = (value: number | null) =>
  value === null ? 'Unlimited' : value.toLocaleString('en-IN');
const formatPeriod = (months: number) => (months === 1 ? 'month' : `${months} months`);
const formatTerm = (months: number) => (months === 1 ? '1 month' : formatPeriod(months));
const billingDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});
const subscriptionStatus = {
  pending: 'Pending',
  scheduled: 'Renewal scheduled',
  active: 'Active',
  past_due: 'Payment issue',
  ended: 'Ended',
};
const noticeDuration = 5000;
const confirmationRetryDelays = [0, 750, 1500, 3000, 5000, 8000];

type PlanAction =
  | { planId: string; action: 'select'; replacesSubscriptionId?: string; renewalMode?: RenewalMode }
  | { subscriptionId: string; action: 'sync'; automatic?: boolean }
  | { subscriptionId: string; action: 'cancel' }
  | { subscriptionId: string; action: 'activate' }
  | { subscriptionId: string; action: 'verify'; payment: RazorpayPaymentResponse };

type PlanActionResult = Pick<
  PartnerSubscription,
  | 'plan_name'
  | 'status'
  | 'is_one_time'
  | 'is_plan_switch'
  | 'cancel_at_period_end'
  | 'checkout_cancelled_at'
  | 'refund_requested'
> & { pricing?: PartnerPricing };

async function requestPlanAction(action: PlanAction, signal?: AbortSignal) {
  const endpoint =
    action.action === 'select'
      ? BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.SELECT
      : BFF_ENDPOINTS.PARTNER_SUBSCRIPTIONS.ACTION(action.subscriptionId, action.action);
  const body =
    action.action === 'select'
      ? {
          plan_id: action.planId,
          replaces_subscription_id: action.replacesSubscriptionId,
          renewal_mode: action.renewalMode,
        }
      : action.action === 'verify'
        ? action.payment
        : {};
  return bffFetch<PlanActionResult>(endpoint, {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  });
}

async function updatePlan(action: PlanAction): Promise<PlanActionResult> {
  let nextAction = action;
  const confirming = action.action === 'verify';
  const delays = confirming ? confirmationRetryDelays : [0];

  for (const [index, delay] of delays.entries()) {
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    const result = await requestPlanAction(
      nextAction,
      confirming ? AbortSignal.timeout(15_000) : undefined
    );
    const lastAttempt = index === delays.length - 1;
    if (result.ok && result.data) {
      if (!confirming || result.data.status !== 'pending' || lastAttempt) return result.data;
      // The signature was accepted. Reconcile the same order until the gateway reports payment.
      nextAction = { subscriptionId: action.subscriptionId, action: 'sync', automatic: true };
      continue;
    }
    const retryable =
      result.status === 0 || result.status === 408 || result.status === 429 || result.status >= 500;
    if (confirming && retryable) {
      if (!lastAttempt) continue;
      throw new Error(
        'Payment confirmation is taking longer than expected. Check payment status again shortly.'
      );
    }
    const error = result.error as { detail?: unknown } | null;
    throw new Error(
      typeof error?.detail === 'string'
        ? error.detail
        : 'Unable to update your subscription. Please try again.'
    );
  }
  throw new Error('Unable to confirm payment. Check payment status again shortly.');
}

function getCurrentBadgeStyle(status: PartnerSubscription['status'], isValid: boolean) {
  if (status === 'active' && isValid) {
    return {
      pill: 'bg-emerald-50 border-emerald-200 text-emerald-800',
      dot: 'bg-emerald-500',
    };
  }
  if (status === 'past_due') {
    return {
      pill: 'bg-rose-50 border-rose-200 text-rose-800',
      dot: 'bg-rose-500',
    };
  }
  if (status === 'pending' || status === 'scheduled') {
    return {
      pill: 'bg-amber-50 border-amber-200 text-amber-800',
      dot: 'bg-amber-500',
    };
  }
  return {
    pill: 'bg-[#F5EEF1] border-[#E3D3DA] text-[#5F4B57]',
    dot: 'bg-[#8C7580]',
  };
}

export function PartnerPlanPicker({
  pricing,
  variant = 'choose-plan',
}: {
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
      const result = await bffFetch<MarketplaceQuota>(BFF_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, {
        signal,
        cache: 'no-store',
      });
      if (!result.ok || !result.data) throw new Error('Unable to load your quotation allowance.');
      return result.data;
    },
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => {
      const expiry = query.state.data?.period_end;
      return expiry
        ? Math.min(30_000, Math.max(1000, Date.parse(expiry) - Date.now() + 100))
        : 30_000;
    },
  });

  const allowance = quota.data;
  const paidPlansComingSoon = pricing.paid_plans_coming_soon;
  const pending = pricing.pending_subscription;
  const blockingPending = paidPlansComingSoon ? null : pending;
  const scheduled = pricing.scheduled_subscription;
  const pendingId = pending?.id;
  const paymentSubmitted = Boolean(pendingId && submittedPaymentId === pendingId);
  const plans =
    variant === 'choose-plan'
      ? [...pricing.plans].sort(
          (a, b) => placementPriority[b.listing_placement] - placementPriority[a.listing_placement]
        )
      : pricing.plans;
  const hasCurrentPaidPlan = current?.is_recurring || current?.is_one_time;
  const canSwitchPaidPlan =
    current?.is_one_time && current.status === 'active' && pricing.has_valid_subscription;
  const renewalPlan =
    canSwitchPaidPlan && current.current_period_end
      ? pricing.plans.find((plan) => plan.id === current.plan_id && Number(plan.price) > 0)
      : undefined;
  const expiredRenewal = current
    ? undefined
    : pricing.recent_subscriptions.find(
        (subscription) =>
          subscription.expired &&
          subscription.is_one_time &&
          subscription.paid_cycles > 0 &&
          !subscription.refund_requested &&
          !subscription.checkout_cancelled_at
      );
  const upgradingFromFree =
    pricing.has_valid_subscription &&
    current?.status === 'active' &&
    Number(current.price) === 0;
  const hasPaidPlans = pricing.plans.some((plan) => Number(plan.price) > 0);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(() => setNotice(''), noticeDuration);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useEffect(
    () => () => {
      const activeCheckout = checkout.current;
      checkout.current = null;
      activeCheckout?.close?.();
    },
    []
  );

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
      if (subscription.cancel_at_period_end)
        setNotice('Your subscription will end after the current billing period.');
      else if (subscription.status === 'scheduled')
        setNotice(
          subscription.is_plan_switch
            ? `Switch to ${subscription.plan_name} is scheduled.`
            : `${subscription.plan_name} renewal is scheduled.`
        );
      else if (subscription.status === 'active' && action.action === 'cancel' && subscription.is_one_time)
        setNotice('Payment was already complete. Your plan is active.');
      else if (subscription.status === 'active') setNotice(`${subscription.plan_name} is active.`);
      else if (subscription.checkout_cancelled_at)
        setNotice(
          subscription.refund_requested
            ? 'Payment cancelled. A refund has been requested.'
            : 'Payment cancelled. You can choose a plan whenever you’re ready.'
        );
      else if (subscription.status === 'ended') setNotice(`${subscription.plan_name} has ended.`);
      else if (subscription.status === 'past_due') setNotice('Razorpay reported a payment issue.');
      else if (action.action === 'verify') setNotice('');
      else if (action.action === 'sync' && !action.automatic)
        setNotice('Razorpay is still awaiting payment.');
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
    if (paidPlansComingSoon || !order || checkout.current || paymentSubmitted) return;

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
        handler: (payment) => {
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
      if (finishCheckout())
        setCheckoutError(
          error instanceof Error ? error.message : 'Unable to open Razorpay Checkout.'
        );
    }
  }

  function cancelActions(subscription: PartnerSubscription) {
    const isPendingPayment = subscription.status === 'pending';
    const disabled = isPending || isCheckoutOpen;
    if (confirmCancel !== subscription.id)
      return (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => setConfirmCancel(subscription.id)}
        >
          {isPendingPayment ? 'Cancel payment' : 'Cancel subscription'}
        </Button>
      );

    return (
      <div className="space-y-2 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-3.5">
        <p className="text-xs sm:text-sm text-[#6B5A62]">
          {subscription.checkout_order
            ? 'This closes the pending checkout. If Razorpay captures the payment after cancellation, we’ll request a refund.'
            : subscription.is_one_time
              ? 'This cancels the payment link. You can start a new checkout later.'
              : subscription.status === 'active'
                ? 'Your plan stays active through this billing period. Future renewals will stop.'
                : 'This ends the subscription and stops future payments.'}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={disabled}
            onClick={() => submit({ subscriptionId: subscription.id, action: 'cancel' })}
          >
            Confirm cancellation
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => setConfirmCancel(null)}
          >
            {isPendingPayment ? 'Keep checkout' : 'Keep subscription'}
          </Button>
        </div>
      </div>
    );
  }

  const currentBadge = current
    ? getCurrentBadgeStyle(current.status, pricing.has_valid_subscription)
    : null;
  const quotaMax = Math.max(allowance?.monthly_limit ?? 0, 1);
  const quotaUsedPct =
    allowance && allowance.monthly_limit !== null && allowance.monthly_limit > 0
      ? Math.min(100, Math.max(0, Math.round((allowance.used / quotaMax) * 100)))
      : 0;

  return (
    <>
      {notice && (
        <Alert variant="success" role="status">
          {notice}
        </Alert>
      )}
      {isError && <Alert title="Subscription update failed">{error.message}</Alert>}
      {!paidPlansComingSoon && !pricing.checkout_available && hasPaidPlans && (
        <Alert variant="info" role="note">
          Paid checkout is temporarily unavailable.
        </Alert>
      )}

      {variant === 'pricing' && current && pricing.has_valid_subscription && (
        <PlanExpiryWarning
          subscription={current}
          scheduled={scheduled}
          hasPendingPayment={Boolean(pending)}
        />
      )}

      {/* Current Plan Frosted Card */}
      {current && currentBadge && (
        <section className="services-reveal-2 workspace-card rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#136954] via-[#762D46] to-[#E5A93C]" />

          <div className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8C7580]">
                  Current plan
                </p>
                <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-[#2E101B]">
                  {current.plan_name}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${currentBadge.pill}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${currentBadge.dot}`} />
                <span>
                  {current.status === 'active' && !pricing.has_valid_subscription
                    ? 'Inactive'
                    : subscriptionStatus[current.status]}
                </span>
              </span>
            </div>

            <dl className="grid gap-3.5 text-sm sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-4">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                  Plan price
                </dt>
                <dd className="mt-1.5 text-base font-extrabold text-[#2E101B] tabular-nums">
                  {formatPricingAmount(current.price)}{' '}
                  <span className="text-xs font-medium text-[#75666D]">
                    {current.is_one_time
                      ? `for ${formatTerm(current.billing_period_months)}`
                      : `/ ${formatPeriod(current.billing_period_months)}`}
                  </span>
                </dd>
              </div>

              {variant === 'pricing' && (
                <div className="rounded-2xl bg-gradient-to-br from-[#FCF5F8] to-[#FDF9F3] border border-[#EAD7DF] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                      Quotes remaining
                    </dt>
                    {allowance && allowance.has_active_plan && allowance.remaining !== null && (
                      <span className="text-[10px] font-bold text-[#762D46] tabular-nums">
                        {allowance.used} used
                      </span>
                    )}
                  </div>
                  <dd className="mt-1.5 space-y-2 font-extrabold text-[#2E101B]" aria-live="polite">
                    {quota.isError ? (
                      <div className="flex flex-wrap items-center gap-2 text-sm">
                        <span>Unavailable</span>
                        <button
                          type="button"
                          className="text-xs font-semibold text-[#762D46] underline cursor-pointer"
                          onClick={() => {
                            void quota.refetch();
                          }}
                        >
                          Retry
                        </button>
                      </div>
                    ) : !allowance ? (
                      <span className="text-sm font-medium text-[#75666D]">Loading…</span>
                    ) : !allowance.has_active_plan ? (
                      <span className="text-sm font-semibold text-[#6B5A62]">No active plan</span>
                    ) : allowance.remaining === null ? (
                      <span className="text-base font-extrabold text-[#17725C]">Unlimited</span>
                    ) : (
                      <>
                        <p className="text-base font-extrabold tabular-nums">
                          {formatLimit(allowance.remaining)} of {formatLimit(allowance.monthly_limit)}
                        </p>
                        {allowance.monthly_limit !== null && allowance.monthly_limit > 0 && (
                          <div
                            role="progressbar"
                            aria-label="Quotation and enquiry allowance used"
                            aria-valuemin={0}
                            aria-valuemax={allowance.monthly_limit}
                            aria-valuenow={allowance.used}
                            className="h-2 w-full rounded-full bg-[#EDE0E6] overflow-hidden"
                          >
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C] transition-all duration-500"
                              style={{ width: `${quotaUsedPct}%` }}
                            />
                          </div>
                        )}
                      </>
                    )}
                  </dd>
                </div>
              )}

              <div className="rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-4">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                  {!current.is_recurring || current.cancel_at_period_end
                    ? 'Expiry date'
                    : 'Current billing period ends'}
                </dt>
                <dd className="mt-1.5 text-base font-extrabold text-[#2E101B] tabular-nums">
                  {current.current_period_end ? (
                    <time dateTime={current.current_period_end}>
                      {billingDate.format(new Date(current.current_period_end))}
                    </time>
                  ) : (
                    'Unavailable'
                  )}
                </dd>
              </div>

              <div className="rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-4">
                <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                  Billing
                </dt>
                <dd className="mt-1.5 text-base font-extrabold text-[#2E101B]">
                  {current.is_one_time
                    ? 'One-time payment'
                    : !current.is_recurring
                      ? 'Free plan'
                      : current.cancel_at_period_end
                        ? 'Ends after the current period'
                        : 'Recurring'}
                </dd>
              </div>

              {current.is_recurring && current.billing_cycles > 0 && (
                <div className="rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-4">
                  <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                    Paid billing cycles
                  </dt>
                  <dd className="mt-1.5 text-base font-extrabold text-[#2E101B] tabular-nums">
                    {current.paid_cycles} of {current.billing_cycles}
                  </dd>
                </div>
              )}
            </dl>

            {renewalPlan && current && !scheduled && (
              <div className="flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={paidPlansComingSoon || isPending || Boolean(pending) || !pricing.checkout_available}
                  onClick={() =>
                    setPendingSelectPlan({
                      planId: renewalPlan.id,
                      name: renewalPlan.name,
                      price: renewalPlan.price,
                      free: false,
                      upgrading: false,
                      renewalMode: 'at_expiry',
                      replacesSubscriptionId: current.id,
                    })
                  }
                  className="quotation-cta-glossy inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>{paidPlansComingSoon ? 'Coming Soon' : 'Renew Plan'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {current.is_recurring && (
              <div className="flex flex-wrap items-start gap-2.5 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isPending}
                  onClick={() => submit({ subscriptionId: current.id, action: 'sync' })}
                >
                  Refresh status
                </Button>
                {!current.cancel_at_period_end && cancelActions(current)}
              </div>
            )}
          </div>
        </section>
      )}

      {/* Scheduled Renewal / Switch Card */}
      {scheduled && (
        <section className="workspace-card rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#68C7AE]" />
          <div className="p-6 space-y-3">
            <h2 className="text-lg font-extrabold tracking-tight text-[#2E101B]">
              {scheduled.is_plan_switch ? 'Plan switch scheduled for' : 'Renewal scheduled for'}{' '}
              {scheduled.plan_name}
            </h2>
            <p className="text-xs sm:text-sm text-[#6B5A62]">
              Payment received. Your next plan activates automatically on expiry, or you can activate
              it now.
            </p>
            <p className="text-sm font-bold text-[#2E101B] tabular-nums">
              {scheduled.current_period_start && (
                <time dateTime={scheduled.current_period_start}>
                  {billingDate.format(new Date(scheduled.current_period_start))}
                </time>
              )}
              {scheduled.current_period_end && (
                <>
                  {' '}
                  –{' '}
                  <time dateTime={scheduled.current_period_end}>
                    {billingDate.format(new Date(scheduled.current_period_end))}
                  </time>
                </>
              )}
            </p>
            <div className="pt-1">
              <button
                type="button"
                disabled={isPending}
                onClick={() => setConfirmActivation(scheduled.id)}
                className="quotation-cta-glossy inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
              >
                <span>Activate Now</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Pending Payment Card */}
      {pending && (
        <section className="workspace-card rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#C88A1E] via-[#E5A93C] to-[#D95D52]" />
          <div className="p-6 space-y-3">
            <h2 className="text-lg font-extrabold tracking-tight text-[#2E101B]">
              {pending.is_plan_switch
                ? 'Plan switch pending'
                : pending.renewal_mode
                  ? 'Renewal pending'
                  : pending.replaces_subscription_id
                    ? 'Plan switch pending'
                    : upgradingFromFree
                      ? 'Upgrade pending'
                      : 'Payment pending'}{' '}
              for {pending.plan_name}
            </h2>
            {upgradingFromFree && (
              <p className="text-xs sm:text-sm text-[#6B5A62]">
                Your free plan stays active through its expiry date or until payment is confirmed.
              </p>
            )}
            {pending.renewal_mode === 'at_expiry' && (
              <p className="text-xs sm:text-sm text-[#6B5A62]">
                {current
                  ? 'After payment, your next plan will be queued until expiry. You can activate it sooner.'
                  : 'Your new plan starts as soon as payment is confirmed.'}
              </p>
            )}
            {pending.renewal_mode === 'instant' && (
              <p className="text-xs sm:text-sm text-[#6B5A62]">
                Your quotes reset after payment and your remaining validity carries forward.
              </p>
            )}
            {!pending.renewal_mode && current && pending.replaces_subscription_id === current.id && (
              <p className="text-xs sm:text-sm text-[#6B5A62]">
                {current.plan_name} stays active until its expiry date or until this payment is
                confirmed.
              </p>
            )}
            {!paidPlansComingSoon && (pending.is_one_time ? (
              <p className="text-xs sm:text-sm text-[#6B5A62] tabular-nums">
                Pay {formatPricingAmount(pending.price)} for{' '}
                {formatTerm(pending.billing_period_months)} of access.
              </p>
            ) : (
              <p className="text-xs sm:text-sm text-[#6B5A62] tabular-nums">
                {formatPricingAmount(pending.price)} every{' '}
                {formatPeriod(pending.billing_period_months)} for up to {pending.billing_cycles}{' '}
                payments. You can cancel future renewals.
              </p>
            ))}
            <div className="flex flex-wrap items-start gap-2.5 pt-1">
              {!paidPlansComingSoon && (pending.checkout_order ? (
                <button
                  type="button"
                  disabled={isPending || isCheckoutOpen || paymentSubmitted}
                  onClick={() => {
                    void openCheckout(pending);
                  }}
                  className="quotation-cta-glossy inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <span>Pay with Razorpay</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              ) : (
                pending.checkout_url && (
                  <a
                    href={pending.checkout_url}
                    rel="noreferrer"
                    className="quotation-cta-glossy inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm"
                  >
                    <span>Continue to Razorpay</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isPending || isCheckoutOpen}
                onClick={() => submit({ subscriptionId: pending.id, action: 'sync' })}
              >
                Check payment status
              </Button>
              {!paymentSubmitted && cancelActions(pending)}
            </div>
            {paymentSubmitted && (
              <Alert variant="info" role="status">
                {isPending
                  ? 'Payment submitted. Confirming your subscription…'
                  : 'Payment submitted. Check payment status again if your plan is still pending.'}
              </Alert>
            )}
            {checkoutError && <Alert title="Unable to open checkout">{checkoutError}</Alert>}
          </div>
        </section>
      )}

      {/* Available Plans Grid */}
      {plans.length ? (
        <div className="services-reveal-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {plans.map((plan) => {
            const free = Number(plan.price) === 0;
            const isCurrent =
              current?.plan_id === plan.id && free === (Number(current.price) === 0);
            const comingSoon = !free && paidPlansComingSoon;
            const freeAlreadyUsed = free && pricing.has_used_free_plan;
            const switchingPlan = !isCurrent && !free && canSwitchPaidPlan;
            const expiredPlanChange = free ? undefined : expiredRenewal;
            const renewingExpired = expiredPlanChange?.plan_id === plan.id;
            const switchingExpired = Boolean(expiredPlanChange && !renewingExpired);
            const blockedByCurrentPlan = hasCurrentPaidPlan && !switchingPlan;
            const actionBlocked =
              isPending ||
              comingSoon ||
              Boolean(blockingPending || scheduled) ||
              blockedByCurrentPlan ||
              isCurrent ||
              freeAlreadyUsed ||
              (!free && !pricing.checkout_available);

            const ctaLabel = isCurrent
              ? 'Current plan'
              : blockingPending?.plan_id === plan.id
                ? 'Checkout started'
                : freeAlreadyUsed
                  ? 'Free plan already used'
                  : scheduled
                    ? 'Plan queued'
                    : blockedByCurrentPlan
                      ? 'Current plan must end first'
                      : blockingPending
                        ? 'Checkout in progress'
                        : switchingPlan || switchingExpired
                          ? 'Switch plan'
                          : renewingExpired
                            ? 'Renew Plan'
                            : free
                              ? 'Activate free plan'
                              : upgradingFromFree
                                ? 'Upgrade'
                                : 'Start checkout';

            return (
              <div
                key={plan.id}
                className="workspace-card workspace-vendor-card flex h-full flex-col rounded-3xl overflow-hidden"
              >
                <div
                  className={`h-1.5 w-full ${
                    isCurrent
                      ? 'bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]'
                      : 'bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C]'
                  }`}
                />
                <div className="p-6 flex flex-1 flex-col justify-between gap-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="text-lg font-extrabold tracking-tight text-[#2E101B]">
                        {plan.name}
                      </h2>
                      {isCurrent && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>Active</span>
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline gap-1.5">
                      <strong className="text-3xl font-extrabold tracking-tight text-[#762D46] tabular-nums">
                        {formatPricingAmount(plan.price)}
                      </strong>
                      <span className="text-xs font-medium text-[#75666D]">
                        for {formatTerm(plan.billing_period_months)}
                      </span>
                    </div>

                    <dl className="mt-5 divide-y divide-[#F2E6EB] text-xs sm:text-sm border-t border-b border-[#F2E6EB]">
                      <div className="flex items-center justify-between gap-3 py-3">
                        <dt className="text-[#6B5A62]">Quotations per plan period</dt>
                        <dd className="text-right font-extrabold text-[#2E101B] tabular-nums">
                          {formatLimit(plan.monthly_quote_limit)}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  {!comingSoon && switchingPlan && current && confirmSwitch === plan.id ? (
                    <div className="space-y-2.5 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] p-3.5">
                      <p className="text-xs text-[#6B5A62] leading-relaxed">
                        Pay {formatPricingAmount(plan.price)} to queue {plan.name} until{' '}
                        {current.plan_name} expires. You can activate the new plan earlier and keep
                        your remaining validity.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={actionBlocked}
                          onClick={() =>
                            submit({
                              planId: plan.id,
                              action: 'select',
                              replacesSubscriptionId: current.id,
                              renewalMode: 'at_expiry',
                            })
                          }
                        >
                          Continue to payment
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isPending}
                          onClick={() => setConfirmSwitch(null)}
                        >
                          Keep current plan
                        </Button>
                      </div>
                    </div>
                  ) : isCurrent ? (
                    <button
                      type="button"
                      disabled
                      className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl bg-[#F4E9EE] border border-[#E4D1DA] text-xs font-bold text-[#762D46]/80 cursor-not-allowed"
                    >
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span>{ctaLabel}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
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
                      }
                      className={`w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition-all ${
                        actionBlocked
                          ? 'bg-[#F4E9EE] border border-[#E4D1DA] text-[#762D46]/60 cursor-not-allowed'
                          : 'quotation-cta-glossy text-white shadow-sm cursor-pointer'
                      }`}
                    >
                      <span>{comingSoon ? 'Coming Soon' : ctaLabel}</span>
                      {!actionBlocked && <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="workspace-card rounded-2xl p-8 text-center text-sm text-[#6B5A62]">
          There are no active plans for this account type.
        </div>
      )}

      <SubscriptionHistory subscriptions={pricing.recent_subscriptions} />

      <ConfirmActionModal
        open={Boolean(pendingSelectPlan && (pendingSelectPlan.free || !paidPlansComingSoon))}
        variant="primary"
        title={
          pendingSelectPlan?.switching
            ? `Switch to ${pendingSelectPlan.name}?`
            : pendingSelectPlan?.renewalMode
              ? `Renew ${pendingSelectPlan.name}?`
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
          pendingSelectPlan?.renewalMode
            ? 'Continue to payment'
            : pendingSelectPlan?.free
              ? 'Yes, Activate Plan'
              : pendingSelectPlan?.upgrading
                ? 'Yes, Upgrade Plan'
                : 'Yes, Start Checkout'
        }
        isLoading={isPending}
        onCancel={() => setPendingSelectPlan(null)}
        onConfirm={() => {
          if (pendingSelectPlan && (pendingSelectPlan.free || !paidPlansComingSoon)) {
            submit({
              planId: pendingSelectPlan.planId,
              action: 'select',
              renewalMode: pendingSelectPlan.renewalMode,
              replacesSubscriptionId: pendingSelectPlan.replacesSubscriptionId,
            });
          }
        }}
      />

      <ConfirmActionModal
        open={Boolean(scheduled && confirmActivation === scheduled.id)}
        variant="primary"
        title={`Activate ${scheduled?.plan_name ?? 'queued plan'} now?`}
        description={
          <>
            Your current plan ends immediately and any unused quotes expire. Your fresh quote
            allowance starts now, and your new expiry date is preserved. No additional payment is
            required.
          </>
        }
        confirmLabel="Activate Now"
        isLoading={isPending}
        onCancel={() => setConfirmActivation(null)}
        onConfirm={() => {
          if (scheduled) submit({ subscriptionId: scheduled.id, action: 'activate' });
        }}
      />
    </>
  );
}

'use client';

import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/Alert';
import type { PartnerSubscription } from './useDashboardPricing';

const minute = 60_000;
const warningWindow = 7 * 24 * 60 * minute;
const indiaDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const indiaTime = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });
const quantity = (value: number, unit: string) => `${value} ${unit}${value === 1 ? '' : 's'}`;

function formatRemaining(milliseconds: number) {
  if (milliseconds < minute) return 'less than 1 minute';
  const minutes = Math.ceil(milliseconds / minute);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);

  if (days > 0) return [quantity(days, 'day'), hours % 24 ? quantity(hours % 24, 'hour') : ''].filter(Boolean).join(' ');
  if (hours > 0) return [quantity(hours, 'hour'), minutes % 60 ? quantity(minutes % 60, 'minute') : ''].filter(Boolean).join(' ');
  return quantity(minutes, 'minute');
}

export function PlanExpiryWarning({ subscription, scheduled, hasPendingPayment }: {
  subscription: PartnerSubscription;
  scheduled?: PartnerSubscription | null;
  hasPendingPayment: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!subscription.current_period_end || subscription.status !== 'active' ||
    (subscription.is_recurring && !subscription.cancel_at_period_end)) return null;

  const expiry = Date.parse(subscription.current_period_end);
  const remaining = expiry - now;
  if (!Number.isFinite(expiry) || remaining <= 0 || remaining > warningWindow) return null;

  const today = indiaDate.format(now) === indiaDate.format(expiry);
  const time = `${indiaTime.format(expiry)} IST`;
  const countdown = formatRemaining(remaining);
  const title = today
    ? `Your ${subscription.plan_name} plan expires today at ${time}.`
    : `Your ${subscription.plan_name} plan expires in ${countdown}.`;

  return (
    <Alert variant={remaining <= 1440 * minute && !scheduled ? 'error' : 'warning'} title={title} role="status">
      <p className="font-semibold">{today ? `Time remaining · ${countdown}` : `Expiry · ${indiaDate.format(expiry)} at ${time}`}</p>
      <p className="mt-1">
        {scheduled
          ? `Your queued ${scheduled.plan_name} plan will activate automatically.`
          : hasPendingPayment
            ? 'Complete your pending payment to continue using your workspace.'
            : Number(subscription.price) === 0
              ? 'Upgrade to a paid plan to continue using your workspace.'
              : 'Renew or switch your plan to continue using your workspace.'}
      </p>
    </Alert>
  );
}

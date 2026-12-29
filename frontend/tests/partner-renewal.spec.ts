import { expect, test } from '@playwright/test';

const baseUrl = process.env.PAYMENT_TEST_URL ?? 'http://localhost:3000/txgevent';
const origin = new URL(baseUrl).origin;
const user = {
  id: 'renewal-user', username: 'renewal-test', email: 'renewal@example.com',
  first_name: 'Test', last_name: 'Partner', user_type: 'VENDOR', is_verified: true,
};
const plan = { id: 'premium', name: 'Premium', price: '100', billing_period_months: 1, monthly_quote_limit: 20, listing_placement: 'featured' };
const proPlan = { ...plan, id: 'pro', name: 'Pro', price: '200', monthly_quote_limit: 50 };
const expiry = new Date(Date.now() + 10 * 86400000).toISOString();
const renewedExpiry = new Date(Date.now() + 40 * 86400000).toISOString();
const current = {
  id: 'current-subscription', plan_id: plan.id, replaces_subscription_id: null,
  plan_name: plan.name, price: plan.price, status: 'active', is_one_time: true,
  is_recurring: false, billing_period_months: 1, billing_cycles: 1, paid_cycles: 1,
  current_period_end: expiry, current_period_start: new Date(Date.now() - 20 * 86400000).toISOString(),
  created_at: new Date().toISOString(), monthly_quote_limit: 20,
};

test.use({ launchOptions: { executablePath: process.env.PAYMENT_TEST_BROWSER } });

for (const warning of [
  { name: 'today with a queued plan', expiry: '2026-12-23T10:30:00Z', queued: true, title: 'Your Premium plan expires today at 4:00 PM IST.' },
  { name: 'today without a queued plan', expiry: '2026-12-23T10:30:00Z', queued: false, title: 'Your Premium plan expires today at 4:00 PM IST.' },
  { name: 'three days remaining', expiry: '2026-12-26T10:15:00Z', queued: false, title: 'Your Premium plan expires in 3 days.' },
  { name: 'outside the warning window', expiry: '2026-12-31T10:15:00Z', queued: false, title: null },
]) {
  test(`plan expiry warning ${warning.name}`, async ({ page, context }) => {
    await page.clock.install({ time: new Date('2026-12-23T10:15:00Z') });
    await context.addCookies([{ name: 'session_active', value: '1', url: origin }]);
    const active = { ...current, current_period_end: warning.expiry };
    const queued = warning.queued ? {
      ...current, id: 'queued-pro', plan_id: proPlan.id, plan_name: proPlan.name,
      status: 'scheduled', is_plan_switch: true, current_period_start: warning.expiry, current_period_end: '2027-01-23T10:30:00Z',
    } : null;
    await context.route('**/api/**', async route => {
      const pathname = new URL(route.request().url()).pathname;
      let data: unknown = [];
      if (pathname.endsWith('/api/auth/me')) data = { user };
      else if (pathname.endsWith('/api/pricing')) data = {
        kind: 'service_provider', plans: [plan, proPlan], current_subscription: active,
        pending_subscription: null, scheduled_subscription: queued, recent_subscriptions: [active],
        has_valid_subscription: true, has_used_free_plan: false, checkout_available: true,
      };
      else if (pathname.endsWith('/api/event-marketplace/quota')) data = {
        has_active_plan: true, monthly_limit: 20, used: 13, remaining: 7, period_end: warning.expiry,
      };
      await route.fulfill({ json: data });
    });
    await page.goto(`${baseUrl}/pricing`);
    await expect(page.getByRole('button', { name: 'Current plan', exact: true })).toBeVisible();
    if (warning.title) {
      const banner = page.getByRole('status').filter({ hasText: warning.title });
      await expect(banner).toBeVisible();
      if (warning.queued) {
        await expect(banner.getByText('Your queued Pro plan will activate automatically.')).toBeVisible();
        await expect(banner.getByText('Time remaining · 15 minutes')).toBeVisible();
        await page.clock.fastForward(60_000);
        await expect(banner.getByText('Time remaining · 14 minutes')).toBeVisible();
      } else {
        await expect(banner.getByText('Renew or switch your plan to continue using your workspace.')).toBeVisible();
      }
    } else {
      await expect(page.getByText(/Your Premium plan expires/)).toHaveCount(0);
    }
  });
}

for (const scenario of ['queue', 'activate', 'expired', 'switch-queue', 'switch-activate', 'switch-expired'] as const) {
  test(`plan purchase supports ${scenario}`, async ({ page, context }) => {
    await context.addCookies([{ name: 'session_active', value: '1', url: origin }]);
    await context.addInitScript(() => {
      window.Razorpay = class {
        constructor(private options: ConstructorParameters<NonNullable<typeof window.Razorpay>>[0]) {}
        open() {
          setTimeout(() => this.options.handler({ razorpay_order_id: 'order_mock', razorpay_payment_id: 'pay_mock', razorpay_signature: 'mock' }), 50);
        }
        close() {}
      };
    });

    let checkoutStarted = false;
    let captured = false;
    let activated = false;
    const expired = scenario.endsWith('expired');
    const switching = scenario.startsWith('switch-');
    const targetPlan = switching ? proPlan : plan;
    const scheduledHeading = `${switching ? 'Plan switch scheduled for' : 'Renewal scheduled for'} ${targetPlan.name}`;
    const previous = expired
      ? { ...current, status: 'ended', expired: true, current_period_end: new Date(Date.now() - 86400000).toISOString() }
      : current;
    const pending = {
      ...current, id: 'renewal-subscription', replaces_subscription_id: current.id,
      plan_id: targetPlan.id, plan_name: targetPlan.name, price: targetPlan.price,
      monthly_quote_limit: targetPlan.monthly_quote_limit, is_plan_switch: switching,
      status: 'pending', renewal_mode: 'at_expiry', paid_cycles: 0,
      checkout_order: { order_id: 'order_mock', key_id: 'rzp_test_mock', amount: Number(targetPlan.price) * 100, currency: 'INR' },
      current_period_start: null, current_period_end: null,
    };
    const renewal = () => ({
      ...pending, status: expired || activated ? 'active' : 'scheduled', paid_cycles: 1, checkout_order: null,
      current_period_start: expired || activated ? new Date().toISOString() : expiry,
      current_period_end: renewedExpiry,
    });
    const pricing = () => ({
      kind: 'service_provider', plans: switching ? [plan, proPlan] : [plan],
      current_subscription: captured && (expired || activated) ? renewal() : expired ? null : current,
      pending_subscription: checkoutStarted && !captured ? pending : null,
      scheduled_subscription: captured && !expired && !activated ? renewal() : null,
      recent_subscriptions: captured ? [renewal(), previous] : [previous],
      has_valid_subscription: !expired || captured, has_used_free_plan: false, checkout_available: true,
    });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (!url.pathname.includes('/api/')) return route.continue();
      let data: unknown = [];
      if (url.pathname.endsWith('/api/auth/me')) data = { user };
      else if (url.pathname.endsWith('/api/pricing')) data = pricing();
      else if (url.pathname.endsWith('/api/event-marketplace/quota')) data = {
        has_active_plan: !expired || captured, monthly_limit: captured && (expired || activated) ? targetPlan.monthly_quote_limit : 20,
        remaining: captured && (expired || activated) ? targetPlan.monthly_quote_limit : 7,
        used: captured && (expired || activated) ? 0 : 13, period_end: captured && (expired || activated) ? renewedExpiry : expiry,
      };
      else if (url.pathname.endsWith('/api/partner-subscriptions')) {
        expect(route.request().postDataJSON()).toEqual({ plan_id: targetPlan.id, replaces_subscription_id: current.id, renewal_mode: 'at_expiry' });
        checkoutStarted = true;
        data = pending;
      } else if (url.pathname.endsWith('/verify')) {
        captured = true;
        data = { ...renewal(), pricing: pricing() };
      } else if (url.pathname.endsWith('/activate')) {
        expect(captured).toBe(true);
        expect(route.request().postDataJSON()).toEqual({});
        activated = true;
        data = { ...renewal(), pricing: pricing() };
      }
      await route.fulfill({ json: data });
    });

    await page.goto(`${baseUrl}/pricing`);
    if (!expired) await expect(page.getByText('7 of 20', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: switching ? 'Switch plan' : 'Renew Plan', exact: true }).click();
    await page.getByRole('button', { name: 'Continue to payment' }).click();
    await page.getByRole('button', { name: 'Pay with Razorpay' }).click();
    if (expired) {
      await expect(page).toHaveURL(`${baseUrl}/pricing`);
      await expect(page.getByText(`${targetPlan.monthly_quote_limit} of ${targetPlan.monthly_quote_limit}`, { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: scheduledHeading })).toHaveCount(0);
    } else {
      await expect(page.getByRole('heading', { name: scheduledHeading })).toBeVisible();
      await expect(page.getByText('7 of 20', { exact: true })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Renew Plan', exact: true })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Activate Now', exact: true })).toBeVisible();
      if (scenario.endsWith('activate')) {
        await page.getByRole('button', { name: 'Activate Now', exact: true }).click();
        await page.getByRole('dialog').getByRole('button', { name: 'Activate Now', exact: true }).click();
        await expect(page.getByText(`${targetPlan.monthly_quote_limit} of ${targetPlan.monthly_quote_limit}`, { exact: true })).toBeVisible();
        await expect(page.getByRole('heading', { name: scheduledHeading })).toHaveCount(0);
        expect(activated).toBe(true);
      }
    }
    expect(captured).toBe(true);
  });
}

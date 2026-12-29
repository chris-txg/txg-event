'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, CreditCard, FolderKanban, Mail, Store } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import type { User } from '@/features/authentication/types/auth.types';
import { useDashboardPricing } from '@/features/pricing/useDashboardPricing';
import type { MarketplaceQuota } from '@/features/projects/types/marketplace.types';
import { useUnreadInquiryCount } from '@/features/vendors/hooks/useUnreadInquiryCount';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { bffFetch } from '@/lib/api/bff-client';

const dateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const cardClass = 'rounded-2xl border border-border-subtle bg-white p-5 shadow-sm sm:p-6';
const linkClass = 'inline-flex items-center gap-2 text-sm font-semibold text-burgundy hover:underline';

export function PartnerDashboard({ user }: { user: User }) {
  const isManager = user.user_type === 'EVENT_MANAGER';
  const profile = isManager ? user.event_manager_profile : user.vendor_profile;
  const pricing = useDashboardPricing();
  const subscription = pricing.data?.kind !== 'host' ? pricing.data?.current_subscription : null;
  const unread = useUnreadInquiryCount(user.id);
  const assignments = useQuery({
    queryKey: ['vendor-assignments', 'count', user.id],
    queryFn: async () => {
      const result = await vendorClientService.getVendorAssignments();
      if (!result.ok || !result.data) throw new Error('Unable to load your events.');
      return Array.isArray(result.data) ? result.data.length : result.data.count;
    },
    refetchOnMount: 'always',
  });
  const quota = useQuery({
    queryKey: ['event-marketplace-quota', user.id],
    queryFn: async ({ signal }) => {
      const result = await bffFetch<MarketplaceQuota>(BFF_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, { signal, cache: 'no-store' });
      if (!result.ok || !result.data) throw new Error('Unable to load your enquiry allowance.');
      return result.data;
    },
    refetchOnMount: 'always',
  });
  const allowance = quota.data;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header>
        <p className="text-sm font-medium text-burgundy">{isManager ? 'Event Manager' : 'Service Provider'} workspace</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-burgundy-deep sm:text-3xl">Partner Dashboard</h1>
        <p className="mt-1 text-sm text-muted">Welcome, {user.first_name || user.username}. Manage your event opportunities and business.</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-label="Event workspace">
        <div className="flex flex-col justify-between gap-6 rounded-2xl bg-burgundy-deep p-6 text-white shadow-sm sm:col-span-2 xl:col-span-1">
          <div>
            <Store className="mb-4 h-7 w-7 text-[#F4C9D6]" aria-hidden="true" />
            <h2 className="text-xl font-bold">Event Marketplace</h2>
            <p className="mt-2 text-sm leading-relaxed text-[#F4E5EA]">Discover events, review host requirements and submit enquiries or quotations.</p>
          </div>
          <Link href={APP_ROUTES.EVENT_MARKETPLACE} className="inline-flex w-fit items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-burgundy-deep hover:bg-blush">
            Browse events <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <Link href={APP_ROUTES.VENDOR_PROJECTS} className={`${cardClass} flex flex-col justify-between gap-4 hover:border-rose`}>
          <div>
            <FolderKanban className="mb-3 h-6 w-6 text-burgundy" aria-hidden="true" />
            <h2 className="font-semibold text-burgundy-deep">My Events</h2>
            <p className="mt-2 text-3xl font-bold text-burgundy-deep tabular-nums">{assignments.data ?? (assignments.isPending ? '…' : '—')}</p>
            <p className="mt-1 text-sm text-muted">{assignments.isError ? 'Event count unavailable' : 'Events in your workspace'}</p>
          </div>
          <span className={linkClass}>View my events <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
        </Link>

        <Link href={APP_ROUTES.INQUIRIES} className={`${cardClass} flex flex-col justify-between gap-4 hover:border-rose`}>
          <div>
            <Mail className="mb-3 h-6 w-6 text-burgundy" aria-hidden="true" />
            <h2 className="font-semibold text-burgundy-deep">{isManager ? 'Sent Inquiries' : 'Inquiries Inbox'}</h2>
            <p className="mt-2 text-3xl font-bold text-burgundy-deep tabular-nums">{unread.data ?? (unread.isPending ? '…' : '—')}</p>
            <p className="mt-1 text-sm text-muted">{unread.isError ? 'Unread count unavailable' : 'Unread conversations'}</p>
          </div>
          <span className={linkClass}>Open inquiries <ArrowRight className="h-4 w-4" aria-hidden="true" /></span>
        </Link>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className={`${cardClass} space-y-5`} aria-labelledby="partner-plan-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="partner-plan-heading" className="flex items-center gap-2 font-semibold text-burgundy-deep"><CreditCard className="h-5 w-5 text-burgundy" aria-hidden="true" /> Subscription</h2>
            <Link href={APP_ROUTES.PRICING} className={linkClass}>Manage plan <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          </div>
          {subscription ? (
            <div>
              <p className="text-xl font-bold text-burgundy-deep">{subscription.plan_name}</p>
              <p className="mt-1 text-sm text-muted">{subscription.current_period_end ? `Plan period ends ${dateFormatter.format(new Date(subscription.current_period_end))}` : 'Current subscription'}</p>
            </div>
          ) : <p className="text-sm text-muted">{pricing.isPending ? 'Loading subscription…' : 'No subscription details available.'}</p>}

          <div className="rounded-xl bg-blush-soft p-4">
            <h3 className="text-sm font-semibold text-burgundy-deep">Marketplace enquiry allowance</h3>
            {quota.isError ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <p className="text-sm text-muted">Unable to load your allowance.</p>
                <Button size="sm" variant="outline" onClick={() => { void quota.refetch(); }}>Retry</Button>
              </div>
            ) : !allowance ? <p className="mt-2 text-sm text-muted">Loading allowance…</p> : !allowance.has_active_plan ? (
              <p className="mt-2 text-sm text-muted">Activate a plan to send enquiries.</p>
            ) : allowance.remaining === null ? (
              <p className="mt-2 text-lg font-bold text-burgundy-deep">Unlimited enquiries</p>
            ) : (
              <div className="mt-2 space-y-2">
                <p className="text-lg font-bold text-burgundy-deep tabular-nums">{allowance.remaining} of {allowance.monthly_limit} remaining</p>
                <progress className="block h-2 w-full overflow-hidden rounded-full accent-burgundy" aria-label="Enquiries used" value={allowance.used} max={Math.max(allowance.monthly_limit ?? 0, 1)} />
                <p className="text-xs text-muted">{allowance.used} used{allowance.period_end && ` · Period ends ${dateFormatter.format(new Date(allowance.period_end))}`}</p>
              </div>
            )}
          </div>
        </section>

        <section className={`${cardClass} flex flex-col justify-between gap-6`} aria-labelledby="partner-profile-heading">
          <div>
            <h2 id="partner-profile-heading" className="flex items-center gap-2 font-semibold text-burgundy-deep"><Building2 className="h-5 w-5 text-burgundy" aria-hidden="true" /> Business profile</h2>
            <div className="mt-5">
              <p className="text-xl font-bold text-burgundy-deep break-words">{profile?.business_name || 'Your business'}</p>
              {profile?.city && <p className="mt-1 text-sm text-muted">{profile.city}</p>}
              {!!profile?.categories?.length && <p className="mt-3 text-sm text-muted">{profile.categories.map(category => category.name).join(', ')}</p>}
            </div>
          </div>
          <Link href={APP_ROUTES.PROFILE} className={linkClass}>Manage business profile <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
        </section>
      </div>
    </div>
  );
}

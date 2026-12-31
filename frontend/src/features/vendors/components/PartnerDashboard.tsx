'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  Building2,
  CreditCard,
  FolderKanban,
  Mail,
  MapPin,
  Store,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import type { User } from '@/features/authentication/types/auth.types';
import { useDashboardPricing } from '@/features/pricing/useDashboardPricing';
import type { MarketplaceQuota } from '@/features/projects/types/marketplace.types';
import { useUnreadInquiryCount } from '@/features/vendors/hooks/useUnreadInquiryCount';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { bffFetch } from '@/lib/api/bff-client';

const dateFormatter = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium',
  timeZone: 'Asia/Kolkata',
});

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
      const result = await bffFetch<MarketplaceQuota>(BFF_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, {
        signal,
        cache: 'no-store',
      });
      if (!result.ok || !result.data) throw new Error('Unable to load your enquiry allowance.');
      return result.data;
    },
    refetchOnMount: 'always',
  });

  const allowance = quota.data;
  const quotaMax = Math.max(allowance?.monthly_limit ?? 0, 1);
  const quotaUsedPct =
    allowance && allowance.remaining !== null
      ? Math.min(100, Math.max(0, Math.round((allowance.used / quotaMax) * 100)))
      : 0;

  const handleCardMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-5 sm:p-8 lg:p-9 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <div className="relative z-10 mx-auto max-w-6xl space-y-6 text-left">
        {/* 1. Editorial Dark Hero Header with Spinning Champagne Gold Geometric Rings */}
        <header className="services-reveal-1 partner-hero-banner relative overflow-hidden rounded-[26px] px-6 sm:px-9 py-6 sm:py-7 text-white">
          <svg
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute right-8 top-1/2 -translate-y-1/2 w-40 h-40"
            viewBox="0 0 200 200"
            fill="none"
          >
            <g className="partner-orbit-cw">
              <circle
                cx="100"
                cy="100"
                r="84"
                stroke="#E5A93C"
                strokeOpacity="0.32"
                strokeWidth="1.4"
                strokeDasharray="5 7"
              />
              <circle cx="184" cy="100" r="4.5" fill="#E5A93C" fillOpacity="0.72" />
              <circle cx="40" cy="159" r="3" fill="#F8D2DB" fillOpacity="0.58" />
            </g>
            <g className="partner-orbit-ccw">
              <circle
                cx="100"
                cy="100"
                r="56"
                stroke="#F8D2DB"
                strokeOpacity="0.28"
                strokeWidth="1.2"
                strokeDasharray="28 10 8 10"
              />
              <circle cx="100" cy="44" r="3.5" fill="#F6B8CC" fillOpacity="0.70" />
            </g>
            <circle cx="100" cy="100" r="22" fill="#E5A93C" fillOpacity="0.16" />
            <circle cx="100" cy="100" r="6" fill="#FCE3B4" fillOpacity="0.45" />
          </svg>

          <div className="relative z-10 max-w-2xl space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/14 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
              <span>{isManager ? 'Event Manager' : 'Service Provider'} workspace</span>
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
              Partner Dashboard
            </h1>
            <p className="text-xs sm:text-sm text-[#FBE6EC]/90 leading-relaxed">
              Welcome, {user.first_name || user.username}. Manage your event opportunities and
              business.
            </p>
          </div>
        </header>

        {/* 2. Top Row — 3 Core Workspace Cards */}
        <section
          className="services-reveal-2 grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
          aria-label="Event workspace"
        >
          {/* Featured Dark Card: Event Marketplace */}
          <div className="partner-marketplace-card group rounded-3xl border border-[#7D3650]/60 p-6 text-white flex flex-col justify-between gap-6 sm:col-span-2 xl:col-span-1">
            <Store
              aria-hidden="true"
              strokeWidth={1.3}
              className="partner-card-watermark pointer-events-none absolute -right-5 -bottom-4 w-32 h-32 text-[#F7D79C] opacity-[0.07]"
            />

            <div className="relative z-10">
              <div className="p-[1.5px] rounded-2xl bg-gradient-to-br from-[#F7D79C]/85 via-[#F2B5C6]/70 to-[#9C4287]/75 shadow-md w-fit mb-5">
                <div className="w-11 h-11 rounded-[14.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center">
                  <Store className="h-5 w-5" aria-hidden="true" />
                </div>
              </div>
              <h2 className="text-xl font-extrabold tracking-tight text-white">
                Event Marketplace
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[#F5E2E9]/90">
                Discover events, review host requirements and submit enquiries or quotations.
              </p>
            </div>

            <Link
              href={APP_ROUTES.EVENT_MARKETPLACE}
              className="relative z-10 inline-flex w-fit items-center gap-2 rounded-full bg-[#FFFDFB] hover:bg-[#FEF6E8] text-[#421827] border border-[#F0C880]/75 px-4 py-2.5 text-xs font-bold shadow-md hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5"
            >
              <span>Browse events</span>
              <ArrowRight
                className="h-4 w-4 text-[#B6781E] transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Link>
          </div>

          {/* Frosted Metric Card: My Events */}
          <Link
            href={APP_ROUTES.VENDOR_PROJECTS}
            onMouseMove={handleCardMouseMove}
            style={
              {
                '--glow-color': 'rgba(156, 66, 135, 0.13)',
                '--shadow-color': 'rgba(91, 35, 96, 0.22)',
              } as React.CSSProperties
            }
            className="partner-active-card group rounded-3xl flex flex-col justify-between hover:border-[#9C4287]"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D46FA6]" />
            <FolderKanban
              aria-hidden="true"
              strokeWidth={1.3}
              className="partner-card-watermark pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-[#9C4287] opacity-[0.06]"
            />

            <div className="relative z-10 p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#F4E6F8] to-[#E6CCF0] text-[#5B2360] ring-1 ring-[#DEC0E9] group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white group-hover:ring-[#9C4287] flex items-center justify-center shadow-sm transition-all duration-300 mb-4">
                  <FolderKanban className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-sm font-bold text-[#5F4B57] group-hover:text-[#5B2360] transition-colors">
                  My Events
                </h2>
                <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#2E101B] tabular-nums leading-none">
                  {assignments.data ?? (assignments.isPending ? '…' : '—')}
                </p>
                <p className="mt-2 text-xs sm:text-sm text-[#75666D]">
                  {assignments.isError ? 'Event count unavailable' : 'Events in your workspace'}
                </p>
              </div>

              <div className="pt-4 border-t border-[#F1E6F5] flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-[#6F2D76] group-hover:text-[#5B2360] transition-colors">
                  View my events
                </span>
                <span className="w-8 h-8 rounded-full bg-[#F4E6F8] text-[#6F2D76] group-hover:bg-gradient-to-r group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white flex items-center justify-center transition-all duration-300">
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </div>
          </Link>

          {/* Frosted Metric Card: Inquiries Inbox / Sent Inquiries */}
          <Link
            href={APP_ROUTES.INQUIRIES}
            onMouseMove={handleCardMouseMove}
            style={
              {
                '--glow-color': 'rgba(217, 93, 82, 0.13)',
                '--shadow-color': 'rgba(200, 75, 88, 0.22)',
              } as React.CSSProperties
            }
            className="partner-active-card group rounded-3xl flex flex-col justify-between hover:border-[#D95D52]"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#B83E52] via-[#D95D52] to-[#E5A93C]" />
            <Mail
              aria-hidden="true"
              strokeWidth={1.3}
              className="partner-card-watermark pointer-events-none absolute -right-4 -bottom-4 w-28 h-28 text-[#D95D52] opacity-[0.06]"
            />

            <div className="relative z-10 p-6 flex-1 flex flex-col justify-between gap-6">
              <div>
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FDEEE9] to-[#FAD8CD] text-[#C2453B] ring-1 ring-[#F4C4B6] group-hover:from-[#C84B58] group-hover:to-[#E58A3C] group-hover:text-white group-hover:ring-[#D95D52] flex items-center justify-center shadow-sm transition-all duration-300 mb-4">
                  <Mail className="h-5 w-5" aria-hidden="true" />
                </div>
                <h2 className="text-sm font-bold text-[#5F4B57] group-hover:text-[#B8403A] transition-colors">
                  {isManager ? 'Sent Inquiries' : 'Inquiries Inbox'}
                </h2>
                <p className="mt-2 text-4xl font-extrabold tracking-tight text-[#2E101B] tabular-nums leading-none">
                  {unread.data ?? (unread.isPending ? '…' : '—')}
                </p>
                <p className="mt-2 text-xs sm:text-sm text-[#75666D]">
                  {unread.isError ? 'Unread count unavailable' : 'Unread conversations'}
                </p>
              </div>

              <div className="pt-4 border-t border-[#F7E7E2] flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-[#C2453B] group-hover:text-[#A3332C] transition-colors">
                  Open inquiries
                </span>
                <span className="w-8 h-8 rounded-full bg-[#FDEEE9] text-[#C2453B] group-hover:bg-gradient-to-r group-hover:from-[#C84B58] group-hover:to-[#E58A3C] group-hover:text-white flex items-center justify-center transition-all duration-300">
                  <ArrowRight
                    className="h-4 w-4 transition-transform group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </span>
              </div>
            </div>
          </Link>
        </section>

        {/* 3. Bottom Row — Subscription & Business Profile */}
        <div className="services-reveal-3 grid gap-5 lg:grid-cols-2">
          {/* Subscription Card */}
          <section
            onMouseMove={handleCardMouseMove}
            style={
              {
                '--glow-color': 'rgba(118, 45, 70, 0.10)',
                '--shadow-color': 'rgba(66, 24, 39, 0.16)',
              } as React.CSSProperties
            }
            className="partner-active-card rounded-3xl flex flex-col justify-between"
            aria-labelledby="partner-plan-heading"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]" />
            <div className="relative z-10 p-6 space-y-5 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#FAF0F4] to-[#EED5DF] text-[#762D46] ring-1 ring-[#E4C2CF] flex items-center justify-center shrink-0">
                      <CreditCard className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <h2 id="partner-plan-heading" className="text-base font-bold text-[#2E101B]">
                      Subscription
                    </h2>
                  </div>
                  <Link
                    href={APP_ROUTES.PRICING}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FAF0F4] hover:bg-[#F3E0E8] text-[#762D46] border border-[#E5CCD6] text-xs font-bold transition-colors"
                  >
                    <span>Manage plan</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {subscription ? (
                  <div>
                    <p className="text-2xl font-extrabold tracking-tight text-[#2E101B]">
                      {subscription.plan_name}
                    </p>
                    <p className="mt-0.5 text-xs sm:text-sm text-[#6B5A62]">
                      {subscription.current_period_end
                        ? `Plan period ends ${dateFormatter.format(
                            new Date(subscription.current_period_end)
                          )}`
                        : 'Current subscription'}
                    </p>
                  </div>
                ) : (
                  <p className="text-sm text-[#75666D]">
                    {pricing.isPending
                      ? 'Loading subscription…'
                      : 'No subscription details available.'}
                  </p>
                )}
              </div>

              {/* Marketplace Enquiry Allowance Box */}
              <div className="rounded-2xl bg-gradient-to-br from-[#FCF5F8] to-[#FDF9F3] border border-[#EAD7DF] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-[#7A636E]">
                    Marketplace enquiry allowance
                  </h3>
                  {allowance && allowance.has_active_plan && allowance.remaining !== null && (
                    <span className="text-xs font-bold text-[#762D46] tabular-nums">
                      {allowance.used} / {allowance.monthly_limit} used
                    </span>
                  )}
                </div>

                {quota.isError ? (
                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <p className="text-sm text-[#6B5A62]">Unable to load your allowance.</p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void quota.refetch();
                      }}
                    >
                      Retry
                    </Button>
                  </div>
                ) : !allowance ? (
                  <p className="text-sm text-[#6B5A62]">Loading allowance…</p>
                ) : !allowance.has_active_plan ? (
                  <p className="text-sm text-[#6B5A62]">Activate a plan to send enquiries.</p>
                ) : allowance.remaining === null ? (
                  <p className="text-lg font-extrabold text-[#2E101B]">Unlimited enquiries</p>
                ) : (
                  <div className="space-y-2">
                    <p className="text-lg font-extrabold text-[#2E101B] tabular-nums">
                      {allowance.remaining} of {allowance.monthly_limit} remaining
                    </p>
                    <div
                      role="progressbar"
                      aria-label="Enquiries used"
                      aria-valuemin={0}
                      aria-valuemax={quotaMax}
                      aria-valuenow={allowance.used}
                      className="h-2.5 w-full rounded-full bg-[#EFE1E7] overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C] transition-all duration-500"
                        style={{ width: `${quotaUsedPct}%` }}
                      />
                    </div>
                    <p className="text-xs text-[#75666D] tabular-nums">
                      {allowance.used} used
                      {allowance.period_end &&
                        ` · Period ends ${dateFormatter.format(new Date(allowance.period_end))}`}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Business Profile Card */}
          <section
            onMouseMove={handleCardMouseMove}
            style={
              {
                '--glow-color': 'rgba(30, 142, 115, 0.10)',
                '--shadow-color': 'rgba(30, 142, 115, 0.18)',
              } as React.CSSProperties
            }
            className="partner-active-card rounded-3xl flex flex-col justify-between"
            aria-labelledby="partner-profile-heading"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#1E8E73] via-[#5B2360] to-[#D95D52]" />
            <div className="relative z-10 p-6 flex-1 flex flex-col justify-between gap-6">
              <div className="space-y-5">
                <div className="flex items-center gap-2.5">
                  <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#E6F7F2] to-[#CCEFE5] text-[#17725C] ring-1 ring-[#B4E3D6] flex items-center justify-center shrink-0">
                    <Building2 className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h2 id="partner-profile-heading" className="text-base font-bold text-[#2E101B]">
                    Business profile
                  </h2>
                </div>

                <div className="space-y-3">
                  <div>
                    <p className="text-2xl font-extrabold tracking-tight text-[#2E101B] break-words">
                      {profile?.business_name || 'Your business'}
                    </p>
                    {profile?.city && (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-[#6B5A62]">
                        <MapPin className="w-3.5 h-3.5 text-[#A84A63] shrink-0" aria-hidden="true" />
                        <span>{profile.city}</span>
                      </p>
                    )}
                  </div>

                  {!!profile?.categories?.length && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {profile.categories.map((category) => (
                        <span
                          key={category.id ?? category.name}
                          className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E6CDD7]"
                        >
                          {category.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 border-t border-[#F1E6EB]">
                <Link
                  href={APP_ROUTES.PROFILE}
                  className="inline-flex items-center justify-between w-full group/link"
                >
                  <span className="text-xs sm:text-sm font-bold text-[#762D46] group-hover/link:text-[#4D1B2D] transition-colors">
                    Manage business profile
                  </span>
                  <span className="w-8 h-8 rounded-full bg-[#FAF0F4] text-[#762D46] group-hover/link:bg-gradient-to-r group-hover/link:from-[#542037] group-hover/link:to-[#8E3554] group-hover/link:text-white flex items-center justify-center transition-all duration-300">
                    <ArrowRight
                      className="h-4 w-4 transition-transform group-hover/link:translate-x-0.5"
                      aria-hidden="true"
                    />
                  </span>
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

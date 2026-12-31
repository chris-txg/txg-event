'use client';

import Link from 'next/link';
import { ArrowRight, CreditCard, Gift, Info } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { formatPricingAmount, useDashboardPricing } from './useDashboardPricing';
import { PartnerPlanPicker } from './PartnerPlanPicker';

export function DashboardPricing() {
  const { user } = useAuth();
  const pricingQuery = useDashboardPricing();
  const isHost = user?.user_type === 'CUSTOMER';
  const isManager = user?.user_type === 'EVENT_MANAGER';
  const isPartner = isManager || user?.user_type === 'VENDOR';
  const pricing = pricingQuery.data;
  const title = isPartner
    ? isManager
      ? 'Event Manager Plans'
      : 'Service Provider Plans'
    : 'Event Pricing';

  const hostTotalCredits = pricing?.kind === 'host' ? Math.max(0, pricing.pricing.signup_credits) : 0;
  const hostRemainingCredits =
    pricing?.kind === 'host' ? Math.max(0, pricing.remaining_credits) : 0;
  const hostUsedCredits = Math.max(0, hostTotalCredits - hostRemainingCredits);
  const hostUsedPct =
    hostTotalCredits > 0 ? Math.min(100, Math.round((hostUsedCredits / hostTotalCredits) * 100)) : 0;
  const hostEventPrice = pricing?.kind === 'host' ? Number(pricing.pricing.event_price) : 0;
  const isCreditsExhausted = hostRemainingCredits === 0;

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] text-left">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full max-w-6xl mx-auto space-y-6">
        {isPartner ? (
          /* Editorial Dark Hero Banner for Partner Subscriptions */
          <header className="services-reveal-1 partner-hero-banner relative overflow-hidden rounded-[26px] px-6 sm:px-8 py-6 text-white">
            <svg
              aria-hidden="true"
              className="pointer-events-none hidden md:block absolute right-8 top-1/2 -translate-y-1/2 w-36 h-36 opacity-85"
              viewBox="0 0 200 200"
              fill="none"
            >
              <g className="partner-orbit-cw">
                <circle
                  cx="100"
                  cy="100"
                  r="82"
                  stroke="#E5A93C"
                  strokeOpacity="0.32"
                  strokeWidth="1.35"
                  strokeDasharray="5 7"
                />
                <circle cx="182" cy="100" r="4.5" fill="#E5A93C" fillOpacity="0.72" />
                <circle cx="40" cy="158" r="3" fill="#F8D2DB" fillOpacity="0.58" />
              </g>
              <g className="partner-orbit-ccw">
                <circle
                  cx="100"
                  cy="100"
                  r="54"
                  stroke="#F8D2DB"
                  strokeOpacity="0.28"
                  strokeWidth="1.15"
                  strokeDasharray="26 10 8 10"
                />
                <circle cx="100" cy="46" r="3.5" fill="#F6B8CC" fillOpacity="0.70" />
              </g>
              <circle cx="100" cy="100" r="18" fill="#E5A93C" fillOpacity="0.16" />
              <circle cx="100" cy="100" r="5" fill="#FCE3B4" fillOpacity="0.45" />
            </svg>

            <div className="relative z-10 flex items-center gap-4 min-w-0 max-w-2xl">
              <div className="p-[1.5px] rounded-2xl bg-gradient-to-br from-[#F7D79C]/85 via-[#F2B5C6]/70 to-[#9C4287]/75 shadow-lg shrink-0">
                <div className="w-12 h-12 rounded-[14.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center">
                  <CreditCard className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#FCE3B4]">
                  Partner Subscriptions
                </p>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight mt-0.5">
                  {title}
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#FBE6EC]/90 leading-relaxed">
                  Renew or switch plans in advance and activate your next plan whenever you need it.
                </p>
              </div>
            </div>
          </header>
        ) : (
          /* Clean Light Header Row for Event Hosts */
          <header className="services-reveal-1 flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E9DCE3]">
            <div className="space-y-1">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#9C4287]">
                Host Credits &amp; Billing
              </p>
              <h1 className="font-editorial text-3xl sm:text-4xl font-bold tracking-tight vendor-name-gradient">
                {title}
              </h1>
              {isHost && (
                <p className="text-xs sm:text-sm text-[#68555E]">
                  Free signup credits and pay-per-event pricing for Event Hosts.
                </p>
              )}
            </div>

            {pricing?.kind === 'host' && (
              <Link
                href={APP_ROUTES.PROJECT_NEW}
                className="vendor-cta-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold shadow-sm shrink-0 self-start sm:self-end"
              >
                <span>Create an event</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            )}
          </header>
        )}

        {!isHost && !isPartner && (
          <Card className="vendor-elevated-surface">
            Pricing is available for Host and partner accounts.
          </Card>
        )}

        {(isHost || isPartner) && pricingQuery.isPending && (
          <div className="py-12 flex justify-center">
            <Spinner />
          </div>
        )}

        {pricingQuery.isError && (
          <Alert title="Unable to load pricing">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void pricingQuery.refetch();
              }}
            >
              Try again
            </Button>
          </Alert>
        )}

        {pricing?.kind === 'host' && (
          <>
            {/* Two Calm, Balanced Frosted Pricing Cards */}
            <section className="services-reveal-2 grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
              {/* Card 1: Free Signup Credits */}
              <div className="vendor-elevated-surface rounded-3xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-[#DFC6D3]">
                <div className="h-1 w-full bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#68C7AE]" />

                <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-xl bg-[#E9F7F3] border border-[#C6E8DF] text-[#17725C] flex items-center justify-center shrink-0">
                          <Gift className="w-4 h-4" />
                        </span>
                        <h2 className="text-sm sm:text-base font-bold text-[#24131A]">
                          Free signup credits
                        </h2>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 ${
                          isCreditsExhausted
                            ? 'bg-[#FEF6E6] text-[#9E6514] border-[#F2D59B]'
                            : 'bg-[#E9F7F3] text-[#17725C] border-[#BFE6DC]'
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            isCreditsExhausted ? 'bg-[#E5A93C]' : 'bg-[#1E8E73]'
                          }`}
                        />
                        <span>{hostRemainingCredits} remaining</span>
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2">
                      <span className="font-editorial text-4xl sm:text-5xl font-bold text-[#24131A] leading-none tabular-nums">
                        {pricing.pricing.signup_credits}
                      </span>
                      <span className="text-xs font-medium text-[#75666D]">included on signup</span>
                    </div>

                    <p className="text-xs sm:text-sm text-[#68555E]">
                      Each signup credit will cover one event.
                    </p>
                  </div>

                  {/* Credit Usage Progress Bar (fills up smoothly as credits are used) */}
                  {hostTotalCredits > 0 && (
                    <div className="pt-4 border-t border-[#F2E7EC] space-y-2">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-[#68555E]">Starter credits used</span>
                        <span
                          className={`font-bold tabular-nums ${
                            isCreditsExhausted ? 'text-[#9E6514]' : 'text-[#17725C]'
                          }`}
                        >
                          {hostUsedCredits} of {hostTotalCredits} used
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#F2E9EE] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-500 ${
                            isCreditsExhausted
                              ? 'bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]'
                              : 'bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#E5A93C]'
                          }`}
                          style={{ width: `${hostUsedPct}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Card 2: Price Per Event After Credits */}
              <div className="vendor-elevated-surface rounded-3xl overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:border-[#DFC6D3]">
                <div className="h-1 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#D95D52]" />

                <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-xl bg-[#FAF0F4] border border-[#E7CED8] text-[#762D46] flex items-center justify-center shrink-0">
                          <CreditCard className="w-4 h-4" />
                        </span>
                        <h2 className="text-sm sm:text-base font-bold text-[#24131A]">
                          Price per event after credits
                        </h2>
                      </div>

                      <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8] shrink-0">
                        {hostEventPrice === 0 ? 'Free' : 'Pay per event'}
                      </span>
                    </div>

                    <div className="flex items-baseline gap-2">
                      <span className="font-editorial text-4xl sm:text-5xl font-bold text-[#762D46] leading-none tabular-nums">
                        {formatPricingAmount(pricing.pricing.event_price)}
                      </span>
                      <span className="text-xs font-medium text-[#75666D]">/ additional event</span>
                    </div>

                    <p className="text-xs sm:text-sm text-[#68555E]">
                      {hostEventPrice === 0
                        ? 'Additional events are free at the current price.'
                        : 'This fee applies to each additional event once the free credits are used.'}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#F2E7EC] flex items-center justify-between text-[11px] text-[#75666D]">
                    <span>Charged only when creating a new event</span>
                    <span className="font-bold text-[#5B2360]">No recurring fee</span>
                  </div>
                </div>
              </div>
            </section>

            {/* Quiet Frosted Test Mode Notice */}
            {hostEventPrice > 0 && (
              <div
                role="note"
                className="services-reveal-3 rounded-2xl px-5 py-3.5 bg-white/85 backdrop-blur-sm border border-[#E6D6DF] flex items-center gap-3 text-xs sm:text-sm text-[#4A3942]"
              >
                <span className="w-7 h-7 rounded-lg bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8] flex items-center justify-center shrink-0">
                  <Info className="w-4 h-4" />
                </span>
                <p>
                  <strong className="font-bold text-[#24131A]">Test mode is active.</strong> The
                  event price is shown for testing and no money is charged.
                </p>
              </div>
            )}
          </>
        )}

        {pricing && pricing.kind !== 'host' && (
          <PartnerPlanPicker pricing={pricing} variant="pricing" />
        )}
      </div>
    </div>
  );
}

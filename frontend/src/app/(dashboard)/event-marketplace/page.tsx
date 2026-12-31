'use client';

import { useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Calendar, CheckCircle, MapPin, Store, Users } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { PartnerCategoryDropdown } from '@/features/authentication/components/PartnerCategoryDropdown';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { EventCreatedDate } from '@/features/projects/components/EventCreatedDate';
import { BudgetTierBadge } from '@/features/projects/components/BudgetTierBadge';
import type { MarketplaceEvent } from '@/features/projects/types/marketplace.types';
import { bffFetch } from '@/lib/api/bff-client';
import { EVENT_CATEGORIES } from '@/lib/data/locations';

type MarketplacePage = {
  current_page: number;
  total_pages: number;
  results: MarketplaceEvent[];
};

const eventDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const eventCategories = EVENT_CATEGORIES.map((name) => ({ id: name, name }));

const FILTER_INPUT_CLASS =
  'w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] text-[#2E101B] placeholder:text-[#9C8991] focus:bg-white focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15 transition-all';

function EventFilters({ onApply }: { onApply: (filters: string) => void }) {
  const categoryLabelId = useId();
  const [categories, setCategories] = useState<string[]>([]);
  const [dateError, setDateError] = useState('');

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filters = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value === 'string' && value.trim()) filters.set(name, value.trim());
    });
    for (const category of categories) filters.append('category', category);
    const dateFrom = filters.get('date_from');
    const dateTo = filters.get('date_to');
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setDateError('End date must be on or after the start date.');
      return;
    }
    setDateError('');
    onApply(filters.toString());
  }

  return (
    <form
      aria-label="Filter marketplace events"
      className="services-reveal-2 relative z-20 workspace-card rounded-2xl"
      onSubmit={applyFilters}
      onReset={() => {
        setCategories([]);
        setDateError('');
        onApply('');
      }}
    >
      <div className="h-1 rounded-t-2xl bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />

      <div className="p-4 sm:p-5 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <div>
            <label
              htmlFor="marketplace-search"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
            >
              Event name
            </label>
            <input
              id="marketplace-search"
              name="search"
              type="search"
              placeholder="Search events"
              className={FILTER_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="marketplace-city"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
            >
              City
            </label>
            <input
              id="marketplace-city"
              name="city"
              type="text"
              placeholder="Any city"
              className={FILTER_INPUT_CLASS}
            />
          </div>

          <fieldset className="min-w-0 xl:col-span-2">
            <legend
              id={categoryLabelId}
              className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[#7A636E]"
            >
              Category
            </legend>
            <PartnerCategoryDropdown
              categories={eventCategories}
              categoryLabel="categories"
              labelledBy={categoryLabelId}
              value={categories}
              onChange={setCategories}
            />
          </fieldset>

          <div>
            <label
              htmlFor="marketplace-date-from"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
            >
              Proposed date from
            </label>
            <input
              id="marketplace-date-from"
              name="date_from"
              type="date"
              onChange={() => setDateError('')}
              className={`${FILTER_INPUT_CLASS} tabular-nums`}
            />
          </div>

          <div>
            <label
              htmlFor="marketplace-date-to"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
            >
              Proposed date to
            </label>
            <input
              id="marketplace-date-to"
              name="date_to"
              type="date"
              aria-invalid={Boolean(dateError)}
              aria-describedby={dateError ? 'marketplace-date-error' : undefined}
              onChange={() => setDateError('')}
              className={`${FILTER_INPUT_CLASS} tabular-nums`}
            />
          </div>
        </div>

        {dateError && (
          <p id="marketplace-date-error" role="alert" className="text-xs font-semibold text-rose-600">
            {dateError}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
          <button
            type="submit"
            className="workspace-cta-primary px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            Apply filters
          </button>
          <button
            type="reset"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-[#6B5A62] hover:text-[#762D46] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
          >
            Clear filters
          </button>
        </div>
      </div>
    </form>
  );
}

function EventCard({ event }: { event: MarketplaceEvent }) {
  const location = [event.event_city, event.event_state, event.event_country]
    .filter(Boolean)
    .join(', ');

  return (
    <li className="workspace-card workspace-vendor-card group flex min-w-0 flex-col rounded-3xl overflow-hidden">
      {/* Top Accent Ribbon */}
      <div
        className={`h-1.5 w-full ${
          event.already_assigned
            ? 'bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#5FB39E]'
            : 'bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]'
        }`}
      />

      <div className="flex flex-1 flex-col p-5 sm:p-6">
        {/* Title, Category, Created Date & Already Assigned Badge */}
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1 basis-44">
            <h2 className="break-words text-lg font-extrabold tracking-tight text-[#2E101B] group-hover:text-[#762D46] transition-colors">
              {event.project_name}
            </h2>
            {event.event_category && (
              <span className="mt-1.5 inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9]">
                {event.event_category}
              </span>
            )}
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <EventCreatedDate createdAt={event.created_at} />
            {event.already_assigned && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-[11px] font-bold text-emerald-800">
                <CheckCircle className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>Already in My Events</span>
              </span>
            )}
          </div>
        </div>

        {/* Structured 2x2 Metadata Tiles */}
        <dl className="mt-5 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="flex items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5 min-w-0">
            <MapPin className="w-4 h-4 text-[#A84A63] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Location
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#2E101B] break-words">
                {location || 'To be confirmed'}
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5 min-w-0">
            <Calendar className="w-4 h-4 text-[#A84A63] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Proposed date
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#2E101B] tabular-nums">
                {event.proposed_date ? (
                  <time dateTime={event.proposed_date}>
                    {eventDate.format(new Date(event.proposed_date))}
                  </time>
                ) : (
                  'To be confirmed'
                )}
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5 min-w-0">
            <span
              className="w-4 h-4 text-xs font-extrabold text-[#A84A63] flex items-center justify-center shrink-0 mt-0.5"
              aria-hidden="true"
            >
              ₹
            </span>
            <div className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Estimated budget
              </dt>
              <dd className="mt-1 break-words">
                <BudgetTierBadge budgetRange={event.estimated_budget_range} />
              </dd>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5 min-w-0">
            <Users className="w-4 h-4 text-[#A84A63] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <dt className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Expected attendance
              </dt>
              <dd className="mt-0.5 text-xs sm:text-sm font-semibold text-[#2E101B] tabular-nums break-words">
                {event.expected_attendance != null && String(event.expected_attendance).trim() !== ''
                  ? Number.isFinite(Number(event.expected_attendance))
                    ? Number(event.expected_attendance).toLocaleString('en-IN')
                    : event.expected_attendance
                  : 'To be confirmed'}
              </dd>
            </div>
          </div>
        </dl>
      </div>

      {/* Footer CTA Strip */}
      <div className="flex items-center justify-end border-t border-[#F1E5EA] px-5 sm:px-6 py-3.5 bg-[#FDFBFC]/70">
        <Link
          href={APP_ROUTES.EVENT_MARKETPLACE_DETAIL(event.id)}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#762D46] hover:text-[#4D1B2D] focus-visible:outline-2 focus-visible:outline-burgundy group/link"
          aria-label={`View event details for ${event.project_name}`}
        >
          <span>View event details</span>
          <span className="w-7 h-7 rounded-full bg-[#FAF0F4] text-[#762D46] group-hover/link:bg-gradient-to-r group-hover/link:from-[#542037] group-hover/link:to-[#8E3554] group-hover/link:text-white flex items-center justify-center transition-all">
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover/link:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </Link>
      </div>
    </li>
  );
}

export default function EventMarketplacePage() {
  const { user, isLoading } = useAuth();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState('');
  const isPartner = isPartnerAccount(user);
  const events = useQuery({
    queryKey: ['event-marketplace', user?.id, filters, page],
    enabled: isPartner,
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams(filters);
      query.set('page', String(page));
      const result = await bffFetch<MarketplacePage>(
        `${BFF_ENDPOINTS.EVENT_MARKETPLACE}?${query}`,
        {
          signal,
          cache: 'no-store',
        }
      );
      if (!result.ok || !result.data) throw new Error('Unable to load marketplace events.');
      return result.data;
    },
  });

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-5 sm:p-8 lg:p-9 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <section
        aria-labelledby="event-marketplace-heading"
        className="relative z-10 mx-auto max-w-6xl space-y-6 text-left"
      >
        {/* 1. Editorial Dark Hero Banner with Spinning Champagne Gold Rings */}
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
                <Store className="w-6 h-6" aria-hidden="true" />
              </div>
            </div>
            <div className="min-w-0">
              <h1
                id="event-marketplace-heading"
                className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight"
              >
                Event Marketplace
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-[#FBE6EC]/90 leading-relaxed">
                Discover open events, review host requirements, and submit enquiries or quotations.
              </p>
            </div>
          </div>
        </header>

        {/* 2. Frosted Filter Deck */}
        {isPartner && (
          <EventFilters
            onApply={(nextFilters) => {
              setFilters(nextFilters);
              setPage(1);
            }}
          />
        )}

        {/* 3. Results States */}
        {isLoading ? (
          <div className="workspace-card rounded-2xl flex justify-center py-14">
            <Spinner aria-label="Loading your account" />
          </div>
        ) : !isPartner ? (
          <Alert variant="info">
            The Event Marketplace is available to Service Providers and Event Managers.
          </Alert>
        ) : events.isPending ? (
          <div className="workspace-card rounded-2xl flex justify-center py-14">
            <Spinner aria-label="Loading events" />
          </div>
        ) : events.isError ? (
          <Alert title="Unable to load marketplace events">
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void events.refetch();
                }}
              >
                Retry
              </Button>
              {page > 1 && (
                <Button size="sm" variant="ghost" onClick={() => setPage(1)}>
                  Back to first page
                </Button>
              )}
            </div>
          </Alert>
        ) : events.data.results.length === 0 ? (
          <div className="workspace-card rounded-2xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
            <div className="px-6 py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF0F4] border border-[#E6D0DA] text-[#A84A63] flex items-center justify-center mx-auto">
                <Store className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[#2E101B]">
                {filters ? 'No events match these filters.' : 'No marketplace events are available yet.'}
              </p>
              {filters && (
                <p className="text-xs text-[#6B5A62]">
                  Try broadening your search criteria or clearing filters.
                </p>
              )}
            </div>
          </div>
        ) : (
          <>
            <ul className="services-reveal-3 grid gap-5 xl:grid-cols-2">
              {events.data.results.map((event) => (
                <EventCard key={event.id} event={event} />
              ))}
            </ul>

            {events.data.total_pages > 1 && (
              <nav
                aria-label="Marketplace pages"
                className="flex items-center justify-center gap-3 pt-1"
              >
                <button
                  type="button"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                  className="px-4 py-2 rounded-xl bg-white/92 backdrop-blur-sm border border-[#E4D1DA] hover:bg-[#FAF0F4] hover:border-[#D3B1C0] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-3 py-1.5 rounded-xl bg-white/75 border border-[#ECE0E5] text-xs font-semibold text-[#6B5A62] tabular-nums">
                  Page {events.data.current_page} of {events.data.total_pages}
                </span>
                <button
                  type="button"
                  disabled={page >= events.data.total_pages}
                  onClick={() => setPage(page + 1)}
                  className="px-4 py-2 rounded-xl bg-white/92 backdrop-blur-sm border border-[#E4D1DA] hover:bg-[#FAF0F4] hover:border-[#D3B1C0] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </div>
  );
}

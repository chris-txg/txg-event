'use client';

import React, { useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import {
  Store,
  Search,
  MapPin,
  BadgeCheck,
  Briefcase,
  ArrowRight,
  Scale,
  X,
  Globe,
  Compass,
  AlertCircle,
  Mail,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import type {
  EventVendorAssignment,
  EventVendorBudgetSummary,
  VendorDirectoryFilters,
} from '@/features/vendors/types/vendor.types';
import { BudgetAllocationBar } from '@/features/vendors/components/BudgetAllocationBar';
import { PartnerRatingBadge } from '@/features/vendors/components/PartnerRatingBadge';
import type { PaginatedResponse } from '@/features/surveys/types/survey.types';
import type { BffResponse } from '@/lib/api/bff-client';
import { useSignupOptions } from '@/features/authentication/services/useSignupOptions';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

function useDirectoryProfiles<T>(
  name: string,
  filters: VendorDirectoryFilters,
  loadPage: (filters: VendorDirectoryFilters) => Promise<BffResponse<PaginatedResponse<T> | T[]>>,
  enabled = true
) {
  return useInfiniteQuery({
    queryKey: ['marketplace-directory', name, filters],
    enabled,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const res = await loadPage({ ...filters, page: pageParam });
      if (!res.ok || !res.data) {
        const detail =
          res.error && typeof res.error === 'object' && 'detail' in res.error
            ? String(res.error.detail)
            : `Request failed (${res.status}).`;
        throw new Error(detail);
      }
      return res.data;
    },
    getNextPageParam: (page) =>
      !Array.isArray(page) && page.next ? page.current_page + 1 : undefined,
  });
}

function DirectoryResults<T>({
  title,
  label,
  accentDotClass,
  dividerClass,
  query,
  children,
}: {
  title: string;
  label: string;
  accentDotClass: string;
  dividerClass?: string;
  query: ReturnType<typeof useDirectoryProfiles<T>>;
  children: React.ReactNode;
}) {
  const hasProfiles = query.data?.pages.some(
    (page) => (Array.isArray(page) ? page : page.results).length > 0
  );

  return (
    <section aria-label={title} className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5 shrink-0">
          <span className={`w-2.5 h-2.5 rounded-full ${accentDotClass}`} />
          <h2 className="text-base sm:text-lg font-extrabold text-[#24131A] tracking-tight">
            {title}
          </h2>
        </div>
        {dividerClass && <div className={`h-px flex-1 ${dividerClass}`} />}
      </div>

      {query.isPending ? (
        <div
          className="py-12 flex justify-center bg-white/85 backdrop-blur-sm rounded-3xl border border-[#EADCE3]"
          role="status"
          aria-label={`Loading ${label}`}
        >
          <Spinner size="lg" />
        </div>
      ) : query.isError && !hasProfiles ? (
        <div className="bg-rose-50/95 backdrop-blur-sm rounded-3xl border border-rose-200 p-6 text-center space-y-3">
          <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-rose-900">Unable to load {label}</p>
          <p className="text-xs text-rose-700">{query.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>
            Retry
          </Button>
        </div>
      ) : hasProfiles ? (
        <>
          {children}
          {query.hasNextPage && (
            <div className="text-center space-y-2 pt-1">
              {query.isFetchNextPageError && (
                <p role="alert" className="text-xs text-rose-700">
                  Unable to load more {label}.
                </p>
              )}
              <button
                type="button"
                disabled={query.isFetching}
                onClick={() => query.fetchNextPage()}
                className="px-5 py-2 rounded-full text-xs font-bold text-[#762D46] bg-white/95 border border-[#E5C9D0] hover:border-[#D95D52] hover:bg-[#FFF5F2] shadow-sm transition-all cursor-pointer disabled:opacity-50"
              >
                {query.isFetchingNextPage ? 'Loading…' : `Show more ${label}`}
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="bg-white/90 backdrop-blur-sm rounded-3xl border border-[#EADCE3] p-8 text-center text-sm text-[#68555E]">
          No {label} matched your filters.
        </p>
      )}
    </section>
  );
}

function VendorsMarketplaceContent() {
  const searchParams = useSearchParams();
  const initialCity = searchParams.get('city') || '';
  const initialCategory = searchParams.get('category') || '';
  const contextProjectId = searchParams.get('projectId') || '';

  const getVendorDetailHref = (id: string) =>
    contextProjectId
      ? `${APP_ROUTES.VENDOR_DETAIL(id)}?projectId=${encodeURIComponent(contextProjectId)}`
      : APP_ROUTES.VENDOR_DETAIL(id);

  const { data: budgetSummary } = useQuery<EventVendorBudgetSummary | null>({
    queryKey: ['project-vendor-budget', contextProjectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendorBudgetSummary(contextProjectId);
      return res.ok && res.data ? res.data : null;
    },
    enabled: Boolean(contextProjectId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const { data: projectAssignments = [] } = useQuery<EventVendorAssignment[]>({
    queryKey: ['project-vendors', contextProjectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendors(contextProjectId);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(contextProjectId),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [city, setCity] = useState(initialCity);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const { data: signupOptions } = useSignupOptions();
  const categoryOptions = Array.from(
    new Map(
      [
        ...(signupOptions?.partners.service_providers.categories ?? []),
        ...(signupOptions?.partners.event_managers.categories ?? []),
      ].map((option) => [option.id, option])
    ).values()
  ).sort((a, b) => a.name.localeCompare(b.name));

  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      category: category || undefined,
      city: city.trim() || undefined,
      page_size: 6,
    }),
    [search, category, city]
  );

  const vendorFilters = { ...filters, is_verified: verifiedOnly ? 'true' : undefined };
  const providers = useDirectoryProfiles(
    'service providers',
    vendorFilters,
    vendorClientService.getVendors
  );
  const managers = useDirectoryProfiles(
    'event managers',
    filters,
    vendorClientService.getEventManagers,
    !verifiedOnly
  );
  const vendors = useMemo(
    () =>
      providers.data?.pages.flatMap((page) => (Array.isArray(page) ? page : page.results)) ?? [],
    [providers.data]
  );
  const eventManagers =
    managers.data?.pages.flatMap((page) => (Array.isArray(page) ? page : page.results)) ?? [];

  const comparedVendors = useMemo(
    () => vendors.filter((v) => compareIds.includes(v.id)),
    [vendors, compareIds]
  );

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 3) return [...prev.slice(1), id];
      return [...prev, id];
    });
  };

  const handleCardMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden pb-20">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-6 text-left">
        {/* 1. Vibrant Analogous Vendor Marketplace Hero Banner */}
        <section className="services-reveal-1 vendors-hero-banner relative overflow-hidden rounded-3xl px-6 sm:px-8 py-6 sm:py-7 text-white shadow-xl">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 right-20 w-72 h-72 rounded-full bg-[#E5A93C]/28 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 left-1/3 w-72 h-72 rounded-full bg-[#9C4287]/32 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-12 w-56 h-56 rounded-full bg-[#D95D52]/32 blur-3xl"
          />

          <svg
            aria-hidden="true"
            className="pointer-events-none hidden lg:block absolute right-56 top-1/2 -translate-y-1/2 w-36 h-36"
            viewBox="0 0 200 200"
            fill="none"
          >
            <g className="partner-orbit-cw">
              <circle
                cx="100"
                cy="100"
                r="82"
                stroke="#E5A93C"
                strokeOpacity="0.28"
                strokeWidth="1.3"
                strokeDasharray="5 7"
              />
              <circle cx="155" cy="48" r="4.5" fill="#E5A93C" fillOpacity="0.65" />
            </g>
            <g className="partner-orbit-ccw">
              <circle
                cx="100"
                cy="100"
                r="52"
                stroke="#F8D2DB"
                strokeOpacity="0.24"
                strokeWidth="1.1"
                strokeDasharray="24 10 8 10"
              />
              <circle cx="100" cy="48" r="3" fill="#F8D2DB" fillOpacity="0.65" />
            </g>
          </svg>

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-sm">
                <Store className="w-3.5 h-3.5 text-[#E5A93C]" />
                <span>Verified Partner Directory</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Vendor Marketplace
              </h1>
              <p className="text-xs sm:text-sm text-[#FBE6EC] leading-relaxed">
                Find service providers and event managers for your events.
              </p>
            </div>

            <Link
              href={APP_ROUTES.INQUIRIES}
              className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-white text-[#421827] hover:bg-[#FFF5EE] font-bold text-xs sm:text-sm shadow-lg hover:shadow-xl transition-all duration-200 hover:-translate-y-0.5 shrink-0 cursor-pointer border border-white/60"
            >
              <Mail className="w-4 h-4 text-[#C2453B]" />
              <span>View Sent Inquiries</span>
            </Link>
          </div>
        </section>

        {/* Project Budget Allocation Bar (only shown when navigating from Event Journey or Vendors & Budget) */}
        {contextProjectId && budgetSummary && (
          <BudgetAllocationBar
            summary={budgetSummary}
            assignments={projectAssignments}
            showProjectName
          />
        )}

        {/* 2. Polished Frosted Filters Bar */}
        <section className="services-reveal-2 bg-white/92 backdrop-blur-md rounded-2xl border border-[#EFE0DD] p-3.5 shadow-sm grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#A47A7E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search profiles..."
              aria-label="Search marketplace profiles"
              className="w-full pl-10 pr-3.5 py-2 rounded-xl text-xs sm:text-sm bg-[#FDF7F6] border border-[#ECDBD8] text-[#24131A] placeholder-[#9D8588] focus:bg-white focus:border-[#D95D52] focus:outline-none focus:ring-2 focus:ring-[#D95D52]/20 transition-all"
            />
          </div>

          <select
            value={category}
            aria-label="Category"
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium bg-[#FDF7F6] border border-[#ECDBD8] text-[#24131A] hover:border-[#D95D52] focus:bg-white focus:border-[#D95D52] focus:outline-none focus:ring-2 focus:ring-[#D95D52]/20 cursor-pointer transition-all"
          >
            <option value="">All Categories</option>
            {category && !categoryOptions.some((option) => option.id === category) && (
              <option value={category}>{category}</option>
            )}
            {categoryOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>

          <div className="relative">
            <MapPin className="w-4 h-4 text-[#A47A7E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="Filter by city..."
              aria-label="City"
              className="w-full pl-10 pr-3.5 py-2 rounded-xl text-xs sm:text-sm bg-[#FDF7F6] border border-[#ECDBD8] text-[#24131A] placeholder-[#9D8588] focus:bg-white focus:border-[#D95D52] focus:outline-none focus:ring-2 focus:ring-[#D95D52]/20 transition-all"
            />
          </div>

          <label className="flex items-center gap-2.5 px-3.5 py-2 rounded-xl bg-[#FDF7F6] border border-[#ECDBD8] hover:border-[#1E8E73] text-xs sm:text-sm font-medium text-[#30232A] cursor-pointer transition-colors select-none">
            <input
              type="checkbox"
              checked={verifiedOnly}
              onChange={(e) => setVerifiedOnly(e.target.checked)}
              className="w-4 h-4 rounded accent-[#1E8E73] cursor-pointer"
            />
            <span className="flex items-center gap-1.5">
              <span>Verified Providers Only</span>
              <BadgeCheck className="w-3.5 h-3.5 text-[#1E8E73]" />
            </span>
          </label>
        </section>

        {/* 3. Service Providers Directory (Sunset Coral & Champagne Gold Signature) */}
        <div className="services-reveal-3">
          <DirectoryResults
            title="Service Providers"
            label="service providers"
            accentDotClass="bg-gradient-to-r from-[#C84B58] to-[#E5A93C] ring-4 ring-[#D95D52]/15"
            dividerClass="bg-gradient-to-r from-[#F0D5CE] to-transparent"
            query={providers}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {vendors.map((vendor) => {
                const isCompared = compareIds.includes(vendor.id);
                return (
                  <div
                    key={vendor.id}
                    onMouseMove={handleCardMouseMove}
                    style={
                      {
                        '--glow-color': 'rgba(217, 93, 82, 0.13)',
                        '--shadow-color': 'rgba(184, 62, 53, 0.20)',
                      } as React.CSSProperties
                    }
                    className={`services-active-card group rounded-3xl bg-gradient-to-b from-white via-white to-[#FFF9F6] border shadow-sm flex flex-col justify-between ${
                      isCompared
                        ? 'border-[#D95D52] ring-2 ring-[#D95D52]/20'
                        : 'border-[#F0DDD9] hover:border-[#D95D52]'
                    }`}
                  >
                    {/* Warm Coral -> Champagne Gold Accent Bar */}
                    <div className="h-1.5 w-full bg-gradient-to-r from-[#B83E52] via-[#D95D52] to-[#E5A93C]" />

                    <div className="relative p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-semibold bg-[#FDEEE9] text-[#B83E35] border border-[#F5CBBF]">
                                {vendor.category_display || 'No service categories listed'}
                              </span>
                              <PartnerRatingBadge
                                averageRating={vendor.average_rating}
                                ratingCount={vendor.rating_count}
                              />
                            </div>
                            <h3 className="text-base font-extrabold text-[#24131A] group-hover:text-[#B8403A] transition-colors mt-2.5 flex items-center gap-1.5">
                              <span className="truncate">{vendor.business_name}</span>
                              {vendor.is_verified_vendor && (
                                <span title="Verified Vendor">
                                  <BadgeCheck className="w-4 h-4 text-[#1E8E73] shrink-0" />
                                </span>
                              )}
                            </h3>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleCompare(vendor.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer shrink-0 ${
                              isCompared
                                ? 'bg-[#762D46] text-white border-[#762D46]'
                                : 'bg-white text-[#68555E] border-[#E8D5D9] hover:border-[#762D46] hover:text-[#762D46]'
                            }`}
                          >
                            {isCompared ? 'Comparing' : 'Compare'}
                          </button>
                        </div>

                        {vendor.description && (
                          <p className="text-xs text-[#68555E] line-clamp-2 leading-relaxed">
                            {vendor.description}
                          </p>
                        )}

                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#68555E] pt-0.5">
                          {vendor.city && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-[#D95D52] shrink-0" />
                              <span>
                                {vendor.city}
                                {vendor.country ? `, ${vendor.country}` : ''}
                              </span>
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5 text-[#C88A1E] shrink-0" />
                            <span>{vendor.years_in_business} yrs exp</span>
                          </span>
                        </div>
                      </div>

                      <div className="pt-3.5 border-t border-[#F5E6E3] flex items-center justify-between">
                        <span className="text-[11px] font-medium text-[#8C757C] inline-flex items-center gap-1">
                          <Compass className="w-3.5 h-3.5 text-[#C28C85]" />
                          <span>{vendor.service_radius_km} km radius</span>
                        </span>
                        <Link
                          href={getVendorDetailHref(vendor.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#B83E35] group-hover:text-[#762D46] transition-colors"
                        >
                          <span>View &amp; Inquire</span>
                          <span className="w-6 h-6 rounded-full bg-[#FDEEE9] text-[#B83E35] group-hover:bg-gradient-to-r group-hover:from-[#C84B58] group-hover:to-[#E58A3C] group-hover:text-white flex items-center justify-center transition-all">
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </DirectoryResults>
        </div>

        {/* 4. Event Managers Directory (Royal Plum & Mulberry Orchid Signature) */}
        {!verifiedOnly && (
          <div className="services-reveal-4 pt-2">
            <DirectoryResults
              title="Event Managers"
              label="event managers"
              accentDotClass="bg-gradient-to-r from-[#5B2360] to-[#9C4287] ring-4 ring-[#9C4287]/15"
              dividerClass="bg-gradient-to-r from-[#DEC5E6] to-transparent"
              query={managers}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {eventManagers.map((manager) => (
                  <article
                    key={manager.id}
                    onMouseMove={handleCardMouseMove}
                    style={
                      {
                        '--glow-color': 'rgba(156, 66, 135, 0.13)',
                        '--shadow-color': 'rgba(91, 35, 96, 0.20)',
                      } as React.CSSProperties
                    }
                    className="services-active-card group rounded-3xl bg-gradient-to-b from-white via-white to-[#FCF8FD] border border-[#EADAEF] hover:border-[#9C4287] shadow-sm flex flex-col justify-between"
                  >
                    {/* Royal Plum -> Mulberry Orchid Accent Bar */}
                    <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#D46FA6]" />

                    <div className="relative p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-base font-extrabold text-[#24131A] group-hover:text-[#5B2360] transition-colors truncate">
                            {manager.business_name}
                          </h3>
                          <PartnerRatingBadge
                            averageRating={manager.average_rating}
                            ratingCount={manager.rating_count}
                          />
                        </div>
                        {manager.description && (
                          <p className="text-xs text-[#68555E] whitespace-pre-wrap wrap-break-word leading-relaxed line-clamp-2">
                            {manager.description}
                          </p>
                        )}
                        {manager.city && (
                          <p className="flex items-center gap-1.5 text-xs text-[#68555E]">
                            <MapPin className="w-3.5 h-3.5 text-[#9C4287] shrink-0" />
                            <span>{manager.city}</span>
                          </p>
                        )}
                        {manager.categories.length > 0 && (
                          <ul aria-label="Categories" className="flex flex-wrap gap-1.5">
                            {manager.categories.map((item) => (
                              <li
                                key={item.id}
                                className="rounded-lg border border-[#E2C5EB] bg-[#F6ECFA] px-2.5 py-0.5 text-[11px] font-semibold text-[#6E2C66]"
                              >
                                {item.name}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="pt-3.5 border-t border-[#F1E6F5] flex items-center justify-end">
                        <Link
                          href={getVendorDetailHref(manager.id)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#6F2D76] group-hover:text-[#5B2360] transition-colors"
                        >
                          <span>View &amp; Inquire</span>
                          <span className="w-6 h-6 rounded-full bg-[#F4E6F8] text-[#6F2D76] group-hover:bg-gradient-to-r group-hover:from-[#5B2360] group-hover:to-[#9C4287] group-hover:text-white flex items-center justify-center transition-all">
                            <ArrowRight className="w-3.5 h-3.5" />
                          </span>
                        </Link>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            </DirectoryResults>
          </div>
        )}
      </div>

      {/* Floating Compare Bar */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-gradient-to-r from-[#341120] via-[#5B2360] to-[#762D46] text-white px-5 py-3 rounded-full shadow-xl flex items-center gap-4 border border-[#E5A93C]/40">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-[#E5A93C]" />
            {compareIds.length} vendor{compareIds.length === 1 ? '' : 's'} selected
          </span>
          <button
            type="button"
            onClick={() => setIsCompareOpen(true)}
            className="px-3.5 py-1 rounded-full bg-white text-[#421827] text-xs font-bold cursor-pointer hover:bg-[#FFF5EE] transition-colors"
          >
            Compare Side-by-Side
          </button>
          <button
            type="button"
            onClick={() => setCompareIds([])}
            className="text-stone-300 hover:text-white cursor-pointer"
            aria-label="Clear comparison"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Comparison Modal */}
      {isCompareOpen && comparedVendors.length > 0 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 shadow-2xl border border-[#EADCE3] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#F0E6EA] pb-3">
              <h3 className="text-base font-extrabold text-[#24131A] flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#762D46]" />
                <span>Side-by-Side Vendor Comparison</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsCompareOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {comparedVendors.map((v) => (
                <div
                  key={v.id}
                  className="p-4 rounded-2xl bg-[#FDF9FA] border border-[#EADCE3] space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-extrabold text-sm text-[#24131A]">{v.business_name}</h4>
                    {v.is_verified_vendor && (
                      <BadgeCheck className="w-4 h-4 text-[#1E8E73] shrink-0" />
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <strong>Rating:</strong>
                    <PartnerRatingBadge
                      averageRating={v.average_rating}
                      ratingCount={v.rating_count}
                    />
                  </div>
                  <p>
                    <strong>Categories:</strong> {v.category_display || 'None listed'}
                  </p>
                  <p>
                    <strong>Location:</strong>{' '}
                    {[v.city, v.state, v.country].filter(Boolean).join(', ') || 'N/A'}
                  </p>
                  <p>
                    <strong>Experience:</strong> {v.years_in_business} years
                  </p>
                  <p>
                    <strong>Service Radius:</strong> {v.service_radius_km} km
                  </p>
                  {v.website && (
                    <p className="truncate flex items-center gap-1">
                      <Globe className="w-3 h-3 text-[#762D46]" />
                      <span>{v.website}</span>
                    </p>
                  )}
                  <Link href={getVendorDetailHref(v.id)} className="block pt-2">
                    <Button variant="primary" size="sm" className="w-full">
                      View &amp; Inquire
                    </Button>
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function VendorsMarketplacePage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <VendorsMarketplaceContent />
    </Suspense>
  );
}

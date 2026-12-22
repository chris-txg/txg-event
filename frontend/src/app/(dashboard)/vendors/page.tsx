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
  enabled = true,
) {
  return useInfiniteQuery({
    queryKey: ['marketplace-directory', name, filters],
    enabled,
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const res = await loadPage({ ...filters, page: pageParam });
      if (!res.ok || !res.data) {
        const detail = res.error && typeof res.error === 'object' && 'detail' in res.error
          ? String(res.error.detail)
          : `Request failed (${res.status}).`;
        throw new Error(detail);
      }
      return res.data;
    },
    getNextPageParam: (page) => !Array.isArray(page) && page.next ? page.current_page + 1 : undefined,
  });
}

function DirectoryResults<T>({
  title,
  label,
  query,
  children,
}: {
  title: string;
  label: string;
  query: ReturnType<typeof useDirectoryProfiles<T>>;
  children: React.ReactNode;
}) {
  const hasProfiles = query.data?.pages.some((page) => (Array.isArray(page) ? page : page.results).length > 0);

  return (
    <section aria-label={title} className="space-y-4">
      <h2 className="text-lg font-bold text-[#30232A]">{title}</h2>
      {query.isPending ? (
        <div className="py-10 flex justify-center" role="status" aria-label={`Loading ${label}`}>
          <Spinner size="lg" />
        </div>
      ) : query.isError && !hasProfiles ? (
        <div className="bg-red-50 rounded-2xl border border-red-200 p-6 text-center space-y-3">
          <AlertCircle className="w-6 h-6 text-red-500 mx-auto" />
          <p className="text-sm font-bold text-red-900">Unable to load {label}</p>
          <p className="text-xs text-red-700">{query.error.message}</p>
          <Button variant="outline" size="sm" onClick={() => query.refetch()}>Retry</Button>
        </div>
      ) : hasProfiles ? (
        <>
          {children}
          {query.hasNextPage && (
            <div className="text-center space-y-2">
              {query.isFetchNextPageError && (
                <p role="alert" className="text-xs text-red-700">Unable to load more {label}.</p>
              )}
              <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.fetchNextPage()}>
                {query.isFetchingNextPage ? 'Loading…' : `Show more ${label}`}
              </Button>
            </div>
          )}
        </>
      ) : (
        <p className="bg-white rounded-2xl border border-[#E9DDE1] p-6 text-center text-sm text-[#75666D]">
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
  const categoryOptions = Array.from(new Map([
    ...(signupOptions?.partners.service_providers.categories ?? []),
    ...(signupOptions?.partners.event_managers.categories ?? []),
  ].map((option) => [option.id, option])).values()).sort((a, b) => a.name.localeCompare(b.name));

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
  const providers = useDirectoryProfiles('service providers', vendorFilters, vendorClientService.getVendors);
  const managers = useDirectoryProfiles('event managers', filters, vendorClientService.getEventManagers, !verifiedOnly);
  const vendors = useMemo(
    () => providers.data?.pages.flatMap((page) => Array.isArray(page) ? page : page.results) ?? [],
    [providers.data],
  );
  const eventManagers = managers.data?.pages.flatMap((page) => Array.isArray(page) ? page : page.results) ?? [];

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

  return (
    <div className="space-y-6 animate-fadeIn text-left pb-16">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E9DDE1]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
            <Store className="w-6 h-6 text-[#762D46]" />
            <span>Vendor Marketplace</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#75666D] mt-1">
            Find service providers and event managers for your events.
          </p>
        </div>

        <Link href={APP_ROUTES.INQUIRIES}>
          <Button variant="outline" size="sm">
            <span>View Sent Inquiries</span>
          </Button>
        </Link>
      </div>

      {/* Project Budget Allocation Bar (only shown when navigating from Event Journey or Vendors & Budget) */}
      {contextProjectId && budgetSummary && (
        <BudgetAllocationBar
          summary={budgetSummary}
          assignments={projectAssignments}
          showProjectName
        />
      )}

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search profiles..."
            aria-label="Search marketplace profiles"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
          />
        </div>

        <select
          value={category}
          aria-label="Category"
          onChange={(e) => setCategory(e.target.value)}
          className="w-full px-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
        >
          <option value="">All Categories</option>
          {category && !categoryOptions.some(option => option.id === category) && <option value={category}>{category}</option>}
          {categoryOptions.map(option => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>

        <div className="relative">
          <MapPin className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Filter by city..."
            aria-label="City"
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
          />
        </div>

        <label className="flex items-center gap-2 px-3 py-2 rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] text-xs font-medium text-[#30232A] cursor-pointer">
          <input
            type="checkbox"
            checked={verifiedOnly}
            onChange={(e) => setVerifiedOnly(e.target.checked)}
            className="rounded accent-[#762D46]"
          />
          <span>Verified Providers Only</span>
        </label>
      </div>

      <DirectoryResults title="Service Providers" label="service providers" query={providers}>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {vendors.map((vendor) => {
            const isCompared = compareIds.includes(vendor.id);
            return (
              <div
                key={vendor.id}
                className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                          {vendor.category_display || 'No service categories listed'}
                        </span>
                        <PartnerRatingBadge
                          averageRating={vendor.average_rating}
                          ratingCount={vendor.rating_count}
                        />
                      </div>
                      <h3 className="text-base font-bold text-[#30232A] mt-2 flex items-center gap-1.5">
                        <span>{vendor.business_name}</span>
                        {vendor.is_verified_vendor && (
                          <span title="Verified Vendor">
                            <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                          </span>
                        )}
                      </h3>
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleCompare(vendor.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer shrink-0 ${
                        isCompared
                          ? 'bg-[#762D46] text-white border-[#762D46]'
                          : 'bg-white text-stone-600 border-stone-200 hover:bg-stone-50'
                      }`}
                    >
                      {isCompared ? 'Comparing' : 'Compare'}
                    </button>
                  </div>

                  {vendor.description && (
                    <p className="text-xs text-[#75666D] line-clamp-2 leading-relaxed">
                      {vendor.description}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-3 text-xs text-stone-600 pt-1">
                    {vendor.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                        {vendor.city}
                        {vendor.country ? `, ${vendor.country}` : ''}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <Briefcase className="w-3.5 h-3.5 text-[#A84A63]" />
                      {vendor.years_in_business} yrs exp
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-[#F8EFF2] flex items-center justify-between">
                  <span className="text-[11px] text-stone-400 inline-flex items-center gap-1">
                    <Compass className="w-3 h-3" />
                    {vendor.service_radius_km} km radius
                  </span>
                  <Link
                    href={getVendorDetailHref(vendor.id)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#762D46] hover:text-[#542037]"
                  >
                    <span>View & Inquire</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      </DirectoryResults>

      {!verifiedOnly && (
        <DirectoryResults title="Event Managers" label="event managers" query={managers}>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {eventManagers.map((manager) => (
              <article key={manager.id} className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-[#30232A]">{manager.business_name}</h3>
                    <PartnerRatingBadge
                      averageRating={manager.average_rating}
                      ratingCount={manager.rating_count}
                    />
                  </div>
                  {manager.description && (
                    <p className="text-xs text-[#75666D] whitespace-pre-wrap wrap-break-word leading-relaxed line-clamp-2">
                      {manager.description}
                    </p>
                  )}
                  {manager.city && (
                    <p className="flex items-center gap-1 text-xs text-stone-600">
                      <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                      {manager.city}
                    </p>
                  )}
                  {manager.categories.length > 0 && (
                    <ul aria-label="Categories" className="flex flex-wrap gap-1.5">
                      {manager.categories.map((item) => (
                        <li key={item.id} className="rounded-full border border-[#E9DDE1] bg-[#FAF0F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#762D46]">
                          {item.name}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <div className="pt-3 border-t border-[#F8EFF2] flex items-center justify-end">
                  <Link
                    href={getVendorDetailHref(manager.id)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#762D46] hover:text-[#542037]"
                  >
                    <span>View &amp; Inquire</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </DirectoryResults>
      )}

      {/* Floating Compare Bar */}
      {compareIds.length > 0 && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-40 bg-[#421827] text-white px-5 py-3 rounded-full shadow-xl flex items-center gap-4 border border-[#762D46]">
          <span className="text-xs font-semibold flex items-center gap-1.5">
            <Scale className="w-4 h-4 text-amber-200" />
            {compareIds.length} vendor{compareIds.length === 1 ? '' : 's'} selected
          </span>
          <button
            type="button"
            onClick={() => setIsCompareOpen(true)}
            className="px-3 py-1 rounded-full bg-white text-[#421827] text-xs font-bold cursor-pointer hover:bg-stone-100"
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
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#F0E6EA] pb-3">
              <h3 className="text-base font-bold text-[#30232A] flex items-center gap-2">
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
                  className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-sm text-[#30232A]">{v.business_name}</h4>
                    {v.is_verified_vendor && (
                      <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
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
                    <strong>Location:</strong> {[v.city, v.state, v.country].filter(Boolean).join(', ') || 'N/A'}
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
                      View & Inquire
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

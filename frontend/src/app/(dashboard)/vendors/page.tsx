'use client';

import React, { useState, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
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
import type { VendorDirectoryItem } from '@/features/vendors/types/vendor.types';
import { useSignupOptions } from '@/features/authentication/services/useSignupOptions';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

function VendorsMarketplaceContent() {
  const searchParams = useSearchParams();
  const initialCity = searchParams.get('city') || '';
  const initialCategory = searchParams.get('category') || '';

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState(initialCategory);
  const [city, setCity] = useState(initialCity);
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const { data: signupOptions } = useSignupOptions();
  const categoryOptions = signupOptions?.partners.service_providers.categories ?? [];

  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      category: category || undefined,
      city: city.trim() || undefined,
      is_verified: verifiedOnly ? 'true' : undefined,
      page_size: 30,
    }),
    [search, category, city, verifiedOnly]
  );

  const { data: vendors = [], isLoading, isError, error, refetch } = useQuery<VendorDirectoryItem[]>({
    queryKey: ['vendors-directory', filters],
    queryFn: async () => {
      const res = await vendorClientService.getVendors(filters);
      if (!res.ok || !res.data) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : `Failed to load vendors (${res.status})`;
        throw new Error(msg);
      }
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
  });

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
            Discover verified venues, caterers, AV teams, and event specialists for your projects.
          </p>
        </div>

        <Link href={APP_ROUTES.INQUIRIES}>
          <Button variant="outline" size="sm">
            <span>View Sent Inquiries</span>
          </Button>
        </Link>
      </div>

      {/* Filters Bar */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search vendor or service..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
          />
        </div>

        <select
          value={category}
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
          <span>Verified Vendors Only</span>
        </label>
      </div>

      {/* Results Grid */}
      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-2">
          <Spinner size="lg" />
          <p className="text-xs text-[#75666D]">Loading vendor marketplace...</p>
        </div>
      ) : isError ? (
        <div className="bg-red-50 rounded-2xl border border-red-200 p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <h3 className="text-sm font-bold text-red-900">Unable to load vendors</h3>
          <p className="text-xs text-red-700">
            {error instanceof Error ? error.message : 'Please check that the backend server is running.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : vendors.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center space-y-2">
          <Store className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-sm font-bold text-[#30232A]">No vendors matched your filters</h3>
          <p className="text-xs text-[#75666D]">
            Try clearing the city or category filter to browse all available vendors.
          </p>
        </div>
      ) : (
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
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                        {vendor.category_display || 'No service categories listed'}
                      </span>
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
                    href={APP_ROUTES.VENDOR_DETAIL(vendor.id)}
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
                  <Link href={APP_ROUTES.VENDOR_DETAIL(v.id)} className="block pt-2">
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

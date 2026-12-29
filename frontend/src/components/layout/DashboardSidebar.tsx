'use client';

import React, { useState, useEffect, useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  Layers,
  ClipboardList,
  FolderKanban,
  ChevronDown,
  CreditCard,
  Info,
  X,
  Store,
  Mail,
  LayoutDashboard,
} from 'lucide-react';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { useUnreadInquiryCount } from '@/features/vendors/hooks/useUnreadInquiryCount';
import { APP_ROUTES } from '@/config/endpoints';

export interface DashboardSidebarProps {
  isOpen?: boolean;
  onClose?: () => void;
}

const subscribeToHydration = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function DashboardSidebar({ isOpen = false, onClose }: DashboardSidebarProps = {}) {
  const pathname = usePathname();
  const { user } = useAuth();
  const mounted = useSyncExternalStore(subscribeToHydration, clientSnapshot, serverSnapshot);
  const isPartner = mounted && isPartnerAccount(user);

  const [modalFeature, setModalFeature] = useState<string | null>(null);
  const [currentYear, setCurrentYear] = useState<string>('');

  const { data: newInquiryCount = 0 } = useUnreadInquiryCount(user?.id, mounted);

  const { data: pendingProjectRequestCount = 0 } = useQuery({
    queryKey: ['vendor-assignments-pending-count', user?.id],
    queryFn: async () => {
      const res = await vendorClientService.getVendorAssignments();
      if (!res.ok || !res.data) return 0;
      const list = Array.isArray(res.data) ? res.data : res.data.results ?? [];
      return list.filter(
        (a) =>
          !a.marketplace_submitted_at && (
            a.status === 'INQUIRY_SENT' || a.status === 'SHORTLISTED' || a.status === 'QUOTED'
          )
      ).length;
    },
    enabled: mounted && isPartner && Boolean(user?.id),
    refetchOnMount: 'always',
    refetchInterval: 30 * 1000,
    staleTime: 30 * 1000,
  });

  useEffect(() => {
    // Automatically close mobile sidebar on navigation
    if (onClose) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCurrentYear(String(new Date().getFullYear()));
  }, []);

  const activePath = mounted ? pathname : '';
  const isSurveysActive = activePath.startsWith('/surveys');
  const isAnalyticsActive = activePath.startsWith('/analytics');
  const isReportsActive = activePath.startsWith('/reports');
  const isResearchActive = isSurveysActive || isAnalyticsActive || isReportsActive || activePath.startsWith('/services/research-surveys');
  const isServicesActive = activePath.startsWith('/services') || isResearchActive;
  const isProjectsActive = activePath.startsWith('/projects');
  const isVendorProjectsActive = activePath.startsWith('/vendor-projects');
  const isEventMarketplaceActive = activePath === APP_ROUTES.EVENT_MARKETPLACE ||
    activePath.startsWith(`${APP_ROUTES.EVENT_MARKETPLACE}/`);
  const isVendorsActive = activePath.startsWith('/vendors');
  const isInquiriesActive = activePath.startsWith('/inquiries');
  const isProfileActive = activePath.startsWith('/profile');
  const isPricingActive = activePath === APP_ROUTES.PRICING;

  const openPlaceholderModal = (featureName: string) => {
    setModalFeature(featureName);
  };

  const closePlaceholderModal = () => {
    setModalFeature(null);
  };

  const sidebarContent = (
    <div className="flex flex-col justify-between h-full select-none">
      <div className="space-y-6">
        <div className="space-y-1">
          <div className="flex items-center justify-between px-3">
            <p className="text-[11px] font-semibold tracking-wider uppercase text-stone-400">
              {isPartner ? 'Partner Workspace' : 'Workspace'}
            </p>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation"
                className="lg:hidden p-1.5 text-stone-400 hover:text-white rounded-lg hover:bg-[#5C2337] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-1">
          {isPartner ? (
            <>
              <Link
                href={APP_ROUTES.SERVICES}
                aria-current={activePath === APP_ROUTES.SERVICES ? 'page' : undefined}
                className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  activePath === APP_ROUTES.SERVICES
                    ? 'bg-[#5C2337] text-white shadow-sm'
                    : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-4 h-4 text-[#A84A63]" aria-hidden="true" />
                <span>Dashboard</span>
              </Link>
              <Link
                href="/inquiries"
                className={`flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  isInquiriesActive
                    ? 'bg-[#5C2337] text-white shadow-sm'
                    : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Mail className="w-4 h-4 text-[#A84A63]" />
                  <span>{user?.user_type === 'EVENT_MANAGER' ? 'Sent Inquiries' : 'Inquiries Inbox'}</span>
                </div>
                {newInquiryCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center bg-amber-400 text-[#421827] text-[11px] font-extrabold shadow-xs">
                    {newInquiryCount}
                  </span>
                )}
              </Link>

              <Link
                href={APP_ROUTES.VENDOR_PROJECTS}
                className={`flex items-center justify-between gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  isVendorProjectsActive
                    ? 'bg-[#5C2337] text-white shadow-sm'
                    : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <FolderKanban className="w-4 h-4 text-[#A84A63]" />
                  <span>My Events</span>
                </span>
                {pendingProjectRequestCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-amber-400 text-[#2E101B]">
                    {pendingProjectRequestCount}
                  </span>
                )}
              </Link>

              <Link
                href={APP_ROUTES.EVENT_MARKETPLACE}
                aria-current={activePath === APP_ROUTES.EVENT_MARKETPLACE ? 'page' : isEventMarketplaceActive ? 'location' : undefined}
                className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  isEventMarketplaceActive
                    ? 'bg-[#5C2337] text-white shadow-sm'
                    : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <Store className="w-4 h-4 text-[#A84A63]" aria-hidden="true" />
                <span>Event Marketplace</span>
              </Link>
            </>
          ) : (
            <>
            {/* Research & Surveys (Root Item) */}
            <Link
              href="/surveys"
              className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                isResearchActive
                  ? 'bg-[#5C2337] text-white shadow-sm'
                  : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
              }`}
            >
              <ClipboardList className="w-4 h-4 text-[#A84A63]" />
              <span>Research &amp; Surveys</span>
            </Link>

            {/* Events Item (Outside Services) */}
            <Link
              href="/projects"
              className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                isProjectsActive
                  ? 'bg-[#5C2337] text-white shadow-sm'
                  : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
              }`}
            >
              <FolderKanban className="w-4 h-4 text-[#A84A63]" />
              <span>Events</span>
            </Link>

            {mounted && (
              <Link
                href="/vendors"
                className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  isVendorsActive
                    ? 'bg-[#5C2337] text-white shadow-sm'
                    : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <Store className="w-4 h-4 text-[#A84A63]" />
                <span>Vendor Marketplace</span>
              </Link>
            )}

                {/* Inquiries Hub */}
                <Link
                  href="/inquiries"
                  className={`flex items-center justify-between px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                    isInquiriesActive
                      ? 'bg-[#5C2337] text-white shadow-sm'
                      : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Mail className="w-4 h-4 text-[#A84A63]" />
                    <span>Sent Inquiries</span>
                  </div>
                  {newInquiryCount > 0 && (
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full inline-flex items-center justify-center bg-amber-400 text-[#421827] text-[11px] font-extrabold shadow-xs">
                      {newInquiryCount}
                    </span>
                  )}
                </Link>
              </>
            )}
          </div>
          </div>

          {/* Insights & Config */}
          {mounted && (user?.user_type === 'CUSTOMER' || isPartner) && (
            <div className="space-y-1">
              <p className="px-3 text-[11px] font-semibold tracking-wider uppercase text-stone-400">
                Insights & Config
              </p>

              <Link
                href={APP_ROUTES.PRICING}
                aria-current={isPricingActive ? 'page' : undefined}
                className={`flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors ${
                  isPricingActive ? 'bg-[#5C2337] text-white shadow-sm' : 'text-stone-300 hover:bg-[#5C2337]/50 hover:text-white'
                }`}
              >
                <CreditCard className="w-4 h-4 text-[#A84A63]" />
                <span>{isPartner ? 'Plans' : 'Event Pricing'}</span>
              </Link>
            </div>
          )}
        </div>

        <div className="px-3 py-3 border-t border-[#5C2337] text-[11px] text-stone-400">
          TecnolynxGlobal &copy; {currentYear}
        </div>
      </div>
    );

  return (
    <>
      {/* Desktop Persistent Sidebar (Pinned on lg screens) */}
      <aside className="hidden lg:flex w-64 bg-[#421827] text-stone-200 border-r border-[#5C2337] h-full overflow-y-auto flex-col py-5 px-3 shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile & Tablet Drawer (Overlay modal on < lg screens) */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          {/* Backdrop Scrim */}
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity"
            onClick={onClose}
            aria-hidden="true"
          />

          {/* Drawer Surface */}
          <aside className="relative w-72 max-w-[85vw] bg-[#421827] text-stone-200 h-full flex flex-col py-5 px-3 z-10 shadow-2xl overflow-y-auto">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Placeholder Modal */}
      {modalFeature && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
        >
          <div className="bg-[#421827] text-white border border-[#5C2337] rounded-xl max-w-sm w-full p-6 shadow-2xl relative">
            <button
              onClick={closePlaceholderModal}
              className="absolute top-4 right-4 text-stone-400 hover:text-white p-1 rounded-md hover:bg-[#5C2337] transition-colors cursor-pointer"
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-full bg-[#5C2337] flex items-center justify-center text-[#F4E5EA]">
                <Info className="w-5 h-5" />
              </div>
              <h3 className="text-base font-semibold text-white">{modalFeature}</h3>
            </div>
            <p className="text-sm text-stone-300 mb-5">
              The {modalFeature} module is currently under active development and will be available in an upcoming release.
            </p>
            <div className="flex justify-end">
              <button
                onClick={closePlaceholderModal}
                className="px-4 py-2 text-xs font-semibold uppercase tracking-wider bg-[#762D46] hover:bg-[#8D3654] text-white rounded-lg transition-colors cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

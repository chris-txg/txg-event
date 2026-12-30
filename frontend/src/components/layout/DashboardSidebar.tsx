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

function SidebarBotanicalBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-0 overflow-hidden sidebar-botanical-layer"
    >
      <svg
        className="w-full h-full"
        viewBox="0 0 256 760"
        preserveAspectRatio="xMidYMax meet"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <g strokeLinecap="round" strokeLinejoin="round">
          {/* Long sculptural single stem sweeping gracefully */}
          <path
            d="M96 760 C 100 682, 128 618, 122 538 C 118 486, 132 444, 146 412"
            stroke="#F3D5A5"
            strokeWidth="1.25"
          />
          {/* Secondary eucalyptus branch arching gently left */}
          <path
            d="M114 656 C 82 620, 58 578, 52 518 C 48 486, 56 456, 68 430"
            stroke="#DFB5C3"
            strokeWidth="1.05"
          />
          {/* Third whisper branch sweeping softly right */}
          <path
            d="M122 574 C 156 558, 186 534, 208 496"
            stroke="#F2C4D4"
            strokeWidth="1.0"
          />

          {/* Fine-Line Editorial Peony / Lotus Bloom */}
          <g transform="translate(148, 406) rotate(8)" stroke="#F3D5A5" strokeWidth="1.15">
            <path d="M0 10 C -14 -8, -14 -36, 0 -52 C 14 -36, 14 -8, 0 10 Z" />
            <path d="M-2 10 C -26 -2, -36 -26, -24 -44 C -10 -34, -4 -14, -2 10" />
            <path d="M2 10 C 26 -2, 36 -26, 24 -44 C 10 -34, 4 -14, 2 10" />
            <path
              d="M-4 12 C -34 10, -52 -6, -46 -26 C -28 -22, -16 -6, -4 12"
              stroke="#F2C4D4"
            />
            <path
              d="M4 12 C 34 10, 52 -6, 46 -26 C 28 -22, 16 -6, 4 12"
              stroke="#F2C4D4"
            />
            <path
              d="M-6 14 C -28 22, -42 14, -40 2"
              stroke="#DFB5C3"
              strokeWidth="0.95"
            />
            <path
              d="M6 14 C 28 22, 42 14, 40 2"
              stroke="#DFB5C3"
              strokeWidth="0.95"
            />
            <path d="M0 6 L 0 -36" stroke="#E5A93C" strokeWidth="0.75" opacity="0.75" />
            <path
              d="M-2 4 C -10 -10, -16 -22, -18 -32"
              stroke="#E5A93C"
              strokeWidth="0.7"
              opacity="0.65"
            />
            <path
              d="M2 4 C 10 -10, 16 -22, 18 -32"
              stroke="#E5A93C"
              strokeWidth="0.7"
              opacity="0.65"
            />
            <circle cx="0" cy="-16" r="1.4" fill="#E5A93C" />
            <circle cx="-6" cy="-12" r="1.1" fill="#E5A93C" />
            <circle cx="6" cy="-12" r="1.1" fill="#E5A93C" />
          </g>

          {/* Delicate Half-Open Bud on Right Branch (comfortably inside right edge) */}
          <g transform="translate(208, 496) rotate(24)" stroke="#F2C4D4" strokeWidth="1.05">
            <path d="M0 6 C -10 -4, -10 -20, 0 -28 C 10 -20, 10 -4, 0 6 Z" />
            <path d="M-2 6 C -14 0, -16 -12, -10 -20" stroke="#F3D5A5" strokeWidth="0.9" />
            <path d="M2 6 C 14 0, 16 -12, 10 -20" stroke="#F3D5A5" strokeWidth="0.9" />
          </g>

          {/* Rounded Minimalist Eucalyptus Leaves along Left Branch */}
          <g stroke="#DFB5C3" strokeWidth="1.0">
            <ellipse cx="94" cy="616" rx="11" ry="15" transform="rotate(-38 94 616)" />
            <ellipse cx="62" cy="602" rx="10" ry="14" transform="rotate(32 62 602)" />
            <ellipse cx="76" cy="566" rx="10" ry="14" transform="rotate(-44 76 566)" />
            <ellipse cx="42" cy="552" rx="9.5" ry="13" transform="rotate(28 42 552)" />
            <ellipse cx="66" cy="516" rx="9" ry="12.5" transform="rotate(-36 66 516)" />
            <ellipse cx="36" cy="498" rx="8.5" ry="11.5" transform="rotate(30 36 498)" />
            <ellipse cx="66" cy="466" rx="8" ry="11" transform="rotate(-24 66 466)" />
            <ellipse cx="68" cy="426" rx="6.5" ry="9" transform="rotate(10 68 426)" />
          </g>

          {/* Minimalist Editorial Halo Ring Behind Bloom */}
          <circle
            cx="146"
            cy="398"
            r="64"
            stroke="#E5A93C"
            strokeWidth="0.7"
            strokeDasharray="3 5"
            opacity="0.65"
          />
          <circle cx="146" cy="398" r="76" stroke="#F3D5A5" strokeWidth="0.55" opacity="0.35" />

          {/* Floating Champagne Accent Dots */}
          <circle cx="186" cy="608" r="1.6" fill="#E5A93C" />
          <circle cx="158" cy="642" r="1.2" fill="#F3D5A5" />
          <circle cx="88" cy="494" r="1.4" fill="#E5A93C" />
          <circle cx="196" cy="346" r="1.3" fill="#F2C4D4" />
        </g>
      </svg>
    </div>
  );
}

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
    <div className="relative z-10 flex flex-col justify-between h-full py-5 px-3 overflow-y-auto select-none">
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

        <div className="px-3 py-3 border-t border-[#5C2337]/80 text-[11px] text-stone-400 bg-[#31101C]/45 backdrop-blur-xs rounded-b-md">
          TecnolynxGlobal &copy; {currentYear}
        </div>
      </div>
    );

  return (
    <>
      {/* Desktop Persistent Sidebar (Pinned on lg screens) */}
      <aside className="hidden lg:flex w-64 sidebar-botanical-shell text-stone-200 border-r border-[#5C2337] h-full overflow-hidden flex-col shrink-0">
        <SidebarBotanicalBackdrop />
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
          <aside className="relative w-72 max-w-[85vw] sidebar-botanical-shell text-stone-200 h-full flex flex-col z-10 shadow-2xl overflow-hidden">
            <SidebarBotanicalBackdrop />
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

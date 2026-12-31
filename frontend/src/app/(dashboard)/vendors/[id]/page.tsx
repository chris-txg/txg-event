'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Briefcase,
  Check,
  Compass,
  FolderPlus,
  Globe,
  Mail,
  MapPin,
  Shield,
  ShieldCheck,
  Star,
  X,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { projectClientService } from '@/features/projects/services/projectClientService';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';
import { Alert } from '@/components/ui/Alert';
import { useToast } from '@/components/ui/Toast';
import { VendorReviewsSection } from '@/features/vendors/components/VendorReviewsSection';

function getVendorMonogram(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'VP';
  const words = cleaned.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function VendorDetailContent() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const vendorId = params?.id as string;
  const contextProjectId = searchParams.get('projectId') || '';
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [isShortlistOpen, setIsShortlistOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  // Shortlist / Project Request form state
  const [shortlistProjectId, setShortlistProjectId] = useState('');
  const [shortlistCategoryId, setShortlistCategoryId] = useState('');
  const [shortlistNotes, setShortlistNotes] = useState('');
  const [shortlistFieldError, setShortlistFieldError] = useState<string | null>(null);
  const [shortlistModalError, setShortlistModalError] = useState<string | null>(null);
  const [isShortlisting, setIsShortlisting] = useState(false);
  const [confirmShortlistOpen, setConfirmShortlistOpen] = useState(false);

  const { data: vendor, isLoading, isError } = useQuery({
    queryKey: ['vendor-detail', vendorId, user?.id],
    queryFn: async () => {
      const res = await vendorClientService.getVendorById(vendorId);
      if (!res.ok || !res.data) throw new Error('Vendor not found');
      return res.data;
    },
    enabled: Boolean(vendorId),
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  const isPartnerViewer = isPartnerAccount(user);

  const {
    data: myProjects = [],
    isLoading: isProjectsLoading,
    refetch: refetchProjects,
  } = useQuery({
    queryKey: ['projects', 'selector', user?.id],
    queryFn: async () => {
      const res = await projectClientService.getProjects({ page_size: 50 });
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : (res.data.results ?? []);
    },
    enabled: Boolean(user?.id) && !isPartnerViewer,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!isShortlistOpen || !contextProjectId || shortlistProjectId) return;
    const match = myProjects.find((p) => p.id === contextProjectId);
    if (
      match &&
      match.status === 'created' &&
      !vendor?.assigned_project_ids?.includes(contextProjectId)
    ) {
      setShortlistProjectId(contextProjectId);
    }
  }, [isShortlistOpen, contextProjectId, shortlistProjectId, myProjects, vendor]);

  const handleOpenChat = () => {
    if (!vendor) return;
    toast.success(`${vendor.business_name} has accepted your project request!`);
    const targetInquiryId =
      (contextProjectId ? vendor.project_inquiry_map?.[contextProjectId] : null) ||
      vendor.latest_inquiry_id;
    const query = targetInquiryId
      ? `inquiry=${encodeURIComponent(targetInquiryId)}`
      : `vendor=${encodeURIComponent(vendor.id)}`;
    router.push(`${APP_ROUTES.INQUIRIES}?${query}`);
  };

  const openShortlistModal = () => {
    setShortlistFieldError(null);
    setShortlistModalError(null);
    if (!myProjects.length) {
      void refetchProjects();
    }
    const contextMatch = contextProjectId
      ? myProjects.find((p) => p.id === contextProjectId)
      : undefined;
    if (
      contextProjectId &&
      (!contextMatch || contextMatch.status === 'created') &&
      !vendor?.assigned_project_ids?.includes(contextProjectId)
    ) {
      setShortlistProjectId(contextProjectId);
    } else {
      setShortlistProjectId('');
    }
    setIsShortlistOpen(true);
  };

  const handleShortlist = (e: React.FormEvent) => {
    e.preventDefault();
    setShortlistFieldError(null);
    setShortlistModalError(null);
    if (!shortlistProjectId) {
      setShortlistFieldError('Please select a project.');
      return;
    }
    setConfirmShortlistOpen(true);
  };

  const executeShortlist = async () => {
    setFeedback(null);
    setIsShortlisting(true);
    try {
      const res = await vendorClientService.assignVendorToProject(shortlistProjectId, {
        vendor_id: vendorId,
        category_id: shortlistCategoryId || vendor?.categories[0]?.id,
        status: 'INQUIRY_SENT',
        notes: shortlistNotes,
      });
      if (!res.ok) {
        const errMsg =
          typeof res.error === 'object' && res.error && 'vendor_id' in res.error
            ? String((res.error as { vendor_id: unknown }).vendor_id)
            : typeof res.error === 'object' && res.error && 'detail' in res.error
              ? String((res.error as { detail: unknown }).detail)
              : 'Could not send project request to this vendor.';
        setShortlistModalError(errMsg);
        toast.error(errMsg);
        setConfirmShortlistOpen(false);
        return;
      }
      const successMsg =
        'Project request sent! Once the vendor accepts, you can chat directly and exchange quotations.';
      setFeedback({ type: 'success', text: successMsg });
      toast.success('Project request sent to vendor.');
      setConfirmShortlistOpen(false);
      setIsShortlistOpen(false);
      setShortlistProjectId('');
      setShortlistNotes('');
      setShortlistModalError(null);
      queryClient.invalidateQueries({ queryKey: ['vendor-detail', vendorId] });
    } catch {
      const errMsg = 'Unable to send project request right now. Please try again.';
      setShortlistModalError(errMsg);
      toast.error(errMsg);
      setConfirmShortlistOpen(false);
    } finally {
      setIsShortlisting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo"
        />
        <div className="relative z-10 py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-xs text-[#75666D] mt-3">Loading vendor profile...</p>
        </div>
      </div>
    );
  }

  if (isError || !vendor) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo"
        />
        <div className="relative z-10 bg-rose-50/95 backdrop-blur-sm border border-rose-200 rounded-3xl p-8 text-center max-w-lg w-full shadow-sm space-y-3">
          <h3 className="text-base font-bold text-rose-900">Vendor Not Found</h3>
          <BackButton
            fallbackHref={APP_ROUTES.VENDORS}
            className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Back to Vendor Marketplace
          </BackButton>
        </div>
      </div>
    );
  }

  const acceptedIds = vendor.accepted_project_ids ?? [];
  const pendingIds = vendor.pending_project_ids ?? [];
  const declinedIds = vendor.declined_project_ids ?? [];
  const assignedIds = vendor.assigned_project_ids ?? [];

  const activeProjects = myProjects.filter((p) => p.status === 'created');
  const unassignedActiveProjects = activeProjects.filter((p) => !assignedIds.includes(p.id));
  const contextProject = contextProjectId
    ? myProjects.find((p) => p.id === contextProjectId)
    : undefined;

  const isAcceptedForContext = Boolean(contextProjectId && acceptedIds.includes(contextProjectId));
  const isPendingForContext = Boolean(contextProjectId && pendingIds.includes(contextProjectId));
  const isDeclinedForContext = Boolean(contextProjectId && declinedIds.includes(contextProjectId));

  // Per-event logic when arriving from an Event Workspace (?projectId=...):
  // - Only show Send Inquiry if THIS event's request was accepted (existing chats stay accessible in Sent Inquiries).
  // - Show Send Project Request if THIS event hasn't been requested yet, even if another event was already associated.
  // Direct sidebar logic (no ?projectId):
  // - Allow Send Project Request whenever the host has another unassigned active event.
  // - Keep Send Inquiry available if any event with this vendor was accepted.
  const showSendInquiryButton = !isPartnerViewer && (
    contextProjectId
      ? isAcceptedForContext
      : Boolean(vendor.can_send_inquiry)
  );
  const showPendingBadge = !isPartnerViewer && (
    contextProjectId
      ? isPendingForContext
      : !vendor.can_send_inquiry && Boolean(vendor.has_pending_project_request)
  );
  const showDeclinedBadge = !isPartnerViewer && Boolean(contextProjectId && isDeclinedForContext);
  const showProjectRequestButton = !isPartnerViewer && (
    contextProjectId
      ? !isAcceptedForContext && !isPendingForContext && !isDeclinedForContext
      : unassignedActiveProjects.length > 0 ||
        (!vendor.can_send_inquiry && !vendor.has_pending_project_request)
  );

  const fallbackVendorsHref = contextProjectId
    ? `${APP_ROUTES.VENDORS}?projectId=${encodeURIComponent(contextProjectId)}`
    : APP_ROUTES.VENDORS;

  const locationDisplay =
    [vendor.city, vendor.state, vendor.country].filter(Boolean).join(', ') || 'Not specified';
  const categoryLabel = vendor.category_display || 'No service categories listed';
  const parsedRating =
    vendor.average_rating !== null &&
    vendor.average_rating !== undefined &&
    Number.isFinite(Number(vendor.average_rating))
      ? Number(vendor.average_rating)
      : null;
  const ratingCount = vendor.rating_count ?? 0;
  const hasRating = parsedRating !== null && ratingCount > 0;

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] text-left">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full space-y-5">
        {/* Breadcrumb */}
        <nav className="services-reveal-1 flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <BackButton
              fallbackHref={fallbackVendorsHref}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/90 border border-[#E6D6DE] hover:border-[#762D46] text-[#68555E] hover:text-[#762D46] font-semibold transition-colors cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Marketplace</span>
            </BackButton>
            <span className="text-[#C2ADB6]">/</span>
            <span className="font-bold text-[#24131A] truncate">{vendor.business_name}</span>
          </div>
          {contextProject && (
            <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-bold bg-white/95 text-[#762D46] border border-[#E7CED8] shadow-xs">
              Event: {contextProject.project_name}
            </span>
          )}
        </nav>

        {feedback && (
          <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
            {feedback.text}
          </Alert>
        )}

        {/* ASYMMETRIC EDITORIAL SPLIT-SCREEN LAYOUT (68% Left Editorial + 32% Right Sticky Action Rail) */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* ==================== LEFT COLUMN (8/12): EDITORIAL PROFILE + INTERACTIVE REVIEWS ==================== */}
          <div className="xl:col-span-8 space-y-6">
            {/* 1. Editorial Cover + Overlapping Monogram Identity Card */}
            <section className="services-reveal-1 vendor-elevated-surface rounded-3xl overflow-hidden">
              {/* Art-Directed Abstract Topographic Cover Strip */}
              <div className="vendor-editorial-cover relative h-32 sm:h-36 overflow-hidden">
                <svg
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 w-full h-full opacity-25"
                  preserveAspectRatio="none"
                  viewBox="0 0 800 180"
                  fill="none"
                >
                  <path
                    d="M-20 130 C 160 40, 320 185, 520 85 C 650 20, 740 60, 840 90"
                    stroke="#FFE6B0"
                    strokeWidth="1.5"
                  />
                  <path
                    d="M-20 160 C 180 70, 340 210, 540 115 C 670 50, 750 90, 840 120"
                    stroke="#F8D2DB"
                    strokeWidth="1.2"
                    strokeDasharray="6 8"
                  />
                  <g className="partner-orbit-cw" style={{ transformOrigin: '710px 60px' }}>
                    <circle
                      cx="710"
                      cy="60"
                      r="64"
                      stroke="#E5A93C"
                      strokeOpacity="0.48"
                      strokeWidth="1.2"
                      strokeDasharray="4 6"
                    />
                    <circle cx="774" cy="60" r="3" fill="#E5A93C" fillOpacity="0.7" />
                  </g>
                  <g className="partner-orbit-ccw" style={{ transformOrigin: '710px 60px' }}>
                    <circle
                      cx="710"
                      cy="60"
                      r="36"
                      stroke="#FFFFFF"
                      strokeOpacity="0.32"
                      strokeWidth="1"
                      strokeDasharray="20 8 6 8"
                    />
                  </g>
                </svg>

                {/* Category Pill Floating Top-Right */}
                <div className="absolute top-4 right-5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold tracking-wide bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/45 backdrop-blur-md">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#E5A93C]" />
                    <span>{categoryLabel}</span>
                  </span>
                </div>
              </div>

              {/* Overlapping Monogram Emblem + Tight Identity Row */}
              <div className="px-6 sm:px-8 pb-7 pt-4">
                <div className="flex flex-col sm:flex-row sm:items-start gap-5 relative z-10">
                  {/* Overlapping Monogram Emblem */}
                  <div className="-mt-14 sm:-mt-16 w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-gradient-to-br from-[#FFFDFB] to-[#F7E9EE] p-1.5 shadow-lg border border-white shrink-0">
                    <div className="w-full h-full rounded-xl bg-gradient-to-br from-[#5B2360] via-[#762D46] to-[#C44E4B] text-white font-editorial font-bold text-2xl sm:text-3xl flex items-center justify-center tracking-tight">
                      {getVendorMonogram(vendor.business_name)}
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#9C4287]">
                      {vendor.is_verified_vendor ? 'Verified Service Partner' : 'Service Partner'}
                    </p>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <h1 className="font-editorial capitalize text-3xl sm:text-[36px] font-bold tracking-[-0.02em] vendor-name-gradient leading-[1.1] break-words">
                        {vendor.business_name}
                      </h1>
                      {vendor.is_verified_vendor && (
                        <span
                          title="Verified Partner"
                          aria-label="Verified Partner"
                          className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-br from-[#1E8E73] to-[#136954] text-white shadow-sm ring-2 ring-[#E6F7F2] shrink-0"
                        >
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                        </span>
                      )}
                    </div>

                    {/* Single Tight Scannable Credibility Strip */}
                    <div className="pt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#68555E]">
                      {hasRating ? (
                        <span className="inline-flex items-center gap-1 font-bold text-[#24131A]">
                          <Star className="w-4 h-4 fill-[#E5A93C] text-[#E5A93C]" />
                          <span>{parsedRating.toFixed(1)}</span>
                          <span className="font-medium text-[#7D6A74]">
                            ({ratingCount} verified {ratingCount === 1 ? 'review' : 'reviews'})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E7CED8]">
                          New Partner
                        </span>
                      )}
                      <span className="text-[#D2C1CA]">•</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#C2453B] shrink-0" />
                        <span>{locationDisplay}</span>
                      </span>
                      <span className="text-[#D2C1CA]">•</span>
                      <span>Up to {vendor.service_radius_km} km radius</span>
                    </div>
                  </div>
                </div>

                {/* Editorial About & Website (only rendered when populated) */}
                {(vendor.description || vendor.website) && (
                  <div className="mt-6 pt-5 border-t border-[#F2E7EC] space-y-3">
                    {vendor.description && (
                      <div className="space-y-1.5">
                        <h2 className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#762D46]">
                          About This Vendor
                        </h2>
                        <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
                          {vendor.description}
                        </p>
                      </div>
                    )}

                    {vendor.website && (
                      <div>
                        <a
                          href={vendor.website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-[#762D46] hover:text-[#5B2360] hover:underline"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>{vendor.website}</span>
                        </a>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>

            {/* 2. Verified Host Reviews & Interactive Highlight Filter */}
            <VendorReviewsSection vendorId={vendor.id} />
          </div>

          {/* ==================== RIGHT COLUMN (4/12): STICKY CONVERSION & CREDIBILITY RAIL ==================== */}
          <aside className="xl:col-span-4 xl:sticky xl:top-6 space-y-5 services-reveal-3">
            <div className="vendor-elevated-surface rounded-3xl overflow-hidden">
              <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]" />

              <div className="p-6 space-y-5">
                {/* Rail Header */}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#7D6A74]">
                    {isPartnerViewer ? 'Partner Snapshot' : 'Book This Partner'}
                  </span>
                  {vendor.is_verified_vendor && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#E9F7F3] text-[#17725C] border border-[#BFE6DC]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#1E8E73]" />
                      <span>Verified</span>
                    </span>
                  )}
                </div>

                {/* Status Banners (Host View Only) */}
                {showPendingBadge && (
                  <div className="rounded-2xl p-3.5 bg-gradient-to-r from-[#FFF9ED] to-[#FEF4E0] border border-[#F2D59B] flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#E5A93C] animate-pulse shrink-0 mt-1" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold text-[#8E5810]">Request Pending Acceptance</p>
                      <p className="text-[#9E6E2B] mt-0.5">
                        Chat &amp; quotations unlock as soon as this partner accepts your request.
                      </p>
                    </div>
                  </div>
                )}

                {showDeclinedBadge && (
                  <div className="rounded-2xl p-3.5 bg-rose-50/90 border border-rose-200 flex items-start gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0 mt-1" />
                    <div className="text-xs leading-relaxed">
                      <p className="font-bold text-rose-900">Request Declined for This Event</p>
                      <p className="text-rose-700 mt-0.5">
                        This partner is unavailable for the selected event.
                      </p>
                    </div>
                  </div>
                )}

                {/* Action CTAs (Host View Only — One Primary High-Emphasis Action) */}
                {!isPartnerViewer && (showSendInquiryButton || showProjectRequestButton) && (
                  <div className="space-y-2.5">
                    {showSendInquiryButton && (
                      <button
                        type="button"
                        onClick={handleOpenChat}
                        className="vendor-cta-primary w-full py-3.5 px-5 rounded-2xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md"
                      >
                        <Mail className="w-4 h-4" />
                        <span>Send Inquiry</span>
                      </button>
                    )}

                    {showProjectRequestButton && (
                      <button
                        type="button"
                        onClick={openShortlistModal}
                        className={
                          showSendInquiryButton
                            ? 'w-full py-3 px-4 rounded-2xl text-[#762D46] bg-[#FAF0F4] hover:bg-[#F4E1E9] border border-[#E2C2CE] font-bold text-xs inline-flex items-center justify-center gap-2 transition-colors cursor-pointer'
                            : 'vendor-cta-primary w-full py-3.5 px-5 rounded-2xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer shadow-md'
                        }
                      >
                        <FolderPlus className="w-4 h-4" />
                        <span>Send Project Request</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Clean Hairline Specification Matrix */}
                <div className="pt-4 border-t border-[#F2E7EC] space-y-3.5 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2.5 text-xs font-medium text-[#75666D] shrink-0">
                      <span className="w-7 h-7 rounded-lg bg-[#FDEEE9] text-[#C2453B] flex items-center justify-center shrink-0">
                        <MapPin className="w-3.5 h-3.5" />
                      </span>
                      <span>Location</span>
                    </span>
                    <span className="text-xs font-bold text-[#24131A] text-right">
                      {locationDisplay}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2.5 text-xs font-medium text-[#75666D] shrink-0">
                      <span className="w-7 h-7 rounded-lg bg-[#FEF5E2] text-[#A86A14] flex items-center justify-center shrink-0">
                        <Briefcase className="w-3.5 h-3.5" />
                      </span>
                      <span>Experience</span>
                    </span>
                    <span className="text-xs font-bold text-[#24131A] text-right">
                      {vendor.years_in_business} Years in Business
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2.5 text-xs font-medium text-[#75666D] shrink-0">
                      <span className="w-7 h-7 rounded-lg bg-[#E9F7F3] text-[#17725C] flex items-center justify-center shrink-0">
                        <Compass className="w-3.5 h-3.5" />
                      </span>
                      <span>Service Coverage</span>
                    </span>
                    <span className="text-xs font-bold text-[#24131A] text-right">
                      Up to {vendor.service_radius_km} km
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2.5 text-xs font-medium text-[#75666D] shrink-0">
                      <span className="w-7 h-7 rounded-lg bg-[#F6ECFA] text-[#6E2C66] flex items-center justify-center shrink-0">
                        <Shield className="w-3.5 h-3.5" />
                      </span>
                      <span>Specialty</span>
                    </span>
                    <span className="text-xs font-bold text-[#5B2360] text-right">
                      {categoryLabel}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Subtle Platform Trust Note */}
            <div className="rounded-2xl px-5 py-4 bg-white/85 backdrop-blur-sm border border-[#EADCE3] flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#E9F7F3] text-[#17725C] flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="w-4 h-4" />
              </div>
              <div className="text-xs leading-relaxed">
                <p className="font-bold text-[#24131A]">On-Platform Negotiation</p>
                <p className="text-[#75666D] mt-0.5">
                  All structured quotations, GST breakdowns, and budget tracking stay verified
                  inside your Event Workspace.
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>

      {/* Send Project Join Request Modal */}
      {isShortlistOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4">
            <div className="flex items-center justify-between border-b border-[#F0E6EA] pb-3">
              <h3 className="text-base font-bold text-[#30232A]">Send Project Join Request</h3>
              <button
                type="button"
                onClick={() => setIsShortlistOpen(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleShortlist} noValidate className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#30232A] mb-1">Select Project *</label>
                <select
                  required
                  value={shortlistProjectId}
                  onChange={(e) => {
                    setShortlistProjectId(e.target.value);
                    setShortlistFieldError(null);
                    setShortlistModalError(null);
                  }}
                  className={`w-full px-3 py-2 rounded-xl border bg-[#FBF7F8] ${
                    shortlistFieldError ? 'border-rose-400 bg-rose-50/30' : 'border-[#E9DDE1]'
                  }`}
                >
                  <option value="">
                    {isProjectsLoading ? 'Loading your projects...' : '-- Choose a project --'}
                  </option>
                  {myProjects.map((p) => {
                    const isDraft = p.status === 'draft';
                    const isClosed = p.status === 'closed';
                    const isCompleted = p.status === 'completed';
                    const isCancelled = p.status === 'cancelled';
                    const isAccepted = acceptedIds.includes(p.id);
                    const isPending = pendingIds.includes(p.id);
                    const isDeclined = declinedIds.includes(p.id);
                    const isDisabled =
                      isDraft ||
                      isClosed ||
                      isCompleted ||
                      isCancelled ||
                      isAccepted ||
                      isPending ||
                      isDeclined;
                    const suffix = isDraft
                      ? ' (Draft — publish event first)'
                      : isClosed
                        ? ' (Closed)'
                        : isCompleted
                          ? ' (Completed)'
                          : isCancelled
                            ? ' (Cancelled)'
                            : isAccepted
                              ? ' (Already accepted)'
                              : isPending
                                ? ' (Request pending)'
                                : isDeclined
                                  ? ' (Declined)'
                                  : '';
                    return (
                      <option key={p.id} value={p.id} disabled={isDisabled}>
                        {p.project_name}
                        {suffix}
                      </option>
                    );
                  })}
                </select>
                {shortlistFieldError && (
                  <p className="text-[11px] text-rose-600 mt-1">{shortlistFieldError}</p>
                )}
              </div>

              <div>
                <label
                  htmlFor="assignment-service-category"
                  className="block font-semibold text-[#30232A] mb-1"
                >
                  Service Category
                </label>
                <select
                  id="assignment-service-category"
                  disabled={!vendor.categories.length}
                  value={shortlistCategoryId || vendor.categories[0]?.id || ''}
                  onChange={(e) => {
                    setShortlistCategoryId(e.target.value);
                    setShortlistModalError(null);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#E9DDE1]"
                >
                  {!vendor.categories.length && <option value="">No service category available</option>}
                  {vendor.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#30232A] mb-1">Notes</label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={shortlistNotes}
                  onChange={(e) => {
                    setShortlistNotes(e.target.value);
                    setShortlistModalError(null);
                  }}
                  placeholder="Optional internal notes..."
                  className="w-full px-3 py-2 rounded-xl border border-[#E9DDE1]"
                />
              </div>

              {shortlistModalError && <Alert variant="error">{shortlistModalError}</Alert>}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsShortlistOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" size="sm" isLoading={isShortlisting}>
                  Send Request
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmShortlistOpen}
        variant="primary"
        title="Send project request?"
        description={
          <>
            Send a project join request to{' '}
            <strong className="text-[#30232A]">{vendor.business_name}</strong> for{' '}
            <strong className="text-[#30232A]">
              {myProjects.find((p) => p.id === shortlistProjectId)?.project_name || 'your project'}
            </strong>
            ? Once they accept, direct chat will unlock automatically.
          </>
        }
        confirmLabel="Yes, Send Request"
        isLoading={isShortlisting}
        onCancel={() => setConfirmShortlistOpen(false)}
        onConfirm={() => {
          void executeShortlist();
        }}
      />
    </div>
  );
}

export default function VendorDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <VendorDetailContent />
    </Suspense>
  );
}

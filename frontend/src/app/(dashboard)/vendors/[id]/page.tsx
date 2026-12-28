'use client';

import React, { useEffect, useState, Suspense } from 'react';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  BadgeCheck,
  Briefcase,
  Compass,
  FolderPlus,
  Globe,
  Mail,
  MapPin,
  Phone,
  Copy,
  Check,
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
import { PartnerRatingBadge } from '@/features/vendors/components/PartnerRatingBadge';
import { VendorReviewsSection } from '@/features/vendors/components/VendorReviewsSection';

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
  const [copiedPhone, setCopiedPhone] = useState(false);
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
      <div className="py-24 flex flex-col items-center justify-center">
        <Spinner size="lg" />
        <p className="text-xs text-[#75666D] mt-3">Loading vendor profile...</p>
      </div>
    );
  }

  if (isError || !vendor) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-12 space-y-3">
        <h3 className="text-base font-bold text-rose-900">Vendor Not Found</h3>
        <BackButton
          fallbackHref={APP_ROUTES.VENDORS}
          className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          Back to Vendor Marketplace
        </BackButton>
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

  return (
    <div className="space-y-6 animate-fadeIn text-left w-full">
      {/* Breadcrumb */}
      <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-[#75666D]">
        <div className="flex items-center gap-2">
          <BackButton
            fallbackHref={fallbackVendorsHref}
            className="inline-flex items-center gap-1 hover:text-[#762D46] font-medium"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </BackButton>
          <span>/</span>
          <span className="font-semibold text-[#30232A] truncate">{vendor.business_name}</span>
        </div>
        {contextProject && (
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
            Event: {contextProject.project_name}
          </span>
        )}
      </div>

      {feedback && (
        <Alert variant={feedback.type === 'success' ? 'success' : 'error'}>
          {feedback.text}
        </Alert>
      )}

      {/* Main Profile Card */}
      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#F8EFF2]">
          <div className="space-y-2">
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
              {vendor.category_display || 'No service categories listed'}
            </span>
            <h1 className="text-2xl font-bold text-[#30232A] flex items-center gap-2 flex-wrap">
              <span>{vendor.business_name}</span>
              {vendor.is_verified_vendor && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified
                </span>
              )}
              <PartnerRatingBadge
                averageRating={vendor.average_rating}
                ratingCount={vendor.rating_count}
                size="md"
              />
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {vendor.phone_number && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(vendor.phone_number || '');
                  setCopiedPhone(true);
                  setTimeout(() => setCopiedPhone(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold transition-colors cursor-pointer"
                title="Copy phone number"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>{vendor.phone_number}</span>
                {copiedPhone ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-emerald-700" />
                )}
              </button>
            )}

            {showProjectRequestButton && (
              <Button variant="outline" size="sm" onClick={openShortlistModal}>
                <FolderPlus className="w-4 h-4 mr-1.5" />
                <span>Send Project Request</span>
              </Button>
            )}

            {showPendingBadge && (
              <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-semibold">
                Request Pending Acceptance
              </span>
            )}

            {showDeclinedBadge && (
              <span className="inline-flex items-center px-3 py-1.5 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-semibold">
                Request Declined for This Event
              </span>
            )}

            {showSendInquiryButton && (
              <Button variant="primary" size="sm" onClick={handleOpenChat}>
                <Mail className="w-4 h-4 mr-1.5" />
                <span>Send Inquiry</span>
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#762D46]" />
              Location
            </p>
            <p className="font-bold text-[#30232A]">
              {[vendor.city, vendor.state, vendor.country].filter(Boolean).join(', ') || 'Not specified'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Briefcase className="w-3.5 h-3.5 text-[#762D46]" />
              Experience
            </p>
            <p className="font-bold text-[#30232A]">{vendor.years_in_business} Years in Business</p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Compass className="w-3.5 h-3.5 text-[#762D46]" />
              Service Coverage
            </p>
            <p className="font-bold text-[#30232A]">Up to {vendor.service_radius_km} km</p>
          </div>
        </div>

        {vendor.description && (
          <div className="space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827]">
              About This Vendor
            </h2>
            <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
              {vendor.description}
            </p>
          </div>
        )}

        {vendor.website && (
          <div className="pt-2">
            <a
              href={vendor.website}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#762D46] hover:underline"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{vendor.website}</span>
            </a>
          </div>
        )}
      </div>

      {/* Verified Host Reviews & Rating Breakdown */}
      <VendorReviewsSection vendorId={vendor.id} />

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

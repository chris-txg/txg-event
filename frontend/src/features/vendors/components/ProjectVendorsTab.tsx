'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Store,
  BadgeCheck,
  Trash2,
  Save,
  Search,
  Star,
  CheckCircle2,
  Pencil,
  Check,
  X,
  MessageSquare,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import {
  BudgetFitContext,
  EventVendorAssignment,
  EventVendorBudgetSummary,
  PartnerReviewInput,
  QuotationBudgetExceededError,
} from '@/features/vendors/types/vendor.types';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { useToast } from '@/components/ui/Toast';
import {
  BudgetAllocationBar,
  parseTargetBudgetAmount,
} from '@/features/vendors/components/BudgetAllocationBar';
import { PartnerRatingModal } from '@/features/vendors/components/PartnerRatingModal';
import {
  OverBudgetQuotationModal,
  isBudgetExceededPayload,
} from '@/features/vendors/components/OverBudgetQuotationModal';
import { QuotationBudgetFitMeter } from '@/features/vendors/components/QuotationBudgetFitRating';
import { CancelAgreementModal } from '@/features/vendors/components/CancelAgreementModal';

export interface ProjectVendorsTabProps {
  projectId: string;
  eventCity?: string;
  eventCurrency?: string;
  projectStatus?: string;
}

export function ProjectVendorsTab({
  projectId,
  eventCity,
  eventCurrency,
  projectStatus,
}: ProjectVendorsTabProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const toast = useToast();
  const searchParams = useSearchParams();
  const [draftBudgets, setDraftBudgets] = useState<Record<string, string>>({});
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [pendingDelete, setPendingDelete] = useState<{ id: string; vendorName: string } | null>(null);
  const [pendingSave, setPendingSave] = useState<{
    assignmentId: string;
    vendorName: string;
    agreed_budget: number | null;
    notes: string;
  } | null>(null);
  const [pendingComplete, setPendingComplete] = useState<{ id: string; vendorName: string } | null>(null);
  const [pendingCancelAgreement, setPendingCancelAgreement] = useState<{
    id: string;
    vendorName: string;
    amount: number;
  } | null>(null);
  const [pendingRespond, setPendingRespond] = useState<{
    id: string;
    vendorName: string;
    action: 'CONFIRMED' | 'DECLINED';
    proposedQuote?: number | null;
    hasQuote: boolean;
    negotiate?: boolean;
  } | null>(null);
  const [ratingModalState, setRatingModalState] = useState<{
    mode: 'single' | 'batch';
    assignments: EventVendorAssignment[];
  } | null>(null);
  const [ratingError, setRatingError] = useState<string | null>(null);
  const [autoOpenedRateModal, setAutoOpenedRateModal] = useState(false);
  const [vendorStatusFilter, setVendorStatusFilter] = useState<'ALL' | 'ASSIGNED' | 'NEGOTIATING'>('ALL');
  const [budgetConflict, setBudgetConflict] = useState<
    | {
        mode: 'accept';
        assignmentId: string;
        vendorName: string;
        proposedQuote: number;
        error: QuotationBudgetExceededError;
      }
    | {
        mode: 'save';
        assignmentId: string;
        vendorName: string;
        agreed_budget: number;
        notes: string;
        error: QuotationBudgetExceededError;
      }
    | null
  >(null);

  const { data: assignments = [], isLoading } = useQuery<EventVendorAssignment[]>({
    queryKey: ['project-vendors', projectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendors(projectId);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(projectId),
  });

  const { data: summary } = useQuery<EventVendorBudgetSummary | null>({
    queryKey: ['project-vendor-budget', projectId],
    queryFn: async () => {
      const res = await vendorClientService.getProjectVendorBudgetSummary(projectId);
      return res.ok && res.data ? res.data : null;
    },
    enabled: Boolean(projectId),
  });

  const getBudgetFitContextForAssignment = (assignmentId: string): BudgetFitContext | null => {
    const targetBudget = parseTargetBudgetAmount(summary?.estimated_budget_range);
    if (targetBudget <= 0) return null;

    const otherAllocated = assignments.reduce((sum, item) => {
      if (item.id === assignmentId) return sum;
      const val =
        item.agreed_budget !== null && item.agreed_budget !== undefined
          ? Number(item.agreed_budget)
          : 0;
      return sum + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0);

    return {
      target_budget: targetBudget,
      other_allocated_budget: otherAllocated,
      remaining_budget: Math.max(0, targetBudget - otherAllocated),
      currency: eventCurrency || 'INR',
    };
  };

  const buildLocalOverBudgetError = (
    assignmentId: string,
    amount: number,
    mode: 'accept' | 'save'
  ): QuotationBudgetExceededError | null => {
    const targetBudget = parseTargetBudgetAmount(summary?.estimated_budget_range);
    if (targetBudget <= 0 || !Number.isFinite(amount) || amount <= 0) return null;

    const otherAllocated = assignments.reduce((sum, item) => {
      if (item.id === assignmentId) return sum;
      const val =
        item.agreed_budget !== null && item.agreed_budget !== undefined
          ? Number(item.agreed_budget)
          : 0;
      return sum + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0);

    const projectedTotal = otherAllocated + amount;
    if (projectedTotal <= targetBudget) return null;

    const shortfall = projectedTotal - targetBudget;
    const remaining = Math.max(0, targetBudget - otherAllocated);
    const currencyPrefix =
      eventCurrency && eventCurrency.toUpperCase() !== 'INR' ? `${eventCurrency} ` : '₹';
    const verb = mode === 'save' ? 'Saving this agreed budget' : 'Accepting this quotation';
    return {
      code: 'BUDGET_EXCEEDED',
      can_increase_budget: true,
      detail: `${verb} (${currencyPrefix}${amount.toLocaleString('en-IN')}) exceeds your event budget of ${currencyPrefix}${targetBudget.toLocaleString('en-IN')} by ${currencyPrefix}${shortfall.toLocaleString('en-IN')}.`,
      quotation_amount: amount,
      target_budget: targetBudget,
      other_allocated_budget: otherAllocated,
      projected_total_budget: projectedTotal,
      remaining_budget: remaining,
      shortfall,
      minimum_required_budget: projectedTotal,
    };
  };

  const updateMutation = useMutation({
    mutationFn: async (vars: {
      assignmentId: string;
      vendorName?: string;
      agreed_budget?: number | null;
      notes?: string;
      increaseBudget?: boolean;
      newBudget?: number;
    }) => {
      const res = await vendorClientService.updateProjectVendor(projectId, vars.assignmentId, {
        agreed_budget: vars.agreed_budget,
        notes: vars.notes,
        ...(vars.increaseBudget
          ? { increase_budget: true, new_budget: vars.newBudget }
          : {}),
      });
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to update vendor assignment';
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingSave(null);
        setBudgetConflict({
          mode: 'save',
          assignmentId: vars.assignmentId,
          vendorName: vars.vendorName || 'this vendor',
          agreed_budget: Number(vars.agreed_budget ?? result.budgetExceeded.quotation_amount),
          notes: vars.notes ?? '',
          error: result.budgetExceeded,
        });
        return;
      }

      setPendingSave(null);
      setBudgetConflict(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
      if (vars.increaseBudget) {
        queryClient.invalidateQueries({ queryKey: ['project', projectId] });
        queryClient.invalidateQueries({ queryKey: ['projects'] });
        queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      }
      toast.success(
        vars.increaseBudget && vars.newBudget
          ? `Event budget increased to ${eventCurrency && eventCurrency.toUpperCase() !== 'INR' ? `${eventCurrency} ` : '₹'}${vars.newBudget.toLocaleString('en-IN')} and vendor budget saved.`
          : 'Vendor budget & notes saved.'
      );
    },
    onError: (err: Error) => {
      setPendingSave(null);
      toast.error(err.message || 'Could not save vendor changes.');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (assignmentId: string) => {
      const res = await vendorClientService.removeProjectVendor(projectId, assignmentId);
      if (!res.ok) throw new Error('Failed to remove vendor');
    },
    onSuccess: () => {
      setPendingDelete(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
      toast.success('Vendor removed from project.');
    },
    onError: (err: Error) => {
      setPendingDelete(null);
      toast.error(err.message || 'Could not remove vendor.');
    },
  });

  const respondMutation = useMutation({
    mutationFn: async (vars: {
      assignmentId: string;
      vendorName?: string;
      status: 'CONFIRMED' | 'DECLINED';
      agreed_budget?: number | null;
      negotiate?: boolean;
      increaseBudget?: boolean;
      newBudget?: number;
    }) => {
      const payload: {
        status: 'CONFIRMED' | 'DECLINED';
        agreed_budget?: number | null;
        increase_budget?: boolean;
        new_budget?: number;
      } = {
        status: vars.status,
      };
      if (vars.status === 'CONFIRMED' && !vars.negotiate && vars.agreed_budget != null) {
        payload.agreed_budget = vars.agreed_budget;
      }
      if (vars.increaseBudget) {
        payload.increase_budget = true;
        if (vars.newBudget !== undefined) {
          payload.new_budget = vars.newBudget;
        }
      }
      const res = await vendorClientService.updateProjectVendor(
        projectId,
        vars.assignmentId,
        payload
      );
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Could not update this enquiry.';
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingRespond(null);
        setBudgetConflict({
          mode: 'accept',
          assignmentId: vars.assignmentId,
          vendorName: vars.vendorName || 'this vendor',
          proposedQuote: Number(vars.agreed_budget ?? result.budgetExceeded.quotation_amount),
          error: result.budgetExceeded,
        });
        return;
      }

      setPendingRespond(null);
      setBudgetConflict(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      if (vars.increaseBudget) {
        queryClient.invalidateQueries({ queryKey: ['project', projectId] });
        queryClient.invalidateQueries({ queryKey: ['projects'] });
      }
      if (vars.status === 'CONFIRMED' && vars.negotiate) {
        toast.success('Request accepted! Opening chat to negotiate the price.');
        router.push(APP_ROUTES.INQUIRIES);
        return;
      }
      if (vars.status === 'CONFIRMED' && vars.increaseBudget && vars.newBudget) {
        const prefix =
          eventCurrency && eventCurrency.toUpperCase() !== 'INR' ? `${eventCurrency} ` : '₹';
        toast.success(
          `Event budget increased to ${prefix}${vars.newBudget.toLocaleString('en-IN')} and quotation accepted!`
        );
        return;
      }
      toast.success(
        vars.status === 'CONFIRMED'
          ? 'Enquiry accepted! Chat is now open in Sent Inquiries.'
          : 'Quotation declined.'
      );
    },
    onError: (err: Error) => {
      setPendingRespond(null);
      toast.error(err.message || 'Could not update this enquiry.');
    },
  });

  const cancelAgreementMutation = useMutation({
    mutationFn: async (vars: { assignmentId: string; reason: string }) => {
      const res = await vendorClientService.updateProjectVendor(projectId, vars.assignmentId, {
        cancel_agreement: true,
        cancellation_reason: vars.reason,
      });
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : typeof res.error === 'object' && res.error && 'cancellation_reason' in res.error
              ? String((res.error as { cancellation_reason: unknown }).cancellation_reason)
              : 'Could not cancel this agreement.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: () => {
      setPendingCancelAgreement(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['project', projectId] });
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success('Agreed quotation cancelled. Budget released and vendor moved to In Negotiation.');
    },
    onError: (err: Error) => {
      setPendingCancelAgreement(null);
      toast.error(err.message || 'Could not cancel this agreement.');
    },
  });

  const completeMutation = useMutation({
    mutationFn: async (assignmentId: string) => {
      const res = await vendorClientService.updateProjectVendor(projectId, assignmentId, {
        status: 'COMPLETED',
      });
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Could not mark assignment as completed.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: () => {
      setPendingComplete(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projectId] });
      queryClient.invalidateQueries({ queryKey: ['host-pending-reviews'] });
      toast.success('Marked as completed! You can now rate this partner.');
    },
    onError: (err: Error) => {
      setPendingComplete(null);
      toast.error(err.message || 'Could not mark assignment as completed.');
    },
  });

  const submitReviewsMutation = useMutation({
    mutationFn: async (items: PartnerReviewInput[]) => {
      const res = await vendorClientService.submitProjectReviews(projectId, items);
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Could not submit rating.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: (_data, items) => {
      setRatingError(null);
      setRatingModalState(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['host-pending-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['marketplace-directory'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-detail'] });
      toast.success(
        items.length > 1
          ? `Submitted ${items.length} partner ratings. Thank you!`
          : 'Partner rating submitted. Thank you!'
      );
    },
    onError: (err: Error) => {
      setRatingError(err.message || 'Could not submit rating.');
    },
  });

  const editReviewMutation = useMutation({
    mutationFn: async (vars: {
      reviewId: string;
      rating: number;
      tags: string[];
      comment: string;
    }) => {
      const res = await vendorClientService.updateProjectReview(projectId, vars.reviewId, {
        rating: vars.rating,
        tags: vars.tags,
        comment: vars.comment,
      });
      if (!res.ok) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Could not update rating.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: () => {
      setRatingError(null);
      setRatingModalState(null);
      queryClient.invalidateQueries({ queryKey: ['project-vendors', projectId] });
      queryClient.invalidateQueries({ queryKey: ['marketplace-directory'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-detail'] });
      toast.success('Rating updated.');
    },
    onError: (err: Error) => {
      setRatingError(err.message || 'Could not update rating.');
    },
  });

  const unratedEligible = assignments.filter((a) => a.can_rate && !a.review);

  useEffect(() => {
    if (autoOpenedRateModal || isLoading) return;
    if (searchParams.get('rate') === '1' && unratedEligible.length > 0) {
      setAutoOpenedRateModal(true);
      setRatingError(null);
      setRatingModalState({
        mode: unratedEligible.length > 1 ? 'batch' : 'single',
        assignments: unratedEligible,
      });
    }
  }, [searchParams, unratedEligible, autoOpenedRateModal, isLoading]);

  const findVendorsParams = new URLSearchParams({ projectId });
  if (eventCity) {
    findVendorsParams.set('city', eventCity);
  }
  const findVendorsHref = `${APP_ROUTES.VENDORS}?${findVendorsParams.toString()}`;
  const canFindVendors = !projectStatus || projectStatus === 'created';
  const isProjectFinalized = projectStatus === 'completed' || projectStatus === 'cancelled';

  const isPendingStatus = (status: string) =>
    status === 'SHORTLISTED' || status === 'INQUIRY_SENT' || status === 'QUOTED';

  const targetBudgetAmount = parseTargetBudgetAmount(summary?.estimated_budget_range);
  const currencyPrefix =
    eventCurrency && eventCurrency.toUpperCase() !== 'INR' ? `${eventCurrency} ` : '₹';

  const getAgreedBudgetNumber = (item: EventVendorAssignment): number => {
    const val =
      item.agreed_budget !== null && item.agreed_budget !== undefined
        ? Number(item.agreed_budget)
        : 0;
    return Number.isFinite(val) && val > 0 ? val : 0;
  };

  const isAssignedVendor = (item: EventVendorAssignment) =>
    (item.status === 'CONFIRMED' || item.status === 'COMPLETED') &&
    getAgreedBudgetNumber(item) > 0;

  const isNegotiatingVendor = (item: EventVendorAssignment) =>
    item.status === 'CONFIRMED' && getAgreedBudgetNumber(item) === 0;

  const assignedVendorsCount = assignments.filter(isAssignedVendor).length;
  const negotiatingVendorsCount = assignments.filter(isNegotiatingVendor).length;

  const filteredAssignments = isProjectFinalized
    ? assignments
    : assignments.filter((item) => {
        if (vendorStatusFilter === 'ASSIGNED') return isAssignedVendor(item);
        if (vendorStatusFilter === 'NEGOTIATING') return isNegotiatingVendor(item);
        return true;
      });

  const getVendorChatHref = (item: EventVendorAssignment) =>
    item.inquiry_id
      ? `${APP_ROUTES.INQUIRIES}?inquiry=${encodeURIComponent(item.inquiry_id)}`
      : `${APP_ROUTES.INQUIRIES}?vendor=${encodeURIComponent(item.vendor_id)}`;

  const renderRequestBadge = (item: EventVendorAssignment) => {
    const status = item.status;
    const agreedAmt = getAgreedBudgetNumber(item);
    const hasAgreed = agreedAmt > 0;
    const pctText =
      hasAgreed && targetBudgetAmount > 0
        ? ` (${Math.round((agreedAmt / targetBudgetAmount) * 100)}%)`
        : '';
    const moneyText = hasAgreed
      ? `${currencyPrefix}${agreedAmt.toLocaleString('en-IN', { maximumFractionDigits: 2 })}${pctText}`
      : '';

    if (status === 'COMPLETED') {
      return (
        <Link
          href={getVendorChatHref(item)}
          title={`Open chat with ${item.vendor_name}`}
          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-900 border border-emerald-300 hover:bg-emerald-200/80 transition-colors inline-flex items-center gap-1 cursor-pointer"
        >
          <CheckCircle2 className="w-3 h-3" />
          <span>{hasAgreed ? `Completed • ${moneyText}` : 'Completed'}</span>
        </Link>
      );
    }
    if (status === 'CONFIRMED') {
      if (hasAgreed) {
        return (
          <Link
            href={getVendorChatHref(item)}
            title={`Open chat with ${item.vendor_name}`}
            className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-3 h-3" />
            <span>Assigned &bull; {moneyText}</span>
          </Link>
        );
      }
      return (
        <Link
          href={getVendorChatHref(item)}
          title={`Open chat with ${item.vendor_name}`}
          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200 hover:bg-sky-100 transition-colors inline-flex items-center gap-1 cursor-pointer"
        >
          <MessageSquare className="w-3 h-3" />
          <span>In Negotiation</span>
        </Link>
      );
    }
    if (status === 'DECLINED') {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
          Declined
        </span>
      );
    }
    if (status === 'QUOTED' || (item.marketplace_submitted_at && item.proposed_quote != null)) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 text-sky-800 border border-sky-200">
          Quotation Received
        </span>
      );
    }
    if (item.marketplace_submitted_at) {
      return (
        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-50 text-violet-800 border border-violet-200">
          Enquiry Received
        </span>
      );
    }
    return (
      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
        Request Sent
      </span>
    );
  };

  const getVendorAccentBar = (item: EventVendorAssignment) => {
    const agreedAmt = getAgreedBudgetNumber(item);
    if (item.status === 'COMPLETED' || (item.status === 'CONFIRMED' && agreedAmt > 0)) {
      return 'from-emerald-500 to-teal-400';
    }
    if (item.status === 'CONFIRMED' || item.status === 'QUOTED' || (item.marketplace_submitted_at && item.proposed_quote != null)) {
      return 'from-sky-500 to-cyan-400';
    }
    if (item.status === 'DECLINED') {
      return 'from-rose-400 to-rose-500';
    }
    if (item.marketplace_submitted_at) {
      return 'from-violet-500 to-fuchsia-500';
    }
    return 'from-amber-400 to-amber-500';
  };

  return (
    <div className="space-y-5 text-left">
      {summary && (
        <BudgetAllocationBar
          summary={summary}
          assignments={assignments}
          projectStatus={projectStatus}
        />
      )}

      {unratedEligible.length > 0 && (
        <div className="workspace-card rounded-2xl overflow-hidden border-amber-200">
          <div className="h-1 bg-gradient-to-r from-amber-400 via-[#E5A93C] to-[#D95D52]" />
          <div className="p-4 sm:p-5 bg-amber-50/55 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
                <Star className="w-4 h-4 fill-amber-400 text-amber-500" />
              </span>
              <div>
                <p className="text-sm font-bold text-amber-950">
                  {unratedEligible.length === 1
                    ? `1 partner is ready for your rating`
                    : `${unratedEligible.length} partners are ready for your rating`}
                </p>
                <p className="text-xs text-amber-900/80">
                  Rate them all in one quick screen — tap stars, optional 1-click highlights, and submit.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setRatingError(null);
                setRatingModalState({
                  mode: unratedEligible.length > 1 ? 'batch' : 'single',
                  assignments: unratedEligible,
                });
              }}
              className="workspace-cta-primary inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm shrink-0 cursor-pointer"
            >
              <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-200" />
              <span>
                {unratedEligible.length > 1 ? 'Rate Event Team' : 'Rate Partner'}
              </span>
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-sm font-bold text-[#2E101B]">
            Project Vendors ({assignments.length})
          </h3>
          {!isProjectFinalized && assignments.length > 0 && (
            <div className="inline-flex items-center gap-1 rounded-full bg-white/90 border border-[#E2D0D9] shadow-sm p-1">
              <button
                type="button"
                onClick={() => setVendorStatusFilter('ALL')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer tabular-nums ${
                  vendorStatusFilter === 'ALL'
                    ? 'bg-gradient-to-r from-[#5B2360] to-[#762D46] text-white shadow-xs'
                    : 'text-[#6B5A62] hover:text-[#762D46] hover:bg-[#FAF0F4]'
                }`}
              >
                All ({assignments.length})
              </button>
              <button
                type="button"
                onClick={() => setVendorStatusFilter('ASSIGNED')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer tabular-nums ${
                  vendorStatusFilter === 'ASSIGNED'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-[#6B5A62] hover:text-emerald-700 hover:bg-emerald-50'
                }`}
              >
                Assigned ({assignedVendorsCount})
              </button>
              <button
                type="button"
                onClick={() => setVendorStatusFilter('NEGOTIATING')}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer tabular-nums ${
                  vendorStatusFilter === 'NEGOTIATING'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-[#6B5A62] hover:text-sky-700 hover:bg-sky-50'
                }`}
              >
                In Negotiation ({negotiatingVendorsCount})
              </button>
            </div>
          )}
        </div>
        {canFindVendors ? (
          <Link
            href={findVendorsHref}
            className="workspace-cta-primary inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-sm"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Find Matching Vendors</span>
          </Link>
        ) : (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-[11px] font-semibold bg-white/90 text-[#5F4F56] border border-[#E2D0D9]">
            {projectStatus === 'completed'
              ? 'Event Completed • Roster Locked'
              : projectStatus === 'cancelled'
                ? 'Event Cancelled • Roster Locked'
                : projectStatus === 'closed'
                  ? 'Event Closed • Not Accepting New Vendors'
                  : 'Draft Event • Publish to Find Vendors'}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="py-12 flex justify-center">
          <Spinner size="md" />
        </div>
      ) : assignments.length === 0 ? (
        <div className="workspace-card rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[#F4E5EA] text-[#762D46] mx-auto flex items-center justify-center">
            <Store className="w-6 h-6 text-[#A84A63]" />
          </div>
          <h3 className="text-sm font-bold text-[#2E101B]">No vendors requested yet</h3>
          <p className="text-xs text-[#6B5A62] max-w-md mx-auto">
            {canFindVendors
              ? 'Browse the Vendor Marketplace, inquire with vendors, and send a project request to the ones you want to work with.'
              : 'This event is no longer open for new vendor requests.'}
          </p>
          {canFindVendors && (
            <Link
              href={findVendorsHref}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#E2D0D9] hover:bg-[#FAF0F4] text-xs font-bold text-[#762D46] transition-colors"
            >
              Browse Vendor Marketplace
            </Link>
          )}
        </div>
      ) : filteredAssignments.length === 0 ? (
        <div className="workspace-card rounded-2xl p-8 text-center space-y-2">
          <p className="text-xs font-semibold text-[#2E101B]">
            No vendors in &ldquo;{vendorStatusFilter === 'ASSIGNED' ? 'Assigned' : 'In Negotiation'}&rdquo; status yet.
          </p>
          <button
            type="button"
            onClick={() => setVendorStatusFilter('ALL')}
            className="text-xs font-semibold text-[#762D46] hover:underline cursor-pointer"
          >
            Show all project vendors
          </button>
        </div>
      ) : (
        <div className="space-y-3.5">
          {filteredAssignments.map((item) => (
            <div
              key={item.id}
              className="workspace-card workspace-vendor-card rounded-2xl overflow-hidden"
            >
              <div className={`h-0.5 bg-gradient-to-r ${getVendorAccentBar(item)}`} />
              <div className="p-4 sm:p-5 space-y-3.5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <Link
                        href={`${APP_ROUTES.VENDOR_DETAIL(item.vendor_id)}?projectId=${encodeURIComponent(projectId)}`}
                        className="text-sm font-bold text-[#2E101B] hover:text-[#762D46] transition-colors"
                      >
                        {item.vendor_name}
                      </Link>
                      {item.is_verified_vendor && (
                        <BadgeCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                      )}
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E8D0DA]">
                        {item.service_type}
                      </span>
                    </div>
                    <p className="text-xs text-[#75666D] mt-1">
                      {item.vendor_city}
                      {item.vendor_email ? ` • ${item.vendor_email}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                  {renderRequestBadge(item)}

                  {!isProjectFinalized &&
                    Boolean(item.marketplace_submitted_at) &&
                    isPendingStatus(item.status) && (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          const quoteNum =
                            item.proposed_quote !== null && item.proposed_quote !== undefined
                              ? Number(item.proposed_quote)
                              : null;
                          if (quoteNum !== null) {
                            const localErr = buildLocalOverBudgetError(
                              item.id,
                              quoteNum,
                              'accept'
                            );
                            if (localErr) {
                              setBudgetConflict({
                                mode: 'accept',
                                assignmentId: item.id,
                                vendorName: item.vendor_name,
                                proposedQuote: quoteNum,
                                error: localErr,
                              });
                              return;
                            }
                          }
                          setPendingRespond({
                            id: item.id,
                            vendorName: item.vendor_name,
                            action: 'CONFIRMED',
                            proposedQuote: quoteNum,
                            hasQuote: quoteNum !== null,
                            negotiate: false,
                          });
                        }}
                      >
                        <Check className="w-3.5 h-3.5 mr-1" />
                        <span>
                          {item.proposed_quote !== null && item.proposed_quote !== undefined
                            ? 'Accept & Book'
                            : 'Accept Enquiry'}
                        </span>
                      </Button>
                      {item.proposed_quote !== null && item.proposed_quote !== undefined && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPendingRespond({
                              id: item.id,
                              vendorName: item.vendor_name,
                              action: 'CONFIRMED',
                              proposedQuote: Number(item.proposed_quote),
                              hasQuote: true,
                              negotiate: true,
                            })
                          }
                        >
                          <MessageSquare className="w-3.5 h-3.5 mr-1" />
                          <span>Accept &amp; Negotiate</span>
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPendingRespond({
                            id: item.id,
                            vendorName: item.vendor_name,
                            action: 'DECLINED',
                            hasQuote:
                              item.proposed_quote !== null && item.proposed_quote !== undefined,
                          })
                        }
                      >
                        <X className="w-3.5 h-3.5 mr-1" />
                        <span>Decline</span>
                      </Button>
                    </>
                  )}

                  {!isProjectFinalized && item.status === 'CONFIRMED' && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPendingComplete({ id: item.id, vendorName: item.vendor_name })
                        }
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" />
                        <span>Mark Completed</span>
                      </Button>

                      {getAgreedBudgetNumber(item) > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setPendingCancelAgreement({
                              id: item.id,
                              vendorName: item.vendor_name,
                              amount: getAgreedBudgetNumber(item),
                            })
                          }
                          className="border-rose-200 text-rose-700 hover:bg-rose-50"
                        >
                          <X className="w-3.5 h-3.5 mr-1" />
                          <span>Cancel Agreement</span>
                        </Button>
                      )}
                    </>
                  )}

                  {item.review ? (
                    <div className="inline-flex items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200">
                        <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        <span>{item.review.rating}/5</span>
                      </span>
                      {item.review.can_edit && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRatingError(null);
                            setRatingModalState({ mode: 'single', assignments: [item] });
                          }}
                        >
                          <Pencil className="w-3 h-3 mr-1" />
                          <span>Edit Rating</span>
                        </Button>
                      )}
                    </div>
                  ) : (
                    item.can_rate && (
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          setRatingError(null);
                          setRatingModalState({ mode: 'single', assignments: [item] });
                        }}
                      >
                        <Star className="w-3.5 h-3.5 mr-1 fill-amber-300 text-amber-200" />
                        <span>Rate Partner</span>
                      </Button>
                    )
                  )}

                  {!isProjectFinalized && item.status !== 'COMPLETED' && (
                    <button
                      type="button"
                      onClick={() => setPendingDelete({ id: item.id, vendorName: item.vendor_name })}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                      title="Remove vendor from project"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {Boolean(item.marketplace_submitted_at) &&
                (item.proposed_quote != null || item.marketplace_message) && (
                  <div className="rounded-xl bg-[#FAF0F4]/60 border border-[#DFC0CB] px-4 py-3 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-[#762D46]">
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>
                          {item.proposed_quote != null
                            ? 'Vendor Quotation Details'
                            : 'Vendor Marketplace Enquiry'}
                        </span>
                      </span>
                      {item.marketplace_submitted_at && (
                        <span className="text-[11px] text-[#75666D]">
                          Submitted {new Date(item.marketplace_submitted_at).toLocaleString()}
                        </span>
                      )}
                    </div>
                    {item.proposed_quote != null && (
                      <div className="space-y-2">
                        <p className="text-sm font-bold text-[#30232A]">
                          Proposed Quote:{' '}
                          <span className="text-[#762D46]">
                            {eventCurrency ? `${eventCurrency} ` : '₹'}
                            {Number(item.proposed_quote).toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </p>
                        {isPendingStatus(item.status) && (
                          <QuotationBudgetFitMeter
                            amount={Number(item.proposed_quote)}
                            context={getBudgetFitContextForAssignment(item.id)}
                            variant="card"
                          />
                        )}
                      </div>
                    )}
                    {item.marketplace_message && (
                      <p className="whitespace-pre-wrap break-words text-[#30232A] leading-relaxed">
                        {item.marketplace_message}
                      </p>
                    )}
                  </div>
                )}

              {item.review && (item.review.tags.length > 0 || item.review.comment) && (
                <div className="rounded-xl bg-[#FCF8FA] border border-[#F0E3E8] px-3.5 py-2.5 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {item.review.tags.map((tag) => (
                        <span
                          key={tag}
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white text-[#762D46] border border-[#E6D3DC]"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                    {item.review.can_edit && (
                      <span className="text-[10px] text-stone-500">
                        Editable until {new Date(item.review.editable_until).toLocaleString()}
                      </span>
                    )}
                  </div>
                  {item.review.comment && (
                    <p className="text-[#30232A] leading-relaxed">{item.review.comment}</p>
                  )}
                </div>
              )}

              {isProjectFinalized || item.status === 'COMPLETED' ? (
                (item.agreed_budget !== null && item.agreed_budget !== undefined) || item.notes ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F3E8ED] text-xs text-[#6B5A62]">
                    <div className="flex flex-wrap items-center gap-4">
                      {item.agreed_budget !== null && item.agreed_budget !== undefined && (
                        <span>
                          Final Agreed Budget:{' '}
                          <strong className="text-[#2E101B] tabular-nums">
                            {currencyPrefix}
                            {Number(item.agreed_budget).toLocaleString('en-IN', {
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                        </span>
                      )}
                      {item.notes && (
                        <span>
                          <strong className="text-[#30232A]">Notes:</strong>{' '}
                          <span className="text-[#30232A]">{item.notes}</span>
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-medium text-[#8E7D84]">Locked</span>
                  </div>
                ) : null
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 pt-3 border-t border-[#F2E6EB] items-center">
                    <div className="md:col-span-4">
                      <input
                        type="number"
                        placeholder="Agreed budget (INR)"
                        value={
                          draftBudgets[item.id] ??
                          (item.agreed_budget !== null && item.agreed_budget !== undefined
                            ? String(item.agreed_budget)
                            : '')
                        }
                        onChange={(e) =>
                          setDraftBudgets((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-xs font-semibold tabular-nums rounded-xl border border-[#E2D0D9] bg-[#FCF8FA] focus:border-[#762D46] focus:bg-white focus:outline-none text-[#2E101B] transition-colors"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <input
                        type="text"
                        placeholder="Notes..."
                        value={draftNotes[item.id] ?? item.notes ?? ''}
                        onChange={(e) =>
                          setDraftNotes((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-full px-3.5 py-2 text-xs rounded-xl border border-[#E2D0D9] bg-[#FCF8FA] focus:border-[#762D46] focus:bg-white focus:outline-none text-[#2E101B] transition-colors"
                      />
                    </div>
                    <div className="md:col-span-4">
                      <button
                        type="button"
                        onClick={() => {
                          const bVal =
                            draftBudgets[item.id] ??
                            (item.agreed_budget !== null && item.agreed_budget !== undefined
                              ? String(item.agreed_budget)
                              : '');
                          const parsedBudget = bVal ? Number(bVal) : null;
                          const notesVal = draftNotes[item.id] ?? item.notes ?? '';
                          if (parsedBudget !== null && parsedBudget > 0) {
                            const localErr = buildLocalOverBudgetError(
                              item.id,
                              parsedBudget,
                              'save'
                            );
                            if (localErr) {
                              setBudgetConflict({
                                mode: 'save',
                                assignmentId: item.id,
                                vendorName: item.vendor_name,
                                agreed_budget: parsedBudget,
                                notes: notesVal,
                                error: localErr,
                              });
                              return;
                            }
                          }
                          setPendingSave({
                            assignmentId: item.id,
                            vendorName: item.vendor_name,
                            agreed_budget: parsedBudget,
                            notes: notesVal,
                          });
                        }}
                        className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#FAF0F4] hover:bg-[#F3E0E8] border border-[#E2C5D2] text-xs font-bold text-[#762D46] transition-colors cursor-pointer"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>Save Budget &amp; Notes</span>
                      </button>
                    </div>
                  </div>
                  {draftBudgets[item.id] !== undefined &&
                    draftBudgets[item.id].trim() !== '' &&
                    Number(draftBudgets[item.id]) > 0 && (
                      <QuotationBudgetFitMeter
                        amount={Number(draftBudgets[item.id])}
                        context={getBudgetFitContextForAssignment(item.id)}
                        variant="live"
                      />
                    )}
                </>
              )}
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmActionModal
        open={Boolean(pendingDelete)}
        variant="danger"
        title="Remove vendor from project?"
        description={
          <>
            Are you sure you want to remove{' '}
            <strong className="text-[#30232A]">{pendingDelete?.vendorName}</strong> from this
            project? Any agreed budget allocated to this vendor will be removed from the budget bar.
          </>
        }
        confirmLabel="Yes, Remove Vendor"
        isLoading={deleteMutation.isPending}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) deleteMutation.mutate(pendingDelete.id);
        }}
      />

      <ConfirmActionModal
        open={Boolean(pendingSave)}
        variant="primary"
        title="Save budget & notes?"
        description={
          <>
            Save the updated budget
            {pendingSave?.agreed_budget !== null && pendingSave?.agreed_budget !== undefined
              ? ` (₹${pendingSave.agreed_budget.toLocaleString('en-IN')})`
              : ''}{' '}
            and notes for <strong className="text-[#30232A]">{pendingSave?.vendorName}</strong>?
          </>
        }
        confirmLabel="Yes, Save Changes"
        isLoading={updateMutation.isPending}
        onCancel={() => setPendingSave(null)}
        onConfirm={() => {
          if (pendingSave) {
            updateMutation.mutate({
              assignmentId: pendingSave.assignmentId,
              vendorName: pendingSave.vendorName,
              agreed_budget: pendingSave.agreed_budget,
              notes: pendingSave.notes,
            });
          }
        }}
      />
      <ConfirmActionModal
        open={Boolean(pendingRespond)}
        variant={pendingRespond?.action === 'DECLINED' ? 'danger' : 'primary'}
        title={
          pendingRespond?.action === 'CONFIRMED'
            ? pendingRespond.negotiate
              ? 'Accept request & negotiate price?'
              : pendingRespond.hasQuote
                ? 'Accept this quotation?'
                : 'Accept this enquiry?'
            : pendingRespond?.hasQuote
              ? 'Decline this quotation?'
              : 'Decline this enquiry?'
        }
        description={
          pendingRespond?.action === 'CONFIRMED' ? (
            pendingRespond.negotiate ? (
              <>
                Accept <strong className="text-[#30232A]">{pendingRespond.vendorName}</strong> for
                this event <strong>without locking the price yet</strong>? Chat will open in Sent
                Inquiries so you can send a counter-offer or discuss pricing directly.
              </>
            ) : (
              <>
                Confirm <strong className="text-[#30232A]">{pendingRespond.vendorName}</strong> for
                this event
                {pendingRespond.proposedQuote != null
                  ? ` with agreed budget ${eventCurrency ? `${eventCurrency} ` : '₹'}${pendingRespond.proposedQuote.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
                  : ''}
                ? This opens a direct chat thread and notifies the partner.
              </>
            )
          ) : (
            <>
              Decline the {pendingRespond?.hasQuote ? 'quotation' : 'enquiry'} from{' '}
              <strong className="text-[#30232A]">{pendingRespond?.vendorName}</strong>? They will be
              notified.
            </>
          )
        }
        confirmLabel={
          pendingRespond?.action === 'CONFIRMED'
            ? pendingRespond.negotiate
              ? 'Yes, Accept & Open Chat'
              : pendingRespond.hasQuote
                ? 'Yes, Accept & Book'
                : 'Yes, Accept Enquiry'
            : 'Yes, Decline'
        }
        isLoading={respondMutation.isPending}
        onCancel={() => setPendingRespond(null)}
        onConfirm={() => {
          if (!pendingRespond) return;
          respondMutation.mutate({
            assignmentId: pendingRespond.id,
            vendorName: pendingRespond.vendorName,
            status: pendingRespond.action,
            negotiate: pendingRespond.negotiate,
            agreed_budget:
              pendingRespond.action === 'CONFIRMED' &&
              !pendingRespond.negotiate &&
              pendingRespond.proposedQuote != null
                ? pendingRespond.proposedQuote
                : undefined,
          });
        }}
      />

      <ConfirmActionModal
        open={Boolean(pendingComplete)}
        variant="primary"
        title="Mark assignment as completed?"
        description={
          <>
            Mark <strong className="text-[#30232A]">{pendingComplete?.vendorName}</strong>&apos;s
            engagement as completed? This notifies the partner and unlocks verified star rating for
            their work.
          </>
        }
        confirmLabel="Yes, Mark Completed"
        isLoading={completeMutation.isPending}
        onCancel={() => setPendingComplete(null)}
        onConfirm={() => {
          if (pendingComplete) completeMutation.mutate(pendingComplete.id);
        }}
      />

      <CancelAgreementModal
        open={Boolean(pendingCancelAgreement)}
        amount={pendingCancelAgreement?.amount ?? 0}
        partnerName={pendingCancelAgreement?.vendorName}
        currency={eventCurrency}
        isLoading={cancelAgreementMutation.isPending}
        onCancel={() => setPendingCancelAgreement(null)}
        onConfirm={(reason) => {
          if (pendingCancelAgreement) {
            cancelAgreementMutation.mutate({
              assignmentId: pendingCancelAgreement.id,
              reason,
            });
          }
        }}
      />

      <OverBudgetQuotationModal
        open={Boolean(budgetConflict)}
        error={budgetConflict?.error ?? null}
        mode={budgetConflict?.mode ?? 'accept'}
        currency={eventCurrency}
        isIncreasing={
          budgetConflict?.mode === 'accept'
            ? respondMutation.isPending && respondMutation.variables?.status === 'CONFIRMED'
            : updateMutation.isPending
        }
        isDeclining={
          budgetConflict?.mode === 'accept' &&
          respondMutation.isPending &&
          respondMutation.variables?.status === 'DECLINED'
        }
        onCancel={() => setBudgetConflict(null)}
        onDecline={
          budgetConflict?.mode === 'accept'
            ? () => {
                respondMutation.mutate({
                  assignmentId: budgetConflict.assignmentId,
                  vendorName: budgetConflict.vendorName,
                  status: 'DECLINED',
                });
              }
            : undefined
        }
        onIncreaseAndProceed={(newBudget) => {
          if (!budgetConflict) return;
          if (budgetConflict.mode === 'accept') {
            respondMutation.mutate({
              assignmentId: budgetConflict.assignmentId,
              vendorName: budgetConflict.vendorName,
              status: 'CONFIRMED',
              agreed_budget: budgetConflict.proposedQuote,
              increaseBudget: true,
              newBudget,
            });
          } else {
            updateMutation.mutate({
              assignmentId: budgetConflict.assignmentId,
              vendorName: budgetConflict.vendorName,
              agreed_budget: budgetConflict.agreed_budget,
              notes: budgetConflict.notes,
              increaseBudget: true,
              newBudget,
            });
          }
        }}
      />

      <PartnerRatingModal
        open={Boolean(ratingModalState)}
        mode={ratingModalState?.mode ?? 'single'}
        assignments={ratingModalState?.assignments ?? []}
        isSubmitting={submitReviewsMutation.isPending || editReviewMutation.isPending}
        errorMessage={ratingError}
        onClose={() => {
          setRatingError(null);
          setRatingModalState(null);
        }}
        onSubmitBatch={async (items) => {
          await submitReviewsMutation.mutateAsync(items);
        }}
        onSubmitEdit={async (reviewId, payload) => {
          await editReviewMutation.mutateAsync({
            reviewId,
            rating: payload.rating,
            tags: payload.tags,
            comment: payload.comment,
          });
        }}
      />
    </div>
  );
}

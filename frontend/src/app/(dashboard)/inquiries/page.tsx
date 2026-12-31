'use client';

import React, { useState, useRef, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Mail,
  MailOpen,
  Calendar,
  Users,
  IndianRupee,
  FolderKanban,
  Check,
  X,
  ArrowLeft,
  Send,
  AlertCircle,
  BadgeIndianRupee,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import {
  QuotationBudgetExceededError,
  QuotationStatus,
  StructuredQuotationDetails,
  StructuredQuotationPayload,
  VendorInquiry,
} from '@/features/vendors/types/vendor.types';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { BudgetTierBadge } from '@/features/projects/components/BudgetTierBadge';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { useToast } from '@/components/ui/Toast';
import {
  OverBudgetQuotationModal,
  isBudgetExceededPayload,
} from '@/features/vendors/components/OverBudgetQuotationModal';
import { QuotationBudgetFitMeter } from '@/features/vendors/components/QuotationBudgetFitRating';
import { CancelAgreementModal } from '@/features/vendors/components/CancelAgreementModal';
import { QuotationBuilderDrawer } from '@/features/vendors/components/QuotationBuilderDrawer';
import { StructuredQuotationCard } from '@/features/vendors/components/StructuredQuotationCard';

const AVATAR_GRADIENTS = [
  'from-[#762D46] to-[#D95D52]',
  'from-[#5B2360] to-[#9C4287]',
  'from-[#B83E52] to-[#E5A93C]',
  'from-[#136954] to-[#1E8E73]',
  'from-[#762D46] to-[#9C4287]',
];

function getInitials(name?: string | null): string {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'IN';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function getAvatarGradient(seed?: string | null): string {
  const str = seed || '';
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) % AVATAR_GRADIENTS.length;
  }
  return AVATAR_GRADIENTS[Math.abs(hash) % AVATAR_GRADIENTS.length];
}

function MessageStatusTick({ seen }: { seen: boolean }) {
  const circleClass = seen
    ? 'bg-white border border-[#762D46] text-[#762D46]'
    : 'bg-[#762D46] border border-white/85 text-white';

  return (
    <span
      className="inline-flex items-center shrink-0"
      title={seen ? 'Seen' : 'Sent'}
      aria-label={seen ? 'Seen' : 'Sent'}
    >
      <span
        className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center ${circleClass}`}
      >
        <Check className="w-2 h-2 stroke-[3]" />
      </span>
      <span
        className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center -ml-1.5 ${circleClass}`}
      >
        <Check className="w-2 h-2 stroke-[3]" />
      </span>
    </span>
  );
}

function formatChatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  if (diffMs >= 0 && diffMs < 60 * 1000) {
    return 'Now';
  }
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  const timeStr = date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return timeStr;
  const dateStr = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr}, ${timeStr}`;
}

const DETAIL_KEYS = [
  'Event',
  'Service',
  'Service Category',
  'Category',
  'Event Type',
  'Location',
  'Date',
  'Proposed Date',
  'Guests',
  'Expected Guests',
  'Budget',
  'Estimated Budget',
  'Agreed Budget',
  'Proposed Quote',
];

const SECTION_KEYS = ['Overview', 'Event Overview', 'Notes', 'Project Request Notes', 'Message', 'Partner Message'];

function parseStructuredProjectMessage(body: string): {
  details: Array<{ label: string; value: string }>;
  sections: Array<{ label: string; value: string }>;
} | null {
  const rawLines = body.split('\n').map((l) => l.trim());
  // Drop legacy "Project Request Accepted: ..." first line if present
  const cleanedLines =
    rawLines[0]?.startsWith('Project Request Accepted:') ? rawLines.slice(1) : rawLines;

  const details: Array<{ label: string; value: string }> = [];
  const sections: Array<{ label: string; value: string }> = [];
  let currentSection: { label: string; value: string } | null = null;

  for (const line of cleanedLines) {
    if (!line) continue;

    const sectionHeaderMatch = SECTION_KEYS.find(
      (k) => line === `${k}:` || line.startsWith(`${k}: `)
    );
    if (sectionHeaderMatch) {
      if (currentSection) sections.push(currentSection);
      const rest = line.slice(sectionHeaderMatch.length + 1).trim();
      const shortLabel = sectionHeaderMatch
        .replace('Event Overview', 'Overview')
        .replace('Project Request Notes', 'Notes')
        .replace('Partner Message', 'Message');
      currentSection = { label: shortLabel, value: rest };
      continue;
    }

    const detailMatch = DETAIL_KEYS.find((k) => line.startsWith(`${k}: `));
    if (detailMatch && !currentSection) {
      const shortLabel = detailMatch
        .replace('Service Category', 'Service')
        .replace('Event Type', 'Category')
        .replace('Proposed Date', 'Date')
        .replace('Expected Guests', 'Guests')
        .replace('Estimated Budget', 'Budget');
      details.push({
        label: shortLabel,
        value: line.slice(detailMatch.length + 2).trim(),
      });
      continue;
    }

    if (currentSection) {
      currentSection.value = currentSection.value ? `${currentSection.value}\n${line}` : line;
    }
  }
  if (currentSection) sections.push(currentSection);

  if (details.length < 2) return null;
  return { details, sections };
}

function ProjectDetailsBubble({
  body,
  isMine,
  maskBudgetForVendor = false,
}: {
  body: string;
  isMine: boolean;
  maskBudgetForVendor?: boolean;
}) {
  const parsed = parseStructuredProjectMessage(body);
  if (!parsed) {
    return <p className="text-sm leading-relaxed whitespace-pre-line break-words">{body}</p>;
  }

  return (
    <div className="space-y-2.5 text-xs">
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pb-2 border-b ${isMine ? 'border-white/15' : 'border-[#E9DDE1]'
          }`}
      >
        {parsed.details.map((item) => (
          <div key={`${item.label}-${item.value}`} className="flex flex-col">
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider ${isMine ? 'text-rose-200/85' : 'text-[#75666D]'
                }`}
            >
              {item.label}
            </span>
            {maskBudgetForVendor && item.label === 'Budget' ? (
              <div className="mt-0.5">
                <BudgetTierBadge budgetRange={item.value} fallback={item.value} />
              </div>
            ) : (
              <span className={`font-semibold text-xs ${isMine ? 'text-white' : 'text-[#30232A]'}`}>
                {item.value}
              </span>
            )}
          </div>
        ))}
      </div>

      {parsed.sections.map((sec) => (
        <div key={sec.label} className="space-y-0.5">
          <p
            className={`text-[10px] font-semibold uppercase tracking-wider ${isMine ? 'text-rose-200/85' : 'text-[#75666D]'
              }`}
          >
            {sec.label}
          </p>
          <p
            className={`text-xs leading-relaxed whitespace-pre-line break-words ${isMine ? 'text-rose-50' : 'text-[#30232A]'
              }`}
          >
            {sec.value}
          </p>
        </div>
      ))}
    </div>
  );
}

function InquiriesContent() {
  const searchParams = useSearchParams();
  const initialInquiryParam = searchParams.get('inquiry');
  const initialVendorParam = searchParams.get('vendor');
  const selectionTarget = JSON.stringify([initialInquiryParam, initialVendorParam]);

  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isVendor = isPartnerAccount(user);

  const [selection, setSelection] = useState<{ target: string; inquiryId: string | null }>();
  const [replyText, setReplyText] = useState('');
  const [isQuoteDrawerOpen, setIsQuoteDrawerOpen] = useState(false);
  const [revisionQuotation, setRevisionQuotation] = useState<StructuredQuotationDetails | null>(null);
  const [isCounterGstMode, setIsCounterGstMode] = useState(false);
  const [pendingQuotationAction, setPendingQuotationAction] = useState<{
    inquiryId: string;
    replyId: string;
    action: 'ACCEPT' | 'DECLINE';
    amount: number;
  } | null>(null);
  const [pendingQuotationCancel, setPendingQuotationCancel] = useState<{
    inquiryId: string;
    replyId: string;
    amount: number;
    partnerName: string;
  } | null>(null);
  const [pendingQuotationSend, setPendingQuotationSend] = useState<{
    inquiryId: string;
    body: string;
    quotationAmount: number;
    quotationDetails?: StructuredQuotationPayload | null;
    title?: string;
  } | null>(null);
  const [budgetConflict, setBudgetConflict] = useState<
    | {
      mode: 'accept';
      inquiryId: string;
      replyId: string;
      error: QuotationBudgetExceededError;
    }
    | {
      mode: 'send';
      inquiryId: string;
      body: string;
      quotationAmount: number;
      quotationDetails?: StructuredQuotationPayload | null;
      error: QuotationBudgetExceededError;
    }
    | null
  >(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);

  const { data: inquiries = [], isLoading, isError, error, refetch } = useQuery<VendorInquiry[]>({
    queryKey: ['vendor-inquiries', user?.id],
    queryFn: async ({ signal }) => {
      const res = await vendorClientService.getInquiries({ signal });
      if (!res.ok || !res.data) {
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : `Failed to load inquiries (${res.status})`;
        throw new Error(msg);
      }
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(user?.id),
    refetchOnMount: 'always',
  });

  const selectedInquiryId = selection?.target === selectionTarget
    ? selection.inquiryId
    : initialInquiryParam ?? inquiries.find((inquiry) => inquiry.vendor_id === initialVendorParam)?.id ?? null;
  const setSelectedInquiryId = (inquiryId: string | null) => {
    setSelection({ target: selectionTarget, inquiryId });
  };

  const markReadMutation = useMutation({
    mutationFn: async (inquiryId: string) => {
      await vendorClientService.updateInquiry(
        inquiryId,
        isVendor ? { unread_for_vendor: false } : { unread_for_sender: false }
      );
    },
    onMutate: async (inquiryId: string) => {
      queryClient.setQueryData<VendorInquiry[]>(['vendor-inquiries', user?.id], (old) =>
        old
          ? old.map((item) =>
            item.id === inquiryId
              ? isVendor
                ? { ...item, unread_for_vendor: false }
                : { ...item, unread_for_sender: false }
              : item
          )
          : old
      );
      queryClient.setQueryData<number>(['vendor-inquiries-new-count', user?.id], (old) =>
        typeof old === 'number' && old > 0 ? old - 1 : 0
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
    },
  });

  const replyMutation = useMutation({
    mutationFn: async (vars: {
      inquiryId: string;
      body: string;
      quotationAmount?: number | string | null;
      quotationDetails?: StructuredQuotationPayload | null;
      increaseBudget?: boolean;
      newBudget?: number;
    }) => {
      const res = await vendorClientService.replyToInquiry(
        vars.inquiryId,
        vars.body,
        vars.quotationAmount,
        vars.increaseBudget
          ? { increase_budget: true, new_budget: vars.newBudget }
          : undefined,
        vars.quotationDetails
      );
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        let msg = 'Failed to send message.';
        if (typeof res.error === 'object' && res.error) {
          if ('detail' in res.error) {
            msg = String((res.error as { detail: unknown }).detail);
          } else if ('quotation_amount' in res.error) {
            msg = String((res.error as { quotation_amount: unknown }).quotation_amount);
          } else if ('quotation_details' in res.error) {
            const qErr = (res.error as { quotation_details: unknown }).quotation_details;
            msg =
              typeof qErr === 'string'
                ? qErr
                : Array.isArray(qErr)
                  ? String(qErr[0] ?? 'Invalid quotation details.')
                  : 'Please check your quotation fields and try again.';
          }
        }
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingQuotationSend(null);
        const err = result.budgetExceeded;
        setBudgetConflict({
          mode: 'send',
          inquiryId: vars.inquiryId,
          body: vars.body,
          quotationAmount: Number(vars.quotationAmount ?? err.quotation_amount),
          quotationDetails: vars.quotationDetails ?? null,
          error: err,
        });
        return;
      }

      setPendingQuotationSend(null);
      setBudgetConflict(null);
      setReplyText('');
      setIsQuoteDrawerOpen(false);
      setRevisionQuotation(null);
      setIsCounterGstMode(false);
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
      if (vars.increaseBudget && selectedInquiry?.project_id) {
        const projId = selectedInquiry.project_id;
        queryClient.invalidateQueries({ queryKey: ['project-vendors', projId] });
        queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projId] });
        queryClient.invalidateQueries({ queryKey: ['project', projId] });
        queryClient.invalidateQueries({ queryKey: ['projects'] });
      }
      toast.success(
        vars.increaseBudget && vars.newBudget
          ? `Event budget increased to ₹${vars.newBudget.toLocaleString('en-IN')} and quotation sent.`
          : vars.quotationAmount || vars.quotationDetails
            ? 'Quotation sent.'
            : 'Reply sent.'
      );
    },
    onError: (err: Error) => {
      setPendingQuotationSend(null);
      toast.error(err.message || 'Could not send reply.');
    },
  });

  const quotationActionMutation = useMutation({
    mutationFn: async (vars: {
      inquiryId: string;
      replyId: string;
      action: 'ACCEPT' | 'DECLINE' | 'CANCEL';
      increaseBudget?: boolean;
      newBudget?: number;
      reason?: string;
    }) => {
      const res = await vendorClientService.respondToQuotation(
        vars.inquiryId,
        vars.replyId,
        vars.action,
        vars.increaseBudget || vars.reason
          ? {
            ...(vars.increaseBudget
              ? { increase_budget: true, new_budget: vars.newBudget }
              : {}),
            ...(vars.reason ? { reason: vars.reason } : {}),
          }
          : undefined
      );
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : typeof res.error === 'object' && res.error && 'reason' in res.error
              ? String((res.error as { reason: unknown }).reason)
              : 'Failed to update quotation.';
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingQuotationAction(null);
        const err = result.budgetExceeded;
        setBudgetConflict({
          mode: 'accept',
          inquiryId: vars.inquiryId,
          replyId: vars.replyId,
          error: err,
        });
        return;
      }

      const data = result.data;
      setPendingQuotationAction(null);
      setPendingQuotationCancel(null);
      setBudgetConflict(null);
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-assignments'] });
      const projId = data?.project_id || selectedInquiry?.project_id;
      if (projId) {
        queryClient.invalidateQueries({ queryKey: ['project-vendors', projId] });
        queryClient.invalidateQueries({ queryKey: ['project-vendor-budget', projId] });
        queryClient.invalidateQueries({ queryKey: ['project', projId] });
        queryClient.invalidateQueries({ queryKey: ['projects'] });
      }
      if (vars.action === 'ACCEPT') {
        if (data?.updated_event_budget) {
          toast.success(
            `Event budget increased to ₹${Number(data.updated_event_budget).toLocaleString('en-IN')} and quotation accepted!`
          );
        } else {
          toast.success('Quotation accepted! Project budget progress has been updated.');
        }
      } else if (vars.action === 'CANCEL') {
        toast.success('Agreed quotation cancelled. Budget has been released and status moved to In Negotiation.');
      } else {
        toast.success('Quotation declined. You can send a counter-offer.');
      }
    },
    onError: (err: Error) => {
      setPendingQuotationAction(null);
      setPendingQuotationCancel(null);
      toast.error(err.message || 'Could not update quotation.');
    },
  });

  const selectedInquiry = inquiries.find((inq) => inq.id === selectedInquiryId) || null;

  useEffect(() => {
    threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedInquiry?.id, selectedInquiry?.replies?.length]);

  const threadMessages = (() => {
    if (!selectedInquiry) return [];
    const raw: Array<{
      id: string;
      replyId?: string;
      senderName: string;
      body: string;
      createdAt: string;
      isMine: boolean;
      isInitial: boolean;
      quotationAmount?: string | number | null;
      quotationDetails?: StructuredQuotationDetails | null;
      quotationStatus?: QuotationStatus;
    }> = [
        {
          id: `initial-${selectedInquiry.id}`,
          senderName: selectedInquiry.sender_name,
          body: selectedInquiry.message,
          createdAt: selectedInquiry.created_at,
          isMine: !isVendor,
          isInitial: true,
        },
        ...(selectedInquiry.replies ?? []).map((rep) => ({
          id: rep.id,
          replyId: rep.id,
          senderName: rep.sender_name,
          body: rep.body,
          createdAt: rep.created_at,
          isMine: isVendor ? rep.is_vendor_reply : !rep.is_vendor_reply,
          isInitial: false,
          quotationAmount: rep.quotation_amount,
          quotationDetails: rep.quotation_details ?? null,
          quotationStatus: rep.quotation_status,
        })),
      ];

    const recipientUnread = isVendor
      ? selectedInquiry.unread_for_sender
      : selectedInquiry.unread_for_vendor;
    const recipientLastReadAt = isVendor
      ? selectedInquiry.sender_last_read_at
      : selectedInquiry.vendor_last_read_at;
    const recipientLastReadMs = recipientLastReadAt
      ? new Date(recipientLastReadAt).getTime()
      : null;

    return raw.map((msg, idx) => {
      const hasLaterIncoming = raw.slice(idx + 1).some((later) => !later.isMine);
      const msgMs = new Date(msg.createdAt).getTime();
      const readByWatermark =
        recipientLastReadMs !== null && !Number.isNaN(msgMs) && msgMs <= recipientLastReadMs;
      const isSeen = msg.isMine
        ? readByWatermark || !recipientUnread || hasLaterIncoming
        : true;
      return { ...msg, isSeen };
    });
  })();

  const isRowUnread = (inq: VendorInquiry) =>
    isVendor ? inq.unread_for_vendor : inq.unread_for_sender;

  useEffect(() => {
    if (selectedInquiry && isRowUnread(selectedInquiry) && !markReadMutation.isPending) {
      markReadMutation.mutate(selectedInquiry.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedInquiry?.id, selectedInquiry?.unread_for_vendor, selectedInquiry?.unread_for_sender]);

  const handleOpenInquiry = (inq: VendorInquiry) => {
    setSelectedInquiryId(inq.id);
    setIsQuoteDrawerOpen(false);
    setRevisionQuotation(null);
    setIsCounterGstMode(false);
    if (isRowUnread(inq)) {
      markReadMutation.mutate(inq.id);
    }
  };

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry || !replyText.trim()) return;
    replyMutation.mutate({
      inquiryId: selectedInquiry.id,
      body: replyText.trim(),
    });
  };

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-5 h-[calc(100%+2rem)] sm:h-[calc(100%+3rem)] lg:h-[calc(100%+4rem)] flex flex-col overflow-hidden text-left">
      {/* Topographic Waves Minimalistic Background Pattern */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo"
      />

      <div className="relative z-10 w-full flex-1 min-h-0 flex flex-col gap-4">
        {/* 1. Compact Full-Width Analogous Hero Strip */}
        <section className="services-reveal-1 inquiries-hero-banner relative overflow-hidden rounded-2xl px-5 py-3.5 text-white shadow-md shrink-0">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-14 right-16 w-64 h-64 rounded-full bg-[#E5A93C]/24 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 left-1/3 w-64 h-64 rounded-full bg-[#9C4287]/34 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -right-10 w-48 h-48 rounded-full bg-[#D95D52]/28 blur-3xl"
          />

          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-[#E5A93C]/40 flex items-center justify-center shrink-0">
                <Mail className="w-4 h-4 text-[#FFE6B0]" />
              </div>
              <div className="min-w-0">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-tight">
                  {isVendor ? 'Inquiries Inbox' : 'Sent Inquiries'}
                </h1>
                <p className="text-xs text-[#FBE6EC] truncate">
                  {isVendor
                    ? 'Read accepted project requests, reply directly, or send and accept quotations.'
                    : 'Chat with accepted vendors and negotiate quotations directly in the thread.'}
                </p>
              </div>
            </div>
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/15 text-[#FFF0CE] border border-[#E5A93C]/40 shrink-0">
              Direct Negotiation &amp; Quotations
            </span>
          </div>
        </section>

        {isAuthLoading || isLoading ? (
          <div className="flex-1 flex items-center justify-center bg-white/90 backdrop-blur-sm rounded-2xl border border-[#EADCE3]">
            <Spinner size="lg" />
          </div>
        ) : isError ? (
          <div className="bg-rose-50/95 backdrop-blur-sm rounded-2xl border border-rose-200 p-8 text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
            <h3 className="text-sm font-bold text-rose-900">Unable to load inquiries</h3>
            <p className="text-xs text-rose-700">
              {error instanceof Error
                ? error.message
                : 'Please check that the backend server is running.'}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : inquiries.length === 0 ? (
          <div className="bg-white/95 backdrop-blur-sm rounded-2xl border border-[#EADCE3] p-12 text-center space-y-3 shadow-sm">
            <Mail className="w-8 h-8 text-[#9C4287] mx-auto" />
            <h3 className="text-sm font-bold text-[#24131A]">No inquiries yet</h3>
            {!isPartnerAccount(user) && (
              <Link href={APP_ROUTES.VENDORS}>
                <Button variant="primary" size="sm">
                  Browse Vendor Marketplace
                </Button>
              </Link>
            )}
          </div>
        ) : (
          /* 2. Full-Width, Full-Height Two-Pane Workspace (Slim Thread List + Huge Chat Area) */
          <section className="services-reveal-2 flex-1 min-h-0 flex flex-col lg:flex-row gap-4">
            {/* LEFT: Slim Thread List */}
            <div
              className={`w-full lg:w-[340px] xl:w-[370px] shrink-0 bg-white/95 backdrop-blur-md rounded-2xl border border-[#EADCE3] shadow-md overflow-hidden flex flex-col min-h-0 ${
                selectedInquiry ? 'hidden lg:flex' : 'flex flex-1 lg:flex-initial'
              }`}
            >
              <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#D95D52] shrink-0" />

              <div className="px-4 py-3 bg-[#FCF7FA] border-b border-[#EFE3EA] flex items-center justify-between shrink-0">
                <span className="text-[11px] font-bold uppercase tracking-widest text-[#7E6575]">
                  Conversations
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#F6ECFA] text-[#5B2360] border border-[#E2C5EB]">
                  {inquiries.length} {inquiries.length === 1 ? 'Thread' : 'Threads'}
                </span>
              </div>

              <div className="divide-y divide-[#F3E9EF] overflow-y-auto flex-1">
                {inquiries.map((inq) => {
                  const isUnread = isRowUnread(inq);
                  const isSelected = selectedInquiryId === inq.id;
                  const displayName = isVendor ? inq.sender_name : inq.vendor_business_name;
                  const lastReply =
                    inq.replies && inq.replies.length > 0
                      ? inq.replies[inq.replies.length - 1]
                      : null;
                  const previewText = lastReply
                    ? lastReply.quotation_amount
                      ? lastReply.quotation_details?.title
                        ? `${lastReply.sender_name}: ₹${Number(lastReply.quotation_amount).toLocaleString('en-IN')} • ${lastReply.quotation_details.title} (${lastReply.quotation_status || 'Offer'})`
                        : `${lastReply.sender_name}: ₹${Number(lastReply.quotation_amount).toLocaleString('en-IN')} (${lastReply.quotation_status || 'Offer'})`
                      : `${lastReply.sender_name}: ${lastReply.body}`
                    : inq.message.replace(/^Project Request Accepted:[^\n]*\n?/, '');

                  return (
                    <button
                      key={inq.id}
                      type="button"
                      onClick={() => handleOpenInquiry(inq)}
                      className={`inquiries-thread-row w-full text-left px-4 py-3.5 cursor-pointer flex items-start gap-3 ${
                        isSelected
                          ? 'inquiries-thread-row-active'
                          : isUnread
                            ? 'bg-[#FAF3F6]/80 hover:bg-[#F6EBF1]'
                            : 'bg-white hover:bg-[#FDF8FA]'
                      }`}
                    >
                      <div className="relative shrink-0 mt-0.5">
                        <div
                          className={`w-9 h-9 rounded-xl bg-gradient-to-br ${getAvatarGradient(displayName)} text-white font-bold text-xs flex items-center justify-center shadow-xs`}
                        >
                          {getInitials(displayName)}
                        </div>
                        {isUnread && (
                          <span
                            className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#D95D52] ring-2 ring-white"
                            title="Unread"
                          />
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-sm truncate ${
                              isUnread || isSelected
                                ? 'font-extrabold text-[#24131A]'
                                : 'font-semibold text-[#30232A]'
                            }`}
                          >
                            {displayName}
                          </span>
                          <span className="text-[10px] font-medium text-[#9A858F] shrink-0">
                            {new Date(inq.updated_at || inq.created_at).toLocaleDateString()}
                          </span>
                        </div>

                        {inq.project_name && (
                          <div className="flex items-center">
                            <span
                              className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                                isSelected || isUnread
                                  ? 'bg-white text-[#762D46] border-[#DFC0CB]'
                                  : 'bg-[#FAF0F4] text-[#762D46] border-[#ECE0E5]'
                              }`}
                            >
                              <FolderKanban className="w-3 h-3 shrink-0 text-[#A84A63]" />
                              <span className="truncate">Event: {inq.project_name}</span>
                            </span>
                          </div>
                        )}

                        <p
                          className={`text-xs line-clamp-1 ${
                            isUnread ? 'font-semibold text-[#30232A]' : 'text-[#75666D]'
                          }`}
                        >
                          {previewText}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* RIGHT: Large Full-Width, Full-Height Chat Thread + Composer */}
            <div
              className={`flex-1 min-w-0 min-h-0 flex-col ${
                selectedInquiry ? 'flex' : 'hidden lg:flex'
              }`}
            >
              {selectedInquiry ? (
                <div className="flex-1 min-h-0 bg-white/96 backdrop-blur-md rounded-2xl border border-[#EADCE3] shadow-md overflow-hidden flex flex-col">
                  <div className="h-1.5 w-full bg-gradient-to-r from-[#762D46] via-[#D95D52] to-[#E5A93C] shrink-0" />

                  {/* Active Chat Header (Single compact row on desktop to maximize message area) */}
                  <div className="px-5 sm:px-6 py-3.5 bg-gradient-to-r from-[#FFFDFD] via-[#FCF7FA] to-[#FFF9F4] border-b border-[#EFE3EA] space-y-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setSelectedInquiryId(null)}
                      className="lg:hidden inline-flex items-center gap-1 text-xs font-bold text-[#762D46] cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>Back to Inbox</span>
                    </button>

                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-2xl bg-gradient-to-br ${getAvatarGradient(
                            isVendor
                              ? selectedInquiry.sender_name
                              : selectedInquiry.vendor_business_name
                          )} text-white font-extrabold text-sm flex items-center justify-center shadow-sm shrink-0`}
                        >
                          {getInitials(
                            isVendor
                              ? selectedInquiry.sender_name
                              : selectedInquiry.vendor_business_name
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h2 className="text-base sm:text-lg font-extrabold text-[#24131A] tracking-tight">
                              {isVendor
                                ? selectedInquiry.sender_name
                                : selectedInquiry.vendor_business_name}
                            </h2>
                            {selectedInquiry.project_name &&
                              (!isVendor && selectedInquiry.project_id ? (
                                <Link
                                  href={`${APP_ROUTES.PROJECT_DETAIL(selectedInquiry.project_id)}?tab=vendors`}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF0F4] text-[#762D46] border border-[#DFC0CB] hover:bg-[#F4E2EA] transition-colors"
                                  title="Open Event Workspace"
                                >
                                  <FolderKanban className="w-3 h-3 shrink-0 text-[#A84A63]" />
                                  <span>Event: {selectedInquiry.project_name}</span>
                                </Link>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FAF0F4] text-[#762D46] border border-[#DFC0CB]">
                                  <FolderKanban className="w-3 h-3 shrink-0 text-[#A84A63]" />
                                  <span>Event: {selectedInquiry.project_name}</span>
                                </span>
                              ))}
                          </div>
                          <p className="text-xs text-[#68555E] mt-0.5">
                            {isVendor
                              ? selectedInquiry.sender_email
                              : selectedInquiry.vendor_category}
                          </p>
                        </div>
                      </div>

                      {/* Event Metadata Pills */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#594951]">
                        {selectedInquiry.event_date && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#ECE0E7] font-medium">
                            <Calendar className="w-3.5 h-3.5 text-[#9C4287]" />
                            <span>{selectedInquiry.event_date}</span>
                          </span>
                        )}
                        {selectedInquiry.estimated_guests && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-[#ECE0E7] font-medium">
                            <Users className="w-3.5 h-3.5 text-[#D95D52]" />
                            <span>{selectedInquiry.estimated_guests} guests</span>
                          </span>
                        )}
                        {selectedInquiry.estimated_budget && (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF6E6] border border-[#F2D59B] text-[#8F5910] font-semibold">
                            <IndianRupee className="w-3.5 h-3.5 text-[#C88A1E]" />
                            {isVendor ? (
                              <BudgetTierBadge
                                budgetRange={selectedInquiry.estimated_budget}
                                fallback={selectedInquiry.estimated_budget}
                              />
                            ) : (
                              <span>{selectedInquiry.estimated_budget}</span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Conversation Thread (Fills ALL remaining height!) */}
                  <div className="inquiries-chat-surface flex-1 min-h-0 px-5 sm:px-6 py-4 space-y-3.5 overflow-y-auto">
                    {threadMessages.map((msg) => {
                      const isQuotation =
                        msg.quotationAmount !== undefined &&
                        msg.quotationAmount !== null &&
                        String(msg.quotationAmount).trim() !== '';

                      if (isQuotation) {
                        const amountNum = Number(msg.quotationAmount);
                        const status = msg.quotationStatus || 'PENDING';
                        const isReadOnlyThread = Boolean(selectedInquiry.is_read_only);
                        const canRespond =
                          !isReadOnlyThread &&
                          status === 'PENDING' &&
                          !msg.isMine &&
                          Boolean(msg.replyId);
                        const canModifyAccepted =
                          !isReadOnlyThread &&
                          status === 'ACCEPTED' &&
                          Boolean(msg.replyId);
                        const showNote =
                          msg.body && !msg.body.startsWith('Proposed quotation: INR');

                        if (msg.quotationDetails) {
                          return (
                            <div
                              key={msg.id}
                              className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                            >
                              <StructuredQuotationCard
                                details={msg.quotationDetails}
                                fallbackAmount={amountNum}
                                status={status}
                                isMine={msg.isMine}
                                isVendor={isVendor}
                                canRespond={canRespond}
                                canModifyAccepted={canModifyAccepted}
                                budgetFitContext={selectedInquiry.budget_fit_context}
                                formattedTime={formatChatTime(msg.createdAt)}
                                statusTick={<MessageStatusTick seen={msg.isSeen} />}
                                isMutating={quotationActionMutation.isPending}
                                onAccept={() =>
                                  setPendingQuotationAction({
                                    inquiryId: selectedInquiry.id,
                                    replyId: msg.replyId!,
                                    action: 'ACCEPT',
                                    amount: amountNum,
                                  })
                                }
                                onDecline={() =>
                                  setPendingQuotationAction({
                                    inquiryId: selectedInquiry.id,
                                    replyId: msg.replyId!,
                                    action: 'DECLINE',
                                    amount: amountNum,
                                  })
                                }
                                onCounterAddGst={
                                  isVendor && !msg.isMine
                                    ? () => {
                                        setRevisionQuotation(msg.quotationDetails ?? null);
                                        setIsCounterGstMode(true);
                                        setIsQuoteDrawerOpen(true);
                                      }
                                    : undefined
                                }
                                onProposeRevised={() => {
                                  setRevisionQuotation(msg.quotationDetails ?? null);
                                  setIsCounterGstMode(false);
                                  setIsQuoteDrawerOpen(true);
                                }}
                                onCancelAgreement={() =>
                                  setPendingQuotationCancel({
                                    inquiryId: selectedInquiry.id,
                                    replyId: msg.replyId!,
                                    amount: amountNum,
                                    partnerName: isVendor
                                      ? selectedInquiry.sender_name
                                      : selectedInquiry.vendor_business_name,
                                  })
                                }
                              />
                            </div>
                          );
                        }

                        return (
                          <div
                            key={msg.id}
                            className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                          >
                            <div
                              className={`w-full max-w-[360px] rounded-2xl border shadow-sm overflow-hidden ${
                                status === 'ACCEPTED'
                                  ? 'bg-gradient-to-b from-white to-[#F2FBF8] border-[#BDE5DA]'
                                  : status === 'CANCELLED'
                                    ? 'bg-rose-50/55 border-rose-200'
                                    : status === 'DECLINED' || status === 'SUPERSEDED'
                                      ? 'bg-stone-50 border-stone-200'
                                      : 'bg-gradient-to-b from-white to-[#FDF7F9] border-[#E6CAD4]'
                              }`}
                            >
                              <div
                                className={`h-1 w-full ${
                                  status === 'ACCEPTED'
                                    ? 'bg-gradient-to-r from-[#136954] to-[#1E8E73]'
                                    : status === 'CANCELLED'
                                      ? 'bg-rose-400'
                                      : status === 'DECLINED' || status === 'SUPERSEDED'
                                        ? 'bg-stone-300'
                                        : 'bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]'
                                }`}
                              />
                              <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-black/5">
                                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#762D46]">
                                  <BadgeIndianRupee className="w-3.5 h-3.5" />
                                  <span>{msg.isMine ? 'Your Offer' : 'Quotation Offer'}</span>
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                    status === 'ACCEPTED'
                                      ? 'bg-[#DEF3ED] text-[#17725C]'
                                      : status === 'DECLINED' || status === 'CANCELLED'
                                        ? 'bg-rose-100 text-rose-700'
                                        : status === 'SUPERSEDED'
                                          ? 'bg-stone-200 text-stone-700'
                                          : 'bg-[#FEF6E6] text-[#9E6514]'
                                  }`}
                                >
                                  {status}
                                </span>
                              </div>

                              <div className="p-4 space-y-2.5">
                                <div className="text-2xl font-extrabold tracking-tight text-[#24131A]">
                                  ₹{amountNum.toLocaleString('en-IN')}
                                </div>

                                {!isVendor &&
                                  status === 'PENDING' &&
                                  selectedInquiry.budget_fit_context && (
                                    <QuotationBudgetFitMeter
                                      amount={amountNum}
                                      context={selectedInquiry.budget_fit_context}
                                      variant="card"
                                    />
                                  )}

                                {showNote && (
                                  <p className="text-xs text-[#594951] leading-relaxed whitespace-pre-line break-words">
                                    {msg.body}
                                  </p>
                                )}

                                {canRespond && (
                                  <div className="flex items-center gap-2 pt-1">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="primary"
                                      disabled={quotationActionMutation.isPending}
                                      onClick={() =>
                                        setPendingQuotationAction({
                                          inquiryId: selectedInquiry.id,
                                          replyId: msg.replyId!,
                                          action: 'ACCEPT',
                                          amount: amountNum,
                                        })
                                      }
                                      className="flex-1"
                                    >
                                      <Check className="w-3.5 h-3.5 mr-1" />
                                      <span>Accept</span>
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      disabled={quotationActionMutation.isPending}
                                      onClick={() =>
                                        setPendingQuotationAction({
                                          inquiryId: selectedInquiry.id,
                                          replyId: msg.replyId!,
                                          action: 'DECLINE',
                                          amount: amountNum,
                                        })
                                      }
                                      className="flex-1"
                                    >
                                      <X className="w-3.5 h-3.5 mr-1" />
                                      <span>Decline</span>
                                    </Button>
                                  </div>
                                )}

                                {status === 'ACCEPTED' && (
                                  <div className="space-y-2">
                                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-100/80 px-2.5 py-1.5 rounded-lg">
                                      <Check className="w-3.5 h-3.5 shrink-0" />
                                      <span>Accepted • Reflected in Event Budget</span>
                                    </div>

                                    {canModifyAccepted && (
                                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={quotationActionMutation.isPending}
                                          onClick={() => {
                                            setRevisionQuotation(null);
                                            setIsCounterGstMode(false);
                                            setIsQuoteDrawerOpen(true);
                                          }}
                                          className="flex-1 text-[11px] py-1.5"
                                        >
                                          <BadgeIndianRupee className="w-3 h-3 mr-1" />
                                          <span>Propose Revised Quote</span>
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={quotationActionMutation.isPending}
                                          onClick={() =>
                                            setPendingQuotationCancel({
                                              inquiryId: selectedInquiry.id,
                                              replyId: msg.replyId!,
                                              amount: amountNum,
                                              partnerName: isVendor
                                                ? selectedInquiry.sender_name
                                                : selectedInquiry.vendor_business_name,
                                            })
                                          }
                                          className="text-[11px] py-1.5 border-rose-200 text-rose-700 hover:bg-rose-50"
                                        >
                                          <X className="w-3 h-3 mr-1" />
                                          <span>Cancel Agreement</span>
                                        </Button>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {status === 'CANCELLED' && (
                                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-800 bg-rose-100/80 px-2.5 py-1.5 rounded-lg">
                                    <X className="w-3.5 h-3.5 shrink-0" />
                                    <span>Agreement Cancelled • Budget Released</span>
                                  </div>
                                )}

                                {status === 'SUPERSEDED' && (
                                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-stone-600 bg-stone-200/70 px-2.5 py-1.5 rounded-lg">
                                    <span>Replaced by a newer accepted quotation</span>
                                  </div>
                                )}

                                <div className="flex items-center justify-end gap-1.5 text-[11px] text-[#75666D] pt-0.5">
                                  <span>{formatChatTime(msg.createdAt)}</span>
                                  {msg.isMine && <MessageStatusTick seen={msg.isSeen} />}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={msg.id}
                          className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] px-4 py-3 shadow-xs space-y-1.5 ${
                              msg.isMine
                                ? 'bg-gradient-to-br from-[#5B2360] via-[#762D46] to-[#8F3551] text-white rounded-2xl rounded-br-sm'
                                : 'bg-white text-[#24131A] border border-[#EADCE3] rounded-2xl rounded-bl-sm'
                            }`}
                          >
                            {msg.isInitial ? (
                              <ProjectDetailsBubble
                                body={msg.body}
                                isMine={msg.isMine}
                                maskBudgetForVendor={isVendor}
                              />
                            ) : (
                              <p className="text-sm leading-relaxed whitespace-pre-line break-words">
                                {msg.body}
                              </p>
                            )}
                            <div
                              className={`flex items-center justify-end gap-1.5 text-[11px] ${
                                msg.isMine ? 'text-[#F4D3DF]' : 'text-[#8C7582]'
                              }`}
                            >
                              <span>{formatChatTime(msg.createdAt)}</span>
                              {msg.isMine && <MessageStatusTick seen={msg.isSeen} />}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={threadBottomRef} />
                  </div>

                  {/* Reply & Structured Quotation Composer */}
                  {selectedInquiry.is_read_only ? (
                    <div className="px-5 sm:px-6 py-3.5 bg-[#FAF7F8] border-t border-[#EFE3EA] text-xs text-stone-700 shrink-0">
                      <p className="font-semibold text-stone-900">Read-only conversation</p>
                      <p className="mt-0.5">
                        {selectedInquiry.read_only_reason ||
                          'This event is completed — conversation history is preserved in read-only mode.'}
                      </p>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleComposerSubmit}
                      className="px-5 sm:px-6 py-3.5 bg-white border-t border-[#EFE3EA] space-y-2.5 shrink-0"
                    >
                      <textarea
                        rows={2}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write your reply..."
                        className="w-full px-4 py-2.5 text-xs sm:text-sm rounded-2xl border border-[#E6D6DF] bg-[#FCF8FA] focus:bg-white focus:border-[#762D46] focus:outline-none focus:ring-2 focus:ring-[#762D46]/20 transition-all resize-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setRevisionQuotation(null);
                            setIsCounterGstMode(false);
                            setIsQuoteDrawerOpen(true);
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-[#762D46] bg-gradient-to-r from-[#FAF0F4] to-[#FDF2EC] border border-[#E6C3CC] hover:border-[#D95D52] hover:from-[#F6E4EB] hover:to-[#FCE6DE] transition-all cursor-pointer shadow-xs"
                        >
                          <BadgeIndianRupee className="w-4 h-4" />
                          <span>Send Quotation</span>
                        </button>

                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={!replyText.trim() || replyMutation.isPending}
                          isLoading={replyMutation.isPending}
                        >
                          <Send className="w-3.5 h-3.5 mr-1.5" />
                          <span>Send Reply</span>
                        </Button>
                      </div>
                    </form>
                  )}
                </div>
              ) : (
                <div className="flex-1 bg-white/95 backdrop-blur-md rounded-2xl border border-[#EADCE3] shadow-md flex flex-col items-center justify-center p-12 text-center space-y-2">
                  <div className="w-12 h-12 rounded-2xl bg-[#FAF0F4] text-[#762D46] border border-[#E6CCD6] flex items-center justify-center">
                    <MailOpen className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-bold text-[#24131A]">Select a conversation</p>
                  <p className="text-xs text-[#75666D] max-w-xs">
                    Pick any thread on the left to read messages, send structured quotations, or review offers.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(pendingQuotationAction)}
        variant={pendingQuotationAction?.action === 'DECLINE' ? 'danger' : 'primary'}
        title={
          pendingQuotationAction?.action === 'ACCEPT'
            ? `Accept quotation of ₹${pendingQuotationAction.amount.toLocaleString('en-IN')}?`
            : `Decline quotation of ₹${pendingQuotationAction?.amount.toLocaleString('en-IN') ?? ''}?`
        }
        description={
          pendingQuotationAction?.action === 'ACCEPT'
            ? 'Accepting this quotation locks in the agreed price and automatically updates the event budget allocation bar.'
            : 'Are you sure you want to decline this quotation offer? You can send a counter-offer afterwards.'
        }
        confirmLabel={
          pendingQuotationAction?.action === 'ACCEPT' ? 'Yes, Accept Quotation' : 'Yes, Decline Quotation'
        }
        isLoading={quotationActionMutation.isPending}
        onCancel={() => setPendingQuotationAction(null)}
        onConfirm={() => {
          if (pendingQuotationAction) {
            quotationActionMutation.mutate({
              inquiryId: pendingQuotationAction.inquiryId,
              replyId: pendingQuotationAction.replyId,
              action: pendingQuotationAction.action,
            });
          }
        }}
      />

      <QuotationBuilderDrawer
        open={isQuoteDrawerOpen && Boolean(selectedInquiry) && !selectedInquiry?.is_read_only}
        onClose={() => {
          setIsQuoteDrawerOpen(false);
          setRevisionQuotation(null);
          setIsCounterGstMode(false);
        }}
        eventName={selectedInquiry?.project_name}
        counterpartyName={
          selectedInquiry
            ? isVendor
              ? selectedInquiry.sender_name
              : selectedInquiry.vendor_business_name
            : null
        }
        isVendor={isVendor}
        counterGstMode={isCounterGstMode}
        vendorGstNumber={
          isVendor
            ? (user?.vendor_profile?.gst_number ??
                user?.event_manager_profile?.gst_number ??
                selectedInquiry?.vendor_gst_number ??
                null)
            : (selectedInquiry?.vendor_gst_number ?? null)
        }
        eventState={selectedInquiry?.project_event_state ?? null}
        budgetFitContext={selectedInquiry?.budget_fit_context}
        initialQuotation={revisionQuotation}
        isSubmitting={replyMutation.isPending}
        onSubmit={({ body, quotationAmount, quotationDetails }) => {
          if (!selectedInquiry) return;
          setPendingQuotationSend({
            inquiryId: selectedInquiry.id,
            body,
            quotationAmount,
            quotationDetails,
            title: quotationDetails.title,
          });
        }}
      />

      <ConfirmActionModal
        open={Boolean(pendingQuotationSend)}
        variant="primary"
        title={`Send quotation of ₹${pendingQuotationSend?.quotationAmount.toLocaleString('en-IN') ?? ''}?`}
        description={
          pendingQuotationSend?.title
            ? `"${pendingQuotationSend.title}" will be sent in the chat thread with its full itemized breakdown and terms so the other party can review and accept or decline it.`
            : 'This quotation will be sent in the chat thread where the other party can accept or decline it.'
        }
        confirmLabel="Yes, Send Quotation"
        isLoading={replyMutation.isPending}
        onCancel={() => setPendingQuotationSend(null)}
        onConfirm={() => {
          if (pendingQuotationSend) {
            replyMutation.mutate({
              inquiryId: pendingQuotationSend.inquiryId,
              body: pendingQuotationSend.body,
              quotationAmount: pendingQuotationSend.quotationAmount,
              quotationDetails: pendingQuotationSend.quotationDetails,
            });
          }
        }}
      />

      <CancelAgreementModal
        open={Boolean(pendingQuotationCancel)}
        amount={pendingQuotationCancel?.amount ?? 0}
        partnerName={pendingQuotationCancel?.partnerName}
        currency={selectedInquiry?.budget_fit_context?.currency}
        isLoading={
          quotationActionMutation.isPending &&
          quotationActionMutation.variables?.action === 'CANCEL'
        }
        onCancel={() => setPendingQuotationCancel(null)}
        onConfirm={(reason) => {
          if (pendingQuotationCancel) {
            quotationActionMutation.mutate({
              inquiryId: pendingQuotationCancel.inquiryId,
              replyId: pendingQuotationCancel.replyId,
              action: 'CANCEL',
              reason,
            });
          }
        }}
      />

      <OverBudgetQuotationModal
        open={Boolean(budgetConflict)}
        error={budgetConflict?.error ?? null}
        mode={budgetConflict?.mode ?? 'accept'}
        isIncreasing={
          budgetConflict?.mode === 'accept'
            ? quotationActionMutation.isPending &&
            quotationActionMutation.variables?.action === 'ACCEPT'
            : replyMutation.isPending
        }
        isDeclining={
          budgetConflict?.mode === 'accept' &&
          quotationActionMutation.isPending &&
          quotationActionMutation.variables?.action === 'DECLINE'
        }
        onCancel={() => setBudgetConflict(null)}
        onDecline={
          budgetConflict?.mode === 'accept'
            ? () => {
              quotationActionMutation.mutate({
                inquiryId: budgetConflict.inquiryId,
                replyId: budgetConflict.replyId,
                action: 'DECLINE',
              });
            }
            : undefined
        }
        onIncreaseAndProceed={(parsed) => {
          if (!budgetConflict) return;
          if (budgetConflict.mode === 'accept') {
            quotationActionMutation.mutate({
              inquiryId: budgetConflict.inquiryId,
              replyId: budgetConflict.replyId,
              action: 'ACCEPT',
              increaseBudget: true,
              newBudget: parsed,
            });
          } else {
            replyMutation.mutate({
              inquiryId: budgetConflict.inquiryId,
              body: budgetConflict.body,
              quotationAmount: budgetConflict.quotationAmount,
              quotationDetails: budgetConflict.quotationDetails,
              increaseBudget: true,
              newBudget: parsed,
            });
          }
        }}
      />
    </div>
  );
}

export default function InquiriesPage() {
  return (
    <Suspense
      fallback={
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <InquiriesContent />
    </Suspense>
  );
}

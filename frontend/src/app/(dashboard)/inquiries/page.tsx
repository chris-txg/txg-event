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
  Phone,
  Copy,
  Check,
  X,
  ArrowLeft,
  Send,
  AlertCircle,
  AlertTriangle,
  BadgeIndianRupee,
  MessageSquare,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import {
  QuotationBudgetExceededError,
  QuotationStatus,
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
        className={`grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 pb-2 border-b ${
          isMine ? 'border-white/15' : 'border-[#E9DDE1]'
        }`}
      >
        {parsed.details.map((item) => (
          <div key={`${item.label}-${item.value}`} className="flex flex-col">
            <span
              className={`text-[10px] font-semibold uppercase tracking-wider ${
                isMine ? 'text-rose-200/85' : 'text-[#75666D]'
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
            className={`text-[10px] font-semibold uppercase tracking-wider ${
              isMine ? 'text-rose-200/85' : 'text-[#75666D]'
            }`}
          >
            {sec.label}
          </p>
          <p
            className={`text-xs leading-relaxed whitespace-pre-line break-words ${
              isMine ? 'text-rose-50' : 'text-[#30232A]'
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

  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isVendor = isPartnerAccount(user);

  const [selectedInquiryId, setSelectedInquiryId] = useState<string | null>(initialInquiryParam);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [composerMode, setComposerMode] = useState<'message' | 'quotation'>('message');
  const [replyText, setReplyText] = useState('');
  const [quotationAmount, setQuotationAmount] = useState('');
  const [quotationNote, setQuotationNote] = useState('');
  const [pendingQuotationAction, setPendingQuotationAction] = useState<{
    inquiryId: string;
    replyId: string;
    action: 'ACCEPT' | 'DECLINE';
    amount: number;
  } | null>(null);
  const [pendingQuotationSend, setPendingQuotationSend] = useState<{
    inquiryId: string;
    body: string;
    quotationAmount: number;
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
        error: QuotationBudgetExceededError;
      }
    | null
  >(null);
  const [newBudgetInput, setNewBudgetInput] = useState('');
  const [newBudgetError, setNewBudgetError] = useState<string | null>(null);
  const threadBottomRef = useRef<HTMLDivElement | null>(null);

  const { data: inquiries = [], isLoading, isError, error, refetch } = useQuery<VendorInquiry[]>({
    queryKey: ['vendor-inquiries', user?.id],
    queryFn: async () => {
      const res = await vendorClientService.getInquiries();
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
    refetchInterval: 30 * 1000,
  });

  // Auto-select inquiry from query params (?inquiry=... or ?vendor=...)
  useEffect(() => {
    if (!inquiries.length) return;
    if (initialInquiryParam && inquiries.some((inq) => inq.id === initialInquiryParam)) {
      setSelectedInquiryId(initialInquiryParam);
      return;
    }
    if (initialVendorParam && !selectedInquiryId) {
      const match = inquiries.find((inq) => inq.vendor_id === initialVendorParam);
      if (match) {
        setSelectedInquiryId(match.id);
      }
    }
  }, [inquiries, initialInquiryParam, initialVendorParam, selectedInquiryId]);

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

  const isBudgetExceededPayload = (err: unknown): err is QuotationBudgetExceededError =>
    Boolean(
      err &&
        typeof err === 'object' &&
        'code' in err &&
        (err as { code?: unknown }).code === 'BUDGET_EXCEEDED'
    );

  const replyMutation = useMutation({
    mutationFn: async (vars: {
      inquiryId: string;
      body: string;
      quotationAmount?: number | string | null;
      increaseBudget?: boolean;
      newBudget?: number;
    }) => {
      const res = await vendorClientService.replyToInquiry(
        vars.inquiryId,
        vars.body,
        vars.quotationAmount,
        vars.increaseBudget
          ? { increase_budget: true, new_budget: vars.newBudget }
          : undefined
      );
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : typeof res.error === 'object' && res.error && 'quotation_amount' in res.error
              ? String((res.error as { quotation_amount: unknown }).quotation_amount)
              : 'Failed to send message.';
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingQuotationSend(null);
        const err = result.budgetExceeded;
        setNewBudgetError(null);
        setNewBudgetInput(
          err.minimum_required_budget ? String(Math.ceil(err.minimum_required_budget)) : ''
        );
        setBudgetConflict({
          mode: 'send',
          inquiryId: vars.inquiryId,
          body: vars.body,
          quotationAmount: Number(vars.quotationAmount ?? err.quotation_amount),
          error: err,
        });
        return;
      }

      setPendingQuotationSend(null);
      setBudgetConflict(null);
      setNewBudgetError(null);
      setReplyText('');
      setQuotationAmount('');
      setQuotationNote('');
      setComposerMode('message');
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
          : vars.quotationAmount
            ? 'Quotation offer sent.'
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
      action: 'ACCEPT' | 'DECLINE';
      increaseBudget?: boolean;
      newBudget?: number;
    }) => {
      const res = await vendorClientService.respondToQuotation(
        vars.inquiryId,
        vars.replyId,
        vars.action,
        vars.increaseBudget
          ? { increase_budget: true, new_budget: vars.newBudget }
          : undefined
      );
      if (!res.ok) {
        if (res.status === 409 && isBudgetExceededPayload(res.error)) {
          return { budgetExceeded: res.error };
        }
        const msg =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : 'Failed to update quotation.';
        throw new Error(msg);
      }
      return { data: res.data };
    },
    onSuccess: (result, vars) => {
      if ('budgetExceeded' in result && result.budgetExceeded) {
        setPendingQuotationAction(null);
        const err = result.budgetExceeded;
        setNewBudgetError(null);
        setNewBudgetInput(
          err.minimum_required_budget ? String(Math.ceil(err.minimum_required_budget)) : ''
        );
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
      setBudgetConflict(null);
      setNewBudgetError(null);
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
      } else {
        toast.success('Quotation declined. You can send a counter-offer.');
      }
    },
    onError: (err: Error) => {
      setPendingQuotationAction(null);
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
    setCopiedPhone(false);
    setComposerMode('message');
    if (isRowUnread(inq)) {
      markReadMutation.mutate(inq.id);
    }
  };

  const contactPhone = selectedInquiry
    ? isVendor
      ? selectedInquiry.sender_phone
      : selectedInquiry.vendor_phone
    : '';

  const handleComposerSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInquiry) return;

    if (composerMode === 'quotation') {
      const numericAmount = Number(quotationAmount);
      if (!quotationAmount.trim() || Number.isNaN(numericAmount) || numericAmount <= 0) {
        toast.error('Please enter a valid quotation amount greater than 0.');
        return;
      }
      setPendingQuotationSend({
        inquiryId: selectedInquiry.id,
        body: quotationNote.trim(),
        quotationAmount: numericAmount,
      });
      return;
    }

    if (!replyText.trim()) return;
    replyMutation.mutate({
      inquiryId: selectedInquiry.id,
      body: replyText.trim(),
    });
  };

  return (
    <div className="space-y-6 animate-fadeIn text-left">
      <div className="pb-4 border-b border-[#E9DDE1]">
        <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
          <Mail className="w-6 h-6 text-[#762D46]" />
          <span>{isVendor ? 'Inquiries Inbox' : 'Sent Inquiries'}</span>
        </h1>
        <p className="text-xs sm:text-sm text-[#75666D] mt-1">
          {isVendor
            ? 'Read accepted project requests, reply directly, or send and accept quotations.'
            : 'Chat with accepted vendors and negotiate quotations directly in the thread.'}
        </p>
      </div>

      {isAuthLoading || isLoading ? (
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : isError ? (
        <div className="bg-red-50 rounded-2xl border border-red-200 p-8 text-center space-y-3">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
          <h3 className="text-sm font-bold text-red-900">Unable to load inquiries</h3>
          <p className="text-xs text-red-700">
            {error instanceof Error ? error.message : 'Please check that the backend server is running.'}
          </p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : inquiries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center space-y-3">
          <Mail className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-sm font-bold text-[#30232A]">No inquiries yet</h3>
          {!isPartnerAccount(user) && (
            <Link href={APP_ROUTES.VENDORS}>
              <Button variant="primary" size="sm">
                Browse Vendor Marketplace
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Thread List */}
          <div
            className={`lg:col-span-5 bg-white rounded-2xl border border-[#E9DDE1] overflow-hidden shadow-xs divide-y divide-[#F0E6EA] ${
              selectedInquiry ? 'hidden lg:block' : 'block'
            }`}
          >
            {inquiries.map((inq) => {
              const isUnread = isRowUnread(inq);
              const isSelected = selectedInquiryId === inq.id;
              const lastReply =
                inq.replies && inq.replies.length > 0
                  ? inq.replies[inq.replies.length - 1]
                  : null;
              const previewText = lastReply
                ? lastReply.quotation_amount
                  ? `${lastReply.sender_name}: ₹${Number(lastReply.quotation_amount).toLocaleString('en-IN')} (${lastReply.quotation_status || 'Offer'})`
                  : `${lastReply.sender_name}: ${lastReply.body}`
                : inq.message.replace(/^Project Request Accepted:[^\n]*\n?/, '');

              return (
                <button
                  key={inq.id}
                  type="button"
                  onClick={() => handleOpenInquiry(inq)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer flex items-start gap-3 border-l-4 ${
                    isSelected
                      ? 'bg-[#F4E5EA]/70 border-l-[#762D46]'
                      : isUnread
                      ? 'bg-[#FAF3F5] hover:bg-[#F4E5EA]/50 border-l-[#A84A63]'
                      : 'bg-white hover:bg-stone-50 border-l-transparent'
                  }`}
                >
                  <div className="pt-1 shrink-0">
                    {isUnread ? (
                      <span
                        className="block w-2.5 h-2.5 rounded-full bg-[#762D46]"
                        title="Unread"
                      />
                    ) : (
                      <MailOpen className="w-3.5 h-3.5 text-stone-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-sm truncate ${
                          isUnread ? 'font-extrabold text-[#30232A]' : 'font-semibold text-[#30232A]'
                        }`}
                      >
                        {isVendor ? inq.sender_name : inq.vendor_business_name}
                      </span>
                      <span className="text-[10px] text-stone-400 shrink-0">
                        {new Date(inq.updated_at || inq.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    {inq.project_name && (
                      <div className="flex items-center">
                        <span
                          className={`inline-flex items-center gap-1.5 max-w-full px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                            isSelected || isUnread
                              ? 'bg-white text-[#762D46] border-[#DFC0CB]'
                              : 'bg-[#FAF0F4] text-[#762D46] border-[#E9DDE1]'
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

          {/* Selected Chat Thread + Composer */}
          <div className={`lg:col-span-7 ${selectedInquiry ? 'block' : 'hidden lg:block'}`}>
            {selectedInquiry ? (
              <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 shadow-xs space-y-5">
                <button
                  type="button"
                  onClick={() => setSelectedInquiryId(null)}
                  className="lg:hidden inline-flex items-center gap-1 text-xs font-semibold text-[#762D46]"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Back to Inbox</span>
                </button>

                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#F8EFF2]">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className="text-lg font-bold text-[#30232A]">
                        {isVendor
                          ? selectedInquiry.sender_name
                          : selectedInquiry.vendor_business_name}
                      </h2>
                      {selectedInquiry.project_name &&
                        (!isVendor && selectedInquiry.project_id ? (
                          <Link
                            href={`${APP_ROUTES.PROJECT_DETAIL(selectedInquiry.project_id)}?tab=vendors`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FAF0F4] text-[#762D46] border border-[#DFC0CB] hover:bg-[#F4E5EA] transition-colors"
                            title="Open Event Workspace"
                          >
                            <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                            <span>Event: {selectedInquiry.project_name}</span>
                          </Link>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FAF0F4] text-[#762D46] border border-[#DFC0CB]">
                            <FolderKanban className="w-3.5 h-3.5 shrink-0" />
                            <span>Event: {selectedInquiry.project_name}</span>
                          </span>
                        ))}
                    </div>
                    <p className="text-xs text-[#75666D]">
                      {isVendor
                        ? selectedInquiry.sender_email
                        : selectedInquiry.vendor_category}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {contactPhone && (
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(contactPhone);
                          setCopiedPhone(true);
                          toast.success('Phone number copied.');
                          setTimeout(() => setCopiedPhone(false), 2000);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 text-xs font-bold shrink-0 cursor-pointer"
                        title="Copy phone number"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{contactPhone}</span>
                        {copiedPhone ? (
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-emerald-700" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600">
                  {selectedInquiry.event_date && (
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                      {selectedInquiry.event_date}
                    </span>
                  )}
                  {selectedInquiry.estimated_guests && (
                    <span className="inline-flex items-center gap-1">
                      <Users className="w-3.5 h-3.5 text-[#A84A63]" />
                      {selectedInquiry.estimated_guests} guests
                    </span>
                  )}
                  {selectedInquiry.estimated_budget && (
                    <span className="inline-flex items-center gap-1">
                      <IndianRupee className="w-3.5 h-3.5 text-[#A84A63]" />
                      {isVendor ? (
                        <BudgetTierBadge
                          budgetRange={selectedInquiry.estimated_budget}
                          fallback={selectedInquiry.estimated_budget}
                        />
                      ) : (
                        selectedInquiry.estimated_budget
                      )}
                    </span>
                  )}
                </div>

                {/* Conversation Thread */}
                <div className="space-y-3 max-h-[420px] overflow-y-auto px-1 py-2">
                  {threadMessages.map((msg) => {
                    const isQuotation =
                      msg.quotationAmount !== undefined &&
                      msg.quotationAmount !== null &&
                      String(msg.quotationAmount).trim() !== '';

                    if (isQuotation) {
                      const amountNum = Number(msg.quotationAmount);
                      const status = msg.quotationStatus || 'PENDING';
                      const canRespond = status === 'PENDING' && !msg.isMine && Boolean(msg.replyId);
                      const showNote =
                        msg.body && !msg.body.startsWith('Proposed quotation: INR');

                      return (
                        <div
                          key={msg.id}
                          className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`w-full max-w-[320px] rounded-2xl border shadow-xs overflow-hidden ${
                              status === 'ACCEPTED'
                                ? 'bg-emerald-50/70 border-emerald-200'
                                : status === 'DECLINED'
                                ? 'bg-stone-50 border-stone-200'
                                : 'bg-[#FDF8FA] border-[#E4CBD3]'
                            }`}
                          >
                            <div className="px-4 py-2.5 flex items-center justify-between gap-2 border-b border-black/5">
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#762D46]">
                                <BadgeIndianRupee className="w-3.5 h-3.5" />
                                <span>{msg.isMine ? 'Your Offer' : 'Quotation Offer'}</span>
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  status === 'ACCEPTED'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : status === 'DECLINED'
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {status}
                              </span>
                            </div>

                            <div className="p-4 space-y-2.5">
                              <div className="text-2xl font-extrabold tracking-tight text-[#30232A]">
                                ₹{amountNum.toLocaleString('en-IN')}
                              </div>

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
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800 bg-emerald-100/80 px-2.5 py-1.5 rounded-lg">
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                  <span>Accepted • Reflected in Event Budget</span>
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
                              ? 'bg-[#762D46] text-white rounded-2xl rounded-br-sm'
                              : 'bg-[#F4ECEF] text-[#30232A] border border-[#E9DDE1] rounded-2xl rounded-bl-sm'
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
                              msg.isMine ? 'text-rose-100/85' : 'text-[#75666D]'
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

                {/* Reply & OLX-Style Quotation Composer */}
                <form
                  onSubmit={handleComposerSubmit}
                  className="pt-3 border-t border-[#F8EFF2] space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setComposerMode('message')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        composerMode === 'message'
                          ? 'bg-[#762D46] text-white'
                          : 'bg-[#FBF7F8] text-[#594951] border border-[#E9DDE1] hover:bg-[#F4E5EA]'
                      }`}
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Message</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setComposerMode('quotation')}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                        composerMode === 'quotation'
                          ? 'bg-[#762D46] text-white'
                          : 'bg-[#FBF7F8] text-[#594951] border border-[#E9DDE1] hover:bg-[#F4E5EA]'
                      }`}
                    >
                      <BadgeIndianRupee className="w-3.5 h-3.5" />
                      <span>Send Quotation</span>
                    </button>
                  </div>

                  {composerMode === 'message' ? (
                    <>
                      <textarea
                        rows={3}
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder="Write your reply..."
                        className="w-full px-3.5 py-2.5 text-xs sm:text-sm rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
                      />
                      <div className="flex justify-end">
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
                    </>
                  ) : (
                    <div className="p-3.5 rounded-xl bg-[#FDF8FA] border border-[#E4CBD3] space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#30232A] mb-1">
                            Quotation Amount (INR) *
                          </label>
                          <div className="relative">
                            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#762D46]">
                              ₹
                            </span>
                            <input
                              type="number"
                              min="1"
                              step="0.01"
                              required
                              value={quotationAmount}
                              onChange={(e) => setQuotationAmount(e.target.value)}
                              placeholder="e.g. 25000"
                              className="w-full pl-7 pr-3 py-2 text-xs sm:text-sm font-semibold rounded-xl border border-[#E9DDE1] bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#30232A] mb-1">
                            Offer Note (Optional)
                          </label>
                          <input
                            type="text"
                            maxLength={500}
                            value={quotationNote}
                            onChange={(e) => setQuotationNote(e.target.value)}
                            placeholder="e.g. Includes setup & transport"
                            className="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-[#E9DDE1] bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/20"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <Button
                          type="submit"
                          variant="primary"
                          size="sm"
                          disabled={!quotationAmount.trim() || replyMutation.isPending}
                          isLoading={replyMutation.isPending}
                        >
                          <BadgeIndianRupee className="w-3.5 h-3.5 mr-1.5" />
                          <span>Send Offer</span>
                        </Button>
                      </div>
                    </div>
                  )}
                </form>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center text-xs text-[#75666D]">
                Select an inquiry from the list to read its details and replies.
              </div>
            )}
          </div>
        </div>
      )}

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

      <ConfirmActionModal
        open={Boolean(pendingQuotationSend)}
        variant="primary"
        title={`Send quotation offer of ₹${pendingQuotationSend?.quotationAmount.toLocaleString('en-IN') ?? ''}?`}
        description="This quotation will be sent in the chat thread where the other party can accept or decline it."
        confirmLabel="Yes, Send Quotation"
        isLoading={replyMutation.isPending}
        onCancel={() => setPendingQuotationSend(null)}
        onConfirm={() => {
          if (pendingQuotationSend) {
            replyMutation.mutate(pendingQuotationSend);
          }
        }}
      />

      {/* Over-Budget Quotation Modal */}
      {budgetConflict && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="budget-exceeded-title"
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              !quotationActionMutation.isPending &&
              !replyMutation.isPending
            ) {
              setBudgetConflict(null);
              setNewBudgetError(null);
            }
          }}
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-[#E9DDE1] space-y-4 text-left">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border bg-amber-50 border-amber-200 text-amber-700">
                  <AlertTriangle className="w-4 h-4" />
                </span>
                <h3 id="budget-exceeded-title" className="text-base font-bold text-[#30232A]">
                  Quotation Exceeds Event Budget
                </h3>
              </div>
              <button
                type="button"
                disabled={quotationActionMutation.isPending || replyMutation.isPending}
                onClick={() => {
                  setBudgetConflict(null);
                  setNewBudgetError(null);
                }}
                aria-label="Close budget warning dialog"
                className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#594951] leading-relaxed">
              {budgetConflict.error.detail}
            </p>

            {budgetConflict.error.can_increase_budget && (
              <>
                <div className="rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] p-3.5 space-y-1.5 text-xs">
                  {budgetConflict.error.target_budget !== undefined && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#75666D]">Current Event Budget</span>
                      <span className="font-bold text-[#30232A]">
                        ₹{budgetConflict.error.target_budget.toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                  {(budgetConflict.error.other_allocated_budget ?? 0) > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-[#75666D]">Allocated to Other Vendors</span>
                      <span className="font-semibold text-[#30232A]">
                        ₹{(budgetConflict.error.other_allocated_budget ?? 0).toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-[#75666D]">This Quotation</span>
                    <span className="font-bold text-[#762D46]">
                      ₹{budgetConflict.error.quotation_amount.toLocaleString('en-IN')}
                    </span>
                  </div>
                  {budgetConflict.error.shortfall !== undefined && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-[#E9DDE1]">
                      <span className="font-semibold text-rose-700">Exceeds Budget By</span>
                      <span className="font-extrabold text-rose-700">
                        +₹{budgetConflict.error.shortfall.toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="increase-event-budget-input"
                    className="block text-xs font-semibold text-[#30232A]"
                  >
                    Increase Event Budget To (INR)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#762D46]">
                      ₹
                    </span>
                    <input
                      id="increase-event-budget-input"
                      type="number"
                      min={budgetConflict.error.minimum_required_budget ?? 1}
                      step="1"
                      value={newBudgetInput}
                      onChange={(e) => {
                        setNewBudgetInput(e.target.value);
                        setNewBudgetError(null);
                      }}
                      className="w-full pl-7 pr-3 py-2 text-sm font-semibold rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/25"
                    />
                  </div>
                  {budgetConflict.error.minimum_required_budget !== undefined && (
                    <p className="text-[11px] text-[#75666D]">
                      Minimum required: ₹
                      {budgetConflict.error.minimum_required_budget.toLocaleString('en-IN')}
                    </p>
                  )}
                  {newBudgetError && (
                    <p className="text-xs text-rose-600 font-medium">{newBudgetError}</p>
                  )}
                </div>
              </>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={quotationActionMutation.isPending || replyMutation.isPending}
                onClick={() => {
                  setBudgetConflict(null);
                  setNewBudgetError(null);
                }}
              >
                Cancel
              </Button>

              {budgetConflict.mode === 'accept' && (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  isLoading={
                    quotationActionMutation.isPending &&
                    quotationActionMutation.variables?.action === 'DECLINE'
                  }
                  disabled={quotationActionMutation.isPending || replyMutation.isPending}
                  onClick={() => {
                    quotationActionMutation.mutate({
                      inquiryId: budgetConflict.inquiryId,
                      replyId: budgetConflict.replyId,
                      action: 'DECLINE',
                    });
                  }}
                >
                  Decline Quotation
                </Button>
              )}

              {budgetConflict.error.can_increase_budget && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  isLoading={
                    budgetConflict.mode === 'accept'
                      ? quotationActionMutation.isPending &&
                        quotationActionMutation.variables?.action === 'ACCEPT'
                      : replyMutation.isPending
                  }
                  disabled={quotationActionMutation.isPending || replyMutation.isPending}
                  onClick={() => {
                    const parsed = Number(newBudgetInput);
                    const minRequired = budgetConflict.error.minimum_required_budget ?? 0;
                    if (!newBudgetInput.trim() || Number.isNaN(parsed) || parsed < minRequired) {
                      setNewBudgetError(
                        `Enter at least ₹${minRequired.toLocaleString('en-IN')} to cover this quotation.`
                      );
                      return;
                    }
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
                        increaseBudget: true,
                        newBudget: parsed,
                      });
                    }
                  }}
                >
                  {budgetConflict.mode === 'accept'
                    ? 'Increase Budget & Accept'
                    : 'Increase Budget & Send'}
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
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

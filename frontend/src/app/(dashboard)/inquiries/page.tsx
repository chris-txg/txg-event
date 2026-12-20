'use client';

import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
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
  ArrowLeft,
  Send,
  AlertCircle,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { VendorInquiry } from '@/features/vendors/types/vendor.types';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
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

export default function InquiriesPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isVendor = user?.user_type === 'VENDOR';

  const [selectedInquiryId, setSelectedInquiryId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [replyText, setReplyText] = useState('');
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
    mutationFn: async (vars: { inquiryId: string; body: string }) => {
      const res = await vendorClientService.replyToInquiry(vars.inquiryId, vars.body);
      if (!res.ok) throw new Error('Failed to send reply');
      return res.data;
    },
    onSuccess: () => {
      setReplyText('');
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
      toast.success('Reply sent.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not send reply.');
    },
  });

  const sendEventRequestMutation = useMutation({
    mutationFn: async (inq: VendorInquiry) => {
      if (!inq.project_id) {
        throw new Error('Link an event to send an assignment request.');
      }
      const res = await vendorClientService.assignVendorToProject(inq.project_id, {
        vendor_id: inq.vendor_id,
        service_type: inq.vendor_category || undefined,
        status: 'INQUIRY_SENT',
      });
      if (!res.ok) {
        const msg =
          (res.data as { detail?: string; non_field_errors?: string[] } | null)?.detail ||
          (res.data as { non_field_errors?: string[] } | null)?.non_field_errors?.[0] ||
          'Vendor may already be requested for this event.';
        throw new Error(msg);
      }
      return res.data;
    },
    onSuccess: (_data, inq) => {
      if (inq.project_id) {
        queryClient.invalidateQueries({ queryKey: ['project-vendors', inq.project_id] });
      }
      toast.success('Event request sent to vendor.');
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Could not send event request.');
    },
  });

  const selectedInquiry = inquiries.find((inq) => inq.id === selectedInquiryId) || null;

  useEffect(() => {
    threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedInquiry?.id, selectedInquiry?.replies?.length]);

  const threadMessages = (() => {
    if (!selectedInquiry) return [];
    const raw = [
      {
        id: `initial-${selectedInquiry.id}`,
        senderName: selectedInquiry.sender_name,
        body: selectedInquiry.message,
        createdAt: selectedInquiry.created_at,
        isMine: !isVendor,
      },
      ...(selectedInquiry.replies ?? []).map((rep) => ({
        id: rep.id,
        senderName: rep.sender_name,
        body: rep.body,
        createdAt: rep.created_at,
        isMine: isVendor ? rep.is_vendor_reply : !rep.is_vendor_reply,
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
    if (isRowUnread(inq)) {
      markReadMutation.mutate(inq.id);
    }
  };

  const contactPhone = selectedInquiry
    ? isVendor
      ? selectedInquiry.sender_phone
      : selectedInquiry.vendor_phone
    : '';

  return (
    <div className="space-y-6 animate-fadeIn text-left">
      <div className="pb-4 border-b border-[#E9DDE1]">
        <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
          <Mail className="w-6 h-6 text-[#762D46]" />
          <span>{isVendor ? 'Inquiries Inbox' : 'Sent Inquiries'}</span>
        </h1>
        <p className="text-xs sm:text-sm text-[#75666D] mt-1">
          {isVendor
            ? 'Click an inquiry to read the full request, copy contact details, or reply.'
            : 'Track your vendor inquiries and reply directly in the thread.'}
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
          {/* Email-Style List */}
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
              const previewText = lastReply ? `${lastReply.sender_name}: ${lastReply.body}` : inq.message;

              return (
                <button
                  key={inq.id}
                  type="button"
                  onClick={() => handleOpenInquiry(inq)}
                  className={`w-full text-left p-4 transition-colors cursor-pointer flex items-start gap-3 ${
                    isSelected
                      ? 'bg-[#F4E5EA]/70'
                      : isUnread
                      ? 'bg-[#FAF3F5] hover:bg-[#F4E5EA]/50'
                      : 'bg-white hover:bg-stone-50'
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

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          isUnread ? 'font-extrabold text-[#30232A]' : 'font-medium text-stone-700'
                        }`}
                      >
                        {isVendor ? inq.sender_name : inq.vendor_business_name}
                      </span>
                      <span className="text-[10px] text-stone-400 shrink-0">
                        {new Date(inq.updated_at || inq.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    {inq.project_name && (
                      <p
                        className={`text-[11px] truncate ${
                          isUnread ? 'font-bold text-[#762D46]' : 'text-[#75666D]'
                        }`}
                      >
                        {inq.project_name}
                      </p>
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

          {/* Selected Email Thread Reader + Reply Composer */}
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
                  <div>
                    <h2 className="text-lg font-bold text-[#30232A]">
                      {isVendor
                        ? selectedInquiry.sender_name
                        : selectedInquiry.vendor_business_name}
                    </h2>
                    <p className="text-xs text-[#75666D] mt-0.5">
                      {isVendor
                        ? selectedInquiry.sender_email
                        : selectedInquiry.vendor_category}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isVendor && selectedInquiry.project_id && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={sendEventRequestMutation.isPending}
                        onClick={() => sendEventRequestMutation.mutate(selectedInquiry)}
                        className="inline-flex items-center gap-1.5"
                      >
                        <FolderKanban className="w-3.5 h-3.5" />
                        <span>
                          {sendEventRequestMutation.isPending ? 'Sending...' : 'Send Event Request'}
                        </span>
                      </Button>
                    )}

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

                <div className="flex flex-wrap gap-4 text-xs text-stone-600">
                  {selectedInquiry.project_name && (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#762D46]">
                      <FolderKanban className="w-3.5 h-3.5" />
                      {selectedInquiry.project_name}
                    </span>
                  )}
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
                      {selectedInquiry.estimated_budget}
                    </span>
                  )}
                </div>

                {/* Conversation Thread (WhatsApp/Instagram Chat Style) */}
                <div className="space-y-3 max-h-[380px] overflow-y-auto px-1 py-2">
                  {threadMessages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex ${msg.isMine ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-4 py-2.5 shadow-xs space-y-1.5 ${
                          msg.isMine
                            ? 'bg-[#762D46] text-white rounded-2xl rounded-br-sm'
                            : 'bg-[#F4ECEF] text-[#30232A] border border-[#E9DDE1] rounded-2xl rounded-bl-sm'
                        }`}
                      >
                        <p className="text-sm leading-relaxed whitespace-pre-line break-words">
                          {msg.body}
                        </p>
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
                  ))}
                  <div ref={threadBottomRef} />
                </div>

                {/* Reply Composer */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!replyText.trim()) return;
                    replyMutation.mutate({
                      inquiryId: selectedInquiry.id,
                      body: replyText.trim(),
                    });
                  }}
                  className="pt-3 border-t border-[#F8EFF2] space-y-2.5"
                >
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
    </div>
  );
}

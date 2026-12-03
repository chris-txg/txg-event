'use client';

import React, { useState } from 'react';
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
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export default function InquiriesPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const isVendor = user?.user_type === 'VENDOR';

  const [selectedInquiryId, setSelectedInquiryId] = useState<string | null>(null);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [replyText, setReplyText] = useState('');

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

  const selectedInquiry = inquiries.find((inq) => inq.id === selectedInquiryId) || null;

  const isRowUnread = (inq: VendorInquiry) =>
    isVendor ? inq.unread_for_vendor : inq.unread_for_sender;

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
          {!isVendor && (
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

                {/* Conversation Thread */}
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {/* Original Inquiry Message */}
                  <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-[#75666D]">
                      <span className="font-bold text-[#30232A]">
                        {selectedInquiry.sender_name}
                      </span>
                      <span>
                        {new Date(selectedInquiry.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
                      {selectedInquiry.message}
                    </p>
                  </div>

                  {/* Replies */}
                  {selectedInquiry.replies?.map((rep) => (
                    <div
                      key={rep.id}
                      className={`p-4 rounded-xl border space-y-1.5 ${
                        rep.is_vendor_reply
                          ? 'bg-[#FAF0F4] border-[#E9DDE1]'
                          : 'bg-white border-stone-200'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px] text-[#75666D]">
                        <span className="font-bold text-[#421827]">{rep.sender_name}</span>
                        <span>{new Date(rep.created_at).toLocaleString()}</span>
                      </div>
                      <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
                        {rep.body}
                      </p>
                    </div>
                  ))}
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

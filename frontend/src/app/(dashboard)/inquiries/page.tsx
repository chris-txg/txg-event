'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Mail,
  Calendar,
  Users,
  IndianRupee,
  FolderKanban,
  Phone,
  Save,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { InquiryStatus, VendorInquiry } from '@/features/vendors/types/vendor.types';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

const INQUIRY_STATUSES: InquiryStatus[] = ['NEW', 'VIEWED', 'RESPONDED', 'DECLINED', 'CLOSED'];

export default function InquiriesPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isVendor = user?.user_type === 'VENDOR';

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [editingNotes, setEditingNotes] = useState<Record<string, string>>({});

  const { data: inquiries = [], isLoading } = useQuery<VendorInquiry[]>({
    queryKey: ['vendor-inquiries', statusFilter],
    queryFn: async () => {
      const res = await vendorClientService.getInquiries(statusFilter);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (vars: { id: string; status?: InquiryStatus; vendor_notes?: string }) => {
      const res = await vendorClientService.updateInquiry(vars.id, {
        status: vars.status,
        vendor_notes: vars.vendor_notes,
      });
      if (!res.ok) throw new Error('Failed to update inquiry');
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
    },
  });

  return (
    <div className="space-y-6 animate-fadeIn text-left">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E9DDE1]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
            <Mail className="w-6 h-6 text-[#762D46]" />
            <span>{isVendor ? 'Vendor Inquiries Inbox' : 'My Sent Vendor Inquiries'}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#75666D] mt-1">
            {isVendor
              ? 'Review incoming event leads, update lead status, and track internal notes.'
              : 'Track responses and status updates from vendors you have contacted.'}
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs font-semibold rounded-xl border border-[#E9DDE1] bg-white"
        >
          <option value="ALL">All Statuses</option>
          {INQUIRY_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : inquiries.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center space-y-3">
          <Mail className="w-8 h-8 text-stone-400 mx-auto" />
          <h3 className="text-sm font-bold text-[#30232A]">No inquiries found</h3>
          {!isVendor && (
            <Link href={APP_ROUTES.VENDORS}>
              <Button variant="primary" size="sm">
                Browse Vendor Marketplace
              </Button>
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {inquiries.map((inq) => (
            <div
              key={inq.id}
              className="bg-white rounded-2xl border border-[#E9DDE1] p-5 shadow-xs space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-sm font-bold text-[#30232A]">
                      {isVendor ? inq.sender_name : inq.vendor_business_name}
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                      {inq.status_display || inq.status}
                    </span>
                  </div>
                  <p className="text-xs text-[#75666D] mt-0.5">
                    {isVendor ? (
                      <>
                        {inq.sender_email} • <Phone className="w-3 h-3 inline" /> {inq.sender_phone}
                      </>
                    ) : (
                      inq.vendor_category
                    )}
                  </p>
                </div>

                {isVendor && (
                  <select
                    value={inq.status}
                    onChange={(e) =>
                      updateMutation.mutate({
                        id: inq.id,
                        status: e.target.value as InquiryStatus,
                      })
                    }
                    className="px-3 py-1.5 text-xs font-semibold rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                  >
                    {INQUIRY_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              <p className="text-xs text-[#30232A] bg-[#FBF7F8] p-3 rounded-xl border border-[#E9DDE1]/70">
                {inq.message}
              </p>

              <div className="flex flex-wrap gap-4 text-xs text-stone-600">
                {inq.project_name && inq.project_id && (
                  <Link
                    href={APP_ROUTES.PROJECT_DETAIL(inq.project_id)}
                    className="inline-flex items-center gap-1 text-[#762D46] font-semibold hover:underline"
                  >
                    <FolderKanban className="w-3.5 h-3.5" />
                    {inq.project_name}
                  </Link>
                )}
                {inq.event_date && (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                    {inq.event_date}
                  </span>
                )}
                {inq.estimated_guests && (
                  <span className="inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5 text-[#A84A63]" />
                    {inq.estimated_guests} guests
                  </span>
                )}
                {inq.estimated_budget && (
                  <span className="inline-flex items-center gap-1">
                    <IndianRupee className="w-3.5 h-3.5 text-[#A84A63]" />
                    {inq.estimated_budget}
                  </span>
                )}
              </div>

              {isVendor && (
                <div className="pt-2 border-t border-[#F8EFF2] flex items-center gap-2">
                  <input
                    type="text"
                    value={editingNotes[inq.id] ?? inq.vendor_notes ?? ''}
                    onChange={(e) =>
                      setEditingNotes((prev) => ({ ...prev, [inq.id]: e.target.value }))
                    }
                    placeholder="Private vendor notes..."
                    className="flex-1 px-3 py-1.5 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8]"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      updateMutation.mutate({
                        id: inq.id,
                        vendor_notes: editingNotes[inq.id] ?? inq.vendor_notes ?? '',
                      })
                    }
                  >
                    <Save className="w-3.5 h-3.5 mr-1" />
                    <span>Save Note</span>
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

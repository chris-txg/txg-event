'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Calendar,
  Clock,
  FolderKanban,
  IndianRupee,
  Layers,
  MapPin,
  User,
  Users,
  Check,
  X,
  MessageSquare,
} from 'lucide-react';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import { VendorProjectDetail } from '@/features/vendors/types/vendor.types';
import { APP_ROUTES } from '@/config/endpoints';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';

function VendorProjectDetailContent() {
  const params = useParams();
  const assignmentId = params?.assignmentId as string;
  const queryClient = useQueryClient();
  const [pendingResponse, setPendingResponse] = useState<'CONFIRMED' | 'DECLINED' | null>(null);

  const { data: detail, isLoading, isError } = useQuery<VendorProjectDetail>({
    queryKey: ['vendor-assignment-detail', assignmentId],
    queryFn: async () => {
      const res = await vendorClientService.getVendorAssignmentDetail(assignmentId);
      if (!res.ok || !res.data) throw new Error('Project details not found');
      return res.data;
    },
    enabled: Boolean(assignmentId),
  });

  const respondMutation = useMutation({
    mutationFn: async (status: 'CONFIRMED' | 'DECLINED') => {
      const res = await vendorClientService.respondToAssignment(assignmentId, status);
      if (!res.ok) throw new Error('Failed to update request');
      return res.data;
    },
    onSuccess: () => {
      setPendingResponse(null);
      queryClient.invalidateQueries({ queryKey: ['vendor-assignment-detail', assignmentId] });
      queryClient.invalidateQueries({ queryKey: ['vendor-assignments'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
    },
    onError: () => {
      setPendingResponse(null);
    },
  });

  if (isLoading) {
    return (
      <div className="py-24 flex flex-col items-center justify-center">
        <Spinner size="lg" />
        <p className="text-xs text-[#75666D] mt-3">Loading project brief...</p>
      </div>
    );
  }

  if (isError || !detail) {
    return (
      <div className="bg-rose-50 border border-rose-200 rounded-2xl p-8 text-center max-w-lg mx-auto my-12 space-y-3">
        <h3 className="text-base font-bold text-rose-900">Event Not Found</h3>
        <BackButton
          fallbackHref={APP_ROUTES.VENDOR_PROJECTS}
          className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
        >
          Back to My Events
        </BackButton>
      </div>
    );
  }

  const isPending =
    detail.status === 'INQUIRY_SENT' ||
    detail.status === 'SHORTLISTED' ||
    detail.status === 'QUOTED';

  return (
    <div className="space-y-6 animate-fadeIn text-left max-w-4xl">
      <div className="flex items-center gap-2 text-xs text-[#75666D]">
        <BackButton
          fallbackHref={APP_ROUTES.VENDOR_PROJECTS}
          className="inline-flex items-center gap-1 hover:text-[#762D46] font-medium"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back</span>
        </BackButton>
        <span>/</span>
        <span className="font-semibold text-[#30232A] truncate">{detail.project_name}</span>
      </div>

      <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b border-[#F8EFF2]">
          <div className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                {detail.service_type}
              </span>
              {detail.event_category && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-stone-100 text-stone-700">
                  {detail.event_category}
                </span>
              )}
              <span
                className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase ${
                  detail.status === 'CONFIRMED' || detail.status === 'COMPLETED'
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : detail.status === 'DECLINED'
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-amber-50 text-amber-800 border border-amber-200'
                }`}
              >
                {detail.status_display || detail.status}
              </span>
              {detail.project_status && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                    detail.project_status === 'completed'
                      ? 'bg-stone-100 text-stone-800 border-stone-300'
                      : detail.project_status === 'closed'
                        ? 'bg-amber-50 text-amber-900 border-amber-200'
                        : detail.project_status === 'cancelled'
                          ? 'bg-rose-50 text-rose-700 border-rose-200'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  }`}
                >
                  Event:{' '}
                  {detail.project_status === 'created'
                    ? 'Open'
                    : detail.project_status === 'closed'
                      ? 'Enquiries Closed'
                      : detail.project_status === 'completed'
                        ? 'Completed'
                        : detail.project_status === 'cancelled'
                          ? 'Cancelled'
                          : detail.project_status_display || detail.project_status}
                </span>
              )}
            </div>
            <h1 className="text-2xl font-bold text-[#30232A] flex items-center gap-2">
              <FolderKanban className="w-6 h-6 text-[#762D46]" />
              <span>{detail.project_name}</span>
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Link
              href={APP_ROUTES.INQUIRIES}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#E9DDE1] bg-[#FAF0F4] hover:bg-[#F3E2E8] text-xs font-semibold text-[#762D46] transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Open Inquiries Inbox</span>
            </Link>

            {isPending && detail.marketplace_submitted_at && (
              <p className="text-sm font-medium text-[#75666D]">Awaiting host confirmation</p>
            )}
            {isPending && !detail.marketplace_submitted_at && (
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={respondMutation.isPending}
                  onClick={() => setPendingResponse('CONFIRMED')}
                >
                  <Check className="w-3.5 h-3.5 mr-1" />
                  <span>Accept Project</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  isLoading={respondMutation.isPending}
                  onClick={() => setPendingResponse('DECLINED')}
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  <span>Decline</span>
                </Button>
              </div>
            )}
          </div>
        </div>

        {/* Status Progression Bar */}
        {detail.status === 'DECLINED' ? (
          <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
            <X className="w-4 h-4 shrink-0" />
            <span>Request Declined — no further action required.</span>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {[
              { key: 'REQUESTED', label: '1. Requested', active: true },
              {
                key: 'CONFIRMED',
                label: '2. Confirmed',
                active: detail.status === 'CONFIRMED' || detail.status === 'COMPLETED',
              },
              {
                key: 'COMPLETED',
                label: '3. Completed',
                active: detail.status === 'COMPLETED',
              },
            ].map((stage) => (
              <div
                key={stage.key}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                  stage.active
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-[#FBF7F8] border-[#E9DDE1] text-[#75666D]'
                }`}
              >
                <Check className={`w-3.5 h-3.5 shrink-0 ${stage.active ? 'opacity-100' : 'opacity-30'}`} />
                <span className="truncate">{stage.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* Key Event Specs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#762D46]" />
              Event Location
            </p>
            <p className="font-bold text-[#30232A]">
              {[detail.event_locality, detail.event_city, detail.event_state, detail.event_country]
                .filter(Boolean)
                .join(', ') || 'Not specified'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-[#762D46]" />
              Proposed Date
            </p>
            <p className="font-bold text-[#30232A]">{detail.proposed_date || 'Flexible / TBD'}</p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#762D46]" />
              Duration &amp; Format
            </p>
            <p className="font-bold text-[#30232A]">
              {[detail.duration, detail.event_format].filter(Boolean).join(' • ') || 'Not specified'}
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-1">
            <p className="text-[#75666D] font-medium flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-[#762D46]" />
              Expected Attendance
            </p>
            <p className="font-bold text-[#30232A]">
              {detail.expected_attendance || 'Not specified'}
            </p>
          </div>
        </div>

        {/* Description & Objective */}
        {detail.project_description && (
          <div className="space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827]">
              Event Overview
            </h2>
            <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
              {detail.project_description}
            </p>
          </div>
        )}

        {detail.event_objective && (
          <div className="space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827]">
              Event Objective
            </h2>
            <p className="text-sm text-[#30232A] leading-relaxed whitespace-pre-line">
              {detail.event_objective}
            </p>
          </div>
        )}

        {detail.target_audience && (
          <div className="space-y-1.5">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827]">
              Target Audience
            </h2>
            <p className="text-sm text-[#30232A]">{detail.target_audience}</p>
          </div>
        )}

        {detail.required_services && detail.required_services.length > 0 && (
          <div className="space-y-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#421827] flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#762D46]" />
              <span>Required Services</span>
            </h2>
            <div className="flex flex-wrap gap-2">
              {detail.required_services.map((svc, idx) => (
                <span
                  key={idx}
                  className="px-2.5 py-1 rounded-full text-xs font-medium bg-[#FAF0F4] text-[#421827] border border-[#E9DDE1]"
                >
                  {svc}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Organiser & Vendor Assignment Summary */}
        <div className="pt-4 border-t border-[#F8EFF2] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          {detail.organiser_name && (
            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
              <p className="text-[#75666D] font-medium flex items-center gap-1">
                <User className="w-3.5 h-3.5 text-[#762D46]" />
                Organiser
              </p>
              <p className="font-bold text-[#30232A]">
                {detail.organiser_name}
                {detail.designation ? ` (${detail.designation})` : ''}
              </p>
            </div>
          )}

          {detail.agreed_budget !== null && detail.agreed_budget !== undefined && (
            <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200 space-y-1">
              <p className="text-[#75666D] font-medium flex items-center gap-1">
                <IndianRupee className="w-3.5 h-3.5 text-[#762D46]" />
                Agreed Vendor Budget
              </p>
              <p className="font-bold text-[#421827]">
                ₹{Number(detail.agreed_budget).toLocaleString('en-IN')}
              </p>
            </div>
          )}
        </div>

        {detail.marketplace_submitted_at && (detail.marketplace_message || detail.proposed_quote != null) && (
          <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-sm space-y-2">
            <h2 className="font-bold text-[#421827]">Your enquiry</h2>
            {detail.marketplace_message && <p className="whitespace-pre-wrap break-words text-[#30232A]">{detail.marketplace_message}</p>}
            {detail.proposed_quote != null && (
              <p className="font-medium text-[#421827]">
                Proposed quote {Number(detail.proposed_quote).toLocaleString('en-IN', { maximumFractionDigits: 2 })} (event currency)
              </p>
            )}
          </div>
        )}

        {detail.notes && (
          <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] text-xs space-y-1">
            <p className="font-bold text-[#421827]">Assignment Notes</p>
            <p className="text-[#30232A]">{detail.notes}</p>
          </div>
        )}
      </div>

      <ConfirmActionModal
        open={Boolean(pendingResponse)}
        variant={pendingResponse === 'DECLINED' ? 'danger' : 'primary'}
        title={pendingResponse === 'CONFIRMED' ? 'Accept this project?' : 'Decline this project?'}
        description={
          pendingResponse === 'CONFIRMED' ? (
            <>
              Are you sure you want to accept{' '}
              <strong className="text-[#30232A]">{detail.project_name}</strong>? Accepting opens a
              direct chat thread with the event host in your Inquiries Inbox.
            </>
          ) : (
            <>
              Are you sure you want to decline{' '}
              <strong className="text-[#30232A]">{detail.project_name}</strong>?
            </>
          )
        }
        confirmLabel={
          pendingResponse === 'CONFIRMED' ? 'Yes, Accept Project' : 'Yes, Decline Project'
        }
        isLoading={respondMutation.isPending}
        onCancel={() => setPendingResponse(null)}
        onConfirm={() => {
          if (pendingResponse) respondMutation.mutate(pendingResponse);
        }}
      />
    </div>
  );
}

export default function VendorProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-xs text-[#75666D] mt-3">Loading project brief...</p>
        </div>
      }
    >
      <VendorProjectDetailContent />
    </Suspense>
  );
}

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
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-5 sm:p-8 lg:p-9 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />
      <div className="relative z-10 mx-auto max-w-5xl text-left">{children}</div>
    </div>
  );
}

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
      <PageShell>
        <div className="workspace-card rounded-3xl py-24 flex flex-col items-center justify-center">
          <Spinner size="lg" />
          <p className="text-xs text-[#75666D] mt-3">Loading project brief...</p>
        </div>
      </PageShell>
    );
  }

  if (isError || !detail) {
    return (
      <PageShell>
        <div className="bg-rose-50/95 backdrop-blur-md border border-rose-200 rounded-3xl p-8 text-center max-w-lg mx-auto my-12 space-y-3 shadow-sm">
          <h3 className="text-base font-bold text-rose-900">Event Not Found</h3>
          <BackButton
            fallbackHref={APP_ROUTES.VENDOR_PROJECTS}
            className="inline-flex items-center justify-center rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Back to My Events
          </BackButton>
        </div>
      </PageShell>
    );
  }

  const isPending =
    detail.status === 'INQUIRY_SENT' ||
    detail.status === 'SHORTLISTED' ||
    detail.status === 'QUOTED';

  const hasOrganiserOrBudget =
    Boolean(detail.organiser_name) ||
    (detail.agreed_budget !== null && detail.agreed_budget !== undefined);

  const formattedAttendance =
    detail.expected_attendance != null && String(detail.expected_attendance).trim() !== ''
      ? Number.isFinite(Number(detail.expected_attendance))
        ? Number(detail.expected_attendance).toLocaleString('en-IN')
        : detail.expected_attendance
      : 'Not specified';

  return (
    <PageShell>
      <div className="space-y-5 animate-fadeIn">
        {/* 1. Breadcrumb */}
        <nav className="flex items-center gap-2 text-xs text-[#6B5A62]">
          <BackButton
            fallbackHref={APP_ROUTES.VENDOR_PROJECTS}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 hover:bg-white border border-[#E5D3DC] text-[#594951] hover:text-[#762D46] font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back</span>
          </BackButton>
          <span className="text-[#B89FA9]">/</span>
          <span className="font-bold text-[#2E101B] truncate">{detail.project_name}</span>
        </nav>

        {/* 2. Editorial Dark Hero Banner with Spinning Champagne Gold Rings */}
        <header className="services-reveal-1 partner-hero-banner relative overflow-hidden rounded-[26px] px-6 sm:px-8 py-6 text-white">
          <svg
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute right-72 top-1/2 -translate-y-1/2 w-36 h-36 opacity-75"
            viewBox="0 0 200 200"
            fill="none"
          >
            <g className="partner-orbit-cw">
              <circle
                cx="100"
                cy="100"
                r="82"
                stroke="#E5A93C"
                strokeOpacity="0.30"
                strokeWidth="1.35"
                strokeDasharray="5 7"
              />
              <circle cx="182" cy="100" r="4.5" fill="#E5A93C" fillOpacity="0.70" />
            </g>
            <g className="partner-orbit-ccw">
              <circle
                cx="100"
                cy="100"
                r="54"
                stroke="#F8D2DB"
                strokeOpacity="0.26"
                strokeWidth="1.15"
                strokeDasharray="26 10 8 10"
              />
              <circle cx="100" cy="46" r="3.5" fill="#F6B8CC" fillOpacity="0.68" />
            </g>
            <circle cx="100" cy="100" r="18" fill="#E5A93C" fillOpacity="0.16" />
          </svg>

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="flex items-start sm:items-center gap-4 min-w-0">
              <div className="p-[1.5px] rounded-2xl bg-gradient-to-br from-[#F7D79C]/85 via-[#F2B5C6]/70 to-[#9C4287]/75 shadow-lg shrink-0">
                <div className="w-12 h-12 rounded-[14.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center">
                  <FolderKanban className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>

              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/15 border border-white/25 text-rose-50">
                    {detail.service_type}
                  </span>
                  {detail.event_category && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-white/10 border border-white/15 text-rose-100/90">
                      {detail.event_category}
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider border ${
                      detail.status === 'CONFIRMED' || detail.status === 'COMPLETED'
                        ? 'bg-emerald-400/20 border-emerald-300/40 text-emerald-100'
                        : detail.status === 'DECLINED'
                          ? 'bg-rose-400/25 border-rose-300/45 text-rose-100'
                          : 'bg-amber-300/20 border-amber-200/40 text-amber-100'
                    }`}
                  >
                    {detail.status_display || detail.status}
                  </span>
                  {detail.project_status && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                        detail.project_status === 'completed'
                          ? 'bg-white/15 border-white/25 text-white'
                          : detail.project_status === 'closed'
                            ? 'bg-amber-300/20 border-amber-200/35 text-amber-100'
                            : detail.project_status === 'cancelled'
                              ? 'bg-rose-400/25 border-rose-300/40 text-rose-100'
                              : 'bg-emerald-400/20 border-emerald-300/40 text-emerald-100'
                      }`}
                    >
                      {detail.project_status === 'created' && (
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                      )}
                      <span>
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
                    </span>
                  )}
                </div>

                <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight break-words">
                  {detail.project_name}
                </h1>
              </div>
            </div>

            {/* Right Actions */}
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                href={APP_ROUTES.INQUIRIES}
                className="inline-flex items-center gap-2 rounded-full bg-[#FFFDFB] hover:bg-[#FEF6E8] text-[#421827] border border-[#F0C880]/75 px-4 py-2.5 text-xs font-bold shadow-md hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5"
              >
                <MessageSquare className="w-3.5 h-3.5 text-[#B6781E]" aria-hidden="true" />
                <span>Open Inquiries Inbox</span>
              </Link>

              {isPending && detail.marketplace_submitted_at && (
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-full bg-amber-300/18 border border-amber-200/35 text-amber-100 text-xs font-semibold backdrop-blur-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                  <span>Awaiting host confirmation</span>
                </span>
              )}

              {isPending && !detail.marketplace_submitted_at && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={respondMutation.isPending}
                    onClick={() => setPendingResponse('CONFIRMED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-emerald-400/25 hover:bg-emerald-400/35 border border-emerald-200/50 text-emerald-50 text-xs font-bold backdrop-blur-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Accept Project</span>
                  </button>
                  <button
                    type="button"
                    disabled={respondMutation.isPending}
                    onClick={() => setPendingResponse('DECLINED')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-full bg-rose-400/20 hover:bg-rose-400/32 border border-rose-200/45 text-rose-100 text-xs font-bold backdrop-blur-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Decline</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* 3. Frosted Engagement Brief Card */}
        <section className="services-reveal-2 workspace-card rounded-3xl overflow-hidden">
          <div className="h-1.5 w-full bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />

          <div className="p-6 sm:p-7 space-y-6">
            {/* Status Progression Bar */}
            {detail.status === 'DECLINED' ? (
              <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-semibold">
                <X className="w-4 h-4 shrink-0" />
                <span>Request Declined — no further action required.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {[
                  { key: 'REQUESTED', num: 1, label: '1. Requested', active: true },
                  {
                    key: 'CONFIRMED',
                    num: 2,
                    label: '2. Confirmed',
                    active: detail.status === 'CONFIRMED' || detail.status === 'COMPLETED',
                  },
                  {
                    key: 'COMPLETED',
                    num: 3,
                    label: '3. Completed',
                    active: detail.status === 'COMPLETED',
                  },
                ].map((stage) => (
                  <div
                    key={stage.key}
                    className={`px-4 py-2.5 rounded-2xl border text-xs flex items-center gap-2 ${
                      stage.active
                        ? 'border-emerald-200 bg-emerald-50/90 text-emerald-800 font-bold shadow-xs'
                        : 'border-[#ECE0E5] bg-[#FCF8FA] text-[#8C7580] font-semibold'
                    }`}
                  >
                    {stage.active ? (
                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3 stroke-[2.8]" />
                      </span>
                    ) : (
                      <span className="w-5 h-5 rounded-full bg-[#EFE3E8] text-[#9C858E] flex items-center justify-center text-[10px] font-bold shrink-0">
                        {stage.num}
                      </span>
                    )}
                    <span className="truncate">{stage.label}</span>
                  </div>
                ))}
              </div>
            )}

            {/* 4 Key Event Specs Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
              <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580] flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                  <span>Event Location</span>
                </p>
                <p className="text-sm font-bold text-[#2E101B] break-words">
                  {[
                    detail.event_locality,
                    detail.event_city,
                    detail.event_state,
                    detail.event_country,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Not specified'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[#A84A63]" />
                  <span>Proposed Date</span>
                </p>
                <p className="text-sm font-bold text-[#2E101B] tabular-nums">
                  {detail.proposed_date || 'Flexible / TBD'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#A84A63]" />
                  <span>Duration &amp; Format</span>
                </p>
                <p className="text-sm font-bold text-[#2E101B]">
                  {[detail.duration, detail.event_format].filter(Boolean).join(' • ') ||
                    'Not specified'}
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] space-y-1.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#A84A63]" />
                  <span>Expected Attendance</span>
                </p>
                <p className="text-sm font-bold text-[#2E101B] tabular-nums">
                  {formattedAttendance}
                </p>
              </div>
            </div>

            {/* Description & Objective */}
            {detail.project_description && (
              <div className="space-y-2 pt-1">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#762D46]">
                  Event Overview
                </h2>
                <p className="text-sm text-[#3F2A34] leading-relaxed whitespace-pre-line">
                  {detail.project_description}
                </p>
              </div>
            )}

            {detail.event_objective && (
              <div className="space-y-2 pt-1">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#762D46]">
                  Event Objective
                </h2>
                <p className="text-sm text-[#3F2A34] leading-relaxed whitespace-pre-line">
                  {detail.event_objective}
                </p>
              </div>
            )}

            {detail.target_audience && (
              <div className="space-y-2 pt-1">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#762D46]">
                  Target Audience
                </h2>
                <p className="text-sm text-[#3F2A34]">{detail.target_audience}</p>
              </div>
            )}

            {detail.required_services && detail.required_services.length > 0 && (
              <div className="space-y-2.5 pt-1">
                <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#762D46] flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-[#A84A63]" />
                  <span>Required Services</span>
                </h2>
                <div className="flex flex-wrap gap-2">
                  {detail.required_services.map((svc, idx) => (
                    <span
                      key={idx}
                      className="px-3 py-1 rounded-full text-xs font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E6CDD7]"
                    >
                      {svc}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Organiser & Agreed Budget Summary (only shown when present) */}
            {hasOrganiserOrBudget && (
              <div className="pt-4 border-t border-[#F2E6EB] grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                {detail.organiser_name && (
                  <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580] flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#A84A63]" />
                      <span>Organiser</span>
                    </p>
                    <p className="text-sm font-bold text-[#2E101B]">
                      {detail.organiser_name}
                      {detail.designation ? ` (${detail.designation})` : ''}
                    </p>
                  </div>
                )}

                {detail.agreed_budget !== null && detail.agreed_budget !== undefined && (
                  <div className="p-4 rounded-2xl bg-[#F4FBF8] border border-[#CBECE1] space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#17725C] flex items-center gap-1.5">
                      <span className="font-extrabold">₹</span>
                      <span>Agreed Vendor Budget</span>
                    </p>
                    <p className="text-base font-extrabold text-[#17725C] tabular-nums">
                      ₹{Number(detail.agreed_budget).toLocaleString('en-IN')}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Your Enquiry Callout */}
            {detail.marketplace_submitted_at &&
              (detail.marketplace_message || detail.proposed_quote != null) && (
                <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#FCF5F8] to-[#FDF9F3] border border-[#EAD7DF] p-5 pl-6 text-sm space-y-2">
                  <div className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-[#5B2360] via-[#762D46] to-[#E5A93C]" />
                  <h2 className="text-xs font-extrabold uppercase tracking-wider text-[#762D46]">
                    Your enquiry
                  </h2>
                  {detail.marketplace_message && (
                    <p className="whitespace-pre-wrap break-words text-[#2E101B] leading-relaxed">
                      {detail.marketplace_message}
                    </p>
                  )}
                  {detail.proposed_quote != null && (
                    <p className="font-bold text-[#762D46] tabular-nums">
                      Proposed quote{' '}
                      {Number(detail.proposed_quote).toLocaleString('en-IN', {
                        maximumFractionDigits: 2,
                      })}{' '}
                      (event currency)
                    </p>
                  )}
                </div>
              )}

            {/* Assignment Notes */}
            {detail.notes && (
              <div className="p-4 rounded-2xl bg-[#FCF8FA] border border-[#EFE2E8] text-xs space-y-1.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#762D46]">
                  Assignment Notes
                </p>
                <p className="text-sm text-[#3F2A34] leading-relaxed">{detail.notes}</p>
              </div>
            )}
          </div>
        </section>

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
    </PageShell>
  );
}

export default function VendorProjectDetailPage() {
  return (
    <Suspense
      fallback={
        <PageShell>
          <div className="workspace-card rounded-3xl py-24 flex flex-col items-center justify-center">
            <Spinner size="lg" />
            <p className="text-xs text-[#75666D] mt-3">Loading project brief...</p>
          </div>
        </PageShell>
      }
    >
      <VendorProjectDetailContent />
    </Suspense>
  );
}

'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Calendar,
  Check,
  FolderKanban,
  Inbox,
  MapPin,
  Search,
  Send,
  User,
  X,
} from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { EventCreatedDate } from '@/features/projects/components/EventCreatedDate';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import type {
  EventVendorStatus,
  VendorProjectAssignment,
} from '@/features/vendors/types/vendor.types';

const directions = [
  { value: 'all', label: 'All Events', icon: FolderKanban },
  { value: 'sent', label: 'Sent Requests', icon: Send },
  { value: 'received', label: 'Received Requests', icon: Inbox },
] as const;

type Direction = (typeof directions)[number]['value'];
type ResponseStatus = 'CONFIRMED' | 'DECLINED';

const statusOptions = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'PENDING', label: 'Pending' },
  { value: 'CONFIRMED', label: 'Confirmed' },
  { value: 'COMPLETED', label: 'Completed' },
  { value: 'DECLINED', label: 'Declined' },
];

const statusBadges: Record<EventVendorStatus, { label: string; className: string }> = {
  SHORTLISTED: { label: 'Shortlisted', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  INQUIRY_SENT: { label: 'Pending', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  QUOTED: { label: 'Quoted', className: 'bg-amber-50 text-amber-800 border-amber-200' },
  CONFIRMED: { label: 'Chat On', className: 'bg-emerald-50 text-emerald-800 border-emerald-200' },
  COMPLETED: { label: 'Completed', className: 'bg-[#F5EEF1] text-[#5F4B57] border-[#E3D3DA]' },
  DECLINED: { label: 'Declined', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const eventDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });

function getStatusTopBar(status: EventVendorStatus): string {
  if (status === 'INQUIRY_SENT' || status === 'SHORTLISTED' || status === 'QUOTED') {
    return 'bg-gradient-to-r from-[#C88A1E] via-[#E5A93C] to-[#D95D52]';
  }
  if (status === 'CONFIRMED') {
    return 'bg-gradient-to-r from-[#136954] via-[#1E8E73] to-[#5FB39E]';
  }
  if (status === 'DECLINED') {
    return 'bg-gradient-to-r from-rose-500 to-rose-300';
  }
  return 'bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]';
}

function EventCard({
  item,
  userId,
  isResponding,
  onRespond,
}: {
  item: VendorProjectAssignment;
  userId: string;
  isResponding: boolean;
  onRespond: (status: ResponseStatus) => void;
}) {
  const isSent = Boolean(item.marketplace_submitted_at || item.created_by === userId);
  const isPending = ['SHORTLISTED', 'INQUIRY_SENT', 'QUOTED'].includes(item.status);
  const canRespond = isPending && !isSent && (!item.recipient_id || item.recipient_id === userId);
  const badge = statusBadges[item.status];
  const location = [item.event_city, item.event_country].filter(Boolean).join(', ');
  const DirectionIcon = isSent ? Send : Inbox;

  return (
    <li className="workspace-card workspace-vendor-card group flex min-w-0 flex-col rounded-3xl overflow-hidden">
      {/* Status-Coded Top Accent Ribbon */}
      <div className={`h-1.5 w-full ${getStatusTopBar(item.status)}`} />

      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        {/* Top Badges Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E7CFD9]">
              <DirectionIcon className="h-3.5 w-3.5 text-[#762D46]" aria-hidden="true" />
              <span>{isSent ? 'Sent request' : 'Received request'}</span>
            </span>

            {item.project_status && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#75666D]">
                <span>Event status:</span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                    item.project_status === 'completed'
                      ? 'border-stone-300 bg-stone-100 text-stone-700'
                      : item.project_status === 'closed'
                        ? 'border-amber-200 bg-amber-50 text-amber-900'
                        : item.project_status === 'cancelled'
                          ? 'border-rose-200 bg-rose-50 text-rose-700'
                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  }`}
                >
                  {item.project_status === 'created'
                    ? 'Open'
                    : item.project_status === 'closed'
                      ? 'Enquiries Closed'
                      : item.project_status === 'completed'
                        ? 'Completed'
                        : item.project_status === 'cancelled'
                          ? 'Cancelled'
                          : item.project_status_display || item.project_status}
                </span>
              </span>
            )}
          </div>

          <span className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${badge.className}`}>
            {badge.label}
          </span>
        </div>

        {/* Title, Service & Created Date */}
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="break-words text-lg font-extrabold tracking-tight text-[#2E101B] group-hover:text-[#762D46] transition-colors">
              <Link href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)} className="hover:underline">
                {item.project_name}
              </Link>
            </h2>
            <p className="mt-0.5 break-words text-xs sm:text-sm font-medium text-[#75666D]">
              {item.service_type}
            </p>
          </div>
          <EventCreatedDate createdAt={item.project_created_at} />
        </div>

        {/* Structured Metadata Grid */}
        <div className="grid gap-3 text-sm sm:grid-cols-2 pt-1">
          <div className="flex min-w-0 items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-[#A84A63]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Event date
              </p>
              <p className="mt-0.5 text-xs sm:text-sm font-semibold text-[#2E101B] tabular-nums">
                {item.proposed_date ? (
                  <time dateTime={item.proposed_date}>
                    {eventDate.format(new Date(item.proposed_date))}
                  </time>
                ) : (
                  'To be confirmed'
                )}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-start gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A84A63]" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#8C7580]">
                Location
              </p>
              <p className="mt-0.5 break-words text-xs sm:text-sm font-semibold text-[#2E101B]">
                {location || 'To be confirmed'}
              </p>
            </div>
          </div>

          {item.organiser_name && (
            <div className="flex min-w-0 items-center gap-2.5 rounded-xl bg-[#FCF8FA] border border-[#F0E3E9] px-3 py-2.5">
              <User className="h-4 w-4 shrink-0 text-[#A84A63]" aria-hidden="true" />
              <span className="break-words text-xs sm:text-sm font-medium text-[#5F4F56]">
                {item.organiser_name}
              </span>
            </div>
          )}

          {item.agreed_budget != null && (
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-[#F4FBF8] border border-[#CBECE1] px-3 py-2.5">
              <span className="text-xs font-extrabold text-[#17725C]" aria-hidden="true">
                ₹
              </span>
              <span className="text-xs sm:text-sm font-extrabold text-[#17725C] tabular-nums">
                {Number(item.agreed_budget).toLocaleString('en-IN')}
              </span>
            </div>
          )}
        </div>

        {item.notes && (
          <p className="break-words rounded-xl bg-gradient-to-r from-[#FCF5F8] to-[#FDF8F4] border border-[#EFE1E7] px-3.5 py-2.5 text-xs sm:text-sm text-[#3F2A34]">
            {item.notes}
          </p>
        )}

        {isPending && (
          <div className="mt-auto rounded-xl bg-amber-50/85 border border-amber-200/80 px-3.5 py-2 text-xs font-semibold text-amber-900">
            {isSent
              ? `${item.status === 'QUOTED' ? 'Quotation' : 'Enquiry'} sent. Awaiting host confirmation.`
              : 'Awaiting your response.'}
          </div>
        )}
      </div>

      {/* Footer Actions Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#F1E5EA] px-5 sm:px-6 py-3.5 bg-[#FDFBFC]/70">
        {canRespond && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={isResponding} onClick={() => onRespond('CONFIRMED')}>
              <Check className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> Accept
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={isResponding}
              onClick={() => onRespond('DECLINED')}
            >
              <X className="h-3.5 w-3.5 mr-1" aria-hidden="true" /> Decline
            </Button>
          </div>
        )}

        <Link
          href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)}
          className="ml-auto inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-[#762D46] hover:text-[#4D1B2D] group/link"
          aria-label={`View details for ${item.project_name}`}
        >
          <span>View details</span>
          <span className="w-7 h-7 rounded-full bg-[#FAF0F4] text-[#762D46] group-hover/link:bg-gradient-to-r group-hover/link:from-[#542037] group-hover/link:to-[#8E3554] group-hover/link:text-white flex items-center justify-center transition-all">
            <ArrowRight
              className="h-3.5 w-3.5 transition-transform group-hover/link:translate-x-0.5"
              aria-hidden="true"
            />
          </span>
        </Link>
      </div>
    </li>
  );
}

export default function VendorAssignedProjectsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [direction, setDirection] = useState<Direction>('all');
  const [status, setStatus] = useState('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [pendingResponse, setPendingResponse] = useState<{
    id: string;
    projectName: string;
    status: ResponseStatus;
  } | null>(null);

  const assignments = useQuery({
    queryKey: ['vendor-assignments', user?.id, direction, status, search, page, pageSize],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const response = await vendorClientService.getVendorAssignments(status, {
        direction: direction === 'all' ? undefined : direction,
        search,
        page,
        pageSize,
      });
      if (!response.ok || !response.data) {
        const message =
          typeof response.error === 'object' && response.error && 'detail' in response.error
            ? String(response.error.detail)
            : 'Unable to load your events.';
        throw new Error(message);
      }
      return Array.isArray(response.data)
        ? { results: response.data, count: response.data.length, current_page: 1, total_pages: 1 }
        : response.data;
    },
  });

  const respondMutation = useMutation({
    mutationFn: async (vars: { id: string; status: ResponseStatus }) => {
      const response = await vendorClientService.respondToAssignment(vars.id, vars.status);
      if (!response.ok) throw new Error('Could not update the event request.');
      return response.data;
    },
    onSuccess: (_data, vars) => {
      setPendingResponse(null);
      setPage(1);
      void queryClient.invalidateQueries({ queryKey: ['vendor-assignments'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-assignments-pending-count'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-assignment-detail', vars.id] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-inquiries'] });
      void queryClient.invalidateQueries({ queryKey: ['vendor-inquiries-new-count'] });
      toast.success(
        vars.status === 'CONFIRMED'
          ? 'Event request accepted. Project details are now available in your Inquiries chat.'
          : 'Event request declined.'
      );
    },
    onError: (error: Error) => {
      setPendingResponse(null);
      toast.error(error.message);
    },
  });

  const hasFilters = direction !== 'all' || status !== 'ALL' || Boolean(search || searchInput);

  function clearFilters() {
    setDirection('all');
    setStatus('ALL');
    setSearchInput('');
    setSearch('');
    setPage(1);
  }

  function applySearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSearch(searchInput.trim());
    setPage(1);
  }

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-5 sm:p-8 lg:p-9 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <section
        aria-labelledby="my-events-heading"
        className="relative z-10 mx-auto max-w-6xl space-y-6 text-left"
      >
        {/* 1. Editorial Dark Hero Banner with Spinning Champagne Gold Rings */}
        <header className="services-reveal-1 partner-hero-banner relative overflow-hidden rounded-[26px] px-6 sm:px-8 py-6 text-white">
          <svg
            aria-hidden="true"
            className="pointer-events-none hidden md:block absolute right-64 top-1/2 -translate-y-1/2 w-36 h-36 opacity-80"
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

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              <div className="p-[1.5px] rounded-2xl bg-gradient-to-br from-[#F7D79C]/85 via-[#F2B5C6]/70 to-[#9C4287]/75 shadow-lg shrink-0">
                <div className="w-12 h-12 rounded-[14.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center">
                  <FolderKanban className="w-6 h-6" aria-hidden="true" />
                </div>
              </div>
              <div className="min-w-0">
                <h1
                  id="my-events-heading"
                  className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight"
                >
                  My Events
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-[#FBE6EC]/90 leading-relaxed">
                  Track your requests and manage your event engagements.
                </p>
              </div>
            </div>

            <Link
              href={APP_ROUTES.EVENT_MARKETPLACE}
              className="shrink-0 self-start sm:self-center inline-flex items-center gap-2 rounded-full bg-[#FFFDFB] hover:bg-[#FEF6E8] text-[#421827] border border-[#F0C880]/75 px-4 py-2.5 text-xs font-bold shadow-md hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5"
            >
              <span>Browse Event Marketplace</span>
              <ArrowRight className="h-4 w-4 text-[#B6781E]" aria-hidden="true" />
            </Link>
          </div>
        </header>

        {/* 2. Frosted Tabs & Filter Deck */}
        <div className="services-reveal-2 workspace-card rounded-2xl overflow-hidden">
          <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />

          <div
            role="group"
            aria-label="Request direction"
            className="flex flex-wrap gap-1.5 border-b border-[#EFE2E8] px-4 py-3 bg-[#FCF8FA]/70"
          >
            {directions.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                aria-pressed={direction === value}
                onClick={() => {
                  setDirection(value);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-burgundy ${
                  direction === value
                    ? 'workspace-tab-active font-bold'
                    : 'font-semibold text-[#5F4F56] hover:text-[#762D46] hover:bg-[#FAF0F4]'
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          <form
            onSubmit={applySearch}
            aria-label="Filter my events"
            className="flex flex-wrap items-end gap-3 p-4 sm:p-5"
          >
            <div className="min-w-0 flex-1 basis-64">
              <label
                htmlFor="partner-events-search"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
              >
                Search events
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#9C858E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="partner-events-search"
                  type="search"
                  placeholder="Event name, service or city"
                  value={searchInput}
                  onChange={(event) => setSearchInput(event.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-sm rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] text-[#2E101B] placeholder:text-[#9C8991] focus:bg-white focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15 transition-all"
                />
              </div>
            </div>

            <div className="w-full sm:w-52">
              <label
                htmlFor="partner-events-status"
                className="block text-[11px] font-bold uppercase tracking-wider text-[#7A636E] mb-1.5"
              >
                Status
              </label>
              <select
                id="partner-events-status"
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] text-[#2E101B] font-medium focus:bg-white focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15 transition-all"
              >
                {statusOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              className="workspace-cta-primary px-5 py-2.5 rounded-xl text-white text-xs sm:text-sm font-bold shadow-sm cursor-pointer"
            >
              Search
            </button>
            <button
              type="button"
              onClick={clearFilters}
              disabled={!hasFilters}
              className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-[#6B5A62] hover:text-[#762D46] hover:bg-[#FAF0F4] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Clear filters
            </button>
          </form>
        </div>

        {/* 3. Results States */}
        {isAuthLoading || assignments.isLoading ? (
          <div className="workspace-card rounded-2xl flex justify-center py-16">
            <Spinner size="lg" aria-label="Loading your events" />
          </div>
        ) : assignments.isError ? (
          <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/95 backdrop-blur-md p-8 text-center shadow-sm">
            <AlertCircle className="mx-auto h-8 w-8 text-rose-500" aria-hidden="true" />
            <h2 className="font-semibold text-rose-900">Unable to load your events</h2>
            <p className="text-sm text-rose-700">{assignments.error.message}</p>
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void assignments.refetch();
                }}
              >
                Retry
              </Button>
              {page > 1 && (
                <Button variant="ghost" size="sm" onClick={() => setPage(1)}>
                  Back to first page
                </Button>
              )}
            </div>
          </div>
        ) : assignments.data && assignments.data.results.length > 0 ? (
          <>
            <p
              aria-live="polite"
              className="text-xs font-bold uppercase tracking-wider text-[#7B6570] tabular-nums"
            >
              {assignments.data.count} {assignments.data.count === 1 ? 'event' : 'events'}
            </p>

            <ul className="services-reveal-3 grid gap-5 lg:grid-cols-2">
              {assignments.data.results.map((item) => (
                <EventCard
                  key={item.id}
                  item={item}
                  userId={user?.id ?? ''}
                  isResponding={respondMutation.isPending}
                  onRespond={(nextStatus) =>
                    setPendingResponse({
                      id: item.id,
                      projectName: item.project_name,
                      status: nextStatus,
                    })
                  }
                />
              ))}
            </ul>

            <div className="workspace-card overflow-hidden rounded-2xl">
              <Pagination
                currentPage={assignments.data.current_page || page}
                totalPages={assignments.data.total_pages || 1}
                totalCount={assignments.data.count}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                isLoading={assignments.isFetching}
              />
            </div>
          </>
        ) : (
          <div className="workspace-card rounded-2xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
            <div className="space-y-3 px-5 py-12 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF0F4] border border-[#E6D0DA] text-[#A84A63] flex items-center justify-center mx-auto">
                <FolderKanban className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="text-sm font-bold text-[#2E101B]">
                {hasFilters ? 'No matching events' : 'No events yet'}
              </h2>
              <p className="text-xs sm:text-sm text-[#6B5A62]">
                {hasFilters
                  ? 'Try changing or clearing your filters.'
                  : 'Your sent and received event requests will appear here.'}
              </p>
              {hasFilters && (
                <Button size="sm" variant="outline" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          </div>
        )}

        <ConfirmActionModal
          open={Boolean(pendingResponse)}
          variant={pendingResponse?.status === 'DECLINED' ? 'danger' : 'primary'}
          title={
            pendingResponse?.status === 'CONFIRMED'
              ? 'Accept project request?'
              : 'Decline project request?'
          }
          description={
            pendingResponse?.status === 'CONFIRMED' ? (
              <>
                Are you sure you want to accept the request for{' '}
                <strong className="text-[#30232A]">{pendingResponse.projectName}</strong>? This will
                open a direct chat thread with the event host in your Inquiries Inbox.
              </>
            ) : (
              <>
                Are you sure you want to decline the request for{' '}
                <strong className="text-[#30232A]">{pendingResponse?.projectName}</strong>?
              </>
            )
          }
          confirmLabel={
            pendingResponse?.status === 'CONFIRMED'
              ? 'Yes, Accept Request'
              : 'Yes, Decline Request'
          }
          isLoading={respondMutation.isPending}
          onCancel={() => setPendingResponse(null)}
          onConfirm={() => {
            if (pendingResponse) {
              respondMutation.mutate({
                id: pendingResponse.id,
                status: pendingResponse.status,
              });
            }
          }}
        />
      </section>
    </div>
  );
}

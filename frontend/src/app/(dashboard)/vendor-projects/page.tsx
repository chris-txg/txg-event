'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle, ArrowRight, Calendar, Check, FolderKanban, Inbox,
  IndianRupee, MapPin, Search, Send, User, X,
} from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/Spinner';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { EventCreatedDate } from '@/features/projects/components/EventCreatedDate';
import { vendorClientService } from '@/features/vendors/services/vendorClientService';
import type { EventVendorStatus, VendorProjectAssignment } from '@/features/vendors/types/vendor.types';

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
  COMPLETED: { label: 'Completed', className: 'bg-stone-100 text-stone-700 border-stone-200' },
  DECLINED: { label: 'Declined', className: 'bg-rose-50 text-rose-800 border-rose-200' },
};

const eventDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });

function EventCard({ item, userId, isResponding, onRespond }: {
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
    <li className="flex min-w-0 flex-col rounded-2xl border border-border-subtle bg-white shadow-sm">
      <div className="flex flex-1 flex-col gap-4 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted">
            <DirectionIcon className="h-3.5 w-3.5 text-burgundy" aria-hidden="true" />
            {isSent ? 'Sent request' : 'Received request'}
          </span>
          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${badge.className}`}>
            {badge.label}
          </span>
        </div>

        {item.project_status && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            <span className="text-muted font-medium">Event status:</span>
            <span
              className={`rounded-full border px-2 py-0.5 ${
                item.project_status === 'completed'
                  ? 'border-stone-300 bg-stone-100 text-stone-800'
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
          </div>
        )}

        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1 basis-40">
            <h2 className="break-words text-lg font-bold text-burgundy-deep">
              <Link href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)} className="hover:text-burgundy hover:underline">
                {item.project_name}
              </Link>
            </h2>
            <p className="mt-1 break-words text-sm text-muted">{item.service_type}</p>
          </div>
          <EventCreatedDate createdAt={item.project_created_at} />
        </div>

        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="flex min-w-0 items-start gap-2">
            <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted">Event date</p>
              <p className="mt-0.5 font-medium text-burgundy-deep">
                {item.proposed_date
                  ? <time dateTime={item.proposed_date}>{eventDate.format(new Date(item.proposed_date))}</time>
                  : 'To be confirmed'}
              </p>
            </div>
          </div>
          <div className="flex min-w-0 items-start gap-2">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
            <div>
              <p className="text-xs text-muted">Location</p>
              <p className="mt-0.5 break-words font-medium text-burgundy-deep">{location || 'To be confirmed'}</p>
            </div>
          </div>
          {item.organiser_name && (
            <div className="flex min-w-0 items-center gap-2 text-muted">
              <User className="h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
              <span className="break-words">{item.organiser_name}</span>
            </div>
          )}
          {item.agreed_budget != null && (
            <div className="flex min-w-0 items-center gap-2 font-medium text-burgundy-deep">
              <IndianRupee className="h-4 w-4 shrink-0 text-burgundy" aria-hidden="true" />
              <span>{Number(item.agreed_budget).toLocaleString('en-IN')}</span>
            </div>
          )}
        </div>

        {item.notes && (
          <p className="break-words rounded-xl bg-blush-soft p-3 text-sm text-burgundy-deep">{item.notes}</p>
        )}
        {isPending && (
          <div className="mt-auto rounded-lg bg-blush-soft px-3 py-2 text-xs font-medium text-burgundy-deep">
            {isSent
              ? `${item.status === 'QUOTED' ? 'Quotation' : 'Enquiry'} sent. Awaiting host confirmation.`
              : 'Awaiting your response.'}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-subtle px-5 py-4 sm:px-6">
        {canRespond && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={isResponding} onClick={() => onRespond('CONFIRMED')}>
              <Check className="h-3.5 w-3.5" aria-hidden="true" /> Accept
            </Button>
            <Button size="sm" variant="outline" disabled={isResponding} onClick={() => onRespond('DECLINED')}>
              <X className="h-3.5 w-3.5" aria-hidden="true" /> Decline
            </Button>
          </div>
        )}
        <Link
          href={APP_ROUTES.VENDOR_PROJECT_DETAIL(item.id)}
          className="ml-auto inline-flex items-center gap-1.5 text-sm font-semibold text-burgundy hover:underline"
          aria-label={`View details for ${item.project_name}`}
        >
          View details <ArrowRight className="h-4 w-4" aria-hidden="true" />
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
        const message = typeof response.error === 'object' && response.error && 'detail' in response.error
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
    <section aria-labelledby="my-events-heading" className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-border-subtle pb-5">
        <div>
          <h1 id="my-events-heading" className="text-2xl font-bold tracking-tight text-burgundy-deep sm:text-3xl">My Events</h1>
          <p className="mt-1 text-sm text-muted">Track your requests and manage your event engagements.</p>
        </div>
        <Link href={APP_ROUTES.EVENT_MARKETPLACE} className="inline-flex items-center gap-2 rounded-xl bg-burgundy px-4 py-2.5 text-sm font-semibold text-white hover:bg-burgundy-deep">
          Browse Event Marketplace <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </header>

      <div className="rounded-2xl border border-border-subtle bg-white">
        <div role="group" aria-label="Request direction" className="flex flex-wrap gap-1 border-b border-border-subtle p-2 sm:gap-2 sm:px-4">
          {directions.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={direction === value}
              onClick={() => { setDirection(value); setPage(1); }}
              className={`inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-burgundy sm:px-4 ${direction === value ? 'bg-burgundy text-white' : 'text-burgundy-deep hover:bg-blush-soft'}`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <form onSubmit={applySearch} aria-label="Filter my events" className="flex flex-wrap items-end gap-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1 basis-64">
            <Input
              type="search"
              label="Search events"
              placeholder="Event name, service or city"
              value={searchInput}
              onChange={event => setSearchInput(event.target.value)}
              startIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            />
          </div>
          <div className="w-full sm:w-52">
            <Select
              label="Status"
              options={statusOptions}
              value={status}
              onChange={event => { setStatus(event.target.value); setPage(1); }}
            />
          </div>
          <Button type="submit">Search</Button>
          <Button variant="ghost" onClick={clearFilters} disabled={!hasFilters}>Clear filters</Button>
        </form>
      </div>

      {isAuthLoading || assignments.isLoading ? (
        <div className="flex justify-center py-16"><Spinner size="lg" aria-label="Loading your events" /></div>
      ) : assignments.isError ? (
        <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <AlertCircle className="mx-auto h-8 w-8 text-rose-500" aria-hidden="true" />
          <h2 className="font-semibold text-rose-900">Unable to load your events</h2>
          <p className="text-sm text-rose-700">{assignments.error.message}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => { void assignments.refetch(); }}>Retry</Button>
            {page > 1 && <Button variant="ghost" size="sm" onClick={() => setPage(1)}>Back to first page</Button>}
          </div>
        </div>
      ) : assignments.data && assignments.data.results.length > 0 ? (
        <>
          <p aria-live="polite" className="text-sm font-medium text-muted">
            {assignments.data.count} {assignments.data.count === 1 ? 'event' : 'events'}
          </p>
          <ul className="grid gap-4 lg:grid-cols-2">
            {assignments.data.results.map(item => (
              <EventCard
                key={item.id}
                item={item}
                userId={user?.id ?? ''}
                isResponding={respondMutation.isPending}
                onRespond={nextStatus =>
                  setPendingResponse({
                    id: item.id,
                    projectName: item.project_name,
                    status: nextStatus,
                  })
                }
              />
            ))}
          </ul>
          <div className="overflow-hidden rounded-xl border border-border-subtle">
            <Pagination
              currentPage={assignments.data.current_page || page}
              totalPages={assignments.data.total_pages || 1}
              totalCount={assignments.data.count}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={size => { setPageSize(size); setPage(1); }}
              isLoading={assignments.isFetching}
            />
          </div>
        </>
      ) : (
        <div className="space-y-3 rounded-2xl border border-dashed border-border-subtle bg-white px-5 py-12 text-center">
          <FolderKanban className="mx-auto h-9 w-9 text-burgundy/50" aria-hidden="true" />
          <h2 className="font-bold text-burgundy-deep">
            {hasFilters ? 'No matching events' : 'No events yet'}
          </h2>
          <p className="text-sm text-muted">
            {hasFilters ? 'Try changing or clearing your filters.' : 'Your sent and received event requests will appear here.'}
          </p>
          {hasFilters && <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button>}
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
          pendingResponse?.status === 'CONFIRMED' ? 'Yes, Accept Request' : 'Yes, Decline Request'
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
  );
}

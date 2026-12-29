'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { ConfirmActionModal } from '@/components/ui/ConfirmActionModal';
import { BackButton } from '@/components/ui/BackButton';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import type { PartnerCategory } from '@/features/authentication/types/auth.types';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { BudgetTierBadge } from '@/features/projects/components/BudgetTierBadge';
import type { MarketplaceEventDetail, MarketplaceQuota, MarketplaceSubmission } from '@/features/projects/types/marketplace.types';
import type { EventVendorStatus } from '@/features/vendors/types/vendor.types';
import { bffFetch } from '@/lib/api/bff-client';
import { FORM_INPUT_BASE, FORM_INPUT_VALID } from '@/lib/utils/formValidation';

const dateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const subscriptionDateFormatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const assignmentLabels: Record<EventVendorStatus, string> = {
  SHORTLISTED: 'Shortlisted',
  INQUIRY_SENT: 'Enquiry sent',
  QUOTED: 'Quotation sent',
  CONFIRMED: 'Confirmed',
  DECLINED: 'Declined',
  COMPLETED: 'Completed',
};

type EnquiryPayload = { message: string; quoted_amount?: string; category_id?: string };

async function loadMarketplaceData<T>(endpoint: string, signal: AbortSignal, message: string) {
  const result = await bffFetch<T>(endpoint, { signal, cache: 'no-store' });
  if (!result.ok || !result.data) throw new Error(message);
  return result.data;
}

function EventDetails({ event }: { event: MarketplaceEventDetail }) {
  const location = [event.event_locality, event.event_city, event.event_state, event.event_country].filter(Boolean).join(', ');
  const classification = [event.event_segment, event.event_category, event.event_subcategory].filter(Boolean).join(' / ');
  const details: Array<{ label: string; value: React.ReactNode }> = [
    { label: 'Location', value: location || 'To be confirmed' },
    {
      label: 'Proposed date',
      value: event.proposed_date ? dateFormatter.format(new Date(event.proposed_date)) : 'To be confirmed',
    },
    {
      label: 'Estimated budget',
      value: <BudgetTierBadge budgetRange={event.estimated_budget_range} />,
    },
    { label: 'Expected attendance', value: event.expected_attendance || 'To be confirmed' },
    { label: 'Event format', value: event.event_format || 'To be confirmed' },
    { label: 'Duration', value: event.duration || 'To be confirmed' },
  ];

  return (
    <article className="min-w-0 space-y-5 rounded-2xl border border-border-subtle bg-white p-5 sm:p-7">
      <header className="space-y-1 border-b border-border-subtle pb-4">
        <h1 className="break-words text-2xl font-bold tracking-tight text-burgundy-deep">{event.project_name}</h1>
        {classification && <p className="text-sm text-muted">{classification}</p>}
      </header>
      {event.project_description && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{event.project_description}</p>
      )}
      <dl className="grid gap-4 text-sm sm:grid-cols-2">
        {details.map(({ label, value }) => (
          <div key={label} className="min-w-0">
            <dt className="font-medium text-muted">{label}</dt>
            <dd className="mt-0.5 break-words">{value}</dd>
          </div>
        ))}
      </dl>
    </article>
  );
}

function EnquiryForm({
  currency, categories, pending, error, onSubmit,
}: {
  currency: string;
  categories: PartnerCategory[];
  pending: boolean;
  error: string;
  onSubmit: (payload: EnquiryPayload) => void;
}) {
  const [includeQuote, setIncludeQuote] = useState(false);
  const [validationError, setValidationError] = useState('');
  const eventCurrency = currency.trim();
  const hasQuotation = includeQuote && Boolean(eventCurrency);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const message = String(values.get('message') ?? '').trim();
    if (!message && !hasQuotation) {
      setValidationError('Enter a message or include a quotation.');
      return;
    }
    setValidationError('');
    const payload: EnquiryPayload = { message };
    const category = values.get('category_id');
    if (typeof category === 'string' && category) payload.category_id = category;
    if (hasQuotation) payload.quoted_amount = String(values.get('quoted_amount') ?? '');
    onSubmit(payload);
  }

  return (
    <form aria-label="Enquiry to event host" className="space-y-4" onSubmit={submit}>
      {(validationError || error) && <Alert>{validationError || error}</Alert>}
      {categories.length > 0 && (
        <Select name="category_id" label="Service or specialty" disabled={pending}
          defaultValue={categories[0].id}
          options={categories.map(category => ({ value: category.id, label: category.name }))} />
      )}
      <div className="space-y-1.5">
        <label htmlFor="marketplace-enquiry-message" className="block text-sm font-medium text-burgundy-deep">
          Message to the event host
        </label>
        <textarea id="marketplace-enquiry-message" name="message" rows={4} maxLength={4000}
          required={!hasQuotation} disabled={pending}
          onChange={() => setValidationError('')}
          className={`${FORM_INPUT_BASE} ${FORM_INPUT_VALID} resize-y`} />
        <p className="text-xs text-muted">Share email addresses and phone numbers directly in chat.</p>
      </div>
      <label className="flex items-center gap-2 text-sm font-medium text-burgundy-deep">
        <input type="checkbox" checked={hasQuotation} disabled={pending || !eventCurrency}
          className="h-4 w-4 accent-burgundy"
          onChange={event => { setIncludeQuote(event.target.checked); setValidationError(''); }} />
        Include a quotation
      </label>
      {!eventCurrency && <p className="text-xs text-muted">The host hasn’t set a currency for quotations.</p>}
      {hasQuotation && (
        <Input name="quoted_amount" label="Quote amount" type="number" min="0.01" max="9999999999.99"
          step="0.01" allowDecimal required disabled={pending} helperText={`In ${eventCurrency}`} />
      )}
      <Button type="submit" isLoading={pending}>{hasQuotation ? 'Send quotation' : 'Send enquiry'}</Button>
    </form>
  );
}

function EventEnquiryPanel({ event, userId, categories }: {
  event: MarketplaceEventDetail;
  userId: string;
  categories: PartnerCategory[];
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState('');
  const [pendingPayload, setPendingPayload] = useState<EnquiryPayload | null>(null);
  const quotaKey = ['event-marketplace-quota', userId] as const;
  const detailKey = ['event-marketplace-detail', userId, event.id] as const;
  const quota = useQuery({
    queryKey: quotaKey,
    queryFn: ({ signal }) => loadMarketplaceData<MarketplaceQuota>(
      BFF_ENDPOINTS.EVENT_MARKETPLACE_QUOTA, signal, 'Unable to load your plan allowance.',
    ),
    refetchOnMount: 'always',
  });

  async function markAssigned(assignmentId: string, status: EventVendorStatus) {
    await queryClient.cancelQueries({ queryKey: detailKey });
    queryClient.setQueryData<MarketplaceEventDetail>(detailKey, current => current && ({
      ...current,
      already_assigned: true,
      existing_assignment_id: assignmentId,
      existing_assignment_status: status,
    }));
    void queryClient.invalidateQueries({ queryKey: ['event-marketplace', userId] });
    void queryClient.invalidateQueries({ queryKey: ['vendor-assignments'] });
  }

  const submission = useMutation({
    mutationFn: (payload: EnquiryPayload) => bffFetch<MarketplaceSubmission>(
      BFF_ENDPOINTS.EVENT_MARKETPLACE_ENQUIRIES(event.id),
      { method: 'POST', body: JSON.stringify(payload) },
    ),
    onSuccess: async result => {
      setPendingPayload(null);
      if (result.ok && result.data) {
        await queryClient.cancelQueries({ queryKey: quotaKey });
        queryClient.setQueryData(quotaKey, result.data.quota);
        await markAssigned(result.data.id, result.data.status);
        return;
      }
      const details = result.error as Record<string, unknown> | null;
      if (details?.code === 'already_assigned' && typeof details.assignment_id === 'string' && typeof details.status === 'string') {
        await markAssigned(details.assignment_id, details.status as EventVendorStatus);
        void quota.refetch();
        return;
      }

      const validation = [details?.message, details?.quoted_amount, details?.category_id]
        .find(value => Array.isArray(value) && typeof value[0] === 'string') as string[] | undefined;
      const detail = result.status >= 400 && result.status < 500 ? details?.detail : undefined;
      setError(typeof detail === 'string' ? detail : validation?.[0] ?? 'Unable to send your enquiry. Please try again.');
      if (details?.code === 'monthly_limit_reached' || details?.code === 'active_plan_required') {
        void quota.refetch();
      }
    },
  });

  return (
    <section aria-labelledby="marketplace-enquiry-heading" className="min-w-0 space-y-4 rounded-2xl border border-border-subtle bg-white p-5 sm:p-6">
      <h2 id="marketplace-enquiry-heading" className="text-lg font-bold text-burgundy-deep">Enquire about this event</h2>
      {quota.data?.has_active_plan && (
        <div aria-live="polite" className="rounded-xl bg-blush-soft px-4 py-3 text-sm text-burgundy-deep">
          <p className="font-semibold">
            {quota.data.remaining === null ? 'Unlimited enquiries' : `${quota.data.remaining} of ${quota.data.monthly_limit} enquiries remaining`}
          </p>
          {quota.data.remaining !== null && quota.data.period_end && (
            <p className="mt-1 text-xs text-muted">Current plan period ends {subscriptionDateFormatter.format(new Date(quota.data.period_end))}</p>
          )}
        </div>
      )}
      {event.already_assigned && (
        <div className="space-y-3">
          <Alert variant="info" title={event.existing_assignment_status ? assignmentLabels[event.existing_assignment_status] : 'Already in My Events'}>
            This event is already in My Events.
          </Alert>
          {event.existing_assignment_id && (
            <Link href={APP_ROUTES.VENDOR_PROJECT_DETAIL(event.existing_assignment_id)}
              className="inline-flex rounded-md text-sm font-semibold text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-burgundy">
              Open in My Events
            </Link>
          )}
        </div>
      )}
      {quota.isPending ? (
        <Spinner className="py-4" aria-label="Loading plan allowance" />
      ) : quota.isError ? (
        <Alert title="Unable to load your plan allowance">
          <Button variant="outline" size="sm" onClick={() => { void quota.refetch(); }}>Retry</Button>
        </Alert>
      ) : !event.already_assigned && (
        !quota.data.has_active_plan ? (
          <Alert variant="info">An active partner plan is required to send an enquiry.</Alert>
        ) : quota.data.remaining === 0 ? (
          <Alert variant="info">You’ve used your enquiry allowance for this subscription period.</Alert>
        ) : (
          <EnquiryForm currency={event.currency} categories={categories} pending={submission.isPending}
            error={error} onSubmit={payload => { setError(''); setPendingPayload(payload); }} />
        )
      )}

      <ConfirmActionModal
        open={Boolean(pendingPayload)}
        variant="primary"
        title={pendingPayload?.quoted_amount ? 'Send quotation to event host?' : 'Send enquiry to event host?'}
        description={
          <>
            Are you sure you want to send your{' '}
            {pendingPayload?.quoted_amount
              ? `quotation (${event.currency} ${Number(pendingPayload.quoted_amount).toLocaleString('en-IN')})`
              : 'enquiry'}{' '}
            for <strong className="text-[#30232A]">{event.project_name}</strong>?
          </>
        }
        note={
          quota.data?.remaining !== null && quota.data?.remaining !== undefined
            ? `This will use 1 of your ${quota.data.remaining} remaining enquiries for this plan period.`
            : undefined
        }
        confirmLabel={pendingPayload?.quoted_amount ? 'Yes, Send Quotation' : 'Yes, Send Enquiry'}
        isLoading={submission.isPending}
        onCancel={() => setPendingPayload(null)}
        onConfirm={() => {
          if (pendingPayload) {
            submission.mutate(pendingPayload);
          }
        }}
      />
    </section>
  );
}

export default function EventMarketplaceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, isLoading } = useAuth();
  const isPartner = isPartnerAccount(user);
  const event = useQuery({
    queryKey: ['event-marketplace-detail', user?.id, id],
    enabled: isPartner,
    queryFn: ({ signal }) => loadMarketplaceData<MarketplaceEventDetail>(
      BFF_ENDPOINTS.EVENT_MARKETPLACE_DETAIL(id), signal, 'Unable to load event details.',
    ),
  });

  if (isLoading) return <Spinner className="py-12" aria-label="Loading your account" />;
  if (!user || !isPartner) {
    return <Alert variant="info">The Event Marketplace is available to Service Providers and Event Managers.</Alert>;
  }

  return (
    <div className="max-w-6xl space-y-5">
      <BackButton
        fallbackHref={APP_ROUTES.EVENT_MARKETPLACE}
        className="inline-flex items-center gap-2 rounded-md text-sm font-semibold text-burgundy hover:underline focus-visible:outline-2 focus-visible:outline-burgundy"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        Back
      </BackButton>
      {event.isPending ? (
        <Spinner className="py-12" aria-label="Loading event details" />
      ) : event.isError ? (
        <Alert title="Unable to load event details">
          <Button variant="outline" size="sm" onClick={() => { void event.refetch(); }}>Retry</Button>
        </Alert>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)]">
          <EventDetails event={event.data} />
          <EventEnquiryPanel
            key={`${user.id}:${event.data.id}`}
            event={event.data}
            userId={user.id}
            categories={(user.user_type === 'EVENT_MANAGER' ? user.event_manager_profile?.categories : user.vendor_profile?.categories) ?? []}
          />
        </div>
      )}
    </div>
  );
}

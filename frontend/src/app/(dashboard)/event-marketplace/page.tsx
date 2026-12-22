'use client';

import { useId, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle } from 'lucide-react';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { PartnerCategoryDropdown } from '@/features/authentication/components/PartnerCategoryDropdown';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isPartnerAccount } from '@/features/pricing/plan-routing';
import { EventCreatedDate } from '@/features/projects/components/EventCreatedDate';
import { BudgetTierBadge } from '@/features/projects/components/BudgetTierBadge';
import type { MarketplaceEvent } from '@/features/projects/types/marketplace.types';
import { bffFetch } from '@/lib/api/bff-client';
import { EVENT_CATEGORIES } from '@/lib/data/locations';

type MarketplacePage = {
  current_page: number;
  total_pages: number;
  results: MarketplaceEvent[];
};

const eventDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
const eventCategories = EVENT_CATEGORIES.map(name => ({ id: name, name }));

function EventFilters({ onApply }: { onApply: (filters: string) => void }) {
  const categoryLabelId = useId();
  const [categories, setCategories] = useState<string[]>([]);
  const [dateError, setDateError] = useState('');

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const filters = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value === 'string' && value.trim()) filters.set(name, value.trim());
    });
    for (const category of categories) filters.append('category', category);
    const dateFrom = filters.get('date_from');
    const dateTo = filters.get('date_to');
    if (dateFrom && dateTo && dateFrom > dateTo) {
      setDateError('End date must be on or after the start date.');
      return;
    }
    setDateError('');
    onApply(filters.toString());
  }

  return (
    <form
      aria-label="Filter marketplace events"
      className="space-y-4 rounded-2xl border border-border-subtle bg-white p-4 sm:p-5"
      onSubmit={applyFilters}
      onReset={() => {
        setCategories([]);
        setDateError('');
        onApply('');
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <Input name="search" type="search" label="Event name" placeholder="Search events" />
        <Input name="city" label="City" placeholder="Any city" />
        <fieldset className="min-w-0 xl:col-span-2">
          <legend id={categoryLabelId} className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-burgundy-deep/80">
            Category
          </legend>
          <PartnerCategoryDropdown
            categories={eventCategories}
            categoryLabel="categories"
            labelledBy={categoryLabelId}
            value={categories}
            onChange={setCategories}
          />
        </fieldset>
        <Input name="date_from" type="date" label="Proposed date from" onChange={() => setDateError('')} />
        <Input
          name="date_to"
          type="date"
          label="Proposed date to"
          aria-invalid={Boolean(dateError)}
          aria-describedby={dateError ? 'marketplace-date-error' : undefined}
          onChange={() => setDateError('')}
        />
      </div>
      {dateError && <p id="marketplace-date-error" role="alert" className="text-xs font-medium text-rose-600">{dateError}</p>}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">Apply filters</Button>
        <Button type="reset" size="sm" variant="ghost">Clear filters</Button>
      </div>
    </form>
  );
}

function EventCard({ event }: { event: MarketplaceEvent }) {
  const location = [event.event_city, event.event_state, event.event_country].filter(Boolean).join(', ');

  return (
    <li className="min-w-0 rounded-2xl border border-border-subtle bg-white p-5 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-40">
          <h2 className="break-words text-lg font-bold text-burgundy-deep">{event.project_name}</h2>
          {event.event_category && <p className="mt-1 text-sm text-muted">{event.event_category}</p>}
        </div>
        <EventCreatedDate createdAt={event.created_at} />
      </div>
      {event.already_assigned && (
        <span className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-semibold text-emerald-900">
          <CheckCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          Already in My Events
        </span>
      )}
      <dl className="mt-5 grid grid-cols-1 gap-x-5 gap-y-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="font-medium text-muted">Location</dt>
          <dd className="mt-0.5 break-words">{location || 'To be confirmed'}</dd>
        </div>
        <div>
          <dt className="font-medium text-muted">Proposed date</dt>
          <dd className="mt-0.5">
            {event.proposed_date
              ? <time dateTime={event.proposed_date}>{eventDate.format(new Date(event.proposed_date))}</time>
              : 'To be confirmed'}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-medium text-muted">Estimated budget</dt>
          <dd className="mt-0.5 break-words">
            <BudgetTierBadge budgetRange={event.estimated_budget_range} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-medium text-muted">Expected attendance</dt>
          <dd className="mt-0.5 break-words">{event.expected_attendance || 'To be confirmed'}</dd>
        </div>
      </dl>
      <Link
        href={APP_ROUTES.EVENT_MARKETPLACE_DETAIL(event.id)}
        className="mt-5 inline-flex items-center rounded-lg border border-burgundy/30 px-3 py-2 text-sm font-semibold text-burgundy hover:bg-blush-soft focus-visible:outline-2 focus-visible:outline-burgundy"
        aria-label={`View event details for ${event.project_name}`}
      >
        View event details
      </Link>
    </li>
  );
}

export default function EventMarketplacePage() {
  const { user, isLoading } = useAuth();
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState('');
  const isPartner = isPartnerAccount(user);
  const events = useQuery({
    queryKey: ['event-marketplace', user?.id, filters, page],
    enabled: isPartner,
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams(filters);
      query.set('page', String(page));
      const result = await bffFetch<MarketplacePage>(`${BFF_ENDPOINTS.EVENT_MARKETPLACE}?${query}`, {
        signal,
        cache: 'no-store',
      });
      if (!result.ok || !result.data) throw new Error('Unable to load marketplace events.');
      return result.data;
    },
  });

  return (
    <section aria-labelledby="event-marketplace-heading" className="space-y-6">
      <header className="border-b border-border-subtle pb-4">
        <h1 id="event-marketplace-heading" className="text-2xl font-bold tracking-tight text-burgundy-deep">
          Event Marketplace
        </h1>
      </header>

      {isPartner && <EventFilters onApply={nextFilters => {
        setFilters(nextFilters);
        setPage(1);
      }} />}

      {isLoading ? <Spinner aria-label="Loading your account" /> : !isPartner ? (
        <Alert variant="info">The Event Marketplace is available to Service Providers and Event Managers.</Alert>
      ) : events.isPending ? (
        <Spinner className="py-12" aria-label="Loading events" />
      ) : events.isError ? (
        <Alert title="Unable to load marketplace events">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => { void events.refetch(); }}>Retry</Button>
            {page > 1 && <Button size="sm" variant="ghost" onClick={() => setPage(1)}>Back to first page</Button>}
          </div>
        </Alert>
      ) : events.data.results.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border-subtle bg-white p-8 text-center text-sm text-muted">
          {filters ? 'No events match these filters.' : 'No marketplace events are available yet.'}
        </p>
      ) : (
        <>
          <ul className="grid gap-4 xl:grid-cols-2">
            {events.data.results.map(event => <EventCard key={event.id} event={event} />)}
          </ul>
          {events.data.total_pages > 1 && (
            <nav aria-label="Marketplace pages" className="flex items-center justify-center gap-3">
              <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              <span className="text-sm text-muted">Page {events.data.current_page} of {events.data.total_pages}</span>
              <Button size="sm" variant="outline" disabled={page >= events.data.total_pages} onClick={() => setPage(page + 1)}>
                Next
              </Button>
            </nav>
          )}
        </>
      )}
    </section>
  );
}

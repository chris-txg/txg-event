'use client';

import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatPricingAmount, type PartnerSubscription } from './useDashboardPricing';

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const statusLabels = {
  pending: 'Awaiting payment',
  scheduled: 'Renewal scheduled',
  active: 'Active',
  past_due: 'Payment issue',
  ended: 'Ended',
};
const pageSize = 10;

function subscriptionStatus(subscription: PartnerSubscription) {
  if (subscription.refund_requested) return 'Refund requested';
  if (subscription.checkout_cancelled_at) return 'Checkout cancelled';
  if (subscription.replacement) {
    if (subscription.replacement.kind === 'renewed') return 'Renewed';
    const action = subscription.replacement.kind === 'upgraded' ? 'Upgraded' : 'Switched';
    return `${action} to ${subscription.replacement.plan_name}`;
  }
  if (subscription.expired) return 'Expired';
  if (subscription.status === 'scheduled' && subscription.is_plan_switch) return 'Switch scheduled';
  return statusLabels[subscription.status];
}

function getStatusPillStyle(subscription: PartnerSubscription) {
  if (subscription.refund_requested || subscription.status === 'past_due') {
    return {
      pill: 'bg-rose-50 text-rose-800 border-rose-200',
      dot: 'bg-rose-500',
    };
  }
  if (subscription.checkout_cancelled_at || subscription.expired || subscription.status === 'ended') {
    return {
      pill: 'bg-[#F5EEF1] text-[#5F4B57] border-[#E3D3DA]',
      dot: 'bg-[#8C7580]',
    };
  }
  if (subscription.replacement) {
    return {
      pill: 'bg-[#FAF0F4] text-[#762D46] border-[#E6CDD7]',
      dot: 'bg-[#762D46]',
    };
  }
  if (subscription.status === 'scheduled') {
    return {
      pill: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      dot: 'bg-indigo-500',
    };
  }
  if (subscription.status === 'pending') {
    return {
      pill: 'bg-amber-50 text-amber-800 border-amber-200',
      dot: 'bg-amber-500',
    };
  }
  return {
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
  };
}

type SortColumn = 'plan' | 'price' | 'selected' | 'periodEnd' | 'status';

export function SubscriptionHistory({ subscriptions }: { subscriptions: PartnerSubscription[] }) {
  const [search, setSearch] = useState('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('selected');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const filteredSubscriptions = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const matches = subscriptions.filter((subscription) => {
      if (!term) return true;
      const periodEnd = subscription.current_period_end
        ? date.format(new Date(subscription.current_period_end))
        : '';
      const searchable = [
        subscription.plan_name,
        formatPricingAmount(subscription.price),
        date.format(new Date(subscription.created_at)),
        periodEnd,
        subscriptionStatus(subscription),
        subscription.replacement
          ? date.format(new Date(subscription.replacement.replaced_at))
          : '',
        subscription.is_test ? 'test' : '',
      ]
        .join(' ')
        .toLocaleLowerCase();
      return searchable.includes(term);
    });

    return matches.sort((a, b) => {
      let comparison = 0;
      switch (sortColumn) {
        case 'plan':
          comparison = a.plan_name.localeCompare(b.plan_name);
          break;
        case 'price':
          comparison = Number(a.price) - Number(b.price);
          break;
        case 'selected':
          comparison = Date.parse(a.created_at) - Date.parse(b.created_at);
          break;
        case 'periodEnd':
          comparison = (a.current_period_end ?? '').localeCompare(b.current_period_end ?? '');
          break;
        case 'status':
          comparison = subscriptionStatus(a).localeCompare(subscriptionStatus(b));
          break;
      }
      return sortDirection === 'asc' ? comparison : -comparison;
    });
  }, [subscriptions, search, sortColumn, sortDirection]);

  if (!subscriptions.length) return null;

  const pageCount = Math.max(1, Math.ceil(filteredSubscriptions.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageSubscriptions = filteredSubscriptions.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  );

  function sortBy(column: SortColumn) {
    if (column === sortColumn) {
      setSortDirection((direction) => (direction === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
    setPage(1);
  }

  function columnHeader(column: SortColumn, label: string) {
    const active = sortColumn === column;
    return (
      <th
        scope="col"
        aria-sort={active ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
        className="whitespace-nowrap py-3 px-4 font-bold"
      >
        <button
          type="button"
          className={`inline-flex items-center gap-1 uppercase tracking-wider text-[11px] font-bold transition-colors cursor-pointer ${
            active ? 'text-[#762D46]' : 'text-[#7A636E] hover:text-[#762D46]'
          }`}
          aria-label={
            active
              ? `${label}, sorted ${sortDirection === 'asc' ? 'ascending' : 'descending'}`
              : `Sort by ${label}`
          }
          onClick={() => sortBy(column)}
        >
          <span>{label}</span>
          {active && <span>{sortDirection === 'asc' ? '↑' : '↓'}</span>}
        </button>
      </th>
    );
  }

  return (
    <section className="workspace-card rounded-3xl overflow-hidden">
      <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#762D46] to-[#E5A93C]" />

      <div className="p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold tracking-tight text-[#2E101B]">
            Recent subscriptions
          </h2>

          <div className="relative w-full sm:max-w-xs">
            <label htmlFor="subscription-history-search" className="sr-only">
              Search subscriptions
            </label>
            <Search
              className="w-4 h-4 text-[#9C858E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="subscription-history-search"
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Search by plan, price, date, or status"
              className="w-full pl-10 pr-3.5 py-2 text-xs sm:text-sm rounded-xl border border-[#E3D1DA] bg-[#FCF8FA] text-[#2E101B] placeholder:text-[#9C8991] focus:bg-white focus:outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/15 transition-all"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#EFE2E8]">
          <table className="w-full text-left text-xs sm:text-sm text-[#2E101B]">
            <thead className="bg-[#FCF7FA] border-b border-[#EFE2E8]">
              <tr>
                {columnHeader('plan', 'Plan')}
                {columnHeader('price', 'Plan price')}
                {columnHeader('selected', 'Selected')}
                {columnHeader('periodEnd', 'Period end')}
                {columnHeader('status', 'Status')}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F3E8ED] bg-white/80">
              {pageSubscriptions.map((subscription) => {
                const pillStyle = getStatusPillStyle(subscription);
                return (
                  <tr
                    key={subscription.id}
                    className="hover:bg-[#FAF0F4]/55 transition-colors"
                  >
                    <th scope="row" className="py-3.5 px-4 font-bold text-[#2E101B]">
                      {subscription.plan_name}
                    </th>
                    <td className="whitespace-nowrap py-3.5 px-4 font-semibold tabular-nums">
                      {formatPricingAmount(subscription.price)}
                    </td>
                    <td className="whitespace-nowrap py-3.5 px-4 text-[#5F4F56] tabular-nums">
                      <time dateTime={subscription.created_at}>
                        {date.format(new Date(subscription.created_at))}
                      </time>
                    </td>
                    <td className="whitespace-nowrap py-3.5 px-4 text-[#5F4F56] tabular-nums">
                      {subscription.current_period_end ? (
                        <time dateTime={subscription.current_period_end}>
                          {date.format(new Date(subscription.current_period_end))}
                        </time>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${pillStyle.pill}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${pillStyle.dot}`} />
                        <span>
                          {subscriptionStatus(subscription)}
                          {subscription.is_test && ' (test)'}
                        </span>
                      </span>
                      {subscription.replacement && (
                        <time
                          dateTime={subscription.replacement.replaced_at}
                          className="mt-1 block text-[11px] text-[#75666D] tabular-nums"
                        >
                          {date.format(new Date(subscription.replacement.replaced_at))}
                        </time>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!pageSubscriptions.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#75666D]">
                    No subscriptions match your search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-[#6B5A62]">
          <p className="tabular-nums">
            {filteredSubscriptions.length
              ? `Showing ${(currentPage - 1) * pageSize + 1}–${Math.min(
                  currentPage * pageSize,
                  filteredSubscriptions.length
                )} of ${filteredSubscriptions.length}`
              : 'Showing 0 subscriptions'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage(currentPage - 1)}
              className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E4D1DA] hover:bg-[#FAF0F4] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Previous
            </button>
            <span className="px-2.5 py-1 rounded-xl bg-[#FCF8FA] border border-[#EFE2E8] font-semibold tabular-nums">
              Page {currentPage} of {pageCount}
            </span>
            <button
              type="button"
              disabled={currentPage >= pageCount}
              onClick={() => setPage(currentPage + 1)}
              className="px-3.5 py-1.5 rounded-xl bg-white border border-[#E4D1DA] hover:bg-[#FAF0F4] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

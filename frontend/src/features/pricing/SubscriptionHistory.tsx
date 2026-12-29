'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { formatPricingAmount, type PartnerSubscription } from './useDashboardPricing';

const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const status = { pending: 'Awaiting payment', scheduled: 'Renewal scheduled', active: 'Active', past_due: 'Payment issue', ended: 'Ended' };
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
  return status[subscription.status];
}

type SortColumn = 'plan' | 'price' | 'selected' | 'periodEnd' | 'status';

export function SubscriptionHistory({ subscriptions }: { subscriptions: PartnerSubscription[] }) {
  const [search, setSearch] = useState('');
  const [sortColumn, setSortColumn] = useState<SortColumn>('selected');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  const filteredSubscriptions = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    const matches = subscriptions.filter(subscription => {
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
        subscription.replacement ? date.format(new Date(subscription.replacement.replaced_at)) : '',
        subscription.is_test ? 'test' : '',
      ].join(' ').toLocaleLowerCase();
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
  const pageSubscriptions = filteredSubscriptions.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  function sortBy(column: SortColumn) {
    if (column === sortColumn) {
      setSortDirection(direction => direction === 'asc' ? 'desc' : 'asc');
    } else {
      setSortColumn(column);
      setSortDirection('asc');
    }
    setPage(1);
  }

  function columnHeader(column: SortColumn, label: string) {
    const active = sortColumn === column;
    return <th scope="col" aria-sort={active ? sortDirection === 'asc' ? 'ascending' : 'descending' : 'none'}
      className="whitespace-nowrap py-2 pr-4">
      <button type="button" className="font-semibold hover:text-[#421827]"
        aria-label={active ? `${label}, sorted ${sortDirection === 'asc' ? 'ascending' : 'descending'}` : `Sort by ${label}`}
        onClick={() => sortBy(column)}>
        {label}{active ? sortDirection === 'asc' ? ' ↑' : ' ↓' : ''}
      </button>
    </th>;
  }

  return <Card>
    <h2 className="text-xl font-bold text-[#421827]">Recent subscriptions</h2>
    <label className="mt-4 block max-w-sm text-sm font-medium text-[#421827]">
      Search subscriptions
      <input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }}
        placeholder="Search by plan, price, date, or status"
        className="mt-1 w-full rounded-xl border border-[#E9DDE1] px-3 py-2 font-normal text-[#421827] outline-none focus:border-[#762D46] focus:ring-2 focus:ring-[#762D46]/20" />
    </label>
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm text-[#421827]">
        <thead className="border-b border-[#F4E5EA] text-[#75666D]">
          <tr>
            {columnHeader('plan', 'Plan')}
            {columnHeader('price', 'Plan price')}
            {columnHeader('selected', 'Selected')}
            {columnHeader('periodEnd', 'Period end')}
            {columnHeader('status', 'Status')}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#F4E5EA]">
          {pageSubscriptions.map(subscription => <tr key={subscription.id}>
            <th scope="row" className="py-3 pr-4 font-medium">{subscription.plan_name}</th>
            <td className="whitespace-nowrap py-3 pr-4">{formatPricingAmount(subscription.price)}</td>
            <td className="whitespace-nowrap py-3 pr-4">
              <time dateTime={subscription.created_at}>{date.format(new Date(subscription.created_at))}</time>
            </td>
            <td className="whitespace-nowrap py-3 pr-4">{subscription.current_period_end
              ? <time dateTime={subscription.current_period_end}>{date.format(new Date(subscription.current_period_end))}</time>
              : '—'}</td>
            <td className="py-3">
              <span className={subscription.replacement ? 'font-semibold text-[#762D46]' : undefined}>
                {subscriptionStatus(subscription)}{subscription.is_test && ' (test)'}
              </span>
              {subscription.replacement && <time dateTime={subscription.replacement.replaced_at} className="mt-0.5 block text-xs text-[#75666D]">
                {date.format(new Date(subscription.replacement.replaced_at))}
              </time>}
            </td>
          </tr>)}
          {!pageSubscriptions.length && <tr>
            <td colSpan={5} className="py-6 text-center text-[#75666D]">No subscriptions match your search.</td>
          </tr>}
        </tbody>
      </table>
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-[#75666D]">
      <p>
        {filteredSubscriptions.length
          ? `Showing ${(currentPage - 1) * pageSize + 1}-${Math.min(currentPage * pageSize, filteredSubscriptions.length)} of ${filteredSubscriptions.length}`
          : 'Showing 0 subscriptions'}
      </p>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={currentPage <= 1}
          onClick={() => setPage(currentPage - 1)}>Previous</Button>
        <span>Page {currentPage} of {pageCount}</span>
        <Button type="button" size="sm" variant="outline" disabled={currentPage >= pageCount}
          onClick={() => setPage(currentPage + 1)}>Next</Button>
      </div>
    </div>
  </Card>;
}

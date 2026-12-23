'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CreditCard, IndianRupee, ReceiptText, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { resourceUrl } from '../config';
import { portalFetch, portalKeys } from '../client';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';
import type { DashboardData, DashboardRevenue, RevenueMode, RevenueSource } from '../types';
import s from '../styles/portal.module.css';

const modes = [
  { key: 'live', label: 'Live gateway', tone: s.revenueLive },
  { key: 'test', label: 'Test gateway', tone: s.revenueTest },
  { key: 'mock', label: 'Mock', tone: s.revenueMock },
  { key: 'unknown', label: 'Unknown mode', tone: s.revenueUnknown },
] as const;

const paymentStatuses = [
  { key: 'paid', label: 'Paid / successful', tone: s.revenuePaid },
  { key: 'pending', label: 'Awaiting payment', tone: s.revenuePending },
  { key: 'failed', label: 'Failed / payment issue', tone: s.revenueFailed },
] as const;

const initialFilters = { period: 'all', date_from: '', date_to: '' };

function filterQuery(filters: typeof initialFilters) {
  const params = new URLSearchParams();
  if (filters.period !== 'all') params.set('period', filters.period);
  if (filters.period === 'custom') {
    params.set('date_from', filters.date_from);
    params.set('date_to', filters.date_to);
  }
  return params.toString();
}

function money(currency: string, value: number) {
  if (!/^[A-Z]{3}$/.test(currency)) return `${currency} ${value.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);
}

function amountsFor(source: RevenueSource, currency: string) {
    const amounts: Record<RevenueMode, number> = { live: 0, test: 0, mock: 0, unknown: 0 };
    for (const item of source.amounts) {
      if (item.currency === currency) amounts[item.mode] += Number(item.amount);
    }
    return amounts;
}

function dateRangeLabel(revenue: DashboardRevenue) {
  if (!revenue.date_from || !revenue.date_to) return 'All time';
  const formatter = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'UTC' });
  const start = formatter.format(new Date(`${revenue.date_from}T00:00:00Z`));
  const end = formatter.format(new Date(`${revenue.date_to}T00:00:00Z`));
  return start === end ? start : `${start} – ${end}`;
}

export function RevenueOverview({ revenue }: { revenue: DashboardRevenue }) {
  const identity = usePortalIdentity();
  const [filters, setFilters] = useState(initialFilters);
  const [applied, setApplied] = useState(initialFilters);
  const queryString = filterQuery(applied);
  const query = useQuery({
    queryKey: [...portalKeys.scope(identity), 'dashboard-revenue', queryString],
    queryFn: ({ signal }) => portalFetch<DashboardData>(`dashboard?${queryString}`, { signal }),
    enabled: Boolean(queryString),
  });
  const data = queryString ? query.data?.revenue : revenue;

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApplied(filters);
  }

  return <section className={s.revenueSection} aria-labelledby="revenue-heading">
    <div className={s.revenueHeading}>
      <div><h2 id="revenue-heading">Revenue overview</h2><p>Recorded billing activity</p></div>
      <Link href={resourceUrl('payments')} className={s.secondaryButton}>View payments <ArrowRight size={14} /></Link>
    </div>
    <Card className={s.revenueFilterCard}>
      <form className={s.revenueFilters} onSubmit={apply} aria-label="Revenue filters">
        <label>Date range<select value={filters.period} onChange={event => setFilters({ ...filters, period: event.target.value })}>
          <option value="all">All time</option><option value="today">Today</option><option value="last_7_days">Last 7 days</option>
          <option value="last_30_days">Last 30 days</option><option value="this_month">This month</option><option value="this_year">This year</option><option value="custom">Custom dates</option>
        </select></label>
        {filters.period === 'custom' && <>
          <label>From<input type="date" value={filters.date_from} max={filters.date_to || undefined} required onChange={event => setFilters({ ...filters, date_from: event.target.value })} /></label>
          <label>To<input type="date" value={filters.date_to} min={filters.date_from || undefined} required onChange={event => setFilters({ ...filters, date_to: event.target.value })} /></label>
        </>}
        <div className={s.revenueFilterActions}>
          <button className={s.primaryButton} type="submit">Apply</button>
          <button className={s.secondaryButton} type="button" onClick={() => { setFilters(initialFilters); setApplied(initialFilters); }}>Reset</button>
        </div>
      </form>
      <p className={s.revenueNote}>Date filters use billing record creation dates.</p>
    </Card>
    {queryString && query.isPending ? <PortalLoading /> : queryString && query.isError ? <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} /> : data && <RevenueCharts revenue={data} />}
  </section>;
}

function RevenueCharts({ revenue }: { revenue: DashboardRevenue }) {
  const sources = revenue.sources;
  const currencies = [...new Set(sources.flatMap(source => source.amounts.map(amount => amount.currency)))].sort();
  if (!currencies.length) currencies.push('INR');
  const formatAmounts = (records: RevenueSource[], keys: RevenueMode[]) => currencies.map(currency => {
    const total = records.reduce((sum, source) => {
      const amounts = amountsFor(source, currency);
      return sum + keys.reduce((amount, key) => amount + amounts[key], 0);
    }, 0);
    return money(currency, total);
  }).join(' · ');
  const totals = sources.reduce((sum, source) => ({
    paid: sum.paid + source.paid,
    pending: sum.pending + source.pending,
    failed: sum.failed + source.failed,
  }), { paid: 0, pending: 0, failed: 0 });
  const highestCount = Math.max(1, ...sources.map(source => source.paid + source.pending + source.failed));
  const cards = [
    { label: 'Recorded live revenue', value: formatAmounts(sources, ['live']), context: 'Live gateway payments', Icon: IndianRupee, tone: s.burgundy },
    { label: 'Test & mock payments', value: formatAmounts(sources, ['test', 'mock']), context: 'Sandbox payment activity', Icon: CreditCard, tone: s.rose },
    { label: 'Gateway mode unknown', value: formatAmounts(sources, ['unknown']), context: 'Other recorded successful payments', Icon: Wallet, tone: s.deep },
    { label: 'Paid billing records', value: totals.paid.toLocaleString('en-IN'), context: 'Across all currencies', Icon: ReceiptText, tone: s.burgundy },
  ];

  return <>
    <p className={s.revenuePeriod} aria-live="polite">{dateRangeLabel(revenue)} · Billing records</p>
    <div className={s.revenueMetrics}>
      {cards.map(({ label, value, context, Icon, tone }) => <Card className={s.revenueMetric} key={label}>
        <span className={`${s.revenueMetricIcon} ${tone}`}><Icon size={20} aria-hidden="true" /></span>
        <h3>{label}</h3><strong>{value}</strong><p>{context}</p>
      </Card>)}
    </div>
    <div className={s.revenueCharts}>
      <Card className={s.revenueChart}>
        <h3>Revenue by source</h3><p>Recorded successful amounts</p>
        <div className={s.revenueLegend}>{modes.map(mode => <span key={mode.key}><i className={mode.tone} />{mode.label}</span>)}</div>
        {currencies.map(currency => {
          const rows = sources.map(source => {
            const amounts = amountsFor(source, currency);
            return { ...source, amounts, total: Object.values(amounts).reduce((sum, amount) => sum + amount, 0) };
          });
          const highestAmount = Math.max(1, ...rows.map(source => source.total));
          return <div key={currency} className={s.revenueCurrencyGroup}>
            {currencies.length > 1 && <h4>{currency}</h4>}
            {rows.map(source => <div className={s.revenueBarGroup} key={source.kind}>
              <div className={s.revenueBarLabel}><span>{source.label}</span><strong>{money(currency, source.total)}</strong></div>
              <div className={s.revenueBar} role="img" aria-label={`${source.label}: ${modes.map(mode => `${mode.label} ${money(currency, source.amounts[mode.key])}`).join(', ')}`}>
                {modes.map(mode => <div key={mode.key} className={mode.tone} style={{ width: `${source.amounts[mode.key] / highestAmount * 100}%` }} title={`${mode.label}: ${money(currency, source.amounts[mode.key])}`} />)}
              </div>
            </div>)}
          </div>;
        })}
      </Card>
      <Card className={s.revenueChart}>
        <h3>Payment activity</h3><p>Payment and subscription records across all currencies</p>
        <div className={s.revenueLegend}>{paymentStatuses.map(status => <span key={status.key}><i className={status.tone} />{status.label}</span>)}</div>
        {sources.map(source => <div className={s.revenueBarGroup} key={source.kind}>
          <div className={s.revenueBarLabel}><span>{source.label}</span><strong>{(source.paid + source.pending + source.failed).toLocaleString('en-IN')}</strong></div>
          <div className={s.revenueBar} role="img" aria-label={`${source.label}: ${paymentStatuses.map(status => `${status.label} ${source[status.key]}`).join(', ')}`}>
            {paymentStatuses.map(status => <div key={status.key} className={status.tone} style={{ width: `${source[status.key] / highestCount * 100}%` }} title={`${status.label}: ${source[status.key]}`} />)}
          </div>
        </div>)}
      </Card>
    </div>
    <Card className={s.card}>
      <div className={s.cardHeading}><h2>Billing breakdown</h2><span className={s.muted}>{dateRangeLabel(revenue)}</span></div>
      <div className={s.tableWrap}><table className={`${s.table} ${s.revenueTable}`}>
        <thead><tr><th>Source</th>{modes.map(mode => <th key={mode.key}>{mode.label}</th>)}{paymentStatuses.map(status => <th key={status.key}>{status.label}</th>)}</tr></thead>
        <tbody>{sources.map(source => <tr key={source.kind}>
          <td><Link href={`${resourceUrl('payments')}?kind=${source.kind}`}>{source.label}</Link></td>
          {modes.map(mode => <td key={mode.key}>{formatAmounts([source], [mode.key])}</td>)}
          {paymentStatuses.map(status => <td key={status.key}>{source[status.key].toLocaleString('en-IN')}</td>)}
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">Total</th>{modes.map(mode => <td key={mode.key}>{formatAmounts(sources, [mode.key])}</td>)}{paymentStatuses.map(status => <td key={status.key}>{totals[status.key].toLocaleString('en-IN')}</td>)}</tr></tfoot>
      </table></div>
      <p className={s.revenueNote}>Recorded live revenue uses known live gateway payments. Survey gateway mode is unknown for non-mock payments. Subscription amounts reflect recorded paid cycles; cancelled checkouts and subscriptions with refund references are excluded. A previously paid subscription can also have a payment issue.</p>
      {revenue.partner_refund_references > 0 && <p className={s.revenueNote}>Partner subscriptions with refund references: {revenue.partner_refund_references.toLocaleString('en-IN')}.</p>}
    </Card>
  </>;
}

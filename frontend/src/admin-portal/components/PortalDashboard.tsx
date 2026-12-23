'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Calendar, Shield, Store, Users } from 'lucide-react';
import { resourceUrl } from '../config';
import { portalFetch, portalKeys } from '../client';
import type { DashboardData } from '../types';
import { PortalLoading, PortalErrorMessage, usePortalIdentity } from './PortalShell';
import { RevenueOverview } from './RevenueOverview';
import s from '../styles/portal.module.css';

const accountCards = {
  users: { Icon: Shield, tone: s.burgundy },
  customers: { Icon: Users, tone: s.rose },
  'event-managers': { Icon: Calendar, tone: s.deep },
  vendors: { Icon: Store, tone: s.burgundy },
};

export function PortalDashboard() {
  const identity = usePortalIdentity();
  const query = useQuery({ queryKey: [...portalKeys.scope(identity), 'dashboard'], queryFn: ({ signal }) => portalFetch<DashboardData>('dashboard', { signal }) });
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  const { counts, recent, revenue } = query.data;
  return <>
    <div className={s.pageHeading}><h1>Dashboard</h1></div>
    <section className={s.stats} aria-label="Account statistics">
      {counts.map(card => {
        const { Icon, tone } = accountCards[card.resource];
        return <Link className={s.statCard} href={resourceUrl(card.resource)} key={card.resource}>
          <h2>{card.title}</h2>
          <div className={s.statBody}><span className={`${s.statIcon} ${tone}`}><Icon size={28} /></span><div><strong>{card.count}</strong><span>View {card.title.toLowerCase()} <ArrowRight size={13} /></span></div></div>
        </Link>;
      })}
    </section>
    {revenue && <RevenueOverview revenue={revenue} />}
    {counts.map(({ resource, title }) => {
      if (resource === 'users') return null;
      const records = recent[resource];
      return <Card className={s.card} key={resource}>
        <div className={s.cardHeading}><h2>Recent {title}</h2><Link href={resourceUrl(resource)}>View all <ArrowRight size={14} /></Link></div>
        <div className={s.tableWrap}><table className={s.table}>
          <thead><tr><th>{resource === 'customers' ? 'Name' : 'Business'}</th><th>Email</th><th>Status</th></tr></thead>
          <tbody>{records.map(item => <tr key={item.id}>
            <td><Link href={resourceUrl(resource, item.id)}>{item.name}</Link></td><td>{item.email}</td>
            <td><span className={item.is_active ? s.badgeActive : s.badgeInactive}>{item.is_active ? 'Active' : 'Inactive'}</span></td>
          </tr>)}{!records.length && <tr><td colSpan={3} className={s.empty}>No recent accounts.</td></tr>}</tbody>
        </table></div>
      </Card>;
    })}
  </>;
}

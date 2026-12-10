'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Shield, Store, Users } from 'lucide-react';
import { modules, resourceUrl } from '../config';
import { portalFetch, portalKeys } from '../client';
import type { DashboardData } from '../types';
import { PortalLoading, PortalErrorMessage, usePortalIdentity } from './PortalShell';
import s from '../styles/portal.module.css';

export function PortalDashboard() {
  const identity = usePortalIdentity();
  const query = useQuery({ queryKey: [...portalKeys.scope(identity), 'dashboard'], queryFn: ({ signal }) => portalFetch<DashboardData>('dashboard', { signal }) });
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  return <><div className={s.pageHeading}><h1>Dashboard</h1><p>Manage your administrative users, customers, and vendors.</p></div><section className={s.stats} aria-label="Account statistics">{query.data.counts.map((card, index) => { const Icon = [Shield, Users, Store][index]; return <Link className={s.statCard} href={resourceUrl(card.resource)} key={card.resource}><h2>{card.title}<span>All accounts</span></h2><div className={s.statBody}><span className={`${s.statIcon} ${[s.burgundy, s.rose, s.deep][index]}`}><Icon size={28} /></span><div><strong>{card.count}</strong><span>View {card.title.toLowerCase()} <ArrowRight size={13} /></span></div></div></Link>; })}</section>
    {(['customers', 'vendors'] as const).map(key => <Card className={s.card} key={key}><div className={s.cardHeading}><h2>Recent {key}</h2><Link href={resourceUrl(key)}>View all <ArrowRight size={14} /></Link></div><div className={s.tableWrap}><table className={s.table}><thead><tr><th>{key === 'customers' ? 'Customer' : 'Business'}</th><th>Email</th><th>Status</th></tr></thead><tbody>{query.data.recent[key].map(item => <tr key={item.id}><td><Link href={resourceUrl(key, item.id)}>{item.name}</Link></td><td>{item.email}</td><td><span className={item.is_active ? s.badgeActive : s.badgeInactive}>{item.is_active ? 'Active' : 'Inactive'}</span></td></tr>)}{!query.data.recent[key].length && <tr><td colSpan={3} className={s.empty}>No {key} yet. <Link href={`${resourceUrl(key)}/new`}>Add your first {modules.find(module => module.key === key)?.title.slice(0, -1).toLowerCase()}</Link>.</td></tr>}</tbody></table></div></Card>)}
  </>;
}

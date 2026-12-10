'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, KeyRound, Mail, MapPin, Pencil, ShieldCheck, Store, UserRound } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { portalFetch, portalKeys } from '../client';
import { resourceApi, resourceEditUrl, resourceUrl } from '../config';
import type { DetailField, EditorData, ResourceKey } from '../types';
import { DeactivateDialog } from './DeactivateDialog';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';
import s from '../styles/portal.module.css';

function Value({ field }: { field: DetailField }) {
  if (field.value === 'Not provided' || field.value === 'None assigned') return <span className={s.muted}>{field.value}</span>;
  if (field.kind === 'email') return <a href={`mailto:${encodeURIComponent(field.value)}`}>{field.value}</a>;
  if (field.kind === 'phone') {
    const number = field.value.replace(/[^+\d]/g, '');
    if (number) return <a href={`tel:${number}`}>{field.value}</a>;
  }
  if (field.kind === 'url') {
    let href: string | undefined;
    try {
      const url = new URL(field.value);
      if (url.protocol === 'https:' || url.protocol === 'http:') href = url.href;
    } catch { /* Invalid legacy URLs are shown as text. */ }
    if (href) return <a href={href} target="_blank" rel="noopener noreferrer">{field.value}</a>;
  }
  return <>{field.value}</>;
}

export function ResourceDetail({ resource, id }: { resource: ResourceKey; id: string }) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState('');
  const queryKey = [...portalKeys.scope(identity), 'editor', resource, id];
  const query = useQuery({ queryKey, queryFn: ({ signal }) => portalFetch<EditorData>(resourceApi(resource, id), { signal }) });
  const status = useMutation({
    mutationFn: (active: boolean) => portalFetch<EditorData>(`${resourceApi(resource, id)}/status`, { method: 'POST', body: JSON.stringify({ is_active: active }) }),
    onSuccess: result => {
      client.setQueryData(queryKey, result);
      setConfirming(false);
      setNotice(result.account?.is_active ? 'Account activated.' : 'Account deactivated. Its data has been retained.');
      void client.invalidateQueries({ queryKey: portalKeys.scope(identity) });
    },
  });
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  const data = query.data, account = data.account, record = data.record;
  if (!account || !record) return <PortalErrorMessage error={new Error('Account details are unavailable.')} />;
  const title = resource === 'users' ? 'User' : resource === 'customers' ? 'Customer' : 'Vendor';
  const Icon = resource === 'users' ? ShieldCheck : resource === 'vendors' ? Store : UserRound;
  const location = record.sections.flatMap(section => section.fields).filter(field => ['City', 'State', 'Country'].includes(field.label) && field.value !== 'Not provided').map(field => field.value).join(', ');
  return <>
    <div className={s.pageHeading}><h1>{title} details</h1><p>View {resource === 'users' ? 'administrative access and account information' : resource === 'customers' ? 'customer contact, profile and billing information' : 'business, contact and service information'}.</p></div>
    <p className={s.backLink}><Link href={resourceUrl(resource)}><ArrowLeft size={15} />Back to {data.title.toLowerCase()}</Link></p>
    {notice && <div className={s.success} role="status">{notice}</div>}
    {!confirming && status.error && <PortalErrorMessage error={status.error} />}
    <Card className={s.card}>
    <div className={s.recordHero}>
      <div className={s.recordIdentity}><span className={s.recordAvatar}><Icon size={30} /></span><div><span className={s.recordKind}>{record.type_label}</span><h2>{record.name}</h2><p className={s.recordUsername}>@{account.username}</p><div className={s.recordContact}><span><Mail size={14} />{account.email}</span>{location && <span><MapPin size={14} />{location}</span>}</div></div></div>
      <div className={s.recordBadges}><span className={account.is_active ? s.badgeActive : s.badgeInactive}>{account.is_active ? 'Active account' : 'Inactive account'}</span><span className={account.is_verified ? s.badgeActive : s.badgeNeutral}>{account.is_verified ? 'Email verified' : 'Email not verified'}</span></div>
    </div>
    {data.editable ? <div className={s.recordActions}>
      <Link className={s.primaryButton} href={resourceEditUrl(resource, id)}><Pencil size={15} />Edit {resource === 'users' ? 'user' : data.singular}</Link>
      <Link className={s.secondaryButton} href={`${resourceUrl(resource, id)}/password`}><KeyRound size={15} />Change password</Link>
      {data.can_change_status && <Button variant={account.is_active ? 'outline' : 'secondary'} disabled={status.isPending} onClick={() => { status.reset(); if (account.is_active) setConfirming(true); else status.mutate(true); }}>{account.is_active ? 'Deactivate account' : 'Activate account'}</Button>}
    </div> : <p className={s.recordReadOnly}>This account is read-only. Only a superuser can manage privileged accounts.</p>}
    <div className={s.recordSections}>{record.sections.map(section => <section className={s.recordSection} aria-label={section.title} key={section.title}><h2 className={s.recordSectionTitle}>{section.title}</h2><dl className={s.recordFields}>{section.fields.map(field => <div className={field.kind === 'multiline' ? s.recordFieldWide : undefined} key={field.label}><dt>{field.label}</dt><dd><Value field={field} /></dd></div>)}</dl></section>)}</div>
    </Card>
    {confirming && <DeactivateDialog name={account.username} pending={status.isPending} error={status.error} cancel={() => setConfirming(false)} confirm={() => status.mutate(false)} />}
  </>;
}

'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Plus, Search } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { APP_ROUTES } from '@/config/endpoints';
import { isSurveySetting, portalRoot, portalSections, resourceApi, resourceUrl, resourceEditUrl, type PortalSectionKey } from '../config';
import { portalFetch, portalKeys } from '../client';
import type { Choice, FieldValue } from '../types';
import { PortalErrorMessage, PortalLoading, usePortalIdentity, usePortalSession } from './PortalShell';
import { ConfirmDialog } from './ConfirmDialog';
import s from '../styles/portal.module.css';

type DetailValue = { label: string; value: string };
type SectionDetail = { title: string; sections: { title: string; fields: DetailValue[] }[] };
type SectionList = {
  title: string;
  headers: string[];
  rows: { id: string; values: string[] }[];
  filters: Choice[];
  filter_label?: string;
  date_filter_label?: string;
  extra_filters?: { name: string; label: string; choices: Choice[] }[];
  page: number;
  pages: number;
  total: number;
  can_edit?: boolean;
  summary?: DetailValue[];
};
type SettingField = { name: string; label: string; type: string; value: FieldValue; required: boolean; choices?: Choice[]; help_text?: string };
type SettingForm = { title: string; fields: SettingField[] };

const paymentKinds = [
  { value: 'survey-payments', label: 'Survey payments' },
  { value: 'host-credit-orders', label: 'Event host credit purchases' },
  { value: 'partner-subscriptions', label: 'Partner subscriptions' },
];

function DateRangeFields({ label, params }: { label: string; params: { get: (key: string) => string | null } }) {
  const [period, setPeriod] = useState(params.get('period') || 'all');
  const [from, setFrom] = useState(params.get('date_from') || '');
  const [to, setTo] = useState(params.get('date_to') || '');
  return <>
    <label className={s.sectionFilterField}>{label}<select name="period" value={period} onChange={event => setPeriod(event.target.value)}>
      <option value="all">All time</option><option value="today">Today</option><option value="last_7_days">Last 7 days</option>
      <option value="last_30_days">Last 30 days</option><option value="this_month">This month</option><option value="this_year">This year</option><option value="custom">Custom dates</option>
    </select></label>
    {period === 'custom' && <>
      <label className={s.sectionFilterField}>From<input type="date" name="date_from" required value={from} max={to || undefined} onChange={event => setFrom(event.target.value)} /></label>
      <label className={s.sectionFilterField}>To<input type="date" name="date_to" required value={to} min={from || undefined} onChange={event => setTo(event.target.value)} /></label>
    </>}
  </>;
}

export function SectionListPage({ resource }: { resource: PortalSectionKey }) {
  const identity = usePortalIdentity();
  const router = useRouter();
  const params = useSearchParams();
  const billing = resource === 'payments';
  const kind = params.get('kind') || paymentKinds[0].value;
  const search = new URLSearchParams(params.toString());
  if (billing) search.set('kind', kind);
  const searchString = search.toString();
  const base = resourceUrl(resource);
  const clearUrl = billing ? `${base}?kind=${encodeURIComponent(kind)}` : base;
  const query = useQuery({
    queryKey: [...portalKeys.scope(identity), 'section-list', resource, searchString],
    queryFn: ({ signal }) => portalFetch<SectionList>(`${resourceApi(resource)}?${searchString}`, { signal }),
    enabled: Boolean(identity),
  });

  function pageUrl(page: number) {
    const next = new URLSearchParams(searchString);
    next.set('page', String(page));
    return `${base}?${next}`;
  }
  function paymentKindUrl(value: string) {
    const next = new URLSearchParams({ kind: value });
    for (const name of ['period', 'date_from', 'date_to']) {
      const dateValue = params.get(name);
      if (dateValue) next.set(name, dateValue);
    }
    return `${base}?${next}`;
  }
  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (billing) next.set('kind', kind);
    for (const [name, value] of new FormData(event.currentTarget)) {
      if (String(value).trim()) next.set(name, String(value).trim());
    }
    router.push(`${base}?${next}`);
  }
  const data = query.data;
  const title = portalSections.find(section => section.key === resource)?.title;
  return <>
    <div className={s.pageHeading}><h1>{title}</h1>
      {billing && <p>Review billing records, payment status and subscription history.</p>}
    </div>
    {billing && <nav className={s.sectionTabs} aria-label="Billing records">{paymentKinds.map(item => <Link key={item.value} className={`${s.secondaryButton} ${kind === item.value ? s.selectedTab : ''}`} aria-current={kind === item.value ? 'page' : undefined} href={paymentKindUrl(item.value)}>{item.label}</Link>)}</nav>}
    {query.isPending ? <PortalLoading /> : query.isError ? <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} /> : data && <>
      {!!data.summary?.length && <div className={s.stats}>{data.summary.map((item, index) => <Card className={s.summaryCard} key={`${item.label}-${index}`}><h2>{item.label}</h2><strong>{item.value}</strong></Card>)}</div>}
      <Card className={s.card}>
        <div className={s.cardHeading}><h2>{data.title}<span>{data.total} records</span></h2>{data.can_edit && <Link className={s.primaryButton} href={`${base}/new`}><Plus size={16} />Add {resource === 'coupons' ? 'coupon' : 'pricing plan'}</Link>}</div>
        <form key={searchString} className={`${s.filters} ${s.sectionFilters}`} role="search" onSubmit={applyFilters}>
          <label className={`${s.searchField} ${s.sectionFilterField}`}><span>Search</span><Search size={16} /><input name="q" type="search" placeholder="Search records" defaultValue={params.get('q') ?? ''} /></label>
          {!!data.filters?.length && <label className={s.sectionFilterField}>{data.filter_label || 'Status'}<select name="filter" defaultValue={params.get('filter') ?? ''}><option value="">All</option>{data.filters.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>}
          {data.extra_filters?.map(filter => <label key={filter.name} className={s.sectionFilterField}>{filter.label}<select name={filter.name} defaultValue={params.get(filter.name) ?? ''}><option value="">All</option>{filter.choices.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>)}
          {data.date_filter_label && <DateRangeFields label={data.date_filter_label} params={params} />}
          <div className={s.sectionFilterActions}><button className={s.primaryButton} type="submit">Apply</button><Link className={s.secondaryButton} href={clearUrl}>Clear</Link></div>
        </form>
        <div className={s.tableWrap}><table className={s.table}><thead><tr>{data.headers.map(header => <th key={header}>{header}</th>)}<th>Actions</th></tr></thead>
          <tbody>{data.rows.map(row => <tr key={row.id}>{row.values.map((value, index) => <td key={index}>{value || '—'}</td>)}<td><Link href={`${resourceUrl(resource, row.id)}${searchString ? `?${searchString}` : ''}`}>View</Link>{data.can_edit && <Link className={s.editAction} href={resourceEditUrl(resource, row.id)}>Edit</Link>}</td></tr>)}
            {!data.rows.length && <tr><td className={s.empty} colSpan={data.headers.length + 1}>No matching records found.</td></tr>}
          </tbody></table></div>
        <nav className={s.pagination} aria-label="Record pages"><span>Page {data.page} of {data.pages}</span><div>{data.page > 1 && <Link className={s.secondaryButton} href={pageUrl(data.page - 1)}>Previous</Link>}{data.page < data.pages && <Link className={s.secondaryButton} href={pageUrl(data.page + 1)}>Next</Link>}</div></nav>
      </Card>
    </>}
  </>;
}

function SectionDetails({ data }: { data: SectionDetail }) {
  return <div className={s.recordSections}>{data.sections.map((section, index) => <Card className={s.card} key={`${section.title}-${index}`}>
    <h2 className={s.recordSectionTitle}>{section.title}</h2>
    <dl className={s.recordFields}>{section.fields.map((field, fieldIndex) => <div key={`${field.label}-${fieldIndex}`}><dt>{field.label}</dt><dd className={s.detailValue}>{field.value || '—'}</dd></div>)}</dl>
    {!section.fields.length && <p className={s.muted}>No records available.</p>}
  </Card>)}</div>;
}

export function SectionDetailPage({ resource, id }: { resource: PortalSectionKey; id?: string }) {
  const identity = usePortalIdentity();
  const router = useRouter();
  const params = useSearchParams();
  const kind = params.get('kind') || paymentKinds[0].value;
  const listQuery = params.toString();
  const queryString = resource === 'payments' ? `?kind=${encodeURIComponent(kind)}` : resource === 'reports' && listQuery ? `?${listQuery}` : '';
  const query = useQuery({
    queryKey: [...portalKeys.scope(identity), 'section-detail', resource, id, queryString],
    queryFn: ({ signal }) => portalFetch<SectionDetail>(`${resourceApi(resource, id)}${queryString}`, { signal }),
    enabled: Boolean(identity),
  });
  if (resource === 'reports') return <>
    <div className={s.pageHeading}><h1>Reports</h1><p>Filter account, event, survey and billing records by date.</p></div>
    <Card className={s.revenueFilterCard}>
      <form key={listQuery} className={`${s.filters} ${s.sectionFilters}`} onSubmit={event => {
        event.preventDefault();
        const search = new URLSearchParams();
        for (const [name, value] of new FormData(event.currentTarget)) {
          if (String(value).trim()) search.set(name, String(value).trim());
        }
        router.push(`${resourceUrl(resource)}?${search}`);
      }} aria-label="Report date filter">
        <DateRangeFields label="Date range" params={params} />
        <div className={s.sectionFilterActions}><button className={s.primaryButton} type="submit">Apply</button><Link href={resourceUrl(resource)} className={s.secondaryButton}>Clear</Link></div>
      </form>
      <p className={s.revenueNote}>Dates refer to record creation or response submission.</p>
    </Card>
    {query.isPending ? <PortalLoading /> : query.isError ? <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} /> : query.data && <SectionDetails data={query.data} />}
  </>;
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  return <><div className={s.pageHeading}><h1>{query.data.title}</h1></div>
    {id && <div className={`${s.backLink} ${s.actions}`}><Link href={`${resourceUrl(resource)}${listQuery ? `?${listQuery}` : queryString}`}><ArrowLeft size={15} />Back to records</Link>{isSurveySetting(resource) && <Link className={s.primaryButton} href={resourceEditUrl(resource, id)}>Edit</Link>}</div>}
    <SectionDetails data={query.data} />
  </>;
}

function SettingEditor({ resource, id, form }: { resource: PortalSectionKey; id?: string; form: SettingForm }) {
  const identity = usePortalIdentity();
  const router = useRouter();
  const client = useQueryClient();
  const [pending, setPending] = useState<Record<string, FieldValue> | null>(null);
  const save = useMutation({
    mutationFn: (values: Record<string, FieldValue>) => portalFetch<{ id: string }>(resourceApi(resource, id), { method: id ? 'PATCH' : 'POST', body: JSON.stringify(values) }),
    onSuccess: async result => {
      await client.invalidateQueries({ queryKey: portalKeys.scope(identity) });
      router.replace(resourceUrl(resource, result.id));
    },
    onError: () => setPending(null),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const values: Record<string, FieldValue> = {};
    for (const field of form.fields) {
      if (field.type === 'checkbox') values[field.name] = fields.has(field.name);
      else if (field.type === 'multiselect') values[field.name] = fields.getAll(field.name).map(String);
      else if (field.type === 'lines') values[field.name] = String(fields.get(field.name) ?? '').split('\n').map(line => line.trim()).filter(Boolean);
      else values[field.name] = String(fields.get(field.name) ?? '');
    }
    setPending(values);
  }

  return <><div className={s.pageHeading}><h1>{form.title}</h1></div>
    <Card className={s.card}><form className={s.form} onSubmit={submit}>
      {save.isError && <PortalErrorMessage error={save.error} />}
      <fieldset className={s.formSection} disabled={save.isPending}>
        <legend>Configuration</legend>
        {form.fields.map(field => <div className={s.formField} key={field.name}>
          <label className={field.type === 'checkbox' ? s.checkboxLabel : undefined} htmlFor={`setting-${field.name}`}>
            {field.type === 'checkbox' && <input id={`setting-${field.name}`} type="checkbox" name={field.name} defaultChecked={Boolean(field.value)} />}
            {field.label}{field.required && field.type !== 'checkbox' && ' *'}
          </label>
          {(field.type === 'select' || field.type === 'multiselect') && <select id={`setting-${field.name}`} name={field.name} multiple={field.type === 'multiselect'} required={field.required} defaultValue={field.value as string | string[]}>
            {field.choices?.map(choice => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
          </select>}
          {(field.type === 'textarea' || field.type === 'lines') && <textarea id={`setting-${field.name}`} name={field.name} required={field.required} defaultValue={Array.isArray(field.value) ? field.value.join('\n') : String(field.value)} />}
          {!['checkbox', 'select', 'multiselect', 'textarea', 'lines'].includes(field.type) && <input id={`setting-${field.name}`} name={field.name} type={field.type === 'decimal' ? 'number' : field.type === 'string' ? 'text' : field.type} step={field.type === 'decimal' ? '0.01' : field.type === 'datetime-local' ? '1' : undefined} required={field.required} defaultValue={String(field.value)} />}
          {field.help_text && <p className={s.help}>{field.help_text}</p>}
        </div>)}
      </fieldset>
      <div className={s.formActions}><button className={s.primaryButton} type="submit" disabled={save.isPending}>Save changes</button><Link className={s.secondaryButton} href={resourceUrl(resource, id)}>Cancel</Link></div>
    </form></Card>
    {pending && <ConfirmDialog title="Save changes?" description="Apply these settings to the available survey pricing or coupon configuration." confirmLabel="Save changes" pendingLabel="Saving…" pending={save.isPending} error={null} destructive={false} cancel={() => setPending(null)} confirm={() => save.mutate(pending)} />}
  </>;
}

export function SectionEditorPage({ resource, id }: { resource: PortalSectionKey; id?: string }) {
  const identity = usePortalIdentity();
  const query = useQuery({
    queryKey: [...portalKeys.scope(identity), 'section-form', resource, id],
    queryFn: ({ signal }) => portalFetch<SettingForm>(`${resourceApi(resource, id)}/schema`, { signal }),
    enabled: Boolean(identity),
  });
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  return <SettingEditor resource={resource} id={id} form={query.data} />;
}

export function PortalSettingsPage() {
  const session = usePortalSession();
  if (session.isPending) return <PortalLoading />;
  if (session.isError) return <PortalErrorMessage error={session.error} />;
  const user = session.data.user;
  const accountLinks = [
    { title: 'My profile', href: resourceUrl('users', user.id), description: 'View your administrator account and contact information.' },
    { title: 'Change password', href: `${portalRoot}/password`, description: 'Update the password used to sign in to the portal.' },
  ];
  const configurationLinks = [
    { title: 'Event Host Pricing', href: APP_ROUTES.ADMIN_PORTAL_HOST_PRICING, description: 'Set event credit prices and signup credits.' },
    { title: 'Partner Plans', href: APP_ROUTES.ADMIN_PORTAL_PARTNER_PLANS, description: 'Manage partner subscription pricing and features.' },
    { title: 'Services & Specialties', href: APP_ROUTES.ADMIN_PORTAL_SERVICES_AND_SPECIALTIES, description: 'Configure service provider and event manager categories.' },
    { title: 'Survey Pricing', href: resourceUrl('survey-pricing'), description: 'Manage survey publishing plans and AI credits.' },
    { title: 'Coupons', href: resourceUrl('coupons'), description: 'Manage discounts and redemption limits.' },
  ];
  return <><div className={s.pageHeading}><h1>Settings</h1><p>{user.name || user.username} · {user.is_superuser ? 'Superadmin' : 'Admin staff'}</p></div>
    <Card className={s.card}><h2 className={s.recordSectionTitle}>Account settings</h2><div className={s.settingsLinks}>{accountLinks.map(link => <Link key={link.href} href={link.href}><strong>{link.title}</strong><span>{link.description}</span></Link>)}</div></Card>
    {user.is_superuser && <Card className={s.card}><h2 className={s.recordSectionTitle}>Platform configuration</h2><div className={s.settingsLinks}>{configurationLinks.map(link => <Link key={link.href} href={link.href}><strong>{link.title}</strong><span>{link.description}</span></Link>)}</div></Card>}
  </>;
}

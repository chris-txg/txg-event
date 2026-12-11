'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { portalFetch, portalKeys } from '../client';
import { resourceApi, resourceUrl } from '../config';
import type { EditorData, ListData, ResourceKey, ResourceRow } from '../types';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';
import { RowActions } from './RowActions';
import { DeactivateDialog } from './DeactivateDialog';
import s from '../styles/portal.module.css';

export function ResourceList({ resource }: { resource: ResourceKey }) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [target, setTarget] = useState<ResourceRow | null>(null);
  const [notice, setNotice] = useState('');
  const router = useRouter();
  const params = useSearchParams();
  const search = params.toString();
  const query = useQuery({ queryKey: [...portalKeys.scope(identity), 'list', resource, search], queryFn: ({ signal }) => portalFetch<ListData>(`${resourceApi(resource)}${search ? `?${search}` : ''}`, { signal }) });
  const status = useMutation({
    mutationFn: ({ row, active }: { row: ResourceRow; active: boolean }) => portalFetch<EditorData>(`${resourceApi(resource, row.id)}/status`, { method: 'POST', body: JSON.stringify({ is_active: active }) }),
    onSuccess: (result, { row }) => {
      client.setQueryData([...portalKeys.scope(identity), 'editor', resource, row.id], result);
      setTarget(null);
      setNotice(`${row.name}: ${result.account?.is_active ? 'account activated.' : 'account deactivated. Its data has been retained.'}`);
      void client.invalidateQueries({ queryKey: portalKeys.scope(identity) });
    },
  });
  function pageUrl(page: number) { const next = new URLSearchParams(search); next.set('page', String(page)); return `${resourceUrl(resource)}?${next}`; }
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  const data = query.data;
  return <>{notice && <div className={s.success} role="status">{notice}</div>}{!target && status.error && <PortalErrorMessage error={status.error} />}<div className={s.pageHeading}><h1>{data.title}</h1><p>{resource === 'users' ? 'Superadmin and admin staff accounts.' : `${data.can_create ? 'Manage' : 'View'} ${data.title.toLowerCase()} and their login accounts.`}</p></div><Card className={s.card}><div className={s.cardHeading}><h2>{data.title}<span>{data.total} records</span></h2>{data.can_create && <Link className={s.primaryButton} href={`${resourceUrl(resource)}/new`}><Plus size={16} />Add {data.singular}</Link>}</div>
    <form key={search} className={s.filters} role="search" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); const next = new URLSearchParams(); for (const [name, value] of form) if (String(value)) next.set(name, String(value)); router.push(`${resourceUrl(resource)}?${next}`); }}>
      <label className={s.searchField}><span className={s.srOnly}>Search {data.title.toLowerCase()}</span><Search size={16} /><input name="q" type="search" placeholder={`Search ${data.title.toLowerCase()}…`} defaultValue={params.get('q') ?? ''} /></label>
      {data.filters.length > 0 && <label><span className={s.srOnly}>Type or category</span><select name="filter" defaultValue={params.get('filter') ?? ''}><option value="">All types / categories</option>{data.filters.map(choice => <option value={choice.value} key={choice.value}>{choice.label}</option>)}</select></label>}
      <label><span className={s.srOnly}>Account status</span><select name="active" defaultValue={params.get('active') ?? ''}><option value="">All accounts</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <button type="submit" className={s.primaryButton}>Apply</button><Link href={resourceUrl(resource)} className={s.secondaryButton}>Clear</Link>
    </form><div className={s.tableWrap}><table className={s.table}><thead><tr>{data.headers.map(header => <th key={header}>{header}</th>)}<th className={s.actionColumn}>Actions</th></tr></thead><tbody>{data.rows.map(row => <tr key={row.id}>{row.values.map((value, index) => <td key={index}>{value}</td>)}<td className={s.actionColumn}><RowActions resource={resource} row={row} pending={status.isPending} changeStatus={() => { status.reset(); setNotice(''); if (row.is_active) setTarget(row); else status.mutate({ row, active: true }); }} /></td></tr>)}{!data.rows.length && <tr><td colSpan={data.headers.length + 1} className={s.empty}>No matching records found.</td></tr>}</tbody></table></div><nav className={s.pagination} aria-label="Record pages"><span>Page {data.page} of {data.pages}</span><div>{data.page > 1 && <Link className={s.secondaryButton} href={pageUrl(data.page - 1)}>Previous</Link>}{data.page < data.pages && <Link className={s.secondaryButton} href={pageUrl(data.page + 1)}>Next</Link>}</div></nav>
  </Card>{target && <DeactivateDialog name={target.name} pending={status.isPending} error={status.error} cancel={() => setTarget(null)} confirm={() => status.mutate({ row: target, active: false })} />}</>;
}

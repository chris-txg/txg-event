'use client';

import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { portalFetch, portalKeys, updateAccountStatus } from '../client';
import { resourceApi, resourceUrl } from '../config';
import type { ListData, ResourceKey, ResourceRow } from '../types';
import { PortalErrorMessage, PortalLoading, usePortalIdentity } from './PortalShell';
import { RowActions } from './RowActions';
import { AccountStatusDialog } from './AccountStatusDialog';
import s from '../styles/portal.module.css';

function displayCellValue(value: string): string {
  const trimmedValue = value.trim();
  return trimmedValue === '' || trimmedValue === '?' ? '-' : value;
}

export function ResourceList({ resource }: { resource: ResourceKey }) {
  const identity = usePortalIdentity();
  const client = useQueryClient();
  const [target, setTarget] = useState<{ row: ResourceRow; active: boolean } | null>(null);
  const [notice, setNotice] = useState('');
  const router = useRouter();
  const params = useSearchParams();
  const search = params.toString();
  const query = useQuery({ queryKey: [...portalKeys.scope(identity), 'list', resource, search], queryFn: ({ signal }) => portalFetch<ListData>(`${resourceApi(resource)}${search ? `?${search}` : ''}`, { signal }) });
  const status = useMutation({
    mutationFn: ({ row, active }: { row: ResourceRow; active: boolean }) => updateAccountStatus(resource, row.id, active),
    onSuccess: (result, { row }) => {
      client.setQueryData([...portalKeys.scope(identity), 'editor', resource, row.id], result);
      setTarget(null);
      setNotice(`${row.name}: ${result.account?.is_active ? 'account activated.' : 'account deactivated. Its data has been retained.'}`);
      return client.invalidateQueries({ queryKey: portalKeys.scope(identity) });
    },
  });
  function changeStatus(row: ResourceRow, active: boolean) {
    status.reset();
    setNotice('');
    setTarget({ row, active });
  }
  function pageUrl(page: number) { const next = new URLSearchParams(search); next.set('page', String(page)); return `${resourceUrl(resource)}?${next}`; }
  if (query.isPending) return <PortalLoading />;
  if (query.isError) return <PortalErrorMessage error={query.error} retry={() => { void query.refetch(); }} />;
  const data = query.data;
  return <>{notice && <div className={s.success} role="status">{notice}</div>}<div className={s.pageHeading}><h1>{data.title}</h1><p>{resource === 'users' ? 'Superadmin and admin staff accounts.' : `${data.can_create ? 'Manage' : 'View'} ${data.title.toLowerCase()} and their login accounts.`}</p></div><Card className={s.card}><div className={s.cardHeading}><h2>{data.title}<span>{data.total} records</span></h2>{data.can_create && <Link className={s.primaryButton} href={`${resourceUrl(resource)}/new`}><Plus size={16} />Add {data.singular}</Link>}</div>
    <form key={search} className={s.filters} role="search" onSubmit={event => { event.preventDefault(); const form = new FormData(event.currentTarget); const next = new URLSearchParams(); for (const [name, value] of form) if (String(value)) next.set(name, String(value)); router.push(`${resourceUrl(resource)}?${next}`); }}>
      <label className={s.searchField}><span className={s.srOnly}>Search {data.title.toLowerCase()}</span><Search size={16} /><input name="q" type="search" placeholder={`Search ${data.title.toLowerCase()}…`} defaultValue={params.get('q') ?? ''} /></label>
      {data.filters.length > 0 && <label><span className={s.srOnly}>Type or category</span><select name="filter" defaultValue={params.get('filter') ?? ''}><option value="">All types / categories</option>{data.filters.map(choice => <option value={choice.value} key={choice.value}>{choice.label}</option>)}</select></label>}
      <label><span className={s.srOnly}>Account status</span><select name="active" defaultValue={params.get('active') ?? ''}><option value="">All accounts</option><option value="true">Active</option><option value="false">Inactive</option></select></label>
      <button type="submit" className={s.primaryButton}>Apply</button><Link href={resourceUrl(resource)} className={s.secondaryButton}>Clear</Link>
    </form><div className={s.tableWrap}><table className={s.table}><thead><tr>{data.headers.map(header => <th key={header}>{header}</th>)}<th className={s.actionColumn}>Actions</th></tr></thead><tbody>{data.rows.map(row => <tr key={row.id}>{row.values.map((value, index) => <td key={index}>{displayCellValue(value)}</td>)}<td className={s.actionColumn}><RowActions resource={resource} row={row} pending={status.isPending} changeStatus={active => changeStatus(row, active)} /></td></tr>)}{!data.rows.length && <tr><td colSpan={data.headers.length + 1} className={s.empty}>No matching records found.</td></tr>}</tbody></table></div><nav className={s.pagination} aria-label="Record pages"><span>Page {data.page} of {data.pages}</span><div>{data.page > 1 && <Link className={s.secondaryButton} href={pageUrl(data.page - 1)}>Previous</Link>}{data.page < data.pages && <Link className={s.secondaryButton} href={pageUrl(data.page + 1)}>Next</Link>}</div></nav>
  </Card>{target && <AccountStatusDialog name={target.row.name} active={target.active} pending={status.isPending} error={status.error} cancel={() => setTarget(null)} confirm={() => status.mutate(target)} />}</>;
}

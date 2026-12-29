'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { useMutation, useQuery } from '@tanstack/react-query';
import { portalFetch, portalKeys } from '../client';
import { portalRoot, resourceApi, resourceUrl } from '../config';
import type { EditorData, ResourceKey } from '../types';
import { PortalErrorMessage, PortalLoading, usePortalSession, usePortalIdentity } from './PortalShell';
import { ConfirmDialog } from './ConfirmDialog';
import s from '../styles/portal.module.css';

export function PasswordPage({ resource, id }: { resource?: ResourceKey; id?: string }) {
  const identity = usePortalIdentity();
  const session = usePortalSession();
  const target = useQuery({ queryKey: [...portalKeys.scope(identity), 'editor', resource, id], queryFn: ({ signal }) => portalFetch<EditorData>(resourceApi(resource!, id), { signal }), enabled: Boolean(resource && id) });
  const [values, setValues] = useState({ old_password: '', new_password1: '', new_password2: '' });
  const [confirmSave, setConfirmSave] = useState(false);
  const change = useMutation({
    mutationFn: () => portalFetch(resource ? `${resourceApi(resource, id)}/password` : 'password', { method: 'POST', body: JSON.stringify(values) }),
    onSuccess: () => {
      setConfirmSave(false);
      setValues({ old_password: '', new_password1: '', new_password2: '' });
    },
    onError: () => {
      setConfirmSave(false);
    },
  });
  if (resource && target.isPending) return <PortalLoading />;
  if (resource && target.isError) return <PortalErrorMessage error={target.error} />;
  const own = !resource || session.data?.user.id === target.data?.account?.id;
  const back = resource ? resourceUrl(resource, id) : portalRoot;
  const targetUsername = target.data?.account?.username ?? session.data?.user.username;
  return <><div className={s.pageHeading}><h1>Change password</h1><p>{targetUsername}</p></div><Card className={s.card}>{change.isSuccess && <div className={s.success} role="status">Password changed successfully.</div>}{change.error && <div className={s.error} role="alert">{change.error.message}</div>}<form className={s.form} onSubmit={event => { event.preventDefault(); setConfirmSave(true); }}>{(own ? ['old_password', 'new_password1', 'new_password2'] as const : ['new_password1', 'new_password2'] as const).map(name => <label className={s.field} key={name}>{name === 'old_password' ? 'Current password' : name === 'new_password1' ? 'New password' : 'Confirm new password'}<input name={name} type="password" autoComplete={name === 'old_password' ? 'current-password' : 'new-password'} required value={values[name]} onChange={event => setValues(current => ({ ...current, [name]: event.target.value }))} /></label>)}<div className={s.formActions}><button className={s.primaryButton} type="submit" disabled={change.isPending}>{change.isPending ? 'Saving…' : 'Save password'}</button><Link className={s.secondaryButton} href={back}>Back</Link></div></form></Card>
    {confirmSave && <ConfirmDialog
      title="Save new password?"
      description={`Are you sure you want to change the password for ${targetUsername || 'this account'}?`}
      confirmLabel="Save password"
      pendingLabel="Saving…"
      pending={change.isPending}
      error={null}
      destructive={false}
      cancel={() => setConfirmSave(false)}
      confirm={() => change.mutate()}
    />}
  </>;
}

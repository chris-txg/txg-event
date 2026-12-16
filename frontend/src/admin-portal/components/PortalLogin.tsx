'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Calendar, Lock, User, ArrowRight } from 'lucide-react';
import { Card, CardHeader, CardDescription } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Alert } from '@/components/ui/Alert';
import { useRouter } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { portalLogin, portalRoot } from '../config';
import { PortalError, portalFetch, portalKeys } from '../client';
import type { PortalUser } from '../types';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isEmailVerificationRequired } from '@/features/authentication/utils/error-handler';
import { resetSessionQueries } from '@/admin-portal/session-cache';
import { usePortalSession } from './PortalShell';
import { APP_ROUTES } from '@/config/endpoints';
import s from '../styles/portal.module.css';

export function PortalLogin() {
  const router = useRouter();
  const client = useQueryClient();
  const session = usePortalSession();
  const { setUser } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  useEffect(() => { if (session.data) router.replace(portalRoot); }, [session.data, router]);
  const login = useMutation({
    mutationFn: () => portalFetch<{ user: PortalUser }>('login', { method: 'POST', body: JSON.stringify({ username, password }) }),
    onMutate: () => client.cancelQueries(),
    onSuccess: async data => {
      await resetSessionQueries(client);
      setUser(data.user);
      client.setQueryData(portalKeys.session, data);
      router.replace(portalRoot);
      router.refresh();
    },
  });
  const errorPayload = login.error instanceof PortalError ? login.error.payload : null;
  const verificationRequired = isEmailVerificationRequired(errorPayload);
  return <Card className={s.loginCard}>
    <Link href={portalLogin} className={s.loginBrand}><span className={s.brandMark}><Calendar size={20} /></span><strong>Event Manager</strong></Link>
    <CardHeader><h1>Admin sign in</h1><CardDescription>Sign in with your superadmin or admin staff account.</CardDescription></CardHeader>
    <form className={s.form} onSubmit={event => { event.preventDefault(); login.mutate(); }}>
      {login.error && (
        <Alert variant="error" title="Sign in failed">
          {login.error.message}
          {verificationRequired && <> <Link href={APP_ROUTES.RESEND_VERIFICATION} className="underline">Resend verification link</Link></>}
        </Alert>
      )}
      <div className={s.loginField}><Input id="admin-username" label="Username" name="username" autoComplete="username" required value={username} onChange={event => setUsername(event.target.value)} startIcon={<User size={16} />} /></div>
      <div className={s.loginField}><Input id="admin-password" label="Password" name="password" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} showPasswordToggle startIcon={<Lock size={16} />} /></div>
      <Button className="w-full" size="lg" type="submit" isLoading={login.isPending}>Sign in<ArrowRight size={16} /></Button>
    </form><p className={s.loginNote}><Link href={portalLogin}>Back to account sign in</Link></p>
  </Card>;
}

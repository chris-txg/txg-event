'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch } from '@/lib/api/bff-client';

export function VerifyEmailForm() {
  const params = useSearchParams();
  const uid = params.get('uid');
  const token = params.get('token');
  const hasLink = Boolean(uid && token);
  const [email, setEmail] = useState('');
  const [verifiedMessage, setVerifiedMessage] = useState('');
  const [resendMessage, setResendMessage] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<'verify' | 'resend' | null>(null);

  async function verifyEmail() {
    setError('');
    setPending('verify');
    const result = await bffFetch<{ message: string }>(BFF_ENDPOINTS.AUTH.VERIFY_EMAIL, {
      method: 'POST',
      body: JSON.stringify({ uid, token }),
    });
    setPending(null);
    if (result.ok && result.data) {
      setVerifiedMessage(result.data.message);
    } else {
      setError(result.status === 400
        ? 'This link is invalid, expired, or already used. You can request a new link below.'
        : 'Unable to verify your email right now. Please try again.');
    }
  }

  async function resendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setResendMessage('');
    setPending('resend');
    const result = await bffFetch<{ message: string }>(BFF_ENDPOINTS.AUTH.RESEND_VERIFICATION, {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    setPending(null);
    if (result.ok && result.data) {
      setResendMessage(result.data.message);
    } else {
      setError('Unable to send a verification link right now. Please try again.');
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>{verifiedMessage ? 'Email verified' : hasLink ? 'Verify your email' : 'Check your inbox'}</CardTitle>
        <CardDescription>
          {verifiedMessage || (hasLink
            ? 'Confirm your email address to finish setting up your account.'
            : 'Open the verification email to activate your account. Check your spam folder if it has not arrived.')}
        </CardDescription>
      </CardHeader>
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {!verifiedMessage && (
          <>
            {hasLink && (
              <Button type="button" onClick={verifyEmail} disabled={pending !== null} isLoading={pending === 'verify'}>
                Verify email
              </Button>
            )}
            <form onSubmit={resendLink} className="space-y-3">
              {resendMessage && <Alert variant="info">{resendMessage}</Alert>}
              <Input label="Account email" type="email" autoComplete="email" required value={email} onChange={event => setEmail(event.target.value)} />
              <Button type="submit" variant="outline" disabled={pending !== null} isLoading={pending === 'resend'}>
                Resend verification link
              </Button>
            </form>
          </>
        )}
        <Link href={APP_ROUTES.LOGIN} className="inline-block font-medium underline">Go to sign in</Link>
      </div>
    </Card>
  );
}

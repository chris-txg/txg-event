'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch } from '@/lib/api/bff-client';

export function VerifyEmailForm() {
  const params = useSearchParams();
  const uid = params.get('uid');
  const token = params.get('token');
  const hasLink = Boolean(uid && token);
  const [verifiedMessage, setVerifiedMessage] = useState('');
  const [error, setError] = useState<{ message: string; invalidLink: boolean } | null>(null);
  const [pending, setPending] = useState(false);

  async function verifyEmail() {
    setError(null);
    setPending(true);
    const result = await bffFetch<{ message: string }>(BFF_ENDPOINTS.AUTH.VERIFY_EMAIL, {
      method: 'POST',
      body: JSON.stringify({ uid, token }),
    });
    setPending(false);
    if (result.ok && result.data) {
      setVerifiedMessage(result.data.message);
    } else {
      const invalidLink = result.status === 400;
      setError({
        invalidLink,
        message: invalidLink ? 'This link is invalid or expired.' : 'Unable to verify your email right now. Please try again.',
      });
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
        {error && <Alert variant="error">{error.message}</Alert>}
        {verifiedMessage && (
          <Link href={APP_ROUTES.LOGIN} className="inline-block font-medium underline">Go to sign in</Link>
        )}
        {hasLink && !verifiedMessage && !error?.invalidLink && (
          <Button type="button" onClick={verifyEmail} disabled={pending} isLoading={pending}>
            Verify email
          </Button>
        )}
        {(!hasLink || error?.invalidLink) && (
          <Link href={APP_ROUTES.RESEND_VERIFICATION} className="inline-block font-medium underline">Request a verification link</Link>
        )}
      </div>
    </Card>
  );
}

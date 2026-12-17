'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader, CardTitle } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { APP_ROUTES, BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch } from '@/lib/api/bff-client';

type ResendResult = {
  message: string;
  status: 'requested' | 'sent' | 'already_sent' | 'already_verified';
};

export function ResendVerificationForm() {
  const [result, setResult] = useState<(ResendResult & { dismissed?: boolean }) | null>(null);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!result || result.dismissed) return;
    const timeout = window.setTimeout(() => {
      setResult(current => current === result ? { ...result, dismissed: true } : current);
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [result]);

  async function resendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = fields.get('email');
    const password = fields.get('password');

    setError('');
    setResult(null);
    setPending(true);
    const response = await bffFetch<ResendResult>(BFF_ENDPOINTS.AUTH.RESEND_VERIFICATION, {
      method: 'POST',
      body: JSON.stringify({ email, password: password || undefined }),
    });
    setPending(false);
    if (response.ok && response.data) {
      (form.elements.namedItem('password') as HTMLInputElement).value = '';
      setResult(response.data);
    } else {
      setError(response.status === 400
        ? 'Check your email address and password, then try again.'
        : 'Unable to send a verification email right now. Please try again.');
    }
  }

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>Resend verification link</CardTitle>
      </CardHeader>
      <div className="space-y-4">
        {error && <Alert variant="error">{error}</Alert>}
        {result && !result.dismissed && (
          <Alert variant={result.status === 'sent' ? 'success' : 'info'}>{result.message}</Alert>
        )}
        {result?.status !== 'already_verified' && (
          <form onSubmit={resendLink} className="space-y-3">
            <Input label="Account email" name="email" type="email" autoComplete="email" required disabled={pending} />
            <Input
              label="Account password (optional)"
              name="password"
              type="password"
              autoComplete="current-password"
              helperText="Enter your password to check your verification status or confirm that an email was sent."
              disabled={pending}
              showPasswordToggle
            />
            <Button type="submit" disabled={pending} isLoading={pending}>
              Resend verification link
            </Button>
          </form>
        )}
        <Link href={APP_ROUTES.LOGIN} className="inline-block font-medium underline">Go to sign in</Link>
      </div>
    </Card>
  );
}

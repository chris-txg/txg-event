import { Suspense } from 'react';
import type { Metadata } from 'next';
import { VerifyEmailForm } from '@/features/authentication/forms/VerifyEmailForm';

export const metadata: Metadata = {
  title: 'Verify Your Email — Event Manager',
  description: 'Verify your email to activate your Event Manager account.',
  referrer: 'no-referrer',
};

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<p role="status">Loading email verification…</p>}>
      <VerifyEmailForm />
    </Suspense>
  );
}

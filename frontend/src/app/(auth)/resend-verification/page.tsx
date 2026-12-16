import type { Metadata } from 'next';
import { ResendVerificationForm } from '@/features/authentication/forms/ResendVerificationForm';

export const metadata: Metadata = {
  title: 'Resend Verification Link | Event Manager',
  description: 'Request an email verification link for your Event Manager account.',
};

export default function ResendVerificationPage() {
  return <ResendVerificationForm />;
}

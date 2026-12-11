import type { Metadata } from 'next';
import { PartnerRegisterForm } from '@/features/authentication/forms/VendorRegisterForm';

export const metadata: Metadata = {
  title: 'Event Manager Registration',
  description: 'Register to plan and coordinate client events.',
};

export default function EventManagerRegisterPage() {
  return <PartnerRegisterForm userType="EVENT_MANAGER" />;
}

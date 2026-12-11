import React from 'react';
import { Metadata } from 'next';
import { PartnerRegisterForm } from '@/features/authentication/forms/VendorRegisterForm';

export const metadata: Metadata = {
  title: 'Service Provider Registration',
  description: 'Register as an event service provider.',
};

export default function VendorRegisterPage() {
  return <PartnerRegisterForm userType="VENDOR" />;
}

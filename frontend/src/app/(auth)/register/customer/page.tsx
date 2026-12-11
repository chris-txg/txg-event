import React from 'react';
import { Metadata } from 'next';
import { CustomerRegisterContainer } from '@/features/authentication/forms/CustomerRegisterContainer';

export const metadata: Metadata = {
  title: 'Host Registration',
  description: 'Register as an Event Host.',
};

export default function CustomerRegisterPage() {
  return <CustomerRegisterContainer />;
}

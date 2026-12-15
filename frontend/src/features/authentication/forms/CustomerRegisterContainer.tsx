'use client';

import Link from 'next/link';
import { Card, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card';
import { HostRegisterForm } from '@/features/authentication/forms/HostRegisterForm';
import { formatSignupPrice, useSignupOptions } from '@/features/authentication/services/useSignupOptions';

export function CustomerRegisterContainer() {
  const { data } = useSignupOptions();

  return (
    <Card className="w-full">
      <CardHeader className="mb-4">
        <CardTitle>Create Event Host Account</CardTitle>
        <CardDescription>
          Plan events with verified vendors and automated budgeting
        </CardDescription>
      </CardHeader>

      {data && <p className="mb-4 rounded-xl bg-[#F4E5EA]/60 p-3 text-sm text-[#421827]">
        Get {data.host_pricing.signup_credits} signup credits, one per event. After the credits are used, additional events are priced at {formatSignupPrice(data.host_pricing.event_price)} each. Test mode is active, so no money is charged.
      </p>}

      <HostRegisterForm />

      <div className="pt-5 mt-5 text-center text-xs text-stone-500 border-t border-stone-100">
        Already have an account?{' '}
        <Link
          href="/login"
          className="font-bold text-[#762D46] hover:text-[#A84A63] underline underline-offset-4 transition-colors"
        >
          Sign in here
        </Link>
      </div>
    </Card>
  );
}

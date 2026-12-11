import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Spinner } from '@/components/ui/Spinner';
import { ChoosePartnerPlan } from '@/features/pricing/ChoosePartnerPlan';

export const metadata: Metadata = { title: 'Choose a Partner Plan' };

export default function ChoosePlanPage() {
  return <Suspense fallback={<div className="grid min-h-screen place-items-center"><Spinner aria-label="Loading partner plans" /></div>}>
    <ChoosePartnerPlan />
  </Suspense>;
}

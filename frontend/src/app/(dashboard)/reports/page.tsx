'use client';

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';

function ReportsRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const surveyId = searchParams.get('surveyId');

  useEffect(() => {
    const target = surveyId
      ? `/surveys?tab=reports&surveyId=${encodeURIComponent(surveyId)}`
      : '/surveys?tab=reports';
    router.replace(target);
  }, [router, surveyId]);

  return (
    <div className="py-24 flex flex-col items-center justify-center space-y-3">
      <Spinner size="lg" />
      <p className="text-xs font-medium text-stone-500">Redirecting to Reports...</p>
    </div>
  );
}

export default function ReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="py-24 flex flex-col items-center justify-center space-y-3">
          <Spinner size="lg" />
        </div>
      }
    >
      <ReportsRedirectContent />
    </Suspense>
  );
}

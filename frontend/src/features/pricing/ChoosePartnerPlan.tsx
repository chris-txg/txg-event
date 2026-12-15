'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { isAdminPortalUser } from '@/admin-portal/login-routing';
import { Alert } from '@/components/ui/Alert';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { APP_ROUTES } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { PartnerPlanPicker } from './PartnerPlanPicker';
import { choosePlanPath, isPartnerAccount, partnerWorkspaceDestination } from './plan-routing';
import { hasValidPartnerPlan, useDashboardPricing } from './useDashboardPricing';

export function ChoosePartnerPlan() {
  const { user, isLoading, isError, refreshSession, logout } = useAuth();
  const router = useRouter();
  const returnTo = useSearchParams().get('returnTo');
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const isAdmin = isAdminPortalUser(user);
  const isPartner = !isAdmin && isPartnerAccount(user);
  const pricing = useDashboardPricing(isPartner);
  const hasPlan = pricing.isSuccess && hasValidPartnerPlan(pricing.data);
  const partnerPricing = pricing.data?.kind !== 'host' ? pricing.data : undefined;

  useEffect(() => {
    if (isLoading || signingOut || (isError && !user)) return;
    if (!user) {
      router.replace(`${APP_ROUTES.LOGIN}?${new URLSearchParams({ redirect: choosePlanPath(returnTo) })}`);
    } else if (isAdmin) {
      router.replace(APP_ROUTES.ADMIN_PORTAL);
    } else if (!isPartner) {
      router.replace(APP_ROUTES.SERVICES);
    } else if (hasPlan) {
      router.replace(partnerWorkspaceDestination(returnTo));
    }
  }, [isLoading, isError, signingOut, user, isAdmin, isPartner, hasPlan, returnTo, router]);

  async function signOut() {
    setSignOutError(false);
    setSigningOut(true);
    try {
      await logout();
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  if (isError && !user && !isLoading) {
    return <main className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <Alert title="Unable to load your session">
        <Button type="button" variant="outline" size="sm" onClick={() => { void refreshSession(); }}>Try again</Button>
      </Alert>
    </main>;
  }

  if (isLoading || !user || !isPartner || hasPlan) {
    return <div className="grid min-h-screen place-items-center"><Spinner aria-label="Loading your account" /></div>;
  }

  const roleLabel = user.user_type === 'EVENT_MANAGER' ? 'Event Manager' : 'Service Provider';
  return <div className="min-h-screen bg-[#FBF7F8]">
    <header className="border-b border-[#E9DDE1] bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
        <span className="font-semibold text-[#421827]">Event Manager</span>
        <Button type="button" size="sm" variant="outline" isLoading={signingOut} onClick={() => { void signOut(); }}>
          {signingOut ? 'Signing out…' : 'Sign out'}
        </Button>
      </div>
    </header>
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-[#30232A]">Choose your {roleLabel} plan</h1>
        <p className="mt-2 text-sm text-[#75666D]">Activate a plan to open your workspace.</p>
        <Link href={APP_ROUTES.PRICING} className="mt-2 inline-block text-sm font-medium text-[#762D46] underline">
          View pricing and subscriptions
        </Link>
      </div>
      {signOutError && <Alert title="Unable to sign out">Please try again.</Alert>}
      {pricing.isPending && <Spinner className="py-8" aria-label="Loading partner plans" />}
      {(pricing.isError || (pricing.isSuccess && !partnerPricing)) && <Alert title="Unable to load plans">
        <Button type="button" variant="outline" size="sm" onClick={() => { void pricing.refetch(); }}>Try again</Button>
      </Alert>}
      {!signingOut && pricing.isSuccess && partnerPricing && <PartnerPlanPicker pricing={partnerPricing} />}
    </main>
  </div>;
}

'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isAdminPortalUser } from '@/admin-portal/login-routing';
import { APP_ROUTES } from '@/config/endpoints';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { DashboardSidebar } from '@/components/layout/DashboardSidebar';
import { choosePlanPath, isPartnerAccount } from '@/features/pricing/plan-routing';
import { hasValidPartnerPlan, useDashboardPricing } from '@/features/pricing/useDashboardPricing';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAdmin = isAdminPortalUser(user);
  const needsSubscription = pathname !== APP_ROUTES.PRICING && !isAdmin && isPartnerAccount(user);
  const pricing = useDashboardPricing(needsSubscription);
  const subscriptionBlocked = needsSubscription && !(pricing.isSuccess && hasValidPartnerPlan(pricing.data));

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace(APP_ROUTES.LOGIN);
    } else if (isAdmin) {
      router.replace(APP_ROUTES.ADMIN_PORTAL);
    } else if (subscriptionBlocked && !pricing.isPending) {
      router.replace(choosePlanPath(`${pathname}${window.location.search}`));
    }
  }, [user, isLoading, isAdmin, subscriptionBlocked, pricing.isPending, pathname, router]);

  if (isLoading || !user || isAdmin || subscriptionBlocked) {
    return <div className="grid min-h-screen place-items-center"><Spinner aria-label="Loading your workspace" /></div>;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FBF7F8]">
      <DashboardHeader onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)} />
      <div className="flex flex-1">
        <Suspense fallback={<aside className="hidden lg:flex w-64 bg-[#421827] border-r border-[#5C2337] min-h-[calc(100vh-57px)] shrink-0" />}>
          <DashboardSidebar isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
        </Suspense>
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center"><Spinner aria-label="Loading your workspace" /></div>}>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </Suspense>
  );
}

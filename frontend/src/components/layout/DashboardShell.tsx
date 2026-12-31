'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { isAdminPortalUser } from '@/admin-portal/login-routing';
import { APP_ROUTES } from '@/config/endpoints';
import { DashboardHeader } from '@/components/layout/DashboardHeader';
import { DashboardSidebar } from '@/components/layout/DashboardSidebar';
import { choosePlanPath, isPartnerAccount } from '@/features/pricing/plan-routing';
import { hasValidPartnerPlan, useDashboardPricing } from '@/features/pricing/useDashboardPricing';
import { useInquiryRealtime } from '@/features/vendors/hooks/useInquiryRealtime';

function DashboardShellContent({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAdmin = isAdminPortalUser(user);
  const needsSubscription = !isAdmin && isPartnerAccount(user);
  const pricing = useDashboardPricing(needsSubscription);
  const subscription = pricing.data?.kind !== 'host' ? pricing.data?.current_subscription : null;
  const subscriptionBlocked =
    needsSubscription && !hasValidPartnerPlan(pricing.data);

  useEffect(() => {
    if (subscription?.id) {
      void queryClient.invalidateQueries({ queryKey: ['event-marketplace-quota', user?.id] });
    }
  }, [queryClient, subscription?.id, subscription?.current_period_end, user?.id]);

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

  const isGated = isLoading || !user || isAdmin || subscriptionBlocked;
  useInquiryRealtime(!isGated && user?.user_type !== 'PARTICIPANT' ? user?.id : undefined);

  return (
    <>
      {isGated && (
        <div className="grid min-h-screen place-items-center">
          <Spinner aria-label="Loading your workspace" />
        </div>
      )}
      <div
        aria-hidden={isGated}
        className={isGated ? 'hidden' : 'h-screen overflow-hidden flex flex-col bg-[#FBF7F8]'}
      >
        <DashboardHeader onToggleMobileMenu={() => setMobileMenuOpen((prev) => !prev)} />
        <div className="flex flex-1 min-h-0 overflow-hidden">
          <Suspense
            fallback={
              <aside className="hidden lg:flex w-64 sidebar-botanical-shell border-r border-[#5C2337] h-full shrink-0" />
            }
          >
            <DashboardSidebar isOpen={mobileMenuOpen} onClose={() => setMobileMenuOpen(false)} />
          </Suspense>
          <main className="flex-1 p-4 sm:p-6 lg:p-8 w-full min-w-0 overflow-y-auto">
            {children}
          </main>
        </div>
      </div>
    </>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="grid min-h-screen place-items-center">
          <Spinner aria-label="Loading your workspace" />
        </div>
      }
    >
      <DashboardShellContent>{children}</DashboardShellContent>
    </Suspense>
  );
}

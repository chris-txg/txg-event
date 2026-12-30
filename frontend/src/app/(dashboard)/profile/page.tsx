'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { ProfileHeader } from '@/features/profile/components/ProfileHeader';
import { CustomerProfileCard } from '@/features/profile/components/CustomerProfileCard';
import { PartnerBusinessProfileEditor } from '@/features/profile/components/PartnerBusinessProfileEditor';
import { ChangePasswordForm } from '@/features/profile/components/ChangePasswordForm';
import { VendorReviewsSection } from '@/features/vendors/components/VendorReviewsSection';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { User as UserIcon } from 'lucide-react';

export default function ProfilePage() {
  const { user, isLoading, logout, refreshSession } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (isLoading) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] relative flex items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
        />
        <div className="relative z-10 flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-[#6B5A62] font-medium">Loading your profile...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] relative flex flex-col items-center justify-center">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
        />
        <div className="relative z-10 w-full max-w-md p-8 rounded-3xl profile-glass-card text-center">
          <div className="w-12 h-12 rounded-2xl bg-[#F4E5EA] text-[#762D46] grid place-items-center mx-auto mb-4">
            <UserIcon className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-bold text-[#421827] mb-2">Session Required</h2>
          <p className="text-xs text-stone-500 mb-6">
            Please sign in to view and manage your account settings.
          </p>
          <Link href="/login" className="block">
            <Button variant="primary" size="md" className="w-full">
              <span>Go to Sign In</span>
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const isManager = user.user_type === 'EVENT_MANAGER';
  const partnerProfile = isManager ? user.event_manager_profile : user.vendor_profile;
  const isHostOnlyLayout = Boolean(user.customer_profile) && !partnerProfile;

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] relative">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <div className="relative z-10 max-w-5xl mx-auto py-2 sm:py-4 space-y-6">
        {/* Profile Hero Header */}
        <ProfileHeader
          user={user}
          onLogout={handleLogout}
          isLoggingOut={isLoggingOut}
        />

        {isHostOnlyLayout && user.customer_profile ? (
          /* Equal-height 5/12 + 7/12 spread for Event Hosts */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-5">
              <CustomerProfileCard
                profile={user.customer_profile}
                onProfileUpdated={refreshSession}
              />
            </div>
            <div className="lg:col-span-7">
              <ChangePasswordForm />
            </div>
          </div>
        ) : (
          /* Clean vertical flow for Partners & other account roles */
          <div className="space-y-6">
            {user.customer_profile && (
              <CustomerProfileCard
                profile={user.customer_profile}
                onProfileUpdated={refreshSession}
              />
            )}

            {partnerProfile && (
              <>
                <PartnerBusinessProfileEditor
                  profile={partnerProfile}
                  audience={isManager ? 'event_managers' : 'service_providers'}
                  onProfileUpdated={refreshSession}
                />
                <VendorReviewsSection vendorId={partnerProfile.id} />
              </>
            )}

            <ChangePasswordForm />
          </div>
        )}
      </div>
    </div>
  );
}

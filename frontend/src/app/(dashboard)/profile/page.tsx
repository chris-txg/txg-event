'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { ProfileHeader } from '@/features/profile/components/ProfileHeader';
import { CustomerProfileCard } from '@/features/profile/components/CustomerProfileCard';
import { VendorProfileCard } from '@/features/profile/components/VendorProfileCard';
import { PartnerBusinessProfileEditor } from '@/features/profile/components/PartnerBusinessProfileEditor';
import { ChangePasswordForm } from '@/features/profile/components/ChangePasswordForm';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';
import { User as UserIcon, Store, MapPin, Briefcase, BadgeCheck, ExternalLink } from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';

export default function ProfilePage() {
  const { user, isLoading, logout, refreshSession } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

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
      <div className="min-h-screen flex items-center justify-center bg-[#FBF7F8]">
        <div className="flex flex-col items-center gap-3">
          <Spinner size="lg" />
          <p className="text-xs text-stone-500 font-medium">Loading your profile...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 bg-[#FBF7F8]">
        <div className="w-full max-w-md p-8 rounded-3xl bg-white border border-stone-200 text-center shadow-sm">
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

  return (
    <div className="min-h-screen bg-[#FBF7F8] py-8 sm:py-12 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-end">
          <span className="text-xs text-stone-400 font-mono">
            ID: {user.id.slice(0, 8)}...
          </span>
        </div>

        {/* Profile Hero Header */}
        <ProfileHeader
          user={user}
          onLogout={handleLogout}
          isLoggingOut={isLoggingOut}
        />

        {/* Role-specific profile card */}
        {user.customer_profile && (
          <CustomerProfileCard
            profile={user.customer_profile}
            onProfileUpdated={refreshSession}
          />
        )}

        {user.event_manager_profile && (
          <PartnerBusinessProfileEditor profile={user.event_manager_profile} audience="event_managers" onProfileUpdated={refreshSession} />
        )}

        {user.vendor_profile && (
          <>
            <VendorProfileCard profile={user.vendor_profile} />
            <PartnerBusinessProfileEditor profile={user.vendor_profile} audience="service_providers" onProfileUpdated={refreshSession} />
            <div className="bg-white rounded-2xl border border-[#E9DDE1] p-6 shadow-xs space-y-4 text-left">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F8EFF2]">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#762D46]" />
                  <h3 className="text-sm font-bold text-[#30232A]">
                    Public Marketplace Listing Preview
                  </h3>
                </div>
                <Link
                  href={APP_ROUTES.VENDOR_DETAIL(user.vendor_profile.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#762D46] hover:underline"
                >
                  <span>Open Live Listing</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="p-4 rounded-xl bg-[#FBF7F8] border border-[#E9DDE1] space-y-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#FAF0F4] text-[#762D46] border border-[#E9DDE1]">
                    {user.vendor_profile.categories.map(category => category.name).join(', ') || 'No service categories listed'}
                  </span>
                  {user.vendor_profile.is_verified_vendor && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      Verified
                    </span>
                  )}
                </div>
                <p className="text-base font-bold text-[#30232A]">
                  {user.vendor_profile.business_name}
                </p>
                <div className="flex flex-wrap gap-4 text-xs text-stone-600">
                  {user.vendor_profile.city && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#A84A63]" />
                      {user.vendor_profile.city}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5 text-[#A84A63]" />
                    {user.vendor_profile.years_in_business ?? 0} yrs exp
                  </span>
                </div>
              </div>
            </div>
          </>
        )}

        {/* Security / Change Password */}
        <ChangePasswordForm />
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { User } from '@/features/authentication/types/auth.types';
import { Spinner } from '@/components/ui/Spinner';
import { LogOut, ShieldCheck, Clock, UserCheck, Store, Check } from 'lucide-react';

interface ProfileHeaderProps {
  user: User;
  onLogout: () => void;
  isLoggingOut: boolean;
}

export function ProfileHeader({ user, onLogout, isLoggingOut }: ProfileHeaderProps) {
  const initials =
    `${user.first_name?.[0] || ''}${user.last_name?.[0] || ''}`.toUpperCase() || 'U';

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
  };

  const getRoleBadge = () => {
    if (user.user_type === 'VENDOR') {
      return (
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/14 border border-white/25 text-amber-100 backdrop-blur-sm">
          <Store className="h-3.5 w-3.5 text-amber-200" />
          <span>Service Provider</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-white/14 border border-white/25 text-amber-100 backdrop-blur-sm">
        <UserCheck className="h-3.5 w-3.5 text-amber-200" />
        <span>
          {user.user_type === 'EVENT_MANAGER'
            ? 'Event Manager'
            : user.user_type === 'PARTICIPANT'
              ? 'Participant'
              : 'Event Host'}
        </span>
      </span>
    );
  };

  return (
    <div onMouseMove={handleMouseMove} className="profile-hero-beam">
      <section className="profile-hero-inner p-6 sm:p-8 text-white">
        {/* Subtle dark topographic contours + pointer spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 auth-dark-topo opacity-90"
        />
        <div aria-hidden="true" className="profile-hero-spotlight" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center gap-4 sm:gap-5 min-w-0">
            {/* Sculpted Monogram Emblem with Champagne Halo & Status Dot */}
            <div className="relative shrink-0">
              <div className="p-[2px] rounded-2xl bg-gradient-to-br from-[#F7D79C] via-[#F2B5C6] to-[#9C4287] shadow-xl">
                <div className="w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-[14px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#3B1324] flex items-center justify-center font-editorial font-bold text-2xl sm:text-3xl tracking-tight">
                  {initials}
                </div>
              </div>
              {user.is_verified ? (
                <span
                  title="Verified Account"
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-emerald-500 text-white ring-2 ring-[#3A1426] flex items-center justify-center shadow-md"
                >
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </span>
              ) : (
                <span
                  title="Verification Pending"
                  className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-amber-400 text-[#3B1324] ring-2 ring-[#3A1426] flex items-center justify-center shadow-md"
                >
                  <Clock className="w-3.5 h-3.5 stroke-[2.5]" />
                </span>
              )}
            </div>

            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                  {user.first_name} {user.last_name}
                </h1>
                {getRoleBadge()}
              </div>
              <p className="text-xs sm:text-sm text-rose-100/85 truncate">
                @{user.username} <span className="mx-1.5 text-amber-200/60">&bull;</span>{' '}
                {user.email}
              </p>
              <div className="flex items-center gap-2 pt-0.5">
                {user.is_verified ? (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-400/18 border border-emerald-300/35 text-emerald-100">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-300" />
                    Verified Account
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-300/18 border border-amber-200/35 text-amber-100">
                    <Clock className="h-3.5 w-3.5 text-amber-200" />
                    Verification Pending
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Gold Icon-Badge Pill Sign Out — mathematically centered inside concentric celestial rings */}
          <div className="relative inline-flex items-center justify-center self-start sm:self-center shrink-0 sm:mr-6">
            <svg
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 opacity-28"
              viewBox="0 0 240 240"
              fill="none"
            >
              <g className="auth-orbit-slow">
                <circle
                  cx="120"
                  cy="120"
                  r="96"
                  stroke="#FCE3B4"
                  strokeWidth="1"
                  strokeDasharray="4 6"
                />
                <circle cx="216" cy="120" r="3" fill="#FCE3B4" />
              </g>
              <circle cx="120" cy="120" r="68" stroke="#F8D2DB" strokeWidth="0.9" />
              <circle cx="120" cy="120" r="42" fill="#E5A93C" fillOpacity="0.18" />
            </svg>

            <button
              type="button"
              onClick={onLogout}
              disabled={isLoggingOut}
              className="relative z-10 inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-[#2E0D1B]/75 hover:bg-[#421528]/90 border border-white/25 hover:border-[#F5CF8B]/60 text-white text-xs font-semibold backdrop-blur-md shadow-lg transition-all hover:-translate-y-0.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="w-7 h-7 rounded-full bg-gradient-to-br from-[#F7D79C] to-[#E5A93C] text-[#3B1324] flex items-center justify-center shadow-sm shrink-0">
                {isLoggingOut ? (
                  <Spinner size="sm" />
                ) : (
                  <LogOut className="h-3.5 w-3.5 stroke-[2.3]" />
                )}
              </span>
              <span>{isLoggingOut ? 'Signing Out...' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

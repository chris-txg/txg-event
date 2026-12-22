'use client';

import React from 'react';
import Link from 'next/link';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { LogOut, Calendar, Menu } from 'lucide-react';
import type { User } from '@/features/authentication/types/auth.types';
import { NotificationBell } from '@/features/notifications/components/NotificationBell';

export interface DashboardHeaderProps {
  onToggleMobileMenu?: () => void;
  menuExpanded?: boolean;
  menuControls?: string;
  brandHref?: string;
  accountHref?: string;
  accountLabel?: string;
  account?: User;
  roleLabel?: string;
  onLogout?: () => void;
  isSigningOut?: boolean;
}

export function DashboardHeader({ onToggleMobileMenu, menuExpanded, menuControls, brandHref = '/services', accountHref = '/profile', accountLabel = 'Open Profile Settings', account, roleLabel, onLogout, isSigningOut = false }: DashboardHeaderProps) {
  const { user: sessionUser, logout } = useAuth();
  const user = account ?? sessionUser;

  const getInitials = () => {
    if (!user) return 'EM';
    const first = user.first_name ? user.first_name[0] : '';
    const last = user.last_name ? user.last_name[0] : '';
    if (first || last) return `${first}${last}`.toUpperCase();
    return user.username ? user.username.slice(0, 2).toUpperCase() : 'EM';
  };

  const displayName = () => {
    if (!user) return 'User';
    if (user.first_name || user.last_name) {
      return `${user.first_name || ''} ${user.last_name || ''}`.trim();
    }
    return user.username;
  };

  return (
    <header className="sticky top-0 z-40 bg-[#381421] text-white border-b border-[#5C2337] px-4 sm:px-6 py-3 flex items-center justify-between shadow-md">
      <div className="flex items-center gap-2 sm:gap-3">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-expanded={menuExpanded}
            aria-controls={menuControls}
            aria-label="Open navigation menu"
            className="lg:hidden p-2 rounded-lg text-stone-300 hover:text-white hover:bg-[#5C2337]/60 transition-colors cursor-pointer"
          >
            <Menu className="w-5 h-5" />
          </button>
        )}
        <Link href={brandHref} className="flex items-center gap-2.5 group">
          <div className="w-8 h-8 rounded-lg bg-[#762D46] border border-[#A84A63] flex items-center justify-center text-white font-bold text-sm shadow-sm group-hover:bg-[#8D3654] transition-colors shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <span className="font-semibold text-base sm:text-lg tracking-tight text-white truncate">Event Manager</span>
        </Link>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        {!account && <NotificationBell />}

        <Link
          href={accountHref}
          title={accountLabel}
          className="flex items-center gap-3 bg-[#421827] hover:bg-[#4F1D2F] border border-[#5C2337] hover:border-[#762D46] rounded-full py-1 px-3 shadow-inner transition-colors"
        >
          <div className="w-7 h-7 rounded-full bg-[#762D46] text-[#FBF7F8] flex items-center justify-center text-xs font-semibold">
            {getInitials()}
          </div>
          <div className="hidden sm:block text-left pr-1">
            <p className="text-sm font-medium text-white leading-none">{displayName()}</p>
            <p className="text-xs text-stone-200 capitalize leading-tight mt-0.5">{roleLabel ?? (user?.user_type?.toLowerCase() || 'Member')}</p>
          </div>
        </Link>

        <button
          onClick={onLogout ?? (() => { void logout(); })}
          disabled={isSigningOut}
          aria-label="Sign out"
          title="Sign out"
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-stone-300 hover:text-white bg-[#5C2337]/60 hover:bg-[#762D46] rounded-md transition-all border border-[#762D46]/40 cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Sign Out</span>
        </button>
      </div>
    </header>
  );
}

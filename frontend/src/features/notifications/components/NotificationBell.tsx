'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Briefcase,
  CheckCheck,
  CreditCard,
  FileBarChart2,
  IndianRupee,
  MessageSquare,
  ShieldCheck,
  Store,
  ArrowRight,
} from 'lucide-react';
import { APP_ROUTES } from '@/config/endpoints';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { notificationClientService } from '@/features/notifications/services/notificationClientService';
import type {
  NotificationCategory,
  NotificationItem,
} from '@/features/notifications/types/notification.types';
import { Spinner } from '@/components/ui/Spinner';

export function formatNotificationTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export function NotificationCategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case 'PROJECT_REQUEST':
      return (
        <span className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
          <Briefcase className="w-4 h-4" />
        </span>
      );
    case 'MARKETPLACE':
      return (
        <span className="w-8 h-8 rounded-xl bg-purple-50 border border-purple-200 text-purple-700 flex items-center justify-center shrink-0">
          <Store className="w-4 h-4" />
        </span>
      );
    case 'CHAT':
      return (
        <span className="w-8 h-8 rounded-xl bg-[#FAF0F4] border border-[#E9DDE1] text-[#762D46] flex items-center justify-center shrink-0">
          <MessageSquare className="w-4 h-4" />
        </span>
      );
    case 'QUOTATION':
      return (
        <span className="w-8 h-8 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
          <IndianRupee className="w-4 h-4" />
        </span>
      );
    case 'SURVEY':
      return (
        <span className="w-8 h-8 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
          <FileBarChart2 className="w-4 h-4" />
        </span>
      );
    case 'BILLING':
      return (
        <span className="w-8 h-8 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shrink-0">
          <CreditCard className="w-4 h-4" />
        </span>
      );
    default:
      return (
        <span className="w-8 h-8 rounded-xl bg-stone-100 border border-stone-200 text-stone-700 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4" />
        </span>
      );
  }
}

export function NotificationBell() {
  const { user } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const { data: unreadCount = 0 } = useQuery<number>({
    queryKey: ['notifications-unread-count', user?.id],
    queryFn: async () => {
      const res = await notificationClientService.getUnreadCount();
      return res.ok && res.data ? res.data.unread_count : 0;
    },
    enabled: Boolean(user?.id),
    refetchInterval: 20 * 1000,
    refetchOnWindowFocus: true,
    staleTime: 0,
  });

  const { data: listData, isLoading: isListLoading } = useQuery({
    queryKey: ['notifications-dropdown', user?.id],
    queryFn: async () => {
      const res = await notificationClientService.list({ page: 1, page_size: 10 });
      if (!res.ok || !res.data) throw new Error('Unable to load notifications');
      if (typeof res.data.unread_count === 'number') {
        queryClient.setQueryData(['notifications-unread-count', user?.id], res.data.unread_count);
      }
      return res.data;
    },
    enabled: Boolean(user?.id) && open,
    refetchOnMount: 'always',
    staleTime: 0,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationClientService.markRead(id),
    onMutate: (id: string) => {
      queryClient.setQueryData<number>(['notifications-unread-count', user?.id], (prev) =>
        typeof prev === 'number' && prev > 0 ? prev - 1 : 0
      );
      queryClient.setQueryData<{
        results: NotificationItem[];
        unread_count: number;
      }>(['notifications-dropdown', user?.id], (old) => {
        if (!old) return old;
        let decremented = false;
        const results = old.results.map((item) => {
          if (item.id === id && !item.is_read) {
            decremented = true;
            return { ...item, is_read: true };
          }
          return item;
        });
        return {
          ...old,
          results,
          unread_count: decremented ? Math.max(0, (old.unread_count ?? 1) - 1) : old.unread_count,
        };
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationClientService.markAllRead(),
    onMutate: () => {
      queryClient.setQueryData(['notifications-unread-count', user?.id], 0);
      queryClient.setQueryData<{
        results: NotificationItem[];
        unread_count: number;
      }>(['notifications-dropdown', user?.id], (old) =>
        old
          ? {
              ...old,
              unread_count: 0,
              results: old.results.map((item) => ({ ...item, is_read: true })),
            }
          : old
      );
    },
    onSuccess: () => {
      queryClient.setQueryData(['notifications-unread-count', user?.id], 0);
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
    },
  });

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (!user) return null;

  const notifications = listData?.results ?? [];
  const effectiveUnread = unreadCount;

  const handleNotificationClick = (item: NotificationItem) => {
    setOpen(false);
    if (!item.is_read) {
      markReadMutation.mutate(item.id);
    }
    if (item.link) {
      router.push(item.link);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Notifications${effectiveUnread > 0 ? ` (${effectiveUnread} unread)` : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Notifications"
        className="relative p-2 rounded-full bg-[#421827] hover:bg-[#4F1D2F] border border-[#5C2337] hover:border-[#762D46] text-stone-200 hover:text-white transition-colors cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {effectiveUnread > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold leading-none flex items-center justify-center shadow-sm ring-2 ring-[#381421]">
            {effectiveUnread > 99 ? '99+' : effectiveUnread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="fixed sm:absolute right-3 sm:right-0 top-16 sm:top-full sm:mt-2.5 z-50 w-[min(94vw,520px)] h-[min(56vh,540px)] bg-white text-[#30232A] rounded-2xl border border-[#E9DDE1] shadow-2xl flex flex-col overflow-hidden animate-fadeIn"
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-[#FBF7F8] border-b border-[#E9DDE1] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#762D46]" />
              <h2 className="text-sm font-bold text-[#30232A]">Notifications</h2>
              {effectiveUnread > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-[#762D46] text-white">
                  {effectiveUnread} new
                </span>
              )}
            </div>

            {effectiveUnread > 0 && (
              <button
                type="button"
                disabled={markAllReadMutation.isPending}
                onClick={() => markAllReadMutation.mutate()}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#762D46] hover:text-[#542037] disabled:opacity-50 cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          {/* Scrollable List (First 10 Notifications) */}
          <div className="flex-1 overflow-y-auto divide-y divide-[#F3E9ED]">
            {isListLoading ? (
              <div className="h-full flex items-center justify-center py-12">
                <Spinner size="md" />
              </div>
            ) : notifications.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12 space-y-2">
                <Bell className="w-8 h-8 text-stone-300" />
                <p className="text-sm font-bold text-[#30232A]">You&apos;re all caught up</p>
                <p className="text-xs text-[#75666D]">
                  New project requests, chat messages, quotations, and event updates will appear here.
                </p>
              </div>
            ) : (
              notifications.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNotificationClick(item)}
                  className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 cursor-pointer ${
                    item.is_read
                      ? 'bg-white hover:bg-stone-50'
                      : 'bg-[#FAF3F5] hover:bg-[#F4E5EA]/70'
                  }`}
                >
                  <NotificationCategoryIcon category={item.category} />

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-start justify-between gap-2">
                      <p
                        className={`text-xs leading-snug line-clamp-1 ${
                          item.is_read
                            ? 'font-semibold text-[#30232A]'
                            : 'font-extrabold text-[#30232A]'
                        }`}
                      >
                        {item.title}
                      </p>
                      <span className="text-[10px] text-[#75666D] whitespace-nowrap shrink-0 mt-0.5">
                        {formatNotificationTime(item.created_at)}
                      </span>
                    </div>
                    {item.message && (
                      <p className="text-xs text-[#75666D] line-clamp-2 leading-relaxed">
                        {item.message}
                      </p>
                    )}
                  </div>

                  {!item.is_read && (
                    <span
                      className="w-2 h-2 rounded-full bg-[#762D46] mt-1.5 shrink-0"
                      title="Unread"
                    />
                  )}
                </button>
              ))
            )}
          </div>

          {/* Sticky Footer: View All Notifications */}
          <div className="px-4 py-3 bg-[#FBF7F8] border-t border-[#E9DDE1] shrink-0">
            <Link
              href={APP_ROUTES.NOTIFICATIONS}
              onClick={() => setOpen(false)}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold text-[#762D46] hover:bg-[#F4E5EA] transition-colors"
            >
              <span>View all notifications</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

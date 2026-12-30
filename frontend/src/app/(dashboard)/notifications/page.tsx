'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bell, CheckCheck, ChevronRight, Loader2 } from 'lucide-react';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { notificationClientService } from '@/features/notifications/services/notificationClientService';
import type {
  NotificationCategory,
  NotificationItem,
} from '@/features/notifications/types/notification.types';
import {
  formatNotificationTime,
  NotificationCategoryIcon,
} from '@/features/notifications/components/NotificationBell';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

function getCategoryPillClass(category: NotificationCategory): string {
  switch (category) {
    case 'PROJECT_REQUEST':
      return 'bg-amber-50 text-amber-800 border-amber-200/80';
    case 'MARKETPLACE':
      return 'bg-purple-50 text-purple-800 border-purple-200/80';
    case 'CHAT':
      return 'bg-[#FAF0F4] text-[#762D46] border-[#E6CDD7]';
    case 'QUOTATION':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
    case 'SURVEY':
      return 'bg-sky-50 text-sky-700 border-sky-200/80';
    case 'BILLING':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200/80';
    default:
      return 'bg-stone-100 text-stone-700 border-stone-200/80';
  }
}

export default function NotificationsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['notifications-page', user?.id, filter, page],
    queryFn: async () => {
      const res = await notificationClientService.list({
        unread: filter === 'unread',
        page,
        page_size: 20,
      });
      if (!res.ok || !res.data) {
        throw new Error('Unable to load notifications.');
      }
      return res.data;
    },
    enabled: Boolean(user?.id),
    refetchOnMount: 'always',
    staleTime: 0,
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => notificationClientService.markRead(id),
    onMutate: () => {
      queryClient.setQueryData<number>(['notifications-unread-count', user?.id], (prev) =>
        typeof prev === 'number' && prev > 0 ? prev - 1 : 0
      );
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => notificationClientService.markAllRead(),
    onMutate: () => {
      queryClient.setQueryData(['notifications-unread-count', user?.id], 0);
    },
    onSuccess: () => {
      queryClient.setQueryData(['notifications-unread-count', user?.id], 0);
      void queryClient.invalidateQueries({ queryKey: ['notifications-dropdown'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications-page'] });
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] });
    },
  });

  const handleOpenNotification = (item: NotificationItem) => {
    if (!item.is_read) {
      markReadMutation.mutate(item.id);
    }
    if (item.link) {
      router.push(item.link);
    }
  };

  const notifications = data?.results ?? [];
  const unreadCount = data?.unread_count ?? 0;

  return (
    <div className="services-canvas-bg -m-4 sm:-m-6 lg:-m-8 p-4 sm:p-6 lg:p-8 min-h-[calc(100%+2rem)] sm:min-h-[calc(100%+3rem)] lg:min-h-[calc(100%+4rem)] overflow-x-hidden">
      {/* Topographic Waves Background */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 services-pattern-topo opacity-95"
      />

      <div className="relative z-10 max-w-4xl mx-auto py-1 sm:py-2 space-y-6 animate-fadeIn text-left">
        {/* 1. Editorial Dark Hero Header */}
        <section className="project-workspace-hero relative rounded-[24px] px-6 sm:px-8 py-6 text-white overflow-hidden">
          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="flex items-center gap-4 min-w-0">
              {/* Warm Ivory & Burgundy Sculpted Bell Emblem */}
              <div className="p-[1.5px] rounded-2xl bg-gradient-to-br from-[#F7D79C]/85 via-[#F2B5C6]/70 to-[#9C4287]/75 shadow-lg shrink-0">
                <div className="w-12 h-12 rounded-[14.5px] bg-gradient-to-br from-[#FFFDFB] to-[#F9ECEF] text-[#762D46] flex items-center justify-center">
                  <Bell className="w-6 h-6" />
                </div>
              </div>
              <div className="min-w-0">
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
                  Notifications
                </h1>
                <p className="text-xs sm:text-sm text-rose-100/85 mt-1 leading-relaxed">
                  Stay up to date with project requests, chats, quotations, surveys, and billing
                  updates.
                </p>
              </div>
            </div>

            {unreadCount > 0 && (
              <div className="shrink-0 self-start sm:self-center">
                <button
                  type="button"
                  disabled={markAllReadMutation.isPending}
                  onClick={() => markAllReadMutation.mutate()}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-full bg-[#FFFDFB] hover:bg-[#FEF6E8] text-[#421827] border border-[#F0C880]/75 text-xs font-bold shadow-md hover:shadow-lg transition-all duration-200 hover:-translate-y-0.5 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {markAllReadMutation.isPending ? (
                    <Loader2 className="w-4 h-4 text-[#B6781E] animate-spin shrink-0" />
                  ) : (
                    <CheckCheck className="w-4 h-4 text-[#B6781E] shrink-0" />
                  )}
                  <span className="tabular-nums">Mark all as read ({unreadCount})</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* 2. Frosted Segmented Filter Bar */}
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1.5 rounded-2xl bg-white/90 backdrop-blur-md border border-[#E5D3DC] shadow-sm">
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-xl text-xs transition-all cursor-pointer ${
                filter === 'all'
                  ? 'workspace-tab-active font-bold'
                  : 'font-semibold text-[#5F4F56] hover:text-[#762D46] hover:bg-[#FAF0F4]'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => {
                setFilter('unread');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-xl text-xs transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                filter === 'unread'
                  ? 'workspace-tab-active font-bold'
                  : 'font-semibold text-[#5F4F56] hover:text-[#762D46] hover:bg-[#FAF0F4]'
              }`}
            >
              <span>Unread</span>
              {unreadCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold tabular-nums ${
                    filter === 'unread'
                      ? 'bg-white/20 text-white'
                      : 'bg-[#FAF0F4] text-[#762D46] border border-[#E6CDD7]'
                  }`}
                >
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* 3. Feed States */}
        {isAuthLoading || isLoading ? (
          <div className="workspace-card rounded-2xl py-16 flex justify-center">
            <Spinner size="lg" />
          </div>
        ) : isError ? (
          <div className="bg-red-50/95 backdrop-blur-md rounded-2xl border border-red-200 p-8 text-center space-y-3 shadow-sm">
            <AlertCircle className="w-8 h-8 text-red-500 mx-auto" />
            <h3 className="text-sm font-bold text-red-900">Unable to load notifications</h3>
            <p className="text-xs text-red-700">
              {error instanceof Error ? error.message : 'Please try again.'}
            </p>
            <Button variant="outline" size="sm" onClick={() => refetch()}>
              Retry
            </Button>
          </div>
        ) : notifications.length === 0 ? (
          <section className="workspace-card rounded-2xl overflow-hidden">
            <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
            <div className="px-6 py-14 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#FAF0F4] border border-[#E8D5DD] text-[#A84A63] flex items-center justify-center mx-auto">
                <Bell className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-[#2E101B]">
                {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
              </h3>
              <p className="text-xs text-[#6B5A62] max-w-sm mx-auto">
                {filter === 'unread'
                  ? 'You have read all of your notifications.'
                  : 'Activity from your events, chats, quotations, and surveys will appear here.'}
              </p>
            </div>
          </section>
        ) : (
          <>
            <section className="workspace-card rounded-2xl overflow-hidden">
              <div className="h-1 bg-gradient-to-r from-[#5B2360] via-[#9C4287] to-[#E5A93C]" />
              <div className="divide-y divide-[#F2E7EC]">
                {notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenNotification(item)}
                    className={`group relative w-full text-left px-5 sm:px-6 py-4 transition-colors flex items-start gap-4 cursor-pointer ${
                      item.is_read
                        ? 'bg-white/75 hover:bg-[#FAF0F4]/70'
                        : 'bg-[#FCF3F6]/95 hover:bg-[#F7E6EC]/85 before:content-[""] before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-gradient-to-b before:from-[#5B2360] before:via-[#762D46] before:to-[#D95D52]'
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      <NotificationCategoryIcon category={item.category} />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <p
                            className={`text-sm leading-snug text-[#2E101B] tabular-nums ${
                              item.is_read ? 'font-semibold' : 'font-extrabold'
                            }`}
                          >
                            {item.title}
                          </p>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${getCategoryPillClass(
                              item.category
                            )}`}
                          >
                            {item.category_display}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[11px] font-medium text-[#7B6A72] tabular-nums">
                            {formatNotificationTime(item.created_at)}
                          </span>
                          {!item.is_read ? (
                            <span
                              className="w-2.5 h-2.5 rounded-full bg-[#762D46] ring-4 ring-[#762D46]/15 shrink-0"
                              title="Unread"
                            />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-[#A84A63] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all shrink-0" />
                          )}
                        </div>
                      </div>
                      {item.message && (
                        <p className="text-xs sm:text-[13px] text-[#5F4F56] leading-relaxed tabular-nums">
                          {item.message}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {data && data.total_pages > 1 && (
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-4 py-2 rounded-xl bg-white/92 backdrop-blur-sm border border-[#E4D1DA] hover:bg-[#FAF0F4] hover:border-[#D3B1C0] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Previous
                </button>
                <span className="px-3 py-1.5 rounded-xl bg-white/75 border border-[#ECE0E5] text-xs font-semibold text-[#6B5A62] tabular-nums">
                  Page {data.current_page} of {data.total_pages}
                </span>
                <button
                  type="button"
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-4 py-2 rounded-xl bg-white/92 backdrop-blur-sm border border-[#E4D1DA] hover:bg-[#FAF0F4] hover:border-[#D3B1C0] text-xs font-semibold text-[#594951] transition-colors disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

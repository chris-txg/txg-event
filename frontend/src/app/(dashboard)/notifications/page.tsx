'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '@/features/authentication/context/AuthContext';
import { notificationClientService } from '@/features/notifications/services/notificationClientService';
import type { NotificationItem } from '@/features/notifications/types/notification.types';
import {
  formatNotificationTime,
  NotificationCategoryIcon,
} from '@/features/notifications/components/NotificationBell';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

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
    <div className="space-y-6 animate-fadeIn text-left max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E9DDE1]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#30232A] flex items-center gap-2.5">
            <Bell className="w-6 h-6 text-[#762D46]" />
            <span>Notifications</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#75666D] mt-1">
            Stay up to date with project requests, chats, quotations, surveys, and billing updates.
          </p>
        </div>

        {unreadCount > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            isLoading={markAllReadMutation.isPending}
            onClick={() => markAllReadMutation.mutate()}
          >
            <CheckCheck className="w-4 h-4 mr-1.5" />
            <span>Mark all as read ({unreadCount})</span>
          </Button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setFilter('all');
            setPage(1);
          }}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            filter === 'all'
              ? 'bg-[#762D46] text-white'
              : 'bg-white text-[#594951] border border-[#E9DDE1] hover:bg-[#FAF0F4]'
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
          className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
            filter === 'unread'
              ? 'bg-[#762D46] text-white'
              : 'bg-white text-[#594951] border border-[#E9DDE1] hover:bg-[#FAF0F4]'
          }`}
        >
          Unread{unreadCount > 0 ? ` (${unreadCount})` : ''}
        </button>
      </div>

      {isAuthLoading || isLoading ? (
        <div className="py-16 flex justify-center">
          <Spinner size="lg" />
        </div>
      ) : isError ? (
        <div className="bg-red-50 rounded-2xl border border-red-200 p-8 text-center space-y-3">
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
        <div className="bg-white rounded-2xl border border-[#E9DDE1] p-12 text-center space-y-2">
          <Bell className="w-8 h-8 text-stone-300 mx-auto" />
          <h3 className="text-sm font-bold text-[#30232A]">
            {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
          </h3>
          <p className="text-xs text-[#75666D]">
            {filter === 'unread'
              ? 'You have read all of your notifications.'
              : 'Activity from your events, chats, quotations, and surveys will appear here.'}
          </p>
        </div>
      ) : (
        <>
          <div className="bg-white rounded-2xl border border-[#E9DDE1] overflow-hidden shadow-xs divide-y divide-[#F0E6EA]">
            {notifications.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOpenNotification(item)}
                className={`w-full text-left px-5 py-4 transition-colors flex items-start gap-3.5 cursor-pointer ${
                  item.is_read
                    ? 'bg-white hover:bg-stone-50'
                    : 'bg-[#FAF3F5] hover:bg-[#F4E5EA]/70'
                }`}
              >
                <NotificationCategoryIcon category={item.category} />

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <p
                        className={`text-sm truncate ${
                          item.is_read
                            ? 'font-semibold text-[#30232A]'
                            : 'font-extrabold text-[#30232A]'
                        }`}
                      >
                        {item.title}
                      </p>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-[#75666D] shrink-0">
                        {item.category_display}
                      </span>
                    </div>
                    <span className="text-xs text-[#75666D] shrink-0">
                      {formatNotificationTime(item.created_at)}
                    </span>
                  </div>
                  {item.message && (
                    <p className="text-xs sm:text-sm text-[#594951] leading-relaxed">
                      {item.message}
                    </p>
                  )}
                </div>

                {!item.is_read && (
                  <span
                    className="w-2.5 h-2.5 rounded-full bg-[#762D46] mt-1.5 shrink-0"
                    title="Unread"
                  />
                )}
              </button>
            ))}
          </div>

          {data && data.total_pages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-[#75666D]">
                Page {data.current_page} of {data.total_pages}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

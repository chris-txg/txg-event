import { bffFetch, BffResponse } from '@/lib/api/bff-client';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import type {
  NotificationItem,
  NotificationsListResponse,
} from '@/features/notifications/types/notification.types';

export const notificationClientService = {
  async list(options?: {
    unread?: boolean;
    page?: number;
    page_size?: number;
  }): Promise<BffResponse<NotificationsListResponse>> {
    const params = new URLSearchParams();
    if (options?.unread) params.set('unread', 'true');
    if (options?.page) params.set('page', String(options.page));
    if (options?.page_size) params.set('page_size', String(options.page_size));
    return bffFetch<NotificationsListResponse>(
      BFF_ENDPOINTS.NOTIFICATIONS.LIST(params.toString()),
      { method: 'GET', cache: 'no-store' }
    );
  },

  async getUnreadCount(): Promise<BffResponse<{ unread_count: number }>> {
    return bffFetch<{ unread_count: number }>(BFF_ENDPOINTS.NOTIFICATIONS.UNREAD_COUNT, {
      method: 'GET',
      cache: 'no-store',
    });
  },

  async markRead(id: string): Promise<BffResponse<NotificationItem>> {
    return bffFetch<NotificationItem>(BFF_ENDPOINTS.NOTIFICATIONS.MARK_READ(id), {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  async markAllRead(): Promise<BffResponse<{ marked_read: number; unread_count: number }>> {
    return bffFetch<{ marked_read: number; unread_count: number }>(
      BFF_ENDPOINTS.NOTIFICATIONS.MARK_ALL_READ,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },
};

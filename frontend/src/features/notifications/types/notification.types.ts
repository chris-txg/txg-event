export type NotificationCategory =
  | 'PROJECT_REQUEST'
  | 'MARKETPLACE'
  | 'CHAT'
  | 'QUOTATION'
  | 'SURVEY'
  | 'BILLING'
  | 'ACCOUNT';

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  category_display: string;
  title: string;
  message: string;
  link: string;
  is_read: boolean;
  read_at?: string | null;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface NotificationsListResponse {
  count: number;
  total_pages: number;
  current_page: number;
  next: string | null;
  previous: string | null;
  unread_count: number;
  results: NotificationItem[];
}

import { request } from './http';
import type { NotificationItem, NotificationsResponse } from '../models';

const BASE = '/notifications';

export const notificationService = {
  getAll: (signal?: AbortSignal) =>
    request<NotificationsResponse>(BASE, { signal }),

  markAsRead: (notificationId: string) =>
    request<{ notification: NotificationItem; unreadCount: number }>(`${BASE}/${notificationId}/read`, {
      method: 'PATCH',
    }),

  markAllAsRead: () =>
    request<{ updatedCount?: number; unreadCount: number }>(`${BASE}/read-all`, {
      method: 'PATCH',
    }),
};

export type NotificationType =
  | 'ACTIVITY_REPORTED'
  | 'ACTIVITY_AUTO_HIDDEN'
  | 'ACTIVITY_INVITE'
  | 'FRIEND_JOINED_ACTIVITY'
  | 'ACTIVITY_RECOMMENDED'
  | 'FRIEND_REQUEST'
  | 'ACTIVITY_NEW_PARTICIPANT'
  | 'STORE_HOST_REQUEST'
  | 'STORE_HOST_APPROVED'
  | 'STORE_HOST_REJECTED';

export interface NotificationRelatedActivity {
  _id: string;
  title: string;
  category?: string;
  subcategory?: string;
  status?: string;
  deleted?: boolean;
}

export interface NotificationActor {
  _id: string;
  name: string;
  avatarUrl?: string;
}

export interface NotificationItem {
  _id: string;
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedActivityId?: string | NotificationRelatedActivity;
  actorId?: string | NotificationActor;
  read: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface NotificationsResponse {
  notifications: NotificationItem[];
  unreadCount: number;
}

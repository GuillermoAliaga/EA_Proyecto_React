import { request } from './http';
import { toQueryString, type ListParams, type PaginatedResponse } from '../models';
import type { User, UserInput, UserPreferences } from '../models';
import type { ChatMessage } from './socket.service';

export type FriendRequestStatus = 'none' | 'sent' | 'received' | 'friends';

export interface ChatUser {
  _id: string;
  name: string;
  avatarUrl?: string;
  bio?: string;
  isFriend?: boolean;
  requestStatus?: FriendRequestStatus;
}

const BASE = '/users';

export const userService = {
  getAll: (params: ListParams = {}, signal?: AbortSignal) =>
    request<PaginatedResponse<User>>(`${BASE}${toQueryString(params)}`, { signal }),

  getChatUsers: (search?: string, signal?: AbortSignal) =>
    request<{ users: ChatUser[] }>(
      `${BASE}/chat-users${search?.trim() ? `?search=${encodeURIComponent(search.trim())}` : ''}`,
      { signal },
    ),

  getFriends: (signal?: AbortSignal) =>
    request<{ friends: ChatUser[] }>(`${BASE}/friends`, { signal }),

  getFriendRequests: (signal?: AbortSignal) =>
    request<{ requests: ChatUser[] }>(`${BASE}/friends/requests`, { signal }),

  addFriend: (friendId: string) =>
    request<{ status: 'requested' | 'accepted' | 'already_friends'; friend?: ChatUser }>(
      `${BASE}/friends/${friendId}`,
      { method: 'POST' },
    ),

  acceptFriendRequest: (friendId: string) =>
    request<{ friend: ChatUser }>(`${BASE}/friends/requests/${friendId}/accept`, {
      method: 'POST',
    }),

  rejectFriendRequest: (friendId: string) =>
    request<void>(`${BASE}/friends/requests/${friendId}/reject`, {
      method: 'POST',
    }),

  removeFriend: (friendId: string) =>
    request<void>(`${BASE}/friends/${friendId}`, { method: 'DELETE' }),

  getInbox: (signal?: AbortSignal) =>
    request<{ messages: ChatMessage[] }>(`${BASE}/inbox`, { signal }),

  getMyPreferences: (signal?: AbortSignal) =>
    request<{ preferences: UserPreferences }>(`${BASE}/me/preferences`, { signal }),

  updateMyPreferences: (payload: UserPreferences) =>
    request<{ preferences: UserPreferences }>(`${BASE}/me/preferences`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getOne: (id: string, signal?: AbortSignal) =>
    request<User>(`${BASE}/${id}`, { signal }),

  create: (payload: UserInput) =>
    request<User>(BASE, { method: 'POST', body: JSON.stringify(payload) }),

  update: (id: string, payload: Partial<UserInput>) =>
    request<User>(`${BASE}/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),

  softDelete: (id: string) =>
    request<void>(`${BASE}/${id}/soft-delete`, { method: 'PATCH' }),

  restore: (id: string) =>
    request<void>(`${BASE}/${id}/restore`, { method: 'PATCH' }),

  remove: (id: string) =>
    request<void>(`${BASE}/${id}`, { method: 'DELETE' }),

  bulkSoftDelete: (ids: string[]) =>
    request<void>(`${BASE}/bulk-soft-delete`, { method: 'PATCH', body: JSON.stringify({ ids }) }),

  bulkRemove: (ids: string[]) =>
    request<void>(`${BASE}/bulk`, { method: 'DELETE', body: JSON.stringify({ ids }) }),
};
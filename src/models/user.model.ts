export const ROLES = ['USER', 'ADMIN', 'STORE_HOST'] as const;
export type Role = (typeof ROLES)[number];
export type StoreHostStatus = 'none' | 'pending' | 'approved' | 'rejected';

export interface UserLocation {
  type: 'Point';
  coordinates: [number, number]; // [longitud, latitud]
  addressName: string;
}

export interface UserPreferences {
  favoriteCategories: string[];
  location?: UserLocation | null;
  radiusKm: number;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: Role;
  deleted?: boolean;      
  isBanned?: boolean;
  avatarUrl?: string;
  bio?: string;
  storeHostStatus?: StoreHostStatus;
  storeRequestNote?: string | null;
  preferences?: UserPreferences;
  createdAt?: string;
  updatedAt?: string;
  deletedAt?: string | null;
}

export interface UserInput {
  name: string;
  email: string;
  role: Role;
  password?: string;
}

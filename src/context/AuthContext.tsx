import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { request, setAccessToken, refreshAccessToken, setOnSessionExpired } from '../services/http';
import type { User } from '../models';
import { setMatomoUserId } from '../services/matomo.service';


interface AuthState {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  canPublishActivities: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginWithGoogle: (credential: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true); // true mientras se restaura la sesión

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    setMatomoUserId(null);
  }, []);

  useEffect(() => {
    setMatomoUserId(user?._id ?? user?.email ?? null);
  }, [user]);

  useEffect(() => {
  setOnSessionExpired(clearSession);

  (async () => {
    try {

      const token = await refreshAccessToken();

      if (token) {
      const response = await request<{ user: User }>('/users/me');
      setUser(response.user);
      }
    } catch (error) {
      console.error('ERROR restaurando sesión:', error);
      clearSession();
    } finally {
      setLoading(false);
    }
  })();
}, [clearSession]);

  const login = async (email: string, password: string) => {
    const data = await request<{ token: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setAccessToken(data.token);
    setUser(data.user);
  };

  const loginWithGoogle = async (credential: string) => {
    const data = await request<{ token: string; user: User }>('/auth/google', {
      method: 'POST',
      body: JSON.stringify({ credential }),
    });
    setAccessToken(data.token);
    setUser(data.user);
  };

  const logout = async () => {
    try { await request('/auth/logout', { method: 'POST' }); } finally { clearSession(); }
  };

  const value: AuthState = {
    user, loading, login, loginWithGoogle, logout,
    isAdmin: user?.role === 'ADMIN',
    canPublishActivities: Boolean (user),
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de <AuthProvider>');
  return ctx;
}
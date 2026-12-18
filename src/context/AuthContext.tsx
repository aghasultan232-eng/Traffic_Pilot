import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { AuditQuotaStatus, HealthStatus, User } from '../types';

interface AuthContextValue {
  user: User | null;
  quota: AuditQuotaStatus | null;
  loading: boolean;
  health: HealthStatus | null;
  pendingAuditUrl: string | null;
  welcomeMessage: string | null;
  setPendingAuditUrl: (url: string | null) => void;
  clearWelcomeMessage: () => void;
  refreshUser: () => Promise<User | null>;
  refreshQuota: () => Promise<AuditQuotaStatus | null>;
  refreshHealth: () => Promise<void>;
  login: (params: {
    email: string;
    password: string;
    rememberMe?: boolean;
  }) => Promise<User>;
  register: (params: {
    name: string;
    email: string;
    password: string;
    confirmPassword: string;
    acceptedTerms: boolean;
  }) => Promise<{ user: User; message: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [quota, setQuota] = useState<AuditQuotaStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [pendingAuditUrl, setPendingAuditUrlState] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('tp_pending_audit_url');
    } catch {
      return null;
    }
  });
  const [welcomeMessage, setWelcomeMessage] = useState<string | null>(null);

  const setPendingAuditUrl = useCallback((url: string | null) => {
    setPendingAuditUrlState(url);
    try {
      if (url) sessionStorage.setItem('tp_pending_audit_url', url);
      else sessionStorage.removeItem('tp_pending_audit_url');
    } catch {
      // ignore storage failure
    }
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const status = await apiFetch<HealthStatus>('/api/health');
      setHealth(status);
    } catch {
      setHealth(null);
    }
  }, []);

  const refreshQuota = useCallback(async (): Promise<AuditQuotaStatus | null> => {
    try {
      const res = await apiFetch<{ quota?: AuditQuotaStatus }>('/api/billing/subscription');
      const nextQuota = res.quota ?? null;
      setQuota(nextQuota);
      return nextQuota;
    } catch {
      return null;
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/me');
      setUser(res.user);
      void refreshQuota();
      return res.user;
    } catch {
      setUser(null);
      setQuota(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, [refreshQuota]);

  useEffect(() => {
    void refreshHealth();
    void refreshUser();
  }, [refreshHealth, refreshUser]);

  const login = useCallback(
    async (params: { email: string; password: string; rememberMe?: boolean }) => {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      setAuthToken(res.token);
      setUser(res.user);
      void refreshQuota();
      return res.user;
    },
    [refreshQuota]
  );

  const register = useCallback(
    async (params: {
      name: string;
      email: string;
      password: string;
      confirmPassword: string;
      acceptedTerms: boolean;
    }) => {
      const res = await apiFetch<{ token: string; user: User; message: string }>(
        '/api/auth/register',
        {
          method: 'POST',
          body: JSON.stringify(params),
        }
      );
      setAuthToken(res.token);
      setUser(res.user);
      setWelcomeMessage(res.message);
      void refreshQuota();
      return { user: res.user, message: res.message };
    },
    [refreshQuota]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
      setUser(null);
      setQuota(null);
    }
  }, []);

  const clearWelcomeMessage = useCallback(() => setWelcomeMessage(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        quota,
        loading,
        health,
        pendingAuditUrl,
        welcomeMessage,
        setPendingAuditUrl,
        clearWelcomeMessage,
        refreshUser,
        refreshQuota,
        refreshHealth,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

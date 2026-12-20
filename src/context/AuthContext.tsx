import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { AuditQuotaStatus, ContactLinks, HealthStatus, User } from '../types';

interface AuthMeResponse {
  authenticated: boolean;
  user: User | null;
  quota: AuditQuotaStatus | null;
  contact?: ContactLinks;
  mongodbConfigured?: boolean;
  mongodbConnected?: boolean;
}

interface AuthActionResponse {
  user: User;
  quota: AuditQuotaStatus;
  contact?: ContactLinks;
}

interface AuthContextValue {
  user: User | null;
  quota: AuditQuotaStatus | null;
  contact: ContactLinks | null;
  loading: boolean;
  health: HealthStatus | null;
  mongodbConfigured: boolean;
  mongodbConnected: boolean;
  pendingAuditUrl: string | null;
  setPendingAuditUrl: (url: string | null) => void;
  refreshUser: () => Promise<User | null>;
  refreshQuota: () => Promise<AuditQuotaStatus | null>;
  refreshHealth: () => Promise<void>;
  login: (email: string, password: string) => Promise<AuthActionResponse>;
  signup: (fullName: string, email: string, password: string) => Promise<AuthActionResponse>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [quota, setQuota] = useState<AuditQuotaStatus | null>(null);
  const [contact, setContact] = useState<ContactLinks | null>(null);
  const [loading, setLoading] = useState(true);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [mongodbConfigured, setMongodbConfigured] = useState(true);
  const [mongodbConnected, setMongodbConnected] = useState(true);
  const [pendingAuditUrl, setPendingAuditUrlState] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem('tp_pending_audit_url');
    } catch {
      return null;
    }
  });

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
      setMongodbConfigured(Boolean(status.mongodbConfigured));
      setMongodbConnected(Boolean(status.mongodbConnected));
    } catch {
      setHealth(null);
    }
  }, []);

  const refreshPublicContact = useCallback(async () => {
    try {
      const res = await apiFetch<{ contact?: ContactLinks }>('/api/config/public');
      if (res.contact) setContact(res.contact);
    } catch {
      // ignore
    }
  }, []);

  const refreshQuota = useCallback(async (): Promise<AuditQuotaStatus | null> => {
    try {
      const res = await apiFetch<{
        quota?: AuditQuotaStatus;
        contact?: ContactLinks;
      }>('/api/membership/status');
      const nextQuota = res.quota ?? null;
      setQuota(nextQuota);
      if (res.contact) setContact(res.contact);
      if (nextQuota) {
        setUser((prev) =>
          prev
            ? {
                ...prev,
                subscriptionStatus: nextQuota.subscriptionStatus,
                subscriptionPlan: nextQuota.plan,
                isPremium: nextQuota.isPremium,
                accountStatus: nextQuota.accountStatus,
              }
            : prev
        );
      }
      return nextQuota;
    } catch {
      return null;
    }
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    try {
      const res = await apiFetch<AuthMeResponse>('/api/auth/me');
      if (typeof res.mongodbConfigured === 'boolean') {
        setMongodbConfigured(res.mongodbConfigured);
      }
      if (typeof res.mongodbConnected === 'boolean') {
        setMongodbConnected(res.mongodbConnected);
      }
      if (res.contact) {
        setContact(res.contact);
      }
      if (res.authenticated && res.user) {
        setUser(res.user);
        setQuota(res.quota ?? null);
        return res.user;
      }
      setUser(null);
      setQuota(null);
      return null;
    } catch {
      setUser(null);
      setQuota(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    void refreshPublicContact();
    void refreshUser();
  }, [refreshHealth, refreshPublicContact, refreshUser]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<AuthActionResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setUser(res.user);
    setQuota(res.quota);
    if (res.contact) setContact(res.contact);
    return res;
  }, []);

  const signup = useCallback(async (fullName: string, email: string, password: string) => {
    const res = await apiFetch<AuthActionResponse>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    });
    setUser(res.user);
    setQuota(res.quota);
    if (res.contact) setContact(res.contact);
    return res;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network errors on logout
    }
    setUser(null);
    setQuota(null);
    void refreshPublicContact();
  }, [refreshPublicContact]);

  return (
    <AuthContext.Provider
      value={{
        user,
        quota,
        contact,
        loading,
        health,
        mongodbConfigured,
        mongodbConnected,
        pendingAuditUrl,
        setPendingAuditUrl,
        refreshUser,
        refreshQuota,
        refreshHealth,
        login,
        signup,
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

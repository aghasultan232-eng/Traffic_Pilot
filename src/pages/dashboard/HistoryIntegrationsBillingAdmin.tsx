import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  Moon,
  Pencil,
  Plug,
  RefreshCw,
  ShieldAlert,
  Sun,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiFetch, getErrorMessage, humanizeErrorMessage } from '../../lib/api';
import { exportAuditPdf } from '../../lib/pdfExport';
import type {
  Audit,
  AuditFinding,
  HealthStatus,
  IntegrationItem,
  PlanDefinition,
  Recommendation,
  Subscription,
  User,
} from '../../types';

// ==================== AUDIT HISTORY ====================
export function AuditHistoryPage() {
  const { quota } = useAuth();
  const [audits, setAudits] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const [comparison, setComparison] = useState<{ auditA: Audit; auditB: Audit } | null>(null);

  useEffect(() => {
    apiFetch<{ audits: Audit[] }>('/api/audits?limit=30')
      .then((res) => {
        setAudits(res.audits);
        const completed = res.audits.filter((a) => a.auditStatus === 'completed');
        if (completed.length >= 2) {
          setCompareA(completed[1]._id);
          setCompareB(completed[0]._id);
        }
      })
      .catch(() => null)
      .finally(() => setLoading(false));
  }, []);

  const handleCompare = async () => {
    if (!compareA || !compareB || compareA === compareB) return;
    const res = await apiFetch<{ auditA: Audit; auditB: Audit }>(
      `/api/audits/compare?a=${encodeURIComponent(compareA)}&b=${encodeURIComponent(compareB)}`
    );
    setComparison(res);
  };

  const handleExport = async (auditId: string) => {
    const res = await apiFetch<{
      audit: Audit;
      findings: AuditFinding[];
      recommendations: Recommendation[];
    }>(`/api/audits/${auditId}`);
    const isPaidPlan = Boolean(quota && quota.plan !== 'free');
    exportAuditPdf(res.audit, res.findings, res.recommendations, isPaidPlan);
  };

  if (loading) {
    return <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  const completedAudits = audits.filter((a) => a.auditStatus === 'completed');

  return (
    <div className="space-y-6">
      {completedAudits.length >= 2 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">Compare Two Audits</h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <select
              value={compareA}
              onChange={(e) => setCompareA(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
            >
              {completedAudits.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.domain} · {new Date(a.auditDate).toLocaleString()} ({a.overallScore}/100)
                </option>
              ))}
            </select>
            <select
              value={compareB}
              onChange={(e) => setCompareB(e.target.value)}
              className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
            >
              {completedAudits.map((a) => (
                <option key={a._id} value={a._id}>
                  {a.domain} · {new Date(a.auditDate).toLocaleString()} ({a.overallScore}/100)
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleCompare()}
              className="px-4 py-2 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap"
            >
              Compare Audits
            </button>
          </div>

          {comparison && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
              {[
                ['Overall', comparison.auditA.overallScore, comparison.auditB.overallScore],
                ['SEO', comparison.auditA.seoScore, comparison.auditB.seoScore],
                ['Technical', comparison.auditA.technicalScore, comparison.auditB.technicalScore],
                ['Performance', comparison.auditA.performanceScore, comparison.auditB.performanceScore],
                ['Content', comparison.auditA.contentScore, comparison.auditB.contentScore],
                ['Mobile', comparison.auditA.mobileScore, comparison.auditB.mobileScore],
              ].map(([label, a, b]) => {
                const diff = Number(b) - Number(a);
                return (
                  <div key={String(label)} className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                    <div className="text-slate-500 dark:text-slate-400">{label}</div>
                    <div className="mt-1 font-mono font-bold text-slate-950 dark:text-white tabular-nums">
                      {a} → {b}
                    </div>
                    <div
                      className={`font-mono text-[11px] tabular-nums ${
                        diff >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {diff >= 0 ? `+${diff}` : diff}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white mb-4">Audit History</h1>
        {audits.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">No website audits recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">Audit Date</th>
                  <th className="py-2.5 pr-4">Website</th>
                  <th className="py-2.5 pr-4 text-right">Overall Score</th>
                  <th className="py-2.5 pr-4 text-right">Issues</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {audits.map((a) => (
                  <tr key={a._id}>
                    <td className="py-3 pr-4 tabular-nums text-slate-700 dark:text-slate-300">
                      {new Date(a.auditDate).toLocaleString()}
                    </td>
                    <td className="py-3 pr-4 font-mono font-semibold text-slate-950 dark:text-white">{a.domain}</td>
                    <td className="py-3 pr-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {a.auditStatus === 'completed' ? `${a.overallScore}/100` : '—'}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                      {a.findingsCount}
                    </td>
                    <td className="py-3 pr-4 capitalize text-slate-700 dark:text-slate-300">{a.auditStatus}</td>
                    <td className="py-3 text-right">
                      {a.auditStatus === 'completed' && (
                        <button
                          type="button"
                          onClick={() => void handleExport(a._id)}
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

// ==================== INTEGRATIONS CENTER ====================
export function IntegrationsPage() {
  const [integrations, setIntegrations] = useState<IntegrationItem[]>([]);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [connectingProvider, setConnectingProvider] = useState<
    'google_search_console' | 'google_analytics_4' | null
  >(null);
  const popupRef = useRef<Window | null>(null);
  const pollRef = useRef<number | null>(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current !== null) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{
        integrations: IntegrationItem[];
        googleOAuthConfigured: boolean;
      }>('/api/integrations');
      setIntegrations(res.integrations);
      setGoogleOAuthConfigured(res.googleOAuthConfigured);
    } catch (e) {
      setErr(getErrorMessage(e, 'Unable to load integration status.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      const data = event.data as { type?: string; provider?: string; error?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OAUTH_INTEGRATION_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setErr(null);
        setMsg(`Connected ${(data.provider || 'Google integration').replace(/_/g, ' ')}.`);
        void load();
      } else if (data.type === 'OAUTH_INTEGRATION_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        setErr(
          data.error
            ? humanizeErrorMessage(data.error)
            : 'We could not connect your Google account. Please try again.'
        );
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [load, stopPolling]);

  const getStatus = (provider: string) =>
    integrations.find((i) => i.provider === provider)?.status === 'connected';

  const connectGoogle = async (provider: 'google_search_console' | 'google_analytics_4') => {
    setErr(null);
    setMsg(null);
    setConnectingProvider(provider);

    const popup = window.open(
      'about:blank',
      `tp_${provider}_oauth`,
      'width=540,height=680,menubar=no,toolbar=no,status=no'
    );

    if (!popup) {
      setConnectingProvider(null);
      setErr('Popups were blocked by your browser. Please allow popups for this site and try again.');
      return;
    }

    popupRef.current = popup;

    try {
      const res = await apiFetch<{ authUrl: string }>(
        `/api/integrations/google/connect?provider=${provider}`
      );
      if (popup.closed) {
        setConnectingProvider(null);
        popupRef.current = null;
        return;
      }

      popup.location.replace(res.authUrl);

      stopPolling();
      pollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnectingProvider(null);
        void load();
      }, 450);
    } catch (e) {
      stopPolling();
      if (!popup.closed) popup.close();
      popupRef.current = null;
      setConnectingProvider(null);
      setErr(getErrorMessage(e, 'Unable to start Google sign-in. Please try again.'));
    }
  };

  const disconnect = async (provider: string) => {
    await apiFetch(`/api/integrations/${provider}/disconnect`, { method: 'POST' });
    await load();
  };

  if (loading) {
    return <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">Integrations</h1>
        <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
          Connect your Google Search Console and Google Analytics 4 accounts in read-only mode to
          view verified clicks, impressions, queries, and organic sessions. Traffic Pilot never
          modifies your website or Google properties.
        </p>
        {msg && (
          <div className="mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
            {msg}
          </div>
        )}
        {err && (
          <div className="mt-4 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200">
            {err}
          </div>
        )}
      </div>

      {/* Google Search Console & GA4 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {[
          {
            id: 'google_search_console' as const,
            title: 'Google Search Console',
            desc: 'Import real search clicks, impressions, CTR, average position, and top queries.',
          },
          {
            id: 'google_analytics_4' as const,
            title: 'Google Analytics 4',
            desc: 'Import verified total users, sessions, and organic search landing traffic.',
          },
        ].map((g) => {
          const connected = getStatus(g.id);
          return (
            <div key={g.id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">{g.title}</h2>
                <span
                  className={`text-xs font-semibold ${
                    connected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {connected ? 'Connected' : 'Disconnected'}
                </span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{g.desc}</p>
              {!googleOAuthConfigured && (
                <div className="p-2.5 rounded bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-900 dark:text-amber-200">
                  Google authorization is temporarily unavailable. Please contact support to enable it.
                </div>
              )}
              {connected ? (
                <button
                  type="button"
                  onClick={() => void disconnect(g.id)}
                  className="px-4 py-2 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Disconnect
                </button>
              ) : (
                <button
                  type="button"
                  disabled={connectingProvider !== null || !googleOAuthConfigured}
                  onClick={() => void connectGoogle(g.id)}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {connectingProvider === g.id ? 'Connecting...' : 'Authorize via Google OAuth'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ==================== SETTINGS, BILLING & SUPPORT ====================
export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(user?.name || '');
  const [isEditingName, setIsEditingName] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [adminBootstrap, setAdminBootstrap] = useState<{
    hasAdmin: boolean;
    adminEmailConfigured: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isEditingName && user?.name !== undefined) {
      setName(user.name);
    }
  }, [user?.name, isEditingName]);

  useEffect(() => {
    if (!msg && !err) return;
    const timer = window.setTimeout(() => {
      setMsg(null);
      setErr(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [msg, err]);

  useEffect(() => {
    apiFetch<{ hasAdmin: boolean; adminEmailConfigured: boolean }>(
      '/api/auth/admin-bootstrap-status'
    )
      .then(setAdminBootstrap)
      .catch(() => null);
  }, []);

  const handleEnableNameEdit = () => {
    setIsEditingName(true);
    window.setTimeout(() => {
      nameInputRef.current?.focus();
    }, 0);
  };

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isEditingName || saving) return;
    setMsg(null);
    setErr(null);
    setSaving(true);
    try {
      await apiFetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name: name.trim() }),
      });
      await refreshUser();
      setIsEditingName(false);
      setMsg('Changes saved successfully.');
    } catch (e) {
      setErr(getErrorMessage(e, 'Could not update your profile. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const resendVerify = async () => {
    setMsg(null);
    setErr(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      setMsg(res.message);
    } catch (e) {
      setErr(getErrorMessage(e, 'Could not send verification email right now.'));
    }
  };

  const claimAdmin = async () => {
    setErr(null);
    setMsg(null);
    try {
      await apiFetch('/api/auth/claim-admin', { method: 'POST' });
      await refreshUser();
      setMsg('Initial Administrator role claimed.');
      setAdminBootstrap({ hasAdmin: true, adminEmailConfigured: Boolean(adminBootstrap?.adminEmailConfigured) });
    } catch (e) {
      setErr(getErrorMessage(e, 'Unable to update your account role.'));
    }
  };

  const canSave = isEditingName && !saving && name.trim().length >= 2;

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">Account Settings</h1>
        <AnimatePresence>
          {msg && (
            <motion.div
              key="settings-success"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200"
            >
              {msg}
            </motion.div>
          )}
          {err && (
            <motion.div
              key="settings-error"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200"
            >
              {err}
            </motion.div>
          )}
        </AnimatePresence>
        <form onSubmit={saveProfile} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
            <div className="relative">
              <input
                ref={nameInputRef}
                type="text"
                required
                minLength={2}
                readOnly={!isEditingName}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full pl-3.5 pr-10 py-2 rounded-lg border text-sm transition-colors focus:outline-none ${
                  isEditingName
                    ? 'border-blue-500 dark:border-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-700 dark:text-slate-300 cursor-default'
                }`}
              />
              <button
                type="button"
                onClick={handleEnableNameEdit}
                aria-label="Edit full name"
                title={isEditingName ? 'Editing name' : 'Click to edit name'}
                className={`absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-md transition-colors cursor-pointer ${
                  isEditingName
                    ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/60'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800'
                }`}
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user?.email || ''}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-sm text-slate-500 dark:text-slate-400"
            />
            <div className="mt-1.5 flex items-center gap-3 text-xs">
              <span className={user?.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                {user?.emailVerified ? 'Email Verified' : 'Email Not Verified'}
              </span>
              {!user?.emailVerified && (
                <button
                  type="button"
                  onClick={() => void resendVerify()}
                  className="text-blue-600 dark:text-blue-400 underline font-medium cursor-pointer"
                >
                  Resend Verification Email
                </button>
              )}
            </div>
          </div>
          <button
            type="submit"
            disabled={!canSave}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
          Workspace Appearance
        </h2>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Choose between Light and Dark mode for both your public site and dashboard workspace.
        </p>
        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => setTheme('light')}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              theme === 'light'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>Light Mode</span>
          </button>
          <button
            type="button"
            onClick={() => setTheme('dark')}
            className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
              theme === 'dark'
                ? 'border-blue-500 bg-blue-950/60 text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>Dark Mode</span>
          </button>
        </div>
      </div>

      {adminBootstrap && !adminBootstrap.hasAdmin && user?.role !== 'admin' && (
        <div className="bg-amber-50 dark:bg-amber-950/50 rounded-xl border border-amber-200 dark:border-amber-900 p-6 space-y-3">
          <div className="font-display text-sm font-bold text-amber-950 dark:text-amber-200">
            First-Run Administrator Setup
          </div>
          <p className="text-xs text-amber-900 dark:text-amber-200/90">
            No administrator account has been claimed in MongoDB yet. Claim initial administrator
            access for this workspace (locks permanently once claimed).
          </p>
          <button
            type="button"
            onClick={() => void claimAdmin()}
            className="px-4 py-2 bg-slate-950 dark:bg-amber-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            Claim Initial Admin Role
          </button>
        </div>
      )}
    </div>
  );
}

export function BillingPage() {
  const { refreshUser, refreshQuota } = useAuth();
  const [sub, setSub] = useState<Subscription | null>(null);
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const [stripeConfigured, setStripeConfigured] = useState(true);
  const [loading, setLoading] = useState(true);
  const [preparingCheckouts, setPreparingCheckouts] = useState(false);
  const [busyPlan, setBusyPlan] = useState<'pro' | 'business' | 'portal' | 'confirm' | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preloadedCheckouts, setPreloadedCheckouts] = useState<
    Partial<Record<'pro' | 'business', { url: string; sessionId?: string }>>
  >({});
  const [preloadedPortalUrl, setPreloadedPortalUrl] = useState<string | null>(null);
  const [pendingSyncSession, setPendingSyncSession] = useState<{
    sessionId: string;
    planName: string;
  } | null>(null);
  const [fallbackPortalLink, setFallbackPortalLink] = useState<string | null>(null);

  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;

  const prepareCheckoutLinks = useCallback(
    async (currentPlan: string, isStripeReady: boolean) => {
      if (!isStripeReady) {
        setPreloadedCheckouts({});
        setPreloadedPortalUrl(null);
        return;
      }

      const targets: Array<'pro' | 'business'> =
        currentPlan === 'free' ? ['pro', 'business'] : currentPlan === 'pro' ? ['business'] : [];

      if (targets.length === 0 && currentPlan === 'free') {
        setPreloadedCheckouts({});
        return;
      }

      setPreparingCheckouts(true);
      try {
        const entries = await Promise.all(
          targets.map(async (planId) => {
            try {
              const res = await apiFetch<{ checkoutUrl: string; sessionId?: string }>(
                '/api/billing/checkout',
                {
                  method: 'POST',
                  body: JSON.stringify({ plan: planId }),
                }
              );
              return res.checkoutUrl
                ? ([planId, { url: res.checkoutUrl, sessionId: res.sessionId }] as const)
                : null;
            } catch {
              return null;
            }
          })
        );

        const nextMap: Partial<Record<'pro' | 'business', { url: string; sessionId?: string }>> = {};
        for (const entry of entries) {
          if (entry) nextMap[entry[0]] = entry[1];
        }
        setPreloadedCheckouts(nextMap);

        if (currentPlan !== 'free') {
          try {
            const portalRes = await apiFetch<{ portalUrl: string }>('/api/billing/portal', {
              method: 'POST',
            });
            setPreloadedPortalUrl(portalRes.portalUrl || null);
          } catch {
            setPreloadedPortalUrl(null);
          }
        } else {
          setPreloadedPortalUrl(null);
        }
      } finally {
        setPreparingCheckouts(false);
      }
    },
    []
  );

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, p] = await Promise.all([
        apiFetch<{ subscription: Subscription; stripeConfigured: boolean }>(
          '/api/billing/subscription'
        ),
        apiFetch<{ plans: PlanDefinition[] }>('/api/billing/plans'),
      ]);
      setSub(s.subscription);
      setStripeConfigured(s.stripeConfigured);
      setPlans(p.plans);
      void prepareCheckoutLinks(s.subscription?.plan || 'free', s.stripeConfigured);
    } catch (e) {
      setError(getErrorMessage(e, 'Unable to load billing plans and subscription.'));
    } finally {
      setLoading(false);
    }
  }, [prepareCheckoutLinks]);

  const confirmCheckoutSession = useCallback(
    async (sessionId: string, silent = false) => {
      if (!silent) {
        setBusyPlan('confirm');
        setError(null);
      }
      try {
        const res = await apiFetch<{ confirmed: boolean; plan: string; subscription: Subscription }>(
          '/api/billing/confirm-session',
          {
            method: 'POST',
            body: JSON.stringify({ sessionId }),
          }
        );
        setSub(res.subscription);
        setPendingSyncSession(null);
        setSuccessMsg(
          `Payment verified! Your workspace has been upgraded to the ${res.plan.toUpperCase()} plan.`
        );
        await Promise.all([refreshUser(), refreshQuota(), loadBilling()]);
      } catch (e) {
        if (!silent) {
          setError(
            getErrorMessage(
              e,
              'Unable to confirm your payment yet. Please finish checkout, then click Sync Plan.'
            )
          );
        }
      } finally {
        if (!silent) setBusyPlan(null);
      }
    },
    [loadBilling, refreshQuota, refreshUser]
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const checkoutState = params.get('checkout');
    const sessionId = params.get('session_id');

    if (checkoutState === 'success' && sessionId) {
      window.history.replaceState({}, '', '/dashboard/billing');
      void confirmCheckoutSession(sessionId, false);
      return;
    }

    if (checkoutState === 'success') {
      window.history.replaceState({}, '', '/dashboard/billing');
      setSuccessMsg('Stripe checkout completed. Refreshing your subscription status...');
      void Promise.all([refreshUser(), refreshQuota(), loadBilling()]);
      return;
    }

    if (checkoutState === 'canceled') {
      window.history.replaceState({}, '', '/dashboard/billing');
      setError('Stripe checkout was canceled. Your current plan has not changed.');
    }

    void loadBilling();
  }, [confirmCheckoutSession, loadBilling, refreshQuota, refreshUser]);

  // Automatically check payment completion when user returns from the Stripe Checkout tab
  useEffect(() => {
    if (!pendingSyncSession?.sessionId) return;
    const onFocus = () => {
      void confirmCheckoutSession(pendingSyncSession.sessionId, true);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [pendingSyncSession, confirmCheckoutSession]);

  const handleFallbackCheckout = async (plan: 'pro' | 'business') => {
    setError(null);
    setSuccessMsg(null);
    setBusyPlan(plan);
    try {
      const res = await apiFetch<{ checkoutUrl: string; sessionId?: string }>(
        '/api/billing/checkout',
        {
          method: 'POST',
          body: JSON.stringify({ plan }),
        }
      );

      if (!res.checkoutUrl) {
        throw new Error('Stripe did not return a valid checkout URL.');
      }

      setPreloadedCheckouts((prev) => ({
        ...prev,
        [plan]: { url: res.checkoutUrl, sessionId: res.sessionId },
      }));

      if (!isEmbedded) {
        window.location.assign(res.checkoutUrl);
        return;
      }

      if (res.sessionId) {
        setPendingSyncSession({
          sessionId: res.sessionId,
          planName: plan === 'business' ? 'Business' : 'Pro',
        });
      }
    } catch (e) {
      setError(getErrorMessage(e, 'Unable to open checkout right now. Please try again.'));
    } finally {
      setBusyPlan(null);
    }
  };

  const handleFallbackPortal = async () => {
    setError(null);
    setSuccessMsg(null);
    setFallbackPortalLink(null);
    setBusyPlan('portal');
    try {
      const res = await apiFetch<{ portalUrl: string }>('/api/billing/portal', { method: 'POST' });
      if (!res.portalUrl) {
        throw new Error('Stripe did not return a valid billing portal URL.');
      }

      setPreloadedPortalUrl(res.portalUrl);
      if (!isEmbedded) {
        window.location.assign(res.portalUrl);
        return;
      }
      setFallbackPortalLink(res.portalUrl);
    } catch (e) {
      setError(getErrorMessage(e, 'Unable to open billing management right now.'));
    } finally {
      setBusyPlan(null);
    }
  };

  if (loading && plans.length === 0) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          <div className="h-72 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-slate-500 dark:text-slate-400">Current Subscription</div>
          <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white uppercase mt-0.5">
            {sub?.plan || 'free'} Plan
          </h1>
          {sub && (
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 tabular-nums">
              Audits Used: {sub.auditsUsedThisMonth} / {sub.monthlyAuditLimit} · Status:{' '}
              <span className="capitalize font-semibold">{sub.status}</span>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadBilling()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {stripeConfigured &&
            (preloadedPortalUrl ? (
              <a
                href={preloadedPortalUrl}
                target={isEmbedded ? '_blank' : '_self'}
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <CreditCard className="w-4 h-4" />
                <span>Manage Stripe Billing</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-70" />
              </a>
            ) : (
              <button
                type="button"
                disabled={busyPlan === 'portal'}
                onClick={() => void handleFallbackPortal()}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                {busyPlan === 'portal' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CreditCard className="w-4 h-4" />
                )}
                <span>{busyPlan === 'portal' ? 'Opening Portal...' : 'Manage Stripe Billing'}</span>
              </button>
            ))}
        </div>
      </div>

      {!stripeConfigured && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Online billing upgrades are temporarily unavailable right now. Please check back soon or
            contact support for help upgrading your plan.
          </span>
        </div>
      )}

      {successMsg && (
        <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{successMsg}</span>
        </div>
      )}

      {pendingSyncSession && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-slate-950 dark:text-white">
              Stripe Checkout Opened for {pendingSyncSession.planName} Plan
            </div>
            <p className="text-slate-700 dark:text-slate-300">
              Finish payment in the Stripe tab. Your plan will sync automatically when you return,
              or click Sync Plan Now below.
            </p>
          </div>
          <button
            type="button"
            disabled={busyPlan === 'confirm'}
            onClick={() => void confirmCheckoutSession(pendingSyncSession.sessionId, false)}
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold rounded-lg cursor-pointer"
          >
            {busyPlan === 'confirm' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Sync Plan Now</span>
          </button>
        </div>
      )}

      {fallbackPortalLink && (
        <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 flex flex-wrap items-center justify-between gap-4 text-xs">
          <span className="text-slate-800 dark:text-slate-200 font-medium">
            Stripe Billing Portal is ready.
          </span>
          <a
            href={fallbackPortalLink}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg"
          >
            <span>Open Stripe Billing Portal</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
          <span>{error}</span>
          {plans.length === 0 && (
            <button
              type="button"
              onClick={() => void loadBilling()}
              className="px-3 py-1.5 bg-rose-700 hover:bg-rose-800 text-white font-semibold rounded-md shrink-0 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {plans.map((p) => {
          const isCurrent = sub?.plan === p.id;
          const isBusy = busyPlan === p.id;
          const readyCheckout = p.id !== 'free' ? preloadedCheckouts[p.id] : undefined;
          const isPreparing = p.id !== 'free' && !isCurrent && preparingCheckouts && !readyCheckout;

          return (
            <div
              key={p.id}
              className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between"
            >
              <div>
                <div className="font-display text-lg font-bold text-slate-950 dark:text-white">{p.name}</div>
                <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                  ${p.priceMonthly}
                  <span className="text-xs font-normal text-slate-500 dark:text-slate-400">/mo</span>
                </div>
                <ul className="mt-4 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>{p.monthlyAuditLimit} audits / month</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <span>Up to {p.maxCrawlPages} pages / crawl</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        p.aiRecommendationsLimit > 0
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                    <span>
                      AI recommendations:{' '}
                      {p.aiRecommendationsLimit > 0
                        ? `Up to ${p.aiRecommendationsLimit} / audit`
                        : 'Pro & Business'}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        p.competitorAnalysis
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                    <span>
                      10 Competitors per audit:{' '}
                      {p.competitorAnalysis ? 'Included' : 'Pro & Business'}
                    </span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2
                      className={`w-3.5 h-3.5 shrink-0 ${
                        p.pdfExport
                          ? 'text-blue-600 dark:text-blue-400'
                          : 'text-slate-300 dark:text-slate-600'
                      }`}
                    />
                    <span>
                      PDF audit report export:{' '}
                      {p.pdfExport ? 'Included' : 'Pro & Business'}
                    </span>
                  </li>
                </ul>
              </div>

              {p.id !== 'free' && !isCurrent && readyCheckout?.url ? (
                <a
                  href={readyCheckout.url}
                  target={isEmbedded ? '_blank' : '_self'}
                  rel="noopener noreferrer"
                  onClick={() => {
                    setError(null);
                    setSuccessMsg(null);
                    if (readyCheckout.sessionId) {
                      setPendingSyncSession({
                        sessionId: readyCheckout.sessionId,
                        planName: p.name,
                      });
                    }
                  }}
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white"
                >
                  <span>Upgrade to {p.name}</span>
                  {isEmbedded && <ExternalLink className="w-3.5 h-3.5" />}
                </a>
              ) : (
                <button
                  type="button"
                  disabled={isCurrent || p.id === 'free' || busyPlan !== null || isPreparing}
                  onClick={() => p.id !== 'free' && void handleFallbackCheckout(p.id)}
                  className="mt-6 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 text-white cursor-pointer"
                >
                  {(isBusy || isPreparing) && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {isCurrent
                      ? 'Current Plan'
                      : p.id === 'free'
                      ? 'Free Tier'
                      : isBusy || isPreparing
                      ? 'Preparing Checkout...'
                      : `Upgrade to ${p.name}`}
                  </span>
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function SupportPage() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 max-w-4xl">
      <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
        Help &amp; Support
      </h1>
      <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            1. Running a Website Audit
          </h2>
          <p className="mt-1">
            Open <strong>Website Audit</strong> in the sidebar, enter any public website URL, and
            Traffic Pilot will run a read-only crawl covering SEO structure, technical health, page
            speed, content quality, and mobile readiness without modifying your site.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            2. Connecting Google Search Console &amp; Google Analytics 4
          </h2>
          <p className="mt-1">
            Visit <strong>Integrations</strong> to grant read-only access to your Google Search
            Console or Google Analytics 4 account so your Traffic Analysis dashboard displays verified
            clicks, impressions, top queries, and organic sessions.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            3. Need Personal Assistance?
          </h2>
          <p className="mt-1">
            If you run into an issue with an audit, billing, or your account, visit the{' '}
            <a href="/contact" className="font-semibold text-blue-600 dark:text-blue-400 underline">
              Contact Support
            </a>{' '}
            page to send a direct message to our team.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            4. AI Recommendations &amp; Competitor Analysis
          </h2>
          <p className="mt-1">
            On <strong>Pro</strong> and <strong>Business</strong> plans, each audit includes up to
            10 discovered competitors and prioritized AI recommendations with copy-ready fixes and
            step-by-step guidance under <strong>Recommendations</strong>.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            5. Audit History, PDF Exports &amp; Billing Management
          </h2>
          <p className="mt-1">
            Compare previous scans anytime in <strong>Audit History</strong>, export shareable PDF
            reports on paid plans, and upgrade, sync, or manage your subscription directly from{' '}
            <strong>Billing &amp; Plan</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}

// ==================== PROTECTED ADMIN PANEL ====================
export function AdminPanelPage() {
  const [data, setData] = useState<{
    metrics: {
      totalUsers: number;
      totalWebsites: number;
      totalAudits: number;
      runningAudits: number;
      failedAudits: number;
      paidSubscriptions: number;
    };
    users: Array<User & { _id: string; accountStatus: string }>;
    recentAudits: Audit[];
    errorLogs: Array<{ _id: string; title: string; details: string; createdAt: string }>;
    configStatus: HealthStatus['config'];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdmin = async () => {
    try {
      const res = await apiFetch<typeof data>('/api/admin/overview');
      setData(res);
    } catch (e) {
      setError(getErrorMessage(e, 'You do not have permission to view this page.'));
    }
  };

  useEffect(() => {
    void loadAdmin();
  }, []);

  const updateUser = async (
    id: string,
    patch: { role?: string; accountStatus?: string; subscriptionPlan?: string }
  ) => {
    await apiFetch(`/api/admin/users/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await loadAdmin();
  };

  if (error) {
    return (
      <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 rounded-xl p-6 text-sm text-rose-800 dark:text-rose-200 flex items-center gap-3">
        <ShieldAlert className="w-5 h-5 shrink-0" />
        <span>{error}</span>
      </div>
    );
  }

  if (!data) {
    return <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-950 dark:bg-slate-900 border border-slate-800 text-white rounded-xl p-6">
        <div className="text-xs text-amber-400 font-semibold">
          Protected Administrator Console (Server-Verified RBAC)
        </div>
        <h1 className="font-display text-2xl font-bold mt-1">Platform Operations Overview</h1>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        {[
          ['Registered Users', data.metrics.totalUsers],
          ['Active Websites', data.metrics.totalWebsites],
          ['Total Audits', data.metrics.totalAudits],
          ['Running Audits', data.metrics.runningAudits],
          ['Failed Audits', data.metrics.failedAudits],
          ['Paid Subscriptions', data.metrics.paidSubscriptions],
        ].map(([label, val]) => (
          <div key={String(label)} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
            <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {val}
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
          Registered Users &amp; Subscriptions
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4">Name</th>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Plan</th>
                <th className="py-2 pr-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {data.users.map((u) => (
                <tr key={u._id}>
                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100">{u.name}</td>
                  <td className="py-2.5 pr-4 font-mono text-slate-600 dark:text-slate-300">{u.email}</td>
                  <td className="py-2.5 pr-4">
                    <select
                      value={u.role}
                      onChange={(e) => void updateUser(u._id, { role: e.target.value })}
                      className="px-2 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded text-xs"
                    >
                      <option value="user">user</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      value={u.subscriptionPlan}
                      onChange={(e) =>
                        void updateUser(u._id, { subscriptionPlan: e.target.value })
                      }
                      className="px-2 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded text-xs"
                    >
                      <option value="free">free</option>
                      <option value="pro">pro</option>
                      <option value="business">business</option>
                    </select>
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      value={u.accountStatus}
                      onChange={(e) => void updateUser(u._id, { accountStatus: e.target.value })}
                      className="px-2 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 rounded text-xs"
                    >
                      <option value="active">active</option>
                      <option value="suspended">suspended</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center gap-2 mb-4">
          <Plug className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            Platform Provider Configuration (Developer / Admin)
          </h2>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {[
            ['Gemini AI Provider', data.configStatus?.geminiConfigured, 'GEMINI_API_KEY'],
            ['Google OAuth Sign-In', data.configStatus?.googleOAuthConfigured, 'GOOGLE_CLIENT_ID'],
            ['Apple Sign In', data.configStatus?.appleOAuthConfigured, 'APPLE_CLIENT_ID'],
            ['PageSpeed Insights API', true, 'Optional PAGESPEED_API_KEY'],
            ['SEO Data Provider (Serper)', data.configStatus?.serperConfigured, 'Optional SERPER_API_KEY'],
            ['Stripe Billing', data.configStatus?.stripeConfigured, 'STRIPE_SECRET_KEY'],
          ].map(([label, ready, envName]) => (
            <div key={String(label)} className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-slate-100">{label}</span>
                <span className={ready ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-700 dark:text-amber-400 font-semibold'}>
                  {ready ? 'Configured' : 'Not Configured'}
                </span>
              </div>
              <div className="mt-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">{envName}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
          Recent System Errors ({data.errorLogs.length})
        </h2>
        {data.errorLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">No system errors logged.</p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data.errorLogs.map((log) => (
              <div key={log._id} className="py-2.5">
                <div className="font-semibold text-rose-800 dark:text-rose-400">{log.title}</div>
                <div className="text-slate-600 dark:text-slate-300">{log.details}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

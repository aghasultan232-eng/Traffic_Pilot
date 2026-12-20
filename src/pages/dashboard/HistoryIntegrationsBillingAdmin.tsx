import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  Lock,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sun,
  Users,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { apiFetch, getErrorMessage, humanizeErrorMessage } from '../../lib/api';
import { exportAuditPdf } from '../../lib/pdfExport';
import { ContactButtons } from '../../components/ContactButtons';
import type {
  AccountStatus,
  AdminOverviewData,
  AdminUserRow,
  Audit,
  AuditFinding,
  IntegrationItem,
  Recommendation,
} from '../../types';

// ==================== AUDIT HISTORY ====================
export function AuditHistoryPage({ onNavigate }: { onNavigate?: (path: string) => void }) {
  const { quota } = useAuth();
  const [audits, setAudits] = useState<Audit[]>([]);
  const [loading, setLoading] = useState(true);
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');
  const [comparison, setComparison] = useState<{ auditA: Audit; auditB: Audit } | null>(null);

  const isPaidPlan = Boolean(quota?.isPremium);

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
    if (!isPaidPlan) {
      onNavigate?.('/dashboard/billing');
      return;
    }
    const res = await apiFetch<{
      audit: Audit;
      findings: AuditFinding[];
      recommendations: Recommendation[];
    }>(`/api/audits/${auditId}`);
    exportAuditPdf(res.audit, res.findings, res.recommendations, true);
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
                      {a.auditStatus === 'completed' &&
                        (isPaidPlan ? (
                          <button
                            type="button"
                            onClick={() => void handleExport(a._id)}
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>PDF</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onNavigate?.('/dashboard/billing')}
                            className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 font-medium cursor-pointer"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Unlock PDF</span>
                          </button>
                        ))}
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

// ==================== SETTINGS ====================
export function SettingsPage() {
  const { user, refreshUser } = useAuth();
  const { theme, setTheme } = useTheme();
  const [name, setName] = useState(user?.fullName || user?.name || '');
  const [isEditingName, setIsEditingName] = useState(false);
  const [saving, setSaving] = useState(false);
  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!isEditingName && user) {
      setName(user.fullName || user.name || '');
    }
  }, [user, isEditingName]);

  useEffect(() => {
    if (!msg && !err) return;
    const timer = window.setTimeout(() => {
      setMsg(null);
      setErr(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [msg, err]);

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
        body: JSON.stringify({ fullName: name.trim(), name: name.trim() }),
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

  const canSave = isEditingName && !saving && name.trim().length >= 2;

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">Account Settings</h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Click the pencil icon next to Full Name to edit your display name. Your registered email
          address is locked to your account.
        </p>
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
                    ? 'border-blue-500 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100'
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
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Registered Email <span className="text-slate-400 font-normal">(locked)</span>
            </label>
            <input
              type="email"
              readOnly
              value={user?.email || ''}
              className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-slate-500 dark:text-slate-400 text-sm cursor-default"
            />
          </div>
          <button
            type="submit"
            disabled={!canSave}
            className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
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
          Choose between Light and Dark mode for both the public site and dashboard workspace.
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
    </div>
  );
}

// ==================== MEMBERSHIP & MANUAL UPGRADE ====================
export function MembershipPage() {
  const { user, quota, refreshQuota, refreshUser } = useAuth();
  const [requesting, setRequesting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const isPremium = Boolean(quota?.isPremium || user?.isPremium);
  const isPending = !isPremium && (quota?.subscriptionStatus === 'payment_pending' || user?.subscriptionStatus === 'payment_pending');
  const isRestricted = user?.accountStatus === 'suspended' || user?.accountStatus === 'revoked';
  const auditsUsed = quota?.auditsUsed ?? 0;
  const auditLimit = quota?.monthlyAuditLimit ?? 3;
  const auditsRemaining = Math.max(0, quota?.auditsRemaining ?? auditLimit - auditsUsed);

  const handleRequestUpgrade = async () => {
    setErr(null);
    setMsg(null);
    setRequesting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/membership/request-upgrade', {
        method: 'POST',
      });
      setMsg(res.message);
      await Promise.all([refreshQuota(), refreshUser()]);
    } catch (e) {
      setErr(getErrorMessage(e, 'Could not submit your upgrade request. Please try again.'));
    } finally {
      setRequesting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
              Membership &amp; Access Status
            </div>
            <h1 className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white">
              {isPremium
                ? 'Premium Access Active'
                : isPending
                ? 'Payment Pending Verification'
                : 'Free Trial Account'}
            </h1>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
              Account: <span className="font-semibold text-slate-900 dark:text-white">{user?.email}</span>
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
              isRestricted
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                : isPremium
                ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                : isPending
                ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                : 'bg-blue-50 dark:bg-blue-950/60 border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300'
            }`}
          >
            {isPremium ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
            <span>
              {isRestricted
                ? user?.accountStatus === 'suspended'
                  ? 'SUSPENDED'
                  : 'REVOKED'
                : isPremium
                ? 'PREMIUM'
                : isPending
                ? 'PAYMENT PENDING'
                : 'FREE TRIAL'}
            </span>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-slate-500 dark:text-slate-400">Audits Used</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {auditsUsed} <span className="text-sm font-normal text-slate-400">/ {auditLimit}</span>
            </div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-slate-500 dark:text-slate-400">Remaining Credits</div>
            <div className="mt-1 font-mono text-2xl font-bold tabular-nums text-slate-950 dark:text-white">
              {auditsRemaining}
            </div>
          </div>
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
            <div className="text-slate-500 dark:text-slate-400">Access Expiration</div>
            <div className="mt-1 text-sm font-semibold text-slate-950 dark:text-white">
              {isPremium
                ? quota?.accessExpiresAt
                  ? new Date(quota.accessExpiresAt).toLocaleDateString()
                  : 'No expiration set'
                : 'Free Trial'}
            </div>
          </div>
        </div>

        {msg && (
          <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{msg}</span>
          </div>
        )}
        {err && (
          <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{err}</span>
          </div>
        )}

        {isPremium ? (
          <div className="p-5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-sm text-emerald-950 dark:text-emerald-100 space-y-1">
            <div className="font-semibold">You have full Premium Access.</div>
            <p className="text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
              Up to 100 audits/month, 25 crawled pages per audit, copy-ready AI recommendations,
              10-competitor discovery, and PDF exports are all unlocked on your account.
            </p>
          </div>
        ) : (
          <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="space-y-2">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                How Manual Premium Activation Works
              </h2>
              <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <li>Click <strong>Get Full Access</strong> below to flag your account as <strong>Payment Pending</strong>.</li>
                <li>Contact our administrator through <strong>WhatsApp</strong> or <strong>Gmail</strong> (your registered email is pre-filled).</li>
                <li>Discuss payment details and complete your payment manually with the administrator.</li>
                <li>Once verified, the administrator immediately activates <strong>Premium Access</strong> on your account.</li>
              </ol>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {!isPending && !isRestricted && (
                <button
                  type="button"
                  disabled={requesting}
                  onClick={() => void handleRequestUpgrade()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  <Wallet className="w-4 h-4" />
                  <span>{requesting ? 'Submitting Request...' : 'Get Full Access'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  void refreshQuota();
                  void refreshUser();
                }}
                className="inline-flex items-center gap-2 px-4 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Status</span>
              </button>
            </div>

            {isPending && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-950 dark:text-amber-100 space-y-1">
                <div className="font-semibold">
                  Your account is marked as Payment Pending
                  {quota?.paymentRequestedAt
                    ? ` (requested on ${new Date(quota.paymentRequestedAt).toLocaleString()})`
                    : ''}.
                </div>
                <p className="text-amber-900 dark:text-amber-200">
                  Premium features remain locked until our administrator verifies your payment and
                  activates your account. Use either button below to message us directly.
                </p>
              </div>
            )}

            <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                Contact Administrator to Complete Upgrade
              </div>
              <ContactButtons />
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
          Free Trial vs. Premium Access
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="font-bold text-sm text-slate-950 dark:text-white">Free Trial</div>
            <ul className="space-y-1.5 text-slate-600 dark:text-slate-300">
              <li>• Limited trial audits (up to 5 pages per crawl)</li>
              <li>• Full 0–100 diagnostic score &amp; issue list</li>
              <li>• AI recommendations locked</li>
              <li>• Competitor discovery &amp; PDF exports locked</li>
            </ul>
          </div>
          <div className="p-4 rounded-xl border border-blue-500 bg-slate-950 text-white space-y-2">
            <div className="font-bold text-sm">Premium Access</div>
            <ul className="space-y-1.5 text-slate-200">
              <li>• Up to 100 audits/month (25 pages per crawl)</li>
              <li>• Up to 25 copy-ready AI recommendations/audit</li>
              <li>• 10-competitor discovery &amp; keyword gaps</li>
              <li>• Downloadable PDF reports &amp; priority checks</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==================== HELP & SUPPORT ====================
export function SupportPage() {
  return (
    <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-6 max-w-4xl">
      <div className="space-y-2">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Help &amp; Support
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Need help with your SEO audit or ready to upgrade? Contact our team via WhatsApp or Gmail.
        </p>
        <ContactButtons compact className="pt-1" />
      </div>

      <div className="space-y-4 text-xs text-slate-700 dark:text-slate-300 leading-relaxed pt-2 border-t border-slate-100 dark:border-slate-800">
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            1. Running Your Free Trial Website Audits
          </h2>
          <p className="mt-1">
            Open <strong>Website Audit</strong> in the sidebar, enter any public website URL, and
            Traffic Pilot will run a read-only diagnostic covering SEO structure, technical health,
            page speed, content quality, and mobile readiness.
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
            If you run into an issue with an audit, upgrade request, or report, use the WhatsApp or
            Gmail buttons above or visit the{' '}
            <a href="/contact" className="font-semibold text-blue-600 dark:text-blue-400 underline">
              Contact Support
            </a>{' '}
            page to send a direct message to Traffic Pilot.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            4. AI Recommendations &amp; Competitor Analysis (Premium Access)
          </h2>
          <p className="mt-1">
            During your free trial, only the diagnostic report is shown. After our administrator
            activates <strong>Premium Access</strong> on your account, every audit includes up to 10
            discovered competitors and prioritized AI recommendations with copy-ready fixes.
          </p>
        </div>
        <div>
          <h2 className="font-semibold text-sm text-slate-950 dark:text-white">
            5. Audit History, PDF Exports &amp; Manual Upgrades
          </h2>
          <p className="mt-1">
            Review past scans anytime in <strong>Audit History</strong>, export shareable PDF
            reports with Premium Access, and request or check your upgrade status inside{' '}
            <strong>Upgrade / Membership</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}

// ==================== ADMIN DASHBOARD ====================
interface UserDetailPayload {
  user: AdminUserRow;
  audits: Audit[];
  contactRequests: AdminOverviewData['contactRequests'];
}

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'free_trial' | 'payment_pending' | 'premium' | 'restricted'>('all');
  const [durationDays, setDurationDays] = useState<string>('30');
  const [selectedDetail, setSelectedDetail] = useState<UserDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await apiFetch<AdminOverviewData>('/api/admin/overview');
      setData(res);
    } catch (e) {
      setErr(getErrorMessage(e, 'Unable to load administrator dashboard.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    if (!msg && !err) return;
    const t = window.setTimeout(() => {
      setMsg(null);
      setErr(null);
    }, 5000);
    return () => window.clearTimeout(t);
  }, [msg, err]);

  const runAction = async (
    userId: string,
    fn: () => Promise<{ message: string }>
  ) => {
    setBusyId(userId);
    setErr(null);
    setMsg(null);
    try {
      const res = await fn();
      setMsg(res.message);
      await loadOverview();
      if (selectedDetail?.user.id === userId) {
        const refreshed = await apiFetch<UserDetailPayload>(`/api/admin/users/${userId}`);
        setSelectedDetail(refreshed);
      }
    } catch (e) {
      setErr(getErrorMessage(e, 'Action failed. Please try again.'));
    } finally {
      setBusyId(null);
    }
  };

  const openDetails = async (userId: string) => {
    setDetailLoading(true);
    setErr(null);
    try {
      const res = await apiFetch<UserDetailPayload>(`/api/admin/users/${userId}`);
      setSelectedDetail(res);
    } catch (e) {
      setErr(getErrorMessage(e, 'Unable to load user details.'));
    } finally {
      setDetailLoading(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        <div className="h-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-rose-200 dark:border-rose-900 p-8 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-600 dark:text-rose-400 mx-auto" />
        <h1 className="font-display text-lg font-bold text-slate-950 dark:text-white">
          Unable to Load Admin Dashboard
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-300">{err || 'Please verify administrator access.'}</p>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredUsers = data.users.filter((u) => {
    const matchesSearch =
      !normalizedSearch ||
      u.email.toLowerCase().includes(normalizedSearch) ||
      u.fullName.toLowerCase().includes(normalizedSearch);
    if (!matchesSearch) return false;
    if (filterTab === 'free_trial') return u.subscriptionStatus === 'free_trial';
    if (filterTab === 'payment_pending') return u.subscriptionStatus === 'payment_pending';
    if (filterTab === 'premium') return u.subscriptionStatus === 'premium';
    if (filterTab === 'restricted') return u.accountStatus !== 'active';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-600 dark:text-blue-400">
            <ShieldCheck className="w-4 h-4" />
            <span>Administrator Control Panel</span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white">
            Membership &amp; Access Management
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Verify manual payments, activate or revoke Premium Access, reset trial credits, and
            manage member accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverview()}
          className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold rounded-lg cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Data</span>
        </button>
      </div>

      {msg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{msg}</span>
        </div>
      )}
      {err && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{err}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Total Registered Users', value: data.stats.totalUsers, color: 'text-slate-950 dark:text-white' },
          { label: 'Free Trial Users', value: data.stats.freeTrialUsers, color: 'text-blue-600 dark:text-blue-400' },
          { label: 'Payment Pending', value: data.stats.paymentPendingUsers, color: 'text-amber-600 dark:text-amber-400' },
          { label: 'Premium Users', value: data.stats.premiumUsers, color: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Total Audits Run', value: data.stats.totalAuditsRun, color: 'text-slate-950 dark:text-white' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4"
          >
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{kpi.label}</div>
            <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${kpi.color}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Users Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Registered Members ({filteredUsers.length})
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name or email..."
                className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Activate days:</span>
              <input
                type="number"
                min={0}
                max={3650}
                value={durationDays}
                onChange={(e) => setDurationDays(e.target.value)}
                title="0 = no expiry"
                className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', 'All'],
              ['payment_pending', 'Payment Pending'],
              ['free_trial', 'Free Trial'],
              ['premium', 'Premium'],
              ['restricted', 'Suspended / Revoked'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilterTab(id)}
              className={`px-3 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                filterTab === id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filteredUsers.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
            No matching users found.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2.5 pr-4">User</th>
                  <th className="py-2.5 pr-4">Registered</th>
                  <th className="py-2.5 pr-4">Plan Status</th>
                  <th className="py-2.5 pr-4">Audits Used</th>
                  <th className="py-2.5 pr-4">Account Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredUsers.map((u) => {
                  const isBusy = busyId === u.id;
                  return (
                    <tr key={u.id}>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-slate-950 dark:text-white">
                          {u.fullName}{' '}
                          {u.role === 'admin' && (
                            <span className="text-[10px] font-mono text-blue-600 dark:text-blue-400">
                              (ADMIN)
                            </span>
                          )}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 font-mono text-[11px]">
                          {u.email}
                        </div>
                      </td>
                      <td className="py-3 pr-4 tabular-nums text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="py-3 pr-4 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-mono text-[10px] font-semibold ${
                            u.subscriptionStatus === 'premium'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300'
                              : u.subscriptionStatus === 'payment_pending'
                              ? 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300'
                              : 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300'
                          }`}
                        >
                          {u.subscriptionStatus.replace('_', ' ').toUpperCase()}
                        </span>
                        {u.accessExpiresAt && u.subscriptionStatus === 'premium' && (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            Exp: {new Date(u.accessExpiresAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-4 font-mono tabular-nums text-slate-800 dark:text-slate-200 whitespace-nowrap">
                        {u.auditsUsed} / {u.subscriptionStatus === 'premium' ? 100 : u.trialAuditLimit}
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          disabled={isBusy}
                          value={u.accountStatus}
                          onChange={(e) => {
                            const nextStatus = e.target.value as AccountStatus;
                            void runAction(u.id, () =>
                              apiFetch<{ message: string }>(`/api/admin/users/${u.id}/status`, {
                                method: 'PATCH',
                                body: JSON.stringify({ accountStatus: nextStatus }),
                              })
                            );
                          }}
                          className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] font-medium text-slate-900 dark:text-slate-100"
                        >
                          <option value="active">Active</option>
                          <option value="suspended">Suspended</option>
                          <option value="revoked">Revoked</option>
                        </select>
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void openDetails(u.id)}
                            title="View Details"
                            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>

                          {u.subscriptionStatus !== 'premium' ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void runAction(u.id, () =>
                                  apiFetch<{ message: string }>(`/api/admin/users/${u.id}/activate`, {
                                    method: 'POST',
                                    body: JSON.stringify({
                                      durationDays: Number(durationDays) > 0 ? Number(durationDays) : null,
                                    }),
                                  })
                                )
                              }
                              className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Activate Full Access
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                void runAction(u.id, () =>
                                  apiFetch<{ message: string }>(`/api/admin/users/${u.id}/revoke`, {
                                    method: 'POST',
                                  })
                                )
                              }
                              className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Revoke Access
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            title="Reset Trial Credits"
                            onClick={() =>
                              void runAction(u.id, () =>
                                apiFetch<{ message: string }>(`/api/admin/users/${u.id}/reset-trial`, {
                                  method: 'POST',
                                })
                              )
                            }
                            className="p-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Registrations & Contact Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            Recent Registrations
          </h2>
          {data.recentRegistrations.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No registrations yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.recentRegistrations.map((u) => (
                <div key={u.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">{u.fullName}</div>
                    <div className="text-slate-500 dark:text-slate-400 font-mono truncate">{u.email}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-mono uppercase text-slate-600 dark:text-slate-300">
                      {u.subscriptionStatus.replace('_', ' ')}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {new Date(u.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-3">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            Contact &amp; Upgrade Requests ({data.contactRequests.length})
          </h2>
          {data.contactRequests.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">No contact requests logged yet.</p>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {data.contactRequests.slice(0, 20).map((req) => (
                <div key={req._id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {req.name} ({req.email})
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[10px] uppercase">
                      {req.channel}
                    </span>
                  </div>
                  <div className="text-slate-600 dark:text-slate-300">{req.subject || req.message}</div>
                  <div className="text-[11px] text-slate-400 tabular-nums">
                    {new Date(req.createdAt).toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Configuration Readiness Summary (booleans only, zero secrets) */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-3">
          Environment Configuration Status
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
          {(
            [
              ['MongoDB', data.configStatus.mongodbConnected, 'MONGODB_URI'],
              ['Admin Email', data.configStatus.adminEmailConfigured, 'ADMIN_EMAIL'],
              ['WhatsApp', data.configStatus.whatsappConfigured, 'WHATSAPP_NUMBER'],
              ['Contact Email', data.configStatus.contactEmailConfigured, 'CONTACT_EMAIL'],
              ['SMTP Email', data.configStatus.smtpConfigured, 'SMTP_USER / PASS'],
            ] as const
          ).map(([label, ok, envName]) => (
            <div
              key={label}
              className={`p-3 rounded-lg border ${
                ok
                  ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/30'
                  : 'border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/30'
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                {ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                )}
                <span>{label}</span>
              </div>
              <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400">{envName}</div>
            </div>
          ))}
        </div>
      </div>

      {/* User Details Modal */}
      {(selectedDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {selectedDetail ? selectedDetail.user.fullName : 'Loading user...'}
              </h3>
              <button
                type="button"
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {detailLoading && !selectedDetail ? (
              <div className="py-10 text-center text-xs text-slate-500">Loading details...</div>
            ) : (
              selectedDetail && (
                <div className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <span className="text-slate-500">Email:</span>{' '}
                      <span className="font-mono font-semibold text-slate-900 dark:text-white">
                        {selectedDetail.user.email}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Status:</span>{' '}
                      <span className="font-semibold uppercase">
                        {selectedDetail.user.subscriptionStatus.replace('_', ' ')} ({selectedDetail.user.accountStatus})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Registered:</span>{' '}
                      <span>{new Date(selectedDetail.user.createdAt).toLocaleString()}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Last Login:</span>{' '}
                      <span>
                        {selectedDetail.user.lastLoginAt
                          ? new Date(selectedDetail.user.lastLoginAt).toLocaleString()
                          : 'Never'}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Audits Used:</span>{' '}
                      <span className="font-mono font-semibold">
                        {selectedDetail.user.auditsUsed} (DB total: {selectedDetail.user.totalAuditsInDb})
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-500">Expires:</span>{' '}
                      <span>
                        {selectedDetail.user.accessExpiresAt
                          ? new Date(selectedDetail.user.accessExpiresAt).toLocaleDateString()
                          : 'None'}
                      </span>
                    </div>
                  </div>

                  <div>
                    <div className="font-semibold text-slate-900 dark:text-white mb-2">
                      Recent Audits ({selectedDetail.audits.length})
                    </div>
                    {selectedDetail.audits.length === 0 ? (
                      <p className="text-slate-500">No audits run yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                        {selectedDetail.audits.slice(0, 10).map((a) => (
                          <div key={a._id} className="px-3 py-2 flex items-center justify-between">
                            <span className="font-mono">{a.domain}</span>
                            <span className="tabular-nums text-slate-500">
                              {a.overallScore}/100 · {a.auditStatus} · {new Date(a.auditDate).toLocaleDateString()}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}

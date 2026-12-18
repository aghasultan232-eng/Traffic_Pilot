import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Globe,
  Lock,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, extractDomainFromInput } from '../../lib/api';
import type {
  Audit,
  AuditFinding,
  NotificationItem,
  Recommendation,
  Website,
} from '../../types';

interface OverviewProps {
  onNavigate: (path: string) => void;
}

export function DashboardOverview({ onNavigate }: OverviewProps) {
  const { quota } = useAuth();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [website, setWebsite] = useState<Website | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [previousAudit, setPreviousAudit] = useState<Audit | null>(null);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [recentActivity, setRecentActivity] = useState<NotificationItem[]>([]);
  const [trafficSummary, setTrafficSummary] = useState<{
    gscConnected: boolean;
    ga4Connected: boolean;
    clicks?: number;
    impressions?: number;
    organicSessions?: number;
  } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setLoadError(null);
      try {
        const [siteRes, auditRes, notifRes, trafficRes] = await Promise.all([
          apiFetch<{ website: Website | null }>('/api/websites/active'),
          apiFetch<{
            audit: Audit | null;
            previousAudit: Audit | null;
            findings: AuditFinding[];
            recommendations: Recommendation[];
          }>('/api/audits/latest'),
          apiFetch<{ notifications: NotificationItem[] }>('/api/notifications').catch(() => ({
            notifications: [] as NotificationItem[],
          })),
          apiFetch<{
            gscConnected: boolean;
            ga4Connected: boolean;
            gscData: { clicks: number; impressions: number } | null;
            ga4Data: { organicSessions: number } | null;
          }>('/api/traffic/analytics?days=28').catch(() => null),
        ]);
        if (!active) return;
        setWebsite(siteRes.website);
        setAudit(auditRes.audit);
        setPreviousAudit(auditRes.previousAudit);
        setFindings(auditRes.findings);
        setRecommendations(auditRes.recommendations);
        setRecentActivity(notifRes.notifications.slice(0, 6));
        if (trafficRes) {
          setTrafficSummary({
            gscConnected: trafficRes.gscConnected,
            ga4Connected: trafficRes.ga4Connected,
            clicks: trafficRes.gscData?.clicks,
            impressions: trafficRes.gscData?.impressions,
            organicSessions: trafficRes.ga4Data?.organicSessions,
          });
        }
      } catch (err) {
        if (!active) return;
        setLoadError(
          err instanceof Error ? err.message : 'Unable to load dashboard overview.'
        );
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [reloadNonce]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-28 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          <div className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
          <div className="h-36 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center max-w-xl mx-auto mt-6 space-y-4">
        <AlertCircle className="w-9 h-9 text-amber-600 dark:text-amber-400 mx-auto" />
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Unable to Load Overview
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300">{loadError}</p>
        <button
          type="button"
          onClick={() => setReloadNonce((n) => n + 1)}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // Empty State for Brand-New Accounts
  if (!website && !audit) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto mt-6">
        <Globe className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
        <h1 className="mt-4 font-display text-2xl font-bold text-slate-950 dark:text-white">
          Connect Your Website to Begin Auditing
        </h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Your workspace is ready. Enter your business website URL to run your first live SEO,
          technical, performance, and content diagnostic.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/audit')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            <span>Run First Website Audit</span>
            <ArrowRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/website')}
            className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold rounded-lg cursor-pointer"
          >
            Configure Active Website
          </button>
        </div>
      </div>
    );
  }

  const isPlanLimitReached = Boolean(quota?.limitReached);
  const scoreDelta =
    audit && previousAudit && audit.auditStatus === 'completed'
      ? audit.overallScore - previousAudit.overallScore
      : null;

  return (
    <div className="space-y-6">
      {/* Header Summary Strip */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span>Active Website</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              Read-Only Diagnostics
            </span>
          </div>
          <h1 className="mt-1 font-display text-2xl font-bold text-slate-950 dark:text-white font-mono">
            {website?.domain || audit?.domain}
          </h1>
          {audit && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Latest audit: {new Date(audit.auditDate).toLocaleString()} · Status:{' '}
              {audit.auditStatus}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {isPlanLimitReached ? (
            <button
              type="button"
              onClick={() => onNavigate('/dashboard/billing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Free Limit Consumed · Upgrade Plan</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/dashboard/audit')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {audit ? 'Run New Audit' : 'Start Audit'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Overall Growth Score</div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
              {audit && audit.auditStatus === 'completed' ? audit.overallScore : '—'}
            </span>
            <span className="text-sm text-slate-400 dark:text-slate-500">/100</span>
            {scoreDelta !== null && (
              <span
                className={`text-xs font-mono font-semibold tabular-nums ${
                  scoreDelta >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {scoreDelta >= 0 ? `+${scoreDelta}` : scoreDelta}
              </span>
            )}
          </div>
          <div className="mt-1 text-xs font-medium text-blue-600 dark:text-blue-400">
            {audit ? audit.scoreLabel : 'No completed audit yet'}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Critical Issues</div>
          <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            {audit ? audit.criticalCount : 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {findings.length} total findings detected
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">AI Recommendations</div>
          {quota && quota.plan !== 'free' ? (
            <>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                {recommendations.filter((r) => r.status === 'open').length}
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {recommendations.filter((r) => r.status === 'applied').length} completed
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 font-mono text-xl font-bold text-slate-700 dark:text-slate-300">
                Paid Plans Only
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/billing')}
                className="mt-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Upgrade to unlock AI recommendations
              </button>
            </>
          )}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Verified Organic Traffic (28d)</div>
          {trafficSummary?.gscConnected || trafficSummary?.ga4Connected ? (
            <>
              <div className="mt-2 font-mono text-3xl font-bold tabular-nums text-slate-950 dark:text-white">
                {(trafficSummary.clicks ?? trafficSummary.organicSessions ?? 0).toLocaleString()}
              </div>
              <div className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
                {trafficSummary.gscConnected
                  ? `${(trafficSummary.impressions ?? 0).toLocaleString()} Search Impressions`
                  : 'Verified via GA4'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 text-sm font-semibold text-slate-800 dark:text-slate-200">Not Connected</div>
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/integrations')}
                className="mt-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                Connect Google Search Console / GA4
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category Health & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Website Health by Score Category
            </h2>
            {audit && (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/audit')}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                View Full Breakdown
              </button>
            )}
          </div>

          {audit && audit.auditStatus === 'completed' ? (
            <div className="space-y-4">
              {[
                { label: 'SEO Performance', val: audit.seoScore, max: 25 },
                { label: 'Technical Health', val: audit.technicalScore, max: 20 },
                { label: 'Page Performance', val: audit.performanceScore, max: 20 },
                { label: 'Content Quality', val: audit.contentScore, max: 20 },
                { label: 'Mobile Optimization', val: audit.mobileScore, max: 15 },
              ].map((row) => (
                <div key={row.label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{row.label}</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                      {row.val} / {row.max}
                    </span>
                  </div>
                  <div className="h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-600 rounded-full"
                      style={{ width: `${Math.round((row.val / row.max) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              {audit?.auditStatus === 'running' || audit?.auditStatus === 'queued'
                ? 'Audit is currently running. Open Website Audit to monitor live step progress.'
                : 'Run an audit on your active website to populate category scores.'}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
              Recent Activity
            </h2>
            <TrendingUp className="w-4 h-4 text-slate-400 dark:text-slate-500" />
          </div>
          {recentActivity.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6">No recent workspace activity recorded.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentActivity.map((item) => (
                <div key={item._id} className="py-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                    <span className="text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                      {new Date(item.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  {item.details && <p className="mt-0.5 text-slate-600 dark:text-slate-300">{item.details}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function MyWebsitePage({ onNavigate }: OverviewProps) {
  const { quota, refreshQuota } = useAuth();
  const [website, setWebsite] = useState<Website | null>(null);
  const [previousWebsites, setPreviousWebsites] = useState<Website[]>([]);
  const [urlInput, setUrlInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadWebsite = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ website: Website | null; previousWebsites: Website[] }>(
        '/api/websites/active'
      );
      setWebsite(res.website);
      setPreviousWebsites(res.previousWebsites || []);
      if (res.website) {
        setUrlInput(res.website.url);
      }
      void refreshQuota();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load active website.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadWebsite();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const typedDomain = extractDomainFromInput(urlInput);
  const isKnownDomain = Boolean(
    typedDomain &&
      (website?.domain === typedDomain ||
        previousWebsites.some((s) => s.domain === typedDomain) ||
        quota?.auditedDomains.includes(typedDomain))
  );
  const isFreeBlockedNewDomain = Boolean(
    quota?.freePlanConsumed && typedDomain && !isKnownDomain
  );

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFreeBlockedNewDomain) return;
    setError(null);
    setMessage(null);
    setSaving(true);
    try {
      const res = await apiFetch<{ website: Website }>('/api/websites/connect', {
        method: 'POST',
        body: JSON.stringify({ url: urlInput }),
      });
      setWebsite(res.website);
      setMessage(`Active website set to ${res.website.domain}.`);
      await loadWebsite();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect website.');
      void refreshQuota();
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Active Website Connection
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          Traffic Pilot manages one active website at a time. Enter any public website URL to run
          read-only diagnostic reports without verifying ownership or modifying the site.
        </p>

        {isFreeBlockedNewDomain && quota && (
          <div
            role="alert"
            className="mt-4 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-2.5 text-xs text-amber-950 dark:text-amber-100">
              <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold">
                  Free Plan Consumed ({quota.auditsUsed}/{quota.monthlyAuditLimit} websites audited)
                </div>
                <p className="mt-0.5 text-amber-900 dark:text-amber-200">
                  You entered <span className="font-mono font-semibold">{typedDomain}</span>, but
                  you have already consumed the Free version limit. Please upgrade to a paid plan to
                  connect and audit additional websites.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/dashboard/billing')}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CreditCard className="w-3.5 h-3.5" />
              <span>Upgrade to Paid Plan</span>
            </button>
          </div>
        )}

        {error && !isFreeBlockedNewDomain && (
          <div className="mt-4 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {message && (
          <div className="mt-4 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{message}</span>
          </div>
        )}

        <form onSubmit={handleConnect} className="mt-5 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (error) setError(null);
            }}
            placeholder="https://example.com"
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm font-mono focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={saving || isFreeBlockedNewDomain}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            {isFreeBlockedNewDomain && <Lock className="w-4 h-4" />}
            <span>
              {saving
                ? 'Saving...'
                : website
                ? 'Update Active Website'
                : 'Connect Website'}
            </span>
          </button>
        </form>
      </div>

      {website && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-white">
                <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>Read-Only Diagnostic Ready ({website.domain})</span>
              </div>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                {quota?.plan === 'free'
                  ? 'Free plan accounts can run read-only technical, SEO, performance, and traffic reports on any public URL without changing anything on the website. Upgrade to Pro or Business to unlock competitor discovery and AI recommendations.'
                  : 'Your Paid plan includes full read-only diagnostics, 10-competitor discovery, and AI recommendations without requiring website ownership verification.'}
              </p>
            </div>
            <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Plan: {(quota?.plan || 'free').toUpperCase()}
            </span>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={Boolean(quota?.limitReached)}
              onClick={() => onNavigate('/dashboard/audit')}
              className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Run Website Audit
            </button>
            {quota?.plan === 'free' && (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/billing')}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <CreditCard className="w-3.5 h-3.5" />
                <span>Upgrade for Competitors &amp; AI Recommendations</span>
              </button>
            )}
          </div>
        </div>
      )}

      {previousWebsites.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-3">
            Previously Connected Websites
          </h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {previousWebsites.map((site) => (
              <div key={site._id} className="py-2.5 flex items-center justify-between gap-4">
                <div>
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{site.domain}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUrlInput(site.url)}
                  className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                >
                  Load URL
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

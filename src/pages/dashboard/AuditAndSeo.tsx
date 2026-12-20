import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  Download,
  ExternalLink,
  Globe,
  Loader2,
  Lock,
  Play,
  Search,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, extractDomainFromInput, getErrorMessage, humanizeErrorMessage } from '../../lib/api';
import { exportAuditPdf } from '../../lib/pdfExport';
import type { Audit, AuditFinding, Recommendation, Website } from '../../types';

interface AuditPageProps {
  onNavigate: (path: string) => void;
}

interface AuditTrafficOverview {
  gscConnected: boolean;
  ga4Connected: boolean;
  gscData: { clicks: number; impressions: number; ctr: number; avgPosition: number } | null;
  ga4Data: { totalUsers: number; sessions: number; organicSessions: number } | null;
}

export function WebsiteAuditPage({ onNavigate }: AuditPageProps) {
  const { pendingAuditUrl, setPendingAuditUrl, quota, refreshQuota } = useAuth();
  const [urlInput, setUrlInput] = useState('');
  const [website, setWebsite] = useState<Website | null>(null);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [findings, setFindings] = useState<AuditFinding[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [trafficOverview, setTrafficOverview] = useState<AuditTrafficOverview | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [starting, setStarting] = useState(false);
  const [generatingRecs, setGeneratingRecs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadLatest = useCallback(async () => {
    try {
      const [siteRes, latestRes, trafficRes] = await Promise.all([
        apiFetch<{ website: Website | null }>('/api/websites/active'),
        apiFetch<{
          audit: Audit | null;
          findings: AuditFinding[];
          recommendations: Recommendation[];
        }>('/api/audits/latest'),
        apiFetch<AuditTrafficOverview>('/api/traffic/analytics?days=28').catch(() => null),
      ]);
      setWebsite(siteRes.website);
      if (siteRes.website && !urlInput) setUrlInput(siteRes.website.url);
      setAudit(latestRes.audit);
      setFindings(latestRes.findings);
      setRecommendations(latestRes.recommendations);
      if (trafficRes) setTrafficOverview(trafficRes);
    } catch {
      // ignore initial error
    }
  }, [urlInput]);

  const startAudit = useCallback(
    async (overrideUrl?: string) => {
      setError(null);
      setStarting(true);
      try {
        const res = await apiFetch<{ audit: Audit; website?: Website }>('/api/audits/start', {
          method: 'POST',
          body: JSON.stringify({ url: overrideUrl ?? urlInput }),
        });
        if (res.website) setWebsite(res.website);
        setAudit(res.audit);
        setFindings([]);
        setRecommendations([]);
        void refreshQuota();
      } catch (err) {
        setError(getErrorMessage(err, 'Could not start audit. Please try again.'));
        void refreshQuota();
      } finally {
        setStarting(false);
      }
    },
    [urlInput, refreshQuota]
  );

  const handleUnlockRecommendations = useCallback(async () => {
    if (!audit) return;
    setError(null);
    setGeneratingRecs(true);
    try {
      const res = await apiFetch<{ audit: Audit; recommendations: Recommendation[] }>(
        `/api/audits/${audit._id}/generate-recommendations`,
        { method: 'POST' }
      );
      setAudit(res.audit);
      setRecommendations(res.recommendations);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to generate AI recommendations right now.'));
    } finally {
      setGeneratingRecs(false);
    }
  }, [audit]);

  useEffect(() => {
    let active = true;
    async function init() {
      const latestQuota = await refreshQuota();
      if (!active) return;
      if (pendingAuditUrl) {
        const queued = pendingAuditUrl;
        setUrlInput(queued);
        setPendingAuditUrl(null);
        if (latestQuota?.limitReached) {
          void loadLatest();
        } else {
          void startAudit(queued);
        }
      } else {
        void loadLatest();
      }
    }
    void init();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancelAudit = useCallback(async () => {
    if (!audit) return;
    try {
      const res = await apiFetch<{ audit: Audit }>(`/api/audits/${audit._id}/cancel`, {
        method: 'POST',
      });
      setAudit(res.audit);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to cancel this audit right now.'));
    }
  }, [audit]);

  // Poll while audit is queued or running
  useEffect(() => {
    const auditId = audit?._id;
    const status = audit?.auditStatus;
    if (!auditId || (status !== 'queued' && status !== 'running')) {
      return;
    }
    const timer = setInterval(async () => {
      try {
        const res = await apiFetch<{
          audit: Audit;
          findings: AuditFinding[];
          recommendations: Recommendation[];
        }>(`/api/audits/${auditId}`);
        setAudit(res.audit);
        if (res.audit.auditStatus === 'completed') {
          setFindings(res.findings);
          setRecommendations(res.recommendations);
          void refreshQuota();
        } else if (res.audit.auditStatus === 'failed') {
          void refreshQuota();
        }
      } catch {
        // retry on next tick
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [audit?._id, audit?.auditStatus, refreshQuota]);

  const filteredFindings =
    categoryFilter === 'all'
      ? findings
      : findings.filter((f) => f.category === categoryFilter);

  const isRunning = audit?.auditStatus === 'queued' || audit?.auditStatus === 'running';
  const isPremium = Boolean(quota?.isPremium);
  const isPending = !isPremium && quota?.subscriptionStatus === 'payment_pending';
  const isRestricted = quota?.accountStatus === 'suspended' || quota?.accountStatus === 'revoked';
  const isPlanLimitReached = Boolean(quota?.limitReached);
  const isFreeConsumed = Boolean(quota?.freePlanConsumed);
  const typedDomain = extractDomainFromInput(urlInput);
  const isNewDomainEntered = Boolean(
    typedDomain && quota && !quota.auditedDomains.includes(typedDomain)
  );
  const isPaidPlan = isPremium;
  const competitorsList = isPaidPlan ? (audit?.competitorData || []).slice(0, 10) : [];

  return (
    <div className="space-y-6">
      {/* Launch Audit Bar */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Live Website Audit Engine
              </h1>
              {quota && (
                <span
                  className={`font-mono text-xs font-semibold px-2.5 py-0.5 rounded-md border tabular-nums ${
                    isRestricted
                      ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                      : isPlanLimitReached || isPending
                      ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : isPremium
                      ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  {isRestricted
                    ? quota.accountStatus === 'suspended'
                      ? 'ACCOUNT SUSPENDED'
                      : 'ACCESS REVOKED'
                    : isPremium
                    ? `PREMIUM · ${quota.auditsRemaining} of ${quota.monthlyAuditLimit} left`
                    : isPending
                    ? `PAYMENT PENDING · ${quota.auditsRemaining} of ${quota.monthlyAuditLimit} left`
                    : `FREE TRIAL · ${quota.auditsRemaining} of ${quota.monthlyAuditLimit} left`}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Traffic Pilot runs read-only diagnostics on any public website URL without modifying
              the site. Free trial accounts include the diagnostic report only; request Premium
              Access via WhatsApp or Gmail for AI recommendations, 10 competitors, and PDF exports.
            </p>
          </div>
          {audit && audit.auditStatus === 'completed' && (
            isPaidPlan ? (
              <button
                type="button"
                onClick={() => exportAuditPdf(audit, findings, recommendations, true)}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF Report</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/billing')}
                className="inline-flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Unlock PDF Export</span>
              </button>
            )
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (isPlanLimitReached) return;
            void startAudit();
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => {
              setUrlInput(e.target.value);
              if (error) setError(null);
            }}
            placeholder="https://yourwebsite.com"
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm font-mono focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={starting || isRunning || isPlanLimitReached}
            aria-disabled={starting || isRunning || isPlanLimitReached}
            title={
              isPlanLimitReached
                ? 'Audit limit reached — request Premium Access to continue'
                : undefined
            }
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {isRunning ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : isPlanLimitReached ? (
              <Lock className="w-4 h-4" />
            ) : (
              <Play className="w-4 h-4" />
            )}
            <span>{isRunning ? 'Audit Running...' : 'Audit My Website'}</span>
          </button>
        </form>

        {isPlanLimitReached && quota && (
          <div
            role="alert"
            className={`mt-4 p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              isRestricted
                ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800'
                : 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800'
            }`}
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className={`w-5 h-5 shrink-0 mt-0.5 ${
                  isRestricted
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              />
              <div
                className={`text-xs space-y-1 ${
                  isRestricted
                    ? 'text-rose-950 dark:text-rose-100'
                    : 'text-amber-950 dark:text-amber-100'
                }`}
              >
                <div className="font-bold text-sm">
                  {isRestricted
                    ? quota.accountStatus === 'suspended'
                      ? 'Your Account Has Been Suspended'
                      : 'Your Access Has Been Revoked'
                    : isPending
                    ? 'Upgrade Request Pending Administrator Verification'
                    : isFreeConsumed
                    ? `Your ${quota.monthlyAuditLimit} Free Trial SEO Audits Are Complete`
                    : 'Monthly Audit Limit Reached'}
                </div>
                <p
                  className={`leading-relaxed ${
                    isRestricted
                      ? 'text-rose-900 dark:text-rose-200'
                      : 'text-amber-900 dark:text-amber-200'
                  }`}
                >
                  {isRestricted ? (
                    <>
                      Your account has been restricted by the administrator. Please contact
                      Traffic Pilot support via WhatsApp or Gmail if you need assistance.
                    </>
                  ) : isFreeConsumed ? (
                    isNewDomainEntered && typedDomain ? (
                      <>
                        You entered <span className="font-mono font-semibold">{typedDomain}</span>,
                        and all {quota.auditsUsed} of {quota.monthlyAuditLimit} free trial audits
                        have been used. Request Premium Access and message our administrator via
                        WhatsApp or Gmail to continue auditing.
                      </>
                    ) : (
                      <>
                        You have used all {quota.auditsUsed} of {quota.monthlyAuditLimit} free
                        trial audits. Upgrade to Premium Access via WhatsApp or Gmail to unlock AI
                        recommendations, 10 competitors, PDF exports, and more audits.
                      </>
                    )
                  ) : (
                    <>
                      You have used {quota.auditsUsed} of {quota.monthlyAuditLimit} monthly audits
                      on Premium Access. Contact support if you need additional audits.
                    </>
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!isRestricted && (
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard/billing')}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>{isPending ? 'View Contact Details' : 'Get Full Access'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/support')}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Contact Support</span>
              </button>
            </div>
          </div>
        )}

        {error && !isPlanLimitReached && (
          <div className="mt-4 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* 10-Step Progress Interface */}
      {isRunning && audit && (
        <div className="bg-slate-950 dark:bg-slate-900 text-white rounded-xl border border-slate-800 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <div className="text-xs text-blue-400 font-medium">
                Live Audit Progress · {audit.domain}
              </div>
              <h2 className="font-display text-lg font-bold mt-0.5">
                Step {Math.max(1, audit.currentStep)} of 10
              </h2>
            </div>
            <div className="flex items-center gap-3">
              <span className="font-mono text-sm tabular-nums text-blue-300">
                {Math.round((audit.currentStep / 10) * 100)}%
              </span>
              <button
                type="button"
                onClick={() => void cancelAudit()}
                className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-900 text-xs font-medium text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden mb-5">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{ width: `${Math.max(5, Math.round((audit.currentStep / 10) * 100))}%` }}
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {audit.steps.map((s) => (
              <div
                key={s.step}
                className={`p-3.5 rounded-lg border text-xs flex items-start gap-3 ${
                  s.status === 'completed'
                    ? 'border-emerald-800/70 bg-emerald-950/30'
                    : s.status === 'running'
                    ? 'border-blue-600 bg-blue-950/40'
                    : 'border-slate-800 bg-slate-900/50 text-slate-400'
                }`}
              >
                <div className="mt-0.5 shrink-0">
                  {s.status === 'completed' ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  ) : s.status === 'running' ? (
                    <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />
                  ) : (
                    <span className="font-mono text-[11px] text-slate-500">{s.step}.</span>
                  )}
                </div>
                <div className="min-w-0">
                  <div className="font-semibold text-white">
                    {s.step}. {s.label}
                  </div>
                  {s.detail && <div className="text-slate-300 mt-0.5 truncate">{s.detail}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {audit?.auditStatus === 'failed' && (
        <div className="bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 rounded-xl p-6 text-sm text-rose-900 dark:text-rose-200">
          <div className="font-bold">Audit Failed</div>
          <p className="mt-1">
            {audit.errorMessage
              ? humanizeErrorMessage(audit.errorMessage)
              : 'We were unable to finish auditing this website. Please verify it is online and try again.'}
          </p>
        </div>
      )}

      {/* Completed Report */}
      {audit && audit.auditStatus === 'completed' && (
        <>
          {!isPaidPlan ? (
            <div className="bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <Lock className="w-5 h-5 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
                <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                  <div className="font-bold text-sm text-slate-950 dark:text-white">
                    Free Trial Report ({audit.domain}) — AI Recommendations &amp; Competitors Locked
                  </div>
                  <p className="leading-relaxed">
                    Free trial audits include the diagnostic report for{' '}
                    <span className="font-mono font-semibold">{audit.domain}</span> only
                    (read-only, zero changes made to the site). Request Premium Access via WhatsApp
                    or Gmail to unlock AI recommendations, the 10-competitor list, and PDF exports.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/billing')}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CreditCard className="w-4 h-4" />
                <span>Get Full Access</span>
              </button>
            </div>
          ) : (
            audit.aiAnalysisStatus &&
            audit.aiAnalysisStatus !== 'completed' &&
            audit.aiAnalysisStatus !== 'pending' &&
            audit.aiAnalysisStatus !== 'locked_free_plan' &&
            audit.aiAnalysisStatus !== 'locked_unverified' && (
              <div className="bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 rounded-xl p-4 text-xs text-amber-900 dark:text-amber-200">
                <strong>Note:</strong> {humanizeErrorMessage(audit.aiAnalysisStatus)} Diagnostic
                findings and recommendations from the live website scan are shown below.
              </div>
            )
          )}
          {/* Scoreboard & 5 Categories */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-4 bg-slate-950 dark:bg-slate-900 border border-slate-800 text-white rounded-xl p-6 flex flex-col justify-between">
              <div>
                <div className="text-xs text-slate-400">Overall Website Growth Score</div>
                <div className="mt-3 flex items-baseline gap-2">
                  <span className="font-mono text-5xl font-bold tabular-nums">
                    {audit.overallScore}
                  </span>
                  <span className="text-lg text-slate-400">/ 100</span>
                </div>
                <div className="mt-2 text-sm font-semibold text-blue-400">{audit.scoreLabel}</div>
              </div>
              <p className="mt-6 text-[11px] text-slate-400 leading-relaxed">
                {audit.scoreBreakdown?.disclaimer}
              </p>
            </div>

            <div className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
                Category Scores &amp; Measured Telemetry
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 mb-6">
                {[
                  { name: 'SEO', val: audit.seoScore, max: 25 },
                  { name: 'Technical', val: audit.technicalScore, max: 20 },
                  { name: 'Performance', val: audit.performanceScore, max: 20 },
                  { name: 'Content', val: audit.contentScore, max: 20 },
                  { name: 'Mobile', val: audit.mobileScore, max: 15 },
                ].map((c) => (
                  <div key={c.name} className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                    <div className="text-xs text-slate-500 dark:text-slate-400">{c.name}</div>
                    <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
                      {c.val}
                      <span className="text-xs font-normal text-slate-400 dark:text-slate-500">/{c.max}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Pages Crawled</div>
                  <div className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {audit.crawlSummary?.pagesCrawled ?? 1}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Homepage TTFB</div>
                  <div className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {audit.crawlSummary?.homepageTtfbMs ?? 0} ms
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Mobile LCP (PSI)</div>
                  <div className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {audit.pageSpeedData?.mobile?.lcpMs
                      ? `${(audit.pageSpeedData.mobile.lcpMs / 1000).toFixed(2)} s`
                      : 'Unavailable'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Mobile CLS (PSI)</div>
                  <div className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums mt-0.5">
                    {audit.pageSpeedData?.mobile?.cls ?? 'Unavailable'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Deductions Explanation */}
          {audit.scoreBreakdown && audit.scoreBreakdown.deductions.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
                Explainable Score Breakdown (Point Deductions)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-4 font-semibold">Category</th>
                      <th className="py-2 pr-4 font-semibold">Rule</th>
                      <th className="py-2 pr-4 font-semibold">Reason</th>
                      <th className="py-2 text-right font-semibold">Points Deducted</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {audit.scoreBreakdown.deductions.map((d, i) => (
                      <tr key={i}>
                        <td className="py-2.5 pr-4 uppercase font-mono text-slate-600 dark:text-slate-400">
                          {d.category}
                        </td>
                        <td className="py-2.5 pr-4 font-semibold text-slate-900 dark:text-slate-100">{d.rule}</td>
                        <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-300">{d.reason}</td>
                        <td className="py-2.5 text-right font-mono font-semibold text-rose-700 dark:text-rose-400 tabular-nums">
                          -{d.pointsDeducted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Findings List */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
              <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                Audit Findings ({filteredFindings.length})
              </h2>
              <div className="flex flex-wrap gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {['all', 'seo', 'technical', 'performance', 'content', 'mobile'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1 text-xs font-medium rounded-md capitalize cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {filteredFindings.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No issues recorded in this category.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredFindings.map((f) => (
                  <div key={f._id} className="py-4 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-slate-950 dark:text-white">{f.title}</div>
                      <div className="flex items-center gap-2 text-xs">
                        <span
                          className={`font-semibold uppercase ${
                            f.severity === 'critical'
                              ? 'text-rose-700 dark:text-rose-400'
                              : f.severity === 'high'
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {f.severity}
                        </span>
                        <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
                        <span className="text-slate-500 dark:text-slate-400">
                          {f.measurementType === 'measured'
                            ? 'Directly Measured'
                            : 'Third-Party PSI Estimate'}
                        </span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{f.description}</p>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400">
                      Evidence: {f.evidence} · URL: {f.affectedUrl}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-between items-center gap-4">
              {isPaidPlan ? (
                <>
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    Read-only AI recommendations for <span className="font-mono font-semibold">{audit.domain}</span>.
                    Follow these steps in your own CMS or codebase.
                  </span>
                  {recommendations.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => onNavigate('/dashboard/recommendations')}
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open AI Recommendations ({recommendations.length})
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={generatingRecs}
                      onClick={() => void handleUnlockRecommendations()}
                      className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {generatingRecs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>
                        {generatingRecs ? 'Generating AI Recommendations...' : 'Generate AI Recommendations'}
                      </span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    AI recommendations unlock with Premium Access.
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/dashboard/billing')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Get Full Access</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* Traffic Sources & Organic Visibility Summary */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Traffic Sources &amp; Organic Search Signals
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  First-party acquisition metrics from connected Google properties plus measured
                  crawl visibility indicators for {audit.domain}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/dashboard/traffic')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Open Traffic Analytics</span>
              </button>
            </div>

            {trafficOverview?.gscConnected || trafficOverview?.ga4Connected ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Organic Search Clicks (28d)</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                    {trafficOverview.gscData?.clicks.toLocaleString() ?? 'Not connected'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Search Impressions (28d)</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                    {trafficOverview.gscData?.impressions.toLocaleString() ?? 'Not connected'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Organic Sessions (GA4)</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                    {trafficOverview.ga4Data?.organicSessions.toLocaleString() ?? 'Not connected'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Total Sessions (GA4)</div>
                  <div className="mt-1 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white">
                    {trafficOverview.ga4Data?.sessions.toLocaleString() ?? 'Not connected'}
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Search Indexability</div>
                  <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                    {audit.crawlSummary?.robotsDisallowsAll
                      ? 'Blocked by robots.txt'
                      : audit.crawlSummary?.sitemapFound
                      ? `Indexable (${audit.crawlSummary.sitemapUrlCount} sitemap URLs)`
                      : 'Indexable (no XML sitemap)'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">First-Party GA4 / GSC Traffic</div>
                  <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                    Connect Google Analytics / Search Console in Integrations
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="text-slate-500 dark:text-slate-400">Structured Metadata &amp; Social</div>
                  <div className="mt-1 font-semibold text-slate-950 dark:text-white">
                    {audit.seoMetrics?.hasOpenGraph ? 'OpenGraph Ready' : 'No OpenGraph'} ·{' '}
                    {audit.seoMetrics?.hasJsonLd ? 'JSON-LD Present' : 'No JSON-LD'}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 10 Competitors Section inside Audit Report (Paid Plans Only) */}
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  {isPaidPlan
                    ? `Top ${competitorsList.length || 10} Competitors for ${audit.domain}`
                    : `Competitor Analysis for ${audit.domain}`}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isPaidPlan
                    ? `Search-grounded competing websites operating in the same market space as ${audit.domain}.`
                    : 'Competitor discovery and benchmarking unlock with Premium Access.'}
                </p>
              </div>
              {isPaidPlan && (
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard/competitors')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Manage Competitors</span>
                </button>
              )}
            </div>

            {!isPaidPlan ? (
              <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3 text-xs text-slate-600 dark:text-slate-300">
                  <Lock className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold text-slate-950 dark:text-white">
                      Competitors Hidden on Free Trial
                    </div>
                    <p className="mt-0.5">
                      Request Premium Access via WhatsApp or Gmail to view the 10 discovered
                      competing domains, content topics, and keyword gaps for every website you audit.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/dashboard/billing')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Get Full Access</span>
                </button>
              </div>
            ) : competitorsList.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 py-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No competitors stored on this audit yet. Generate paid insights or run a new audit
                  to discover 10 competing websites for {audit.domain}.
                </p>
                <button
                  type="button"
                  disabled={generatingRecs}
                  onClick={() => void handleUnlockRecommendations()}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {generatingRecs && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{generatingRecs ? 'Discovering Competitors...' : 'Discover 10 Competitors'}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {competitorsList.map((comp, idx) => (
                  <div
                    key={`${comp.domain}-${idx}`}
                    className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <a
                        href={`https://${comp.domain}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-mono text-sm font-bold text-slate-950 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <span className="text-xs text-slate-400 dark:text-slate-500">
                          #{idx + 1}
                        </span>
                        <span>{comp.domain}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                    {comp.strategyComparison && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {comp.strategyComparison}
                      </p>
                    )}
                    {comp.contentTopics.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Topics:
                        </span>{' '}
                        {comp.contentTopics.join(' · ')}
                      </div>
                    )}
                    {comp.keywordGaps.length > 0 && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-slate-700 dark:text-slate-200">
                          Keyword Overlap / Gaps:
                        </span>{' '}
                        {comp.keywordGaps.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {!audit && !isRunning && (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Search className="w-8 h-8 text-blue-600 dark:text-blue-400 mx-auto" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            Enter your website URL above and click &quot;Audit My Website&quot; to begin crawling.
          </p>
        </div>
      )}
    </div>
  );
}

export function SeoAnalysisPage({ onNavigate }: AuditPageProps) {
  const { quota } = useAuth();
  const [audit, setAudit] = useState<Audit | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiFetch<{ audit: Audit | null }>('/api/audits/latest')
      .then((res) => setAudit(res.audit))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  if (!audit || audit.auditStatus !== 'completed') {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-300">
          Complete a website audit to inspect page-by-page SEO tags, sitemap health, and keyword
          opportunities.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('/dashboard/audit')}
          className="mt-4 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
        >
          Go to Website Audit
        </button>
      </div>
    );
  }

  const pages = audit.crawlSummary?.pages || [];
  const keywords = audit.organicOpportunities?.keywordOpportunities || [];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-5">
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">robots.txt</div>
          <div className="mt-1 font-semibold text-sm text-slate-950 dark:text-white">
            {audit.crawlSummary?.robotsTxtFound
              ? audit.crawlSummary.robotsDisallowsAll
                ? 'Present (Blocking Crawlers!)'
                : 'Present & Valid'
              : 'Missing'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">XML Sitemap</div>
          <div className="mt-1 font-semibold text-sm text-slate-950 dark:text-white tabular-nums">
            {audit.crawlSummary?.sitemapFound
              ? `Found (${audit.crawlSummary.sitemapUrlCount} URLs)`
              : 'Not Found'}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Images Missing Alt</div>
          <div className="mt-1 font-mono text-xl font-bold tabular-nums text-slate-950 dark:text-white">
            {audit.seoMetrics?.missingAltImages ?? 0}{' '}
            <span className="text-xs font-normal text-slate-400 dark:text-slate-500">
              / {audit.seoMetrics?.totalImages ?? 0}
            </span>
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5">
          <div className="text-xs text-slate-500 dark:text-slate-400">Structured Data (JSON-LD)</div>
          <div className="mt-1 font-semibold text-sm text-slate-950 dark:text-white">
            {audit.seoMetrics?.hasJsonLd ? 'Detected' : 'Not Detected'}
          </div>
        </div>
      </div>

      {/* Crawled Pages Table */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
          Crawled Pages SEO Matrix ({pages.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Page URL</th>
                <th className="py-2.5 pr-4 font-semibold">Title &amp; Length</th>
                <th className="py-2.5 pr-4 font-semibold">H1</th>
                <th className="py-2.5 pr-4 font-semibold text-right">Words</th>
                <th className="py-2.5 pr-4 font-semibold text-right">Missing Alt</th>
                <th className="py-2.5 font-semibold text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {pages.map((p, idx) => (
                <tr key={`${p.url}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 pr-4 font-mono text-slate-900 dark:text-slate-100 max-w-[220px] truncate">
                    <a
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 hover:text-blue-600 dark:hover:text-blue-400"
                    >
                      <span className="truncate">{p.url}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </td>
                  <td className="py-3 pr-4 max-w-[260px]">
                    <div className="truncate font-medium text-slate-800 dark:text-slate-200">
                      {p.title || '(Missing title)'}
                    </div>
                    <div className="text-slate-400 dark:text-slate-500 tabular-nums">{p.titleLength} chars</div>
                  </td>
                  <td className="py-3 pr-4 max-w-[180px] truncate text-slate-700 dark:text-slate-300">
                    {p.h1Primary || '(No H1)'}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {p.wordCount}
                  </td>
                  <td className="py-3 pr-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {p.imagesWithoutAlt}
                  </td>
                  <td className="py-3 text-right font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                    {p.statusCode}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Keyword Opportunities */}
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="font-display text-base font-bold text-slate-950 dark:text-white">
            AI-Identified Keyword &amp; Search Intent Opportunities
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">AI-Generated Opportunity Analysis</span>
        </div>
        {keywords.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {!quota?.isPremium
              ? 'AI keyword opportunities and recommendations unlock with Premium Access.'
              : 'No keyword opportunities extracted yet. Generate AI recommendations from your audit report to populate keyword opportunities.'}
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {keywords.map((kw, i) => (
              <div key={i} className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-slate-950 dark:text-white">{kw.keyword}</span>
                  <span className="text-xs text-blue-600 dark:text-blue-400 font-medium">{kw.intent}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300">{kw.opportunityReason}</p>
                <div className="mt-2 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Target: {kw.suggestedTargetUrl}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

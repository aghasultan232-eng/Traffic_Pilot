import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  Moon,
  Search,
  Sun,
  X,
} from 'lucide-react';
import { BrandLogo } from './components/BrandLogo';
import { AuditResults } from './components/AuditResults';
import { CompetitorIntelligence } from './components/CompetitorIntelligence';
import { ApiError, apiFetch, getErrorMessage, normalizeUrlPreview } from './lib/api';
import { getClientSignal } from './lib/clientSignal';
import type { AuditReport, PublicBrandingConfig, TrialStatusResponse } from './types';

const TRIAL_USED_COPY =
  'Your free trial has been used. Unlock full access to continue analyzing websites.';

const DEFAULT_BRANDING: PublicBrandingConfig = {
  brandName: 'Traffic Pilot',
  brandTagline: 'SEO & Website Audit Analyzer',
  ctaLabel: 'Get Full Access',
  ctaUrl: '',
  contactEmail: '',
  agencyAccessEnabled: false,
  agencyAuthenticated: false,
  maxCrawlPages: 5,
};

const MARKET_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'us', label: 'United States' },
  { value: 'uk', label: 'United Kingdom' },
  { value: 'ca', label: 'Canada' },
  { value: 'au', label: 'Australia' },
  { value: 'pk', label: 'Pakistan' },
  { value: 'ae', label: 'UAE' },
  { value: 'in', label: 'India' },
  { value: 'de', label: 'Germany' },
  { value: 'fr', label: 'France' },
];

type Theme = 'light' | 'dark';

function getInitialTheme(): Theme {
  if (typeof window === 'undefined') return 'light';
  try {
    return window.localStorage.getItem('tp_theme') === 'dark' ? 'dark' : 'light';
  } catch {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
}

export default function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [branding, setBranding] = useState<PublicBrandingConfig>(DEFAULT_BRANDING);
  const [urlInput, setUrlInput] = useState('');
  const [market, setMarket] = useState('us');
  const [initializing, setInitializing] = useState(true);
  const [trialUsed, setTrialUsed] = useState(false);
  const [trialMessage, setTrialMessage] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditReport | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accessModalOpen, setAccessModalOpen] = useState(false);
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [staffKeyInput, setStaffKeyInput] = useState('');
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [startingCompetitors, setStartingCompetitors] = useState(false);

  const pollTimerRef = useRef<number | null>(null);
  const compPollTimerRef = useRef<number | null>(null);
  const resultsRef = useRef<HTMLDivElement | null>(null);
  const scrolledForAuditRef = useRef<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.style.colorScheme = theme;
    try {
      window.localStorage.setItem('tp_theme', theme);
    } catch {
      // ignore storage failure
    }
  }, [theme]);

  useEffect(() => {
    const label = branding.brandName || 'Traffic Pilot';
    document.title = branding.brandTagline ? `${label} — ${branding.brandTagline}` : label;
  }, [branding.brandName, branding.brandTagline]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (compPollTimerRef.current !== null) {
      window.clearTimeout(compPollTimerRef.current);
      compPollTimerRef.current = null;
    }
  }, []);

  const pollCompetitors = useCallback(async (auditId: string) => {
    if (compPollTimerRef.current !== null) {
      window.clearTimeout(compPollTimerRef.current);
      compPollTimerRef.current = null;
    }
    try {
      const res = await apiFetch<{
        audit: AuditReport;
        trialUsed: boolean;
        agencyAuthenticated?: boolean;
        message: string | null;
      }>(`/api/audit/${encodeURIComponent(auditId)}`);

      setAudit(res.audit);

      if (res.audit.competitorStatus === 'running') {
        compPollTimerRef.current = window.setTimeout(() => {
          void pollCompetitors(auditId);
        }, 2500);
      } else {
        setStartingCompetitors(false);
      }
    } catch {
      setStartingCompetitors(false);
    }
  }, []);

  const pollAudit = useCallback(
    async (auditId: string) => {
      if (pollTimerRef.current !== null) {
        window.clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
      try {
        const res = await apiFetch<{
          audit: AuditReport;
          trialUsed: boolean;
          agencyAuthenticated?: boolean;
          message: string | null;
        }>(`/api/audit/${encodeURIComponent(auditId)}`);

        setAudit(res.audit);

        if (res.audit.auditStatus === 'completed') {
          const isAgency = Boolean(res.agencyAuthenticated);
          const used = Boolean(res.trialUsed) && !isAgency;
          setTrialUsed(used);
          setTrialMessage(used ? res.message || TRIAL_USED_COPY : null);
          if (typeof res.agencyAuthenticated === 'boolean') {
            setBranding((prev) => ({ ...prev, agencyAuthenticated: isAgency }));
          }
          setSubmitting(false);
          if (scrolledForAuditRef.current !== auditId) {
            scrolledForAuditRef.current = auditId;
            window.setTimeout(() => {
              resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 120);
          }
          if (res.audit.competitorStatus === 'running') {
            void pollCompetitors(auditId);
          }
          return;
        }

        if (res.audit.auditStatus === 'failed') {
          setError(
            res.audit.errorMessage ||
              'We could not complete the audit for that website. Your free trial has not been used.'
          );
          setSubmitting(false);
          stopPolling();
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          void pollAudit(auditId);
        }, 1800);
      } catch (err) {
        setError(getErrorMessage(err, 'Unable to retrieve audit progress. Please refresh the page.'));
        setSubmitting(false);
        stopPolling();
      }
    },
    [pollCompetitors, stopPolling]
  );

  const refreshTrialStatus = useCallback(
    async (options?: { syncAudit?: boolean }) => {
      const signal = await getClientSignal();
      const res = await apiFetch<TrialStatusResponse>('/api/trial/status', {
        headers: signal ? { 'X-Client-Signal': signal } : undefined,
      });
      const isAgency = Boolean(res.agencyAuthenticated);
      setBranding((prev) => ({ ...prev, agencyAuthenticated: isAgency }));
      setTrialUsed(Boolean(res.trialUsed) && !isAgency);
      setTrialMessage(res.trialUsed && !isAgency ? res.message || TRIAL_USED_COPY : null);

      if (options?.syncAudit && res.audit) {
        setAudit(res.audit);
        setUrlInput(res.audit.url || '');
        if (res.audit.targetCountry) {
          setMarket(res.audit.targetCountry === 'gb' ? 'uk' : res.audit.targetCountry);
        }
        if (res.audit.auditStatus === 'queued' || res.audit.auditStatus === 'running') {
          setSubmitting(true);
          void pollAudit(res.audit._id);
        } else if (res.audit.competitorStatus === 'running') {
          void pollCompetitors(res.audit._id);
        }
      }
    },
    [pollAudit, pollCompetitors]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const configPromise = apiFetch<PublicBrandingConfig>('/api/config').catch(() => null);
        const signal = await getClientSignal();
        const [cfg, res] = await Promise.all([
          configPromise,
          apiFetch<TrialStatusResponse>('/api/trial/status', {
            headers: signal ? { 'X-Client-Signal': signal } : undefined,
          }),
        ]);
        if (!active) return;

        const isAgency = Boolean(res.agencyAuthenticated || cfg?.agencyAuthenticated);
        if (cfg) {
          setBranding({ ...DEFAULT_BRANDING, ...cfg, agencyAuthenticated: isAgency });
        } else {
          setBranding((prev) => ({ ...prev, agencyAuthenticated: isAgency }));
        }

        setTrialUsed(Boolean(res.trialUsed) && !isAgency);
        setTrialMessage(res.trialUsed && !isAgency ? res.message || TRIAL_USED_COPY : null);

        if (res.audit) {
          setAudit(res.audit);
          setUrlInput(res.audit.url || '');
          if (res.audit.targetCountry) {
            setMarket(res.audit.targetCountry === 'gb' ? 'uk' : res.audit.targetCountry);
          }
          if (res.audit.auditStatus === 'queued' || res.audit.auditStatus === 'running') {
            setSubmitting(true);
            void pollAudit(res.audit._id);
          } else if (res.audit.competitorStatus === 'running') {
            void pollCompetitors(res.audit._id);
          }
        }
      } catch (err) {
        if (!active) return;
        setError(getErrorMessage(err, 'Unable to connect right now. Please refresh in a moment.'));
      } finally {
        if (active) setInitializing(false);
      }
    };

    void init();
    return () => {
      active = false;
      stopPolling();
    };
  }, [pollAudit, pollCompetitors, stopPolling]);

  const handleStartOrRetryCompetitors = useCallback(async () => {
    if (!audit?._id) return;
    setStartingCompetitors(true);
    try {
      const res = await apiFetch<{ audit: AuditReport }>(
        `/api/audit/${encodeURIComponent(audit._id)}/competitors`,
        { method: 'POST', body: JSON.stringify({}) }
      );
      setAudit(res.audit);
      void pollCompetitors(audit._id);
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to start competitor analysis right now.'));
      setStartingCompetitors(false);
    }
  }, [audit?._id, pollCompetitors]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (trialUsed) {
      setTrialMessage(TRIAL_USED_COPY);
      return;
    }

    const normalized = normalizeUrlPreview(urlInput);
    if (!normalized) {
      setError('Please enter a valid website URL (for example: https://example.com).');
      return;
    }

    setSubmitting(true);
    try {
      const clientSignal = await getClientSignal();
      const res = await apiFetch<{ audit: AuditReport }>('/api/audit/start', {
        method: 'POST',
        body: JSON.stringify({ url: normalized, country: market, clientSignal }),
      });

      setAudit(res.audit);
      void pollAudit(res.audit._id);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'TRIAL_USED') {
        setTrialUsed(true);
        setTrialMessage(TRIAL_USED_COPY);
        const existingAudit = err.data?.audit as AuditReport | null | undefined;
        if (existingAudit) setAudit(existingAudit);
      } else {
        setError(
          getErrorMessage(err, 'Unable to start the website audit. Please check the URL and try again.')
        );
      }
      setSubmitting(false);
    }
  };

  const handleStaffLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStaffError(null);
    if (!staffKeyInput.trim()) {
      setStaffError('Please enter your staff access key.');
      return;
    }
    setStaffSubmitting(true);
    try {
      await apiFetch<{ ok: boolean; agencyAuthenticated: boolean }>('/api/agency/login', {
        method: 'POST',
        body: JSON.stringify({ accessKey: staffKeyInput }),
      });
      setStaffKeyInput('');
      setStaffModalOpen(false);
      setError(null);
      await refreshTrialStatus({ syncAudit: false });
    } catch (err) {
      setStaffError(getErrorMessage(err, 'Invalid staff access key. Please try again.'));
    } finally {
      setStaffSubmitting(false);
    }
  };

  const handleStaffLogout = async () => {
    try {
      await apiFetch('/api/agency/logout', { method: 'POST', body: JSON.stringify({}) });
      await refreshTrialStatus({ syncAudit: false });
    } catch {
      setBranding((prev) => ({ ...prev, agencyAuthenticated: false }));
    }
  };

  const isRunning =
    submitting || audit?.auditStatus === 'queued' || audit?.auditStatus === 'running';
  const totalSteps = audit?.steps?.length || 8;
  const completedSteps = (audit?.steps || []).filter((s) => s.status === 'completed').length;
  const progressPct = isRunning
    ? Math.max(8, Math.round((completedSteps / Math.max(1, totalSteps)) * 100))
    : 100;
  const activeStep = (audit?.steps || []).find((s) => s.status === 'running');

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors duration-200">
        {/* Minimal top bar: logo and light/dark toggle only */}
        <header className="w-full px-6 py-5 bg-white/80 dark:bg-slate-950/80 border-b border-slate-200/80 dark:border-slate-800/80 backdrop-blur-sm">
          <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
            <BrandLogo size="md" tone="auto" brandName={branding.brandName} />
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" />
              ) : (
                <Moon className="w-4 h-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full px-5 sm:px-6 pt-14 sm:pt-20 pb-20">
          {/* Hero & Single Audit Input */}
          <section className="max-w-3xl mx-auto text-center">
            <motion.h1
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-slate-950 dark:text-white leading-[1.12] text-balance"
            >
              Discover What&apos;s Holding Your Website Back
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
              className="mt-4 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl mx-auto"
            >
              Analyze your website, uncover SEO issues, and discover opportunities to improve your
              search performance.
            </motion.p>

            {/* Primary URL Form or Trial-Used Notice */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
              className="mt-9 max-w-2xl mx-auto"
            >
              {initializing ? (
                <div className="h-14 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Preparing analyzer...</span>
                </div>
              ) : trialUsed && !isRunning ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 text-center shadow-xs space-y-4">
                  <div className="w-10 h-10 mx-auto rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                    <Lock className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                  </div>
                  <p className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 leading-relaxed max-w-md mx-auto">
                    {trialMessage || TRIAL_USED_COPY}
                  </p>
                  {branding.ctaUrl ? (
                    <a
                      href={branding.ctaUrl}
                      target={branding.ctaUrl.startsWith('mailto:') ? undefined : '_blank'}
                      rel={branding.ctaUrl.startsWith('mailto:') ? undefined : 'noopener noreferrer'}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{branding.ctaLabel || 'Get Full Access'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAccessModalOpen(true)}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 dark:bg-blue-500 dark:hover:bg-blue-600 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <span>{branding.ctaLabel || 'Get Full Access'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ) : (
                <form
                  onSubmit={handleAnalyze}
                  noValidate
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2 shadow-xs focus-within:border-blue-500 dark:focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-500/10 dark:focus-within:ring-blue-500/20 transition-all"
                >
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1 flex items-center">
                      <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-4 pointer-events-none" />
                      <input
                        type="url"
                        inputMode="url"
                        autoComplete="url"
                        value={urlInput}
                        disabled={isRunning}
                        onChange={(e) => {
                          setUrlInput(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="https://example.com"
                        aria-label="Website URL"
                        className="w-full pl-11 pr-3 py-3 text-sm sm:text-base text-slate-950 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 bg-transparent rounded-xl focus:outline-none disabled:opacity-60"
                      />
                    </div>
                    <select
                      value={market}
                      disabled={isRunning}
                      onChange={(e) => setMarket(e.target.value)}
                      aria-label="Target market"
                      title="Target search country for competitor discovery"
                      className="px-3 py-2.5 sm:py-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-60 cursor-pointer shrink-0"
                    >
                      {MARKET_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={isRunning}
                      className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 dark:bg-blue-500 dark:hover:bg-blue-600 dark:disabled:bg-blue-800 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {isRunning ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Analyzing...</span>
                        </>
                      ) : (
                        <>
                          <span>Analyze My Website</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}

              {/* Inline error message (never consumes trial) */}
              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    role="alert"
                    className="mt-4 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200 flex items-start gap-2.5 text-left"
                  >
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              {!trialUsed && !isRunning && !initializing && (
                <p className="mt-3.5 text-xs text-slate-500 dark:text-slate-400">
                  {branding.agencyAuthenticated
                    ? 'Agency mode active — unlimited client audits enabled.'
                    : 'One free website audit included — no account required.'}
                </p>
              )}
            </motion.div>
          </section>

          {/* Live Audit Progress State */}
          <AnimatePresence>
            {isRunning && audit && (
              <motion.section
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25 }}
                className="max-w-2xl mx-auto mt-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7"
              >
                <div className="flex items-center justify-between gap-4 mb-3">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Analyzing website</div>
                    <div className="font-mono text-sm font-semibold text-slate-950 dark:text-white truncate">
                      {audit.domain}
                    </div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {progressPct}%
                  </span>
                </div>

                <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden mb-5">
                  <div
                    className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-500"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="space-y-2.5">
                  {(audit.steps || []).map((step) => {
                    const isDone = step.status === 'completed';
                    const isActive = step.status === 'running';
                    return (
                      <div
                        key={step.step}
                        className="flex items-center justify-between gap-3 text-sm"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {isDone ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ) : isActive ? (
                            <Loader2 className="w-4 h-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                          ) : (
                            <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-700 shrink-0" />
                          )}
                          <span
                            className={`truncate ${
                              isDone
                                ? 'text-slate-700 dark:text-slate-300'
                                : isActive
                                ? 'font-medium text-slate-950 dark:text-white'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                        {step.detail && (
                          <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[45%] hidden sm:inline">
                            {step.detail}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>

                {activeStep && (
                  <p className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    {activeStep.label}... This usually takes 15 to 40 seconds.
                  </p>
                )}
              </motion.section>
            )}
          </AnimatePresence>

          {/* Completed Audit Results & Competitor Intelligence */}
          <div ref={resultsRef}>
            {audit && audit.auditStatus === 'completed' && (
              <>
                <AuditResults audit={audit} branding={branding} />
                <CompetitorIntelligence
                  audit={audit}
                  onStartOrRetry={handleStartOrRetryCompetitors}
                  starting={startingCompetitors}
                />
              </>
            )}
          </div>
        </main>

        <footer className="w-full px-6 py-5 border-t border-slate-200/70 dark:border-slate-800/70 text-xs text-slate-500 dark:text-slate-400">
          <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2">
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1">
              <span>{branding.brandName}</span>
              {branding.contactEmail && (
                <>
                  <span aria-hidden="true">·</span>
                  <a
                    href={`mailto:${branding.contactEmail}`}
                    className="hover:text-slate-900 dark:hover:text-white transition-colors"
                  >
                    {branding.contactEmail}
                  </a>
                </>
              )}
            </div>
            {branding.agencyAccessEnabled && (
              <div className="flex items-center gap-3">
                {branding.agencyAuthenticated ? (
                  <button
                    type="button"
                    onClick={handleStaffLogout}
                    className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Agency mode active · Sign out</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setStaffError(null);
                      setStaffModalOpen(true);
                    }}
                    className="hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Staff access
                  </button>
                )}
              </div>
            )}
          </div>
        </footer>

        {/* Full Access Placeholder Modal (no payment processing yet) */}
        <AnimatePresence>
          {accessModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setAccessModalOpen(false)}
                className="fixed inset-0 bg-slate-950/50 dark:bg-slate-950/75 backdrop-blur-[2px]"
              />
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.18 }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="full-access-title"
                className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-xl space-y-4"
              >
                <button
                  type="button"
                  onClick={() => setAccessModalOpen(false)}
                  aria-label="Close"
                  className="absolute right-4 top-4 p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="w-10 h-10 rounded-full bg-blue-50 dark:bg-blue-950/70 flex items-center justify-center">
                  <Lock className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <h2
                  id="full-access-title"
                  className="font-display text-xl font-bold text-slate-950 dark:text-white"
                >
                  Full Access Coming Soon
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Your one-time free audit report remains available on this page.
                  {branding.contactEmail ? (
                    <>
                      {' '}
                      Contact{' '}
                      <a
                        href={`mailto:${branding.contactEmail}`}
                        className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        {branding.contactEmail}
                      </a>{' '}
                      to request full access and unlimited website audits.
                    </>
                  ) : (
                    ' Full access checkout is not enabled yet — reach out to our team for unlimited website audits.'
                  )}
                </p>
                <div className="pt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setAccessModalOpen(false)}
                    className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold cursor-pointer"
                  >
                    Got It
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Optional Agency Staff Unlimited Access Modal */}
        <AnimatePresence>
          {staffModalOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setStaffModalOpen(false)}
                className="fixed inset-0 bg-slate-950/50 dark:bg-slate-950/75 backdrop-blur-[2px]"
              />
              <motion.form
                onSubmit={handleStaffLogin}
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.18 }}
                role="dialog"
                aria-modal="true"
                aria-labelledby="staff-access-title"
                className="relative z-10 w-full max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-xl space-y-4"
              >
                <button
                  type="button"
                  onClick={() => setStaffModalOpen(false)}
                  aria-label="Close"
                  className="absolute right-4 top-4 p-1.5 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
                <div className="w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                  <KeyRound className="w-4 h-4 text-slate-700 dark:text-slate-200" />
                </div>
                <div>
                  <h2
                    id="staff-access-title"
                    className="font-display text-lg font-bold text-slate-950 dark:text-white"
                  >
                    Agency Staff Access
                  </h2>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Enter your team passcode to run unlimited client audits without using the public trial.
                  </p>
                </div>
                <input
                  type="password"
                  value={staffKeyInput}
                  onChange={(e) => {
                    setStaffKeyInput(e.target.value);
                    if (staffError) setStaffError(null);
                  }}
                  placeholder="Staff access key"
                  autoComplete="current-password"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-950 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                />
                {staffError && (
                  <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                    {staffError}
                  </p>
                )}
                <div className="pt-1 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setStaffModalOpen(false)}
                    className="px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={staffSubmitting}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    {staffSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Unlock</span>
                  </button>
                </div>
              </motion.form>
            </div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}

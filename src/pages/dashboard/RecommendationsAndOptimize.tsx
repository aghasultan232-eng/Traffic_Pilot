import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  Loader2,
  Lock,
  RotateCcw,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';
import type { Audit, Recommendation, Website } from '../../types';

interface Props {
  onNavigate: (path: string) => void;
}

export function RecommendationsPage({ onNavigate }: Props) {
  const { quota } = useAuth();
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [website, setWebsite] = useState<Website | null>(null);
  const [latestAudit, setLatestAudit] = useState<Audit | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<string>('All');
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedDetails, setSelectedDetails] = useState<Recommendation | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const isPaidPlan = Boolean(quota && quota.plan !== 'free');

  const loadData = async () => {
    setLoading(true);
    try {
      const [siteRes, auditRes] = await Promise.all([
        apiFetch<{ website: Website | null }>('/api/websites/active'),
        apiFetch<{ audit: Audit | null; recommendations: Recommendation[] }>('/api/audits/latest'),
      ]);
      setWebsite(siteRes.website);
      setLatestAudit(auditRes.audit);
      setRecommendations(isPaidPlan ? auditRes.recommendations || [] : []);
    } catch {
      setWebsite(null);
      setLatestAudit(null);
      setRecommendations([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaidPlan]);

  const handleGenerateRecommendations = async () => {
    if (!latestAudit) return;
    setGenerateError(null);
    setGenerating(true);
    try {
      const res = await apiFetch<{ audit: Audit; recommendations: Recommendation[] }>(
        `/api/audits/${latestAudit._id}/generate-recommendations`,
        { method: 'POST' }
      );
      setLatestAudit(res.audit);
      setRecommendations(res.recommendations);
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Unable to generate AI recommendations.'
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleStatusChange = async (id: string, status: 'open' | 'applied' | 'ignored') => {
    setActionError(null);
    setUpdatingId(id);
    try {
      const res = await apiFetch<{ recommendation: Recommendation }>(`/api/recommendations/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setRecommendations((prev) => prev.map((r) => (r._id === id ? res.recommendation : r)));
      if (selectedDetails?._id === id) {
        setSelectedDetails(res.recommendation);
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update recommendation status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCopy = (id: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => {
      setCopiedId((prev) => (prev === id ? null : prev));
    }, 1800);
  };

  const filtered =
    priorityFilter === 'All'
      ? recommendations
      : recommendations.filter((r) => r.priority === priorityFilter);

  if (loading) {
    return (
      <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
    );
  }

  if (!isPaidPlan) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto mt-4 space-y-4">
        <Lock className="w-10 h-10 text-slate-700 dark:text-slate-300 mx-auto" />
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          AI Recommendations Are Available on Paid Plans
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {website ? (
            <>
              Your Free plan lets you run read-only diagnostic and traffic reports for{' '}
              <span className="font-mono font-semibold">{website.domain}</span> or any other public
              URL without modifying the website. Upgrade to Pro or Business to unlock step-by-step
              AI recommendations and competitor analysis.
            </>
          ) : (
            <>
              Free plan accounts include read-only technical, SEO, performance, and traffic reports.
              Upgrade to Pro or Business to unlock AI recommendations and competitor intelligence.
            </>
          )}
        </p>
        <div className="pt-2 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/billing')}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
          >
            <CreditCard className="w-4 h-4" />
            <span>Upgrade to Paid Plan</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/audit')}
            className="px-5 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
          >
            View Audit Report
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            AI Recommendations to Follow
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Prioritized, evidence-backed steps for{' '}
            <span className="font-mono font-semibold">{website?.domain || latestAudit?.domain || 'your website'}</span>.
            Apply these updates yourself in your CMS or codebase—Traffic Pilot never edits your website automatically.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg shrink-0">
          {['All', 'Critical', 'High', 'Medium', 'Low'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPriorityFilter(p)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                priorityFilter === p
                  ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
      </div>

      {(generateError || actionError) && (
        <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{generateError || actionError}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {latestAudit && latestAudit.auditStatus === 'completed' && recommendations.length === 0
              ? `Generate step-by-step AI recommendations from your completed audit for ${website?.domain || latestAudit.domain}.`
              : 'No recommendations found for this filter. Run a website audit to generate tailored recommendations.'}
          </p>
          {latestAudit && latestAudit.auditStatus === 'completed' && recommendations.length === 0 ? (
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateRecommendations()}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              {generating && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {generating
                  ? 'Generating AI Recommendations...'
                  : `Generate AI Recommendations for ${website?.domain || latestAudit.domain}`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('/dashboard/audit')}
              className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              Run Website Audit
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((rec) => {
            const copyTarget = rec.suggestedValue || rec.suggestedSolution;
            const isCopied = copiedId === rec._id;
            const isCompleted = rec.status === 'applied';
            const isIgnored = rec.status === 'ignored';
            const isBusy = updatingId === rec._id;

            return (
              <div
                key={rec._id}
                className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs">
                      <span
                        className={`font-semibold uppercase ${
                          rec.priority === 'Critical'
                            ? 'text-rose-700 dark:text-rose-400'
                            : rec.priority === 'High'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-blue-700 dark:text-blue-400'
                        }`}
                      >
                        {rec.priority} Priority
                      </span>
                      <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                        ·
                      </span>
                      <span className="text-slate-500 dark:text-slate-400">
                        {rec.difficulty} · {rec.estimatedEffort}
                      </span>
                      <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">
                        ·
                      </span>
                      <span
                        className={`font-medium ${
                          isCompleted
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : isIgnored
                            ? 'text-slate-400 dark:text-slate-500'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {isCompleted ? 'Completed' : isIgnored ? 'Ignored' : 'To Do'}
                      </span>
                    </div>
                    <h2 className="mt-1.5 font-display text-lg font-bold text-slate-950 dark:text-white">
                      {rec.title}
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate max-w-xs">
                    {rec.affectedUrl}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Problem &amp; Why It Matters
                    </div>
                    <p className="mt-1 text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rec.problemDescription}
                    </p>
                    <p className="mt-1.5 text-slate-500 dark:text-slate-400 leading-relaxed">
                      {rec.whyItMatters}
                    </p>
                  </div>
                  <div>
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      Recommended Action
                    </div>
                    <p className="mt-1 text-slate-700 dark:text-slate-200 leading-relaxed">
                      {rec.suggestedSolution}
                    </p>
                    <p className="mt-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                      Expected Benefit: {rec.expectedBenefit}
                    </p>
                  </div>
                </div>

                {(rec.currentValue || rec.suggestedValue) && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400 mb-1">Current Value</div>
                      <div className="font-mono text-slate-800 dark:text-slate-200 break-words">
                        {rec.currentValue || '(None detected)'}
                      </div>
                    </div>
                    <div className="p-3 rounded-lg bg-blue-50/50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80">
                      <div className="text-blue-700 dark:text-blue-400 font-semibold mb-1">
                        Suggested Value to Use
                      </div>
                      <div className="font-mono text-slate-950 dark:text-white break-words">
                        {rec.suggestedValue || rec.suggestedSolution}
                      </div>
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleCopy(rec._id, copyTarget)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    {isCopied ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{isCopied ? 'Copied to Clipboard' : 'Copy Suggested Fix'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setSelectedDetails(rec)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>View Implementation Guide</span>
                  </button>

                  {isCompleted ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStatusChange(rec._id, 'open')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 text-xs font-semibold rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Completed (Reopen)</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStatusChange(rec._id, 'applied')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      <span>Mark as Completed</span>
                    </button>
                  )}

                  {!isIgnored ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStatusChange(rec._id, 'ignored')}
                      className="px-3.5 py-2 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-medium cursor-pointer"
                    >
                      Ignore
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleStatusChange(rec._id, 'open')}
                      className="px-3.5 py-2 text-blue-600 dark:text-blue-400 hover:underline text-xs font-medium cursor-pointer"
                    >
                      Restore
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Implementation Guide Modal (Read-Only) */}
      {selectedDetails && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                  Step-by-Step Implementation Guide
                </div>
                <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white mt-0.5">
                  {selectedDetails.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="p-1 text-slate-400 dark:text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
              Traffic Pilot operates strictly as an advisor and does not access or modify your
              website. Apply the suggested change below inside your own CMS or source code, then
              mark this item as completed.
            </div>

            <div className="space-y-3 text-xs text-slate-700 dark:text-slate-300">
              <p>
                <strong className="text-slate-950 dark:text-white">Affected URL:</strong>{' '}
                <span className="font-mono break-all">{selectedDetails.affectedUrl}</span>
              </p>
              <p>
                <strong className="text-slate-950 dark:text-white">What to Do:</strong>{' '}
                {selectedDetails.suggestedSolution}
              </p>
              <p>
                <strong className="text-slate-950 dark:text-white">Where / Requirements:</strong>{' '}
                {selectedDetails.technicalRequirements} ({selectedDetails.difficulty} ·{' '}
                {selectedDetails.estimatedEffort})
              </p>
              <p>
                <strong className="text-slate-950 dark:text-white">Expected Benefit:</strong>{' '}
                {selectedDetails.expectedBenefit}
              </p>
            </div>

            {(selectedDetails.currentValue || selectedDetails.suggestedValue) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                  <div className="font-semibold text-slate-500 dark:text-slate-400 mb-1">
                    Current Value
                  </div>
                  <div className="font-mono text-slate-900 dark:text-slate-100 break-words">
                    {selectedDetails.currentValue || '(None detected)'}
                  </div>
                </div>
                <div className="p-3.5 rounded-lg bg-blue-50/60 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800/80">
                  <div className="font-semibold text-blue-700 dark:text-blue-400 mb-1">
                    Suggested Value
                  </div>
                  <div className="font-mono text-slate-950 dark:text-white break-words">
                    {selectedDetails.suggestedValue || selectedDetails.suggestedSolution}
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    selectedDetails._id,
                    selectedDetails.suggestedValue || selectedDetails.suggestedSolution
                  )
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg cursor-pointer"
              >
                {copiedId === selectedDetails._id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedId === selectedDetails._id ? 'Copied' : 'Copy Suggested Fix'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedDetails(null)}
                className="px-5 py-2 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

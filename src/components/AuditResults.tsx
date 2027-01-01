import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileText,
  Gauge,
  Globe,
  Info,
  Lightbulb,
  Loader2,
  Monitor,
  Smartphone,
  Wrench,
} from 'lucide-react';
import { downloadIssuesCsv } from '../lib/csvExport';
import { downloadAuditPdf } from '../lib/pdfExport';
import type { AuditFinding, AuditReport, PublicBrandingConfig } from '../types';

interface AuditResultsProps {
  audit: AuditReport;
  branding?: PublicBrandingConfig;
}

type ResultTab = 'overview' | 'issues' | 'suggestions' | 'pages';

function getScoreColor(score: number): { stroke: string; text: string; bar: string } {
  if (score <= 39) {
    return { stroke: '#dc2626', text: 'text-rose-700 dark:text-rose-400', bar: 'bg-rose-600 dark:bg-rose-500' };
  }
  if (score <= 59) {
    return { stroke: '#d97706', text: 'text-amber-700 dark:text-amber-400', bar: 'bg-amber-500' };
  }
  if (score <= 79) {
    return { stroke: '#2563eb', text: 'text-blue-700 dark:text-blue-400', bar: 'bg-blue-600 dark:bg-blue-500' };
  }
  return { stroke: '#16a34a', text: 'text-emerald-700 dark:text-emerald-400', bar: 'bg-emerald-600 dark:bg-emerald-500' };
}

function getSeverityMeta(severity: AuditFinding['severity']) {
  switch (severity) {
    case 'critical':
      return {
        label: 'Critical',
        textClass: 'text-rose-700 dark:text-rose-400',
        Icon: AlertCircle,
      };
    case 'high':
      return {
        label: 'High',
        textClass: 'text-amber-700 dark:text-amber-400',
        Icon: AlertTriangle,
      };
    case 'medium':
      return {
        label: 'Medium',
        textClass: 'text-blue-700 dark:text-blue-400',
        Icon: Info,
      };
    default:
      return {
        label: 'Low',
        textClass: 'text-slate-600 dark:text-slate-400',
        Icon: Info,
      };
  }
}

function formatMs(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  if (val >= 1000) return `${(val / 1000).toFixed(2)}s`;
  return `${Math.round(val)} ms`;
}

function formatKb(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return 'N/A';
  return `${Math.round(bytes / 1024)} KB`;
}

function ScoreRing({ score, label }: { score: number; label: string }) {
  const safeScore = Math.max(0, Math.min(100, Math.round(score)));
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (safeScore / 100) * circumference;
  const palette = getScoreColor(safeScore);

  return (
    <div className="flex flex-col items-center justify-center shrink-0">
      <div className="relative w-32 h-32">
        <svg viewBox="0 0 120 120" className="w-32 h-32 -rotate-90">
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            strokeWidth="8"
            className="stroke-slate-200 dark:stroke-slate-800"
          />
          <motion.circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            stroke={palette.stroke}
            strokeWidth="8"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-3xl font-bold tracking-tight text-slate-950 dark:text-white tabular-nums">
            {safeScore}
          </span>
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            out of 100
          </span>
        </div>
      </div>
      <div className={`mt-2 text-sm font-semibold ${palette.text}`}>{label}</div>
    </div>
  );
}

export function AuditResults({ audit, branding }: AuditResultsProps) {
  const [activeTab, setActiveTab] = useState<ResultTab>('overview');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all');
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      await downloadAuditPdf(audit, branding);
    } catch (err) {
      console.error('[Traffic Pilot] PDF export failed:', err);
      setPdfError('Unable to generate PDF right now. Please try again.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const findings = useMemo(() => (Array.isArray(audit.findings) ? audit.findings : []), [audit.findings]);
  const recommendations = useMemo(
    () => (Array.isArray(audit.recommendations) ? audit.recommendations : []),
    [audit.recommendations]
  );
  const crawledPages = useMemo(() => audit.crawlSummary?.pages || [], [audit.crawlSummary?.pages]);
  const keywords = useMemo(
    () => audit.organicOpportunities?.keywordOpportunities || [],
    [audit.organicOpportunities?.keywordOpportunities]
  );

  const filteredFindings = useMemo(() => {
    const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
    return [...findings]
      .filter((f) => severityFilter === 'all' || f.severity === severityFilter)
      .sort((a, b) => (order[a.severity] ?? 4) - (order[b.severity] ?? 4));
  }, [findings, severityFilter]);

  const categories = [
    {
      label: 'SEO Score',
      score: audit.seoScore,
      max: audit.scoreBreakdown?.maxScores?.seo ?? 25,
    },
    {
      label: 'Technical SEO',
      score: audit.technicalScore,
      max: audit.scoreBreakdown?.maxScores?.technical ?? 20,
    },
    {
      label: 'Performance',
      score: audit.performanceScore,
      max: audit.scoreBreakdown?.maxScores?.performance ?? 20,
    },
    {
      label: 'Content Quality',
      score: audit.contentScore,
      max: audit.scoreBreakdown?.maxScores?.content ?? 20,
    },
    {
      label: 'Mobile Usability',
      score: audit.mobileScore,
      max: audit.scoreBreakdown?.maxScores?.mobile ?? 15,
    },
  ];

  const psiMobile = audit.pageSpeedData?.mobile;
  const psiDesktop = audit.pageSpeedData?.desktop;
  const brokenLinks = audit.crawlSummary?.brokenLinks || [];
  const auditTime = new Date(audit.auditDate).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const tabs: Array<{ id: ResultTab; label: string; count?: number }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'issues', label: 'Technical Issues', count: findings.length },
    { id: 'suggestions', label: 'Suggestions', count: recommendations.length },
    { id: 'pages', label: 'Pages & Signals', count: crawledPages.length },
  ];

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      className="w-full max-w-5xl mx-auto mt-10 space-y-6"
    >
      {/* Report Summary & Score Overview */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-100 dark:border-slate-800">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Website Audit Report</span>
              <span aria-hidden="true">·</span>
              <span>{auditTime}</span>
              {audit.targetCountry && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="uppercase">{audit.targetCountry}</span>
                </>
              )}
            </div>
            <h2 className="mt-1.5 font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white truncate">
              {audit.domain}
            </h2>
            <a
              href={audit.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 text-xs font-mono text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 hover:underline truncate max-w-full"
            >
              <span className="truncate">{audit.url}</span>
              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
            </a>
          </div>

          <div className="flex flex-col sm:items-end gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloadingPdf}
              title={
                audit.competitorIntelligence
                  ? 'Download full PDF report including Competitor Intelligence'
                  : 'Download PDF report of this audit'
              }
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:bg-slate-400 dark:bg-blue-600 dark:hover:bg-blue-500 dark:disabled:bg-blue-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
            >
              {downloadingPdf ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Preparing PDF...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download PDF</span>
                </>
              )}
            </button>

            {pdfError && (
              <p role="alert" className="text-xs text-rose-600 dark:text-rose-400">
                {pdfError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
              <span>HTTP {audit.crawlSummary?.homepageStatus ?? 'N/A'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatMs(audit.crawlSummary?.homepageTtfbMs)} TTFB</span>
              <span aria-hidden="true">·</span>
              <span>{audit.crawlSummary?.isHttps ? 'HTTPS Secured' : 'No HTTPS'}</span>
              <span aria-hidden="true">·</span>
              <span>{audit.crawlSummary?.pagesCrawled ?? crawledPages.length} page(s)</span>
            </div>
          </div>
        </div>

        <div className="pt-6 grid grid-cols-1 md:grid-cols-[auto_1fr] gap-8 items-center">
          <ScoreRing score={audit.overallScore} label={audit.scoreLabel} />

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              {categories.map((cat) => {
                const pct = Math.max(0, Math.min(100, Math.round((cat.score / Math.max(1, cat.max)) * 100)));
                const color = getScoreColor(pct);
                return (
                  <div key={cat.label}>
                    <div className="flex items-center justify-between text-sm mb-1.5">
                      <span className="font-medium text-slate-800 dark:text-slate-200">{cat.label}</span>
                      <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {cat.score} / {cat.max}
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${color.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
              <span>
                <strong className="font-mono text-slate-950 dark:text-white tabular-nums">{audit.findingsCount}</strong> issues found
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className={`font-mono tabular-nums ${audit.criticalCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-950 dark:text-white'}`}>
                  {audit.criticalCount}
                </strong>{' '}
                critical
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="font-mono text-slate-950 dark:text-white tabular-nums">{audit.recommendationsCount}</strong> improvement suggestions
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 border border-transparent dark:border-slate-800 rounded-xl w-fit max-w-full">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-white dark:bg-slate-800 text-slate-950 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {tab.label}
              {typeof tab.count === 'number' && (
                <span className="ml-1.5 font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Performance & Core Web Vitals */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
            <div className="flex items-center gap-2 mb-5">
              <Gauge className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Performance &amp; Core Web Vitals
              </h3>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-slate-100 dark:border-slate-800">
              {[
                { title: 'Mobile PageSpeed Insights', icon: Smartphone, data: psiMobile },
                { title: 'Desktop PageSpeed Insights', icon: Monitor, data: psiDesktop },
              ].map((panel) => {
                const Icon = panel.icon;
                const avail = Boolean(panel.data?.available);
                return (
                  <div key={panel.title} className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        <Icon className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                        <span>{panel.title}</span>
                      </div>
                      {avail && panel.data?.performanceScore !== null && panel.data?.performanceScore !== undefined && (
                        <span className={`font-mono text-sm font-bold tabular-nums ${getScoreColor(panel.data.performanceScore).text}`}>
                          {panel.data.performanceScore} / 100
                        </span>
                      )}
                    </div>

                    {avail ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                        {[
                          { label: 'LCP', value: formatMs(panel.data?.lcpMs) },
                          { label: 'FCP', value: formatMs(panel.data?.fcpMs) },
                          { label: 'CLS', value: panel.data?.cls !== null && panel.data?.cls !== undefined ? String(panel.data.cls) : 'N/A' },
                          { label: 'TBT', value: formatMs(panel.data?.inpOrTbtMs) },
                        ].map((m) => (
                          <div key={m.label} className="pt-2 border-t border-slate-100 dark:border-slate-800">
                            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{m.label}</div>
                            <div className="mt-0.5 font-mono text-sm font-semibold text-slate-950 dark:text-white tabular-nums">
                              {m.value}
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                        Live PageSpeed score was unavailable for this scan. Direct server measurements are shown below.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="pt-5 grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Server Response (TTFB)</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-950 dark:text-white tabular-nums">
                  {formatMs(audit.performanceMetrics?.ttfbMs)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Homepage HTML Size</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-950 dark:text-white tabular-nums">
                  {formatKb(audit.performanceMetrics?.htmlSizeBytes)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Render-Blocking Scripts</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-950 dark:text-white tabular-nums">
                  {audit.performanceMetrics?.renderBlockingScripts ?? 0}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500 dark:text-slate-400">Stylesheets Loaded</div>
                <div className="mt-1 font-mono text-base font-semibold text-slate-950 dark:text-white tabular-nums">
                  {audit.performanceMetrics?.stylesheetsCount ?? 0}
                </div>
              </div>
            </div>
          </div>

          {/* Key SEO Checklist & Quick Highlights */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                  Technical &amp; On-Page Snapshot
                </h3>
              </div>

              <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {[
                  {
                    label: 'HTTPS Encryption',
                    ok: Boolean(audit.crawlSummary?.isHttps),
                    value: audit.crawlSummary?.isHttps ? 'Enabled' : 'Not enabled',
                  },
                  {
                    label: 'Robots.txt',
                    ok: Boolean(audit.crawlSummary?.robotsTxtFound && !audit.crawlSummary?.robotsDisallowsAll),
                    value: audit.crawlSummary?.robotsDisallowsAll
                      ? 'Blocking crawlers'
                      : audit.crawlSummary?.robotsTxtFound
                      ? 'Found'
                      : 'Missing',
                  },
                  {
                    label: 'XML Sitemap',
                    ok: Boolean(audit.crawlSummary?.sitemapFound),
                    value: audit.crawlSummary?.sitemapFound
                      ? `Found (${audit.crawlSummary.sitemapUrlCount ?? 0} URLs)`
                      : 'Missing',
                  },
                  {
                    label: 'Mobile Viewport Tag',
                    ok: Boolean(audit.mobileMetrics?.hasViewportMeta),
                    value: audit.mobileMetrics?.hasViewportMeta ? 'Configured' : 'Missing',
                  },
                  {
                    label: 'Structured Data (JSON-LD)',
                    ok: Boolean(audit.seoMetrics?.hasJsonLd),
                    value: audit.seoMetrics?.hasJsonLd ? 'Present' : 'Not detected',
                  },
                  {
                    label: 'Canonical Tag',
                    ok: Boolean(audit.seoMetrics?.canonicalUrl),
                    value: audit.seoMetrics?.canonicalUrl ? 'Configured' : 'Missing',
                  },
                  {
                    label: 'Broken Internal Links',
                    ok: brokenLinks.length === 0,
                    value: brokenLinks.length === 0 ? 'None found' : `${brokenLinks.length} found`,
                  },
                ].map((row) => (
                  <div key={row.label} className="py-2.5 flex items-center justify-between gap-4">
                    <dt className="text-slate-600 dark:text-slate-400">{row.label}</dt>
                    <dd className="inline-flex items-center gap-1.5 font-medium text-slate-900 dark:text-slate-100 tabular-nums shrink-0">
                      {row.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                      <span>{row.value}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-4">
              <div className="flex items-center gap-2">
                <Lightbulb className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                  Top Priority Improvements
                </h3>
              </div>

              {recommendations.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No major issues required immediate recommendations for this crawl.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recommendations.slice(0, 4).map((rec) => {
                    const sev = getSeverityMeta(rec.severity);
                    return (
                      <div key={rec._id} className="py-3 first:pt-0 last:pb-0">
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className={`font-semibold ${sev.textClass}`}>{sev.label}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.difficulty}</span>
                          <span aria-hidden="true">·</span>
                          <span>{rec.estimatedEffort}</span>
                        </div>
                        <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {rec.title}
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed line-clamp-2">
                          {rec.suggestedSolution}
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}

              {recommendations.length > 4 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('suggestions')}
                  className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                >
                  View all {recommendations.length} suggestions
                </button>
              )}
            </div>
          </div>

          {/* Keyword Opportunities (only shown if Gemini returned real results) */}
          {keywords.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
              <div className="flex items-center gap-2 mb-4">
                <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                  Search Keyword Opportunities
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pr-4">Keyword Topic</th>
                      <th className="py-2.5 pr-4">Intent</th>
                      <th className="py-2.5">Why It Matters</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {keywords.map((kw, idx) => (
                      <tr key={`${kw.keyword}-${idx}`}>
                        <td className="py-3 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {kw.keyword}
                        </td>
                        <td className="py-3 pr-4 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {kw.intent}
                        </td>
                        <td className="py-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {kw.opportunityReason}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: TECHNICAL ISSUES */}
      {activeTab === 'issues' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              Detected SEO &amp; Technical Issues
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                {(['all', 'critical', 'high', 'medium', 'low'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setSeverityFilter(lvl)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize cursor-pointer whitespace-nowrap ${
                      severityFilter === lvl
                        ? 'bg-white dark:bg-slate-950 text-slate-950 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
              {findings.length > 0 && (
                <button
                  type="button"
                  onClick={() => downloadIssuesCsv(audit)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              )}
            </div>
          </div>

          {filteredFindings.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No issues match this filter.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredFindings.map((finding) => {
                const sev = getSeverityMeta(finding.severity);
                const SevIcon = sev.Icon;
                return (
                  <div key={finding._id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <SevIcon className={`w-4 h-4 shrink-0 ${sev.textClass}`} />
                        <span className="text-sm font-semibold text-slate-950 dark:text-white">
                          {finding.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        <span className={`font-semibold ${sev.textClass}`}>{sev.label}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{finding.category}</span>
                        {finding.scoreImpact > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-slate-700 dark:text-slate-300">
                              -{finding.scoreImpact} pts
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pl-6">
                      {finding.description}
                    </p>
                    {finding.evidence && (
                      <div className="pl-6 text-xs font-mono text-slate-500 dark:text-slate-400 break-words">
                        Evidence: {finding.evidence}
                      </div>
                    )}
                    {finding.affectedUrl && (
                      <div className="pl-6 text-xs font-mono text-blue-600 dark:text-blue-400 truncate">
                        {finding.affectedUrl}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: SUGGESTIONS */}
      {activeTab === 'suggestions' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
              Improvement Suggestions
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {audit.aiAnalysisStatus === 'completed'
                ? 'Generated from live crawl evidence'
                : 'Based on measured crawl diagnostics'}
            </span>
          </div>

          {recommendations.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No improvement suggestions were needed for this scan.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recommendations.map((rec, idx) => {
                const sev = getSeverityMeta(rec.severity);
                return (
                  <div key={rec._id} className="py-5 first:pt-0 last:pb-0 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono text-slate-400 dark:text-slate-500">0{idx + 1}.</span>
                      <span className={`font-semibold ${sev.textClass}`}>{rec.priority} priority</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.difficulty}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.estimatedEffort}</span>
                    </div>
                    <h4 className="text-base font-semibold text-slate-950 dark:text-white">{rec.title}</h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {rec.problemDescription}
                    </p>
                    <p className="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                      <span className="font-semibold">How to fix: </span>
                      {rec.suggestedSolution}
                    </p>
                    {(rec.currentValue || rec.suggestedValue) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1 text-xs">
                        {rec.currentValue && (
                          <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 text-slate-700 dark:text-slate-300 font-mono break-words border border-slate-200/70 dark:border-slate-800">
                            <div className="font-sans font-semibold text-slate-500 dark:text-slate-400 mb-1">Current</div>
                            {rec.currentValue}
                          </div>
                        )}
                        {rec.suggestedValue && (
                          <div className="p-3 rounded-lg bg-blue-50/70 dark:bg-blue-950/40 text-slate-900 dark:text-slate-100 font-mono break-words border border-blue-200/70 dark:border-blue-900">
                            <div className="font-sans font-semibold text-blue-700 dark:text-blue-400 mb-1">Suggested</div>
                            {rec.suggestedValue}
                          </div>
                        )}
                      </div>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      <span className="font-medium text-slate-700 dark:text-slate-300">Why it matters: </span>
                      {rec.whyItMatters}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: PAGES & SIGNALS */}
      {activeTab === 'pages' && (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
            <div className="flex items-center gap-2 mb-4">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white">
                Crawled Pages ({crawledPages.length})
              </h3>
            </div>

            {crawledPages.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No page details available for this scan.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                      <th className="py-2.5 pr-4">Page URL</th>
                      <th className="py-2.5 pr-3 text-right">Status</th>
                      <th className="py-2.5 pr-3 text-right">TTFB</th>
                      <th className="py-2.5 pr-3 text-right">Title</th>
                      <th className="py-2.5 pr-3 text-right">Meta</th>
                      <th className="py-2.5 pr-3 text-right">H1s</th>
                      <th className="py-2.5 pr-3 text-right">Words</th>
                      <th className="py-2.5 text-right">Missing Alt</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {crawledPages.map((p) => (
                      <tr key={p.url} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 pr-4 font-mono text-slate-900 dark:text-slate-100 max-w-[260px] truncate" title={p.url}>
                          {p.url}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.statusCode}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.ttfbMs} ms
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.titleLength} ch
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.metaDescriptionLength} ch
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.h1Count}
                        </td>
                        <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.wordCount}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {p.imagesWithoutAlt}/{p.totalImages}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {brokenLinks.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
              <h3 className="font-display text-lg font-semibold text-slate-950 dark:text-white mb-4">
                Broken Internal Links ({brokenLinks.length})
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {brokenLinks.map((b, i) => (
                  <div key={`${b.targetUrl}-${i}`} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span className="font-mono text-rose-700 dark:text-rose-400 break-all">{b.targetUrl}</span>
                    <span className="text-slate-600 dark:text-slate-400 shrink-0">{b.reason}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Honest Diagnostic Benchmark Disclaimer */}
      <p className="text-center text-xs text-slate-500 dark:text-slate-400 leading-relaxed max-w-2xl mx-auto pt-2 pb-4">
        {audit.scoreBreakdown?.disclaimer ||
          'Scores reflect live technical, SEO, content, and performance signals observed during this crawl. They serve as a diagnostic benchmark and do not guarantee specific search engine rankings.'}
      </p>
    </motion.section>
  );
}

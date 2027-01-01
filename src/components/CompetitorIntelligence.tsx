import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Download,
  FileText,
  Globe,
  Info,
  Layers,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Target,
  TrendingUp,
} from 'lucide-react';
import { downloadCompetitorsCsv } from '../lib/csvExport';
import type {
  AuditReport,
  CompetitorProfile,
  CompetitorType,
} from '../types';

interface CompetitorIntelligenceProps {
  audit: AuditReport;
  onStartOrRetry: () => void;
  starting: boolean;
}

type IntelTab = 'table' | 'cards' | 'advantage';
type TypeFilter = 'all' | CompetitorType;

function getTypeMeta(type: CompetitorType): { label: string; textClass: string } {
  switch (type) {
    case 'direct_business':
      return {
        label: 'Direct Business',
        textClass: 'text-blue-700 dark:text-blue-400',
      };
    case 'content':
      return {
        label: 'Content',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    default:
      return {
        label: 'Organic SEO',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
  }
}

function formatNullableMetric(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return 'N/A';
  }
  return value.toLocaleString();
}

function CompetitorDetailDrawer({ comp }: { comp: CompetitorProfile }) {
  const w = comp.whatTheyAreDoing;
  const sevenQuestions = [
    { q: 'What are they doing to attract organic visitors?', a: w.attractingOrganicVisitors },
    { q: 'What type of content are they publishing?', a: w.contentPublishing },
    { q: 'Which services or products are they promoting?', a: w.promotedServicesOrProducts },
    { q: 'What keywords are they targeting?', a: w.targetedKeywords },
    { q: 'What makes their pages competitive?', a: w.pageCompetitiveness },
    { q: 'What SEO strategies appear to be working?', a: w.workingSeoStrategies },
    { q: 'What opportunities can your website learn from?', a: w.opportunitiesToLearn },
  ];

  return (
    <div className="pt-5 mt-5 border-t border-slate-200 dark:border-slate-800 space-y-6 text-left">
      {/* What Are Competitors Doing? (7 Answers) */}
      <div>
        <h4 className="text-sm font-semibold text-slate-950 dark:text-white mb-3">
          What is {comp.domain} doing?
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sevenQuestions.map((item) => (
            <div
              key={item.q}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800"
            >
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                {item.q}
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                {item.a || 'Insufficient public evidence observed for this dimension.'}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Overview & SEO Performance */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Website Overview
          </h4>
          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Title</dt>
              <dd className="text-slate-900 dark:text-slate-100 font-medium text-right max-w-[65%]">
                {comp.overview.title || comp.domain}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Category</dt>
              <dd className="text-slate-900 dark:text-slate-100 text-right max-w-[65%]">
                {comp.overview.businessCategory}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Target audience</dt>
              <dd className="text-slate-900 dark:text-slate-100 text-right max-w-[65%]">
                {comp.overview.targetAudience}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Offerings</dt>
              <dd className="text-slate-900 dark:text-slate-100 text-right max-w-[65%]">
                {comp.overview.productsOrServices.join(', ') || 'Not clearly listed'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Crawl depth</dt>
              <dd className="text-slate-900 dark:text-slate-100 text-right font-mono tabular-nums">
                {comp.crawlStatus === 'crawled'
                  ? `${comp.evidenceSummary.wordCount} words · ${comp.evidenceSummary.internalLinksCount} internal links`
                  : 'Limited (SERP snippet analysis)'}
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-2.5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            SEO Performance
          </h4>
          <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">SERP appearances</dt>
              <dd className="text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {comp.seoPerformance.serpAppearances} result(s) · avg. #{comp.seoPerformance.averageSerpPosition ?? '—'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Keyword overlap</dt>
              <dd className="text-slate-900 dark:text-slate-100 font-mono tabular-nums">
                {comp.seoPerformance.keywordOverlapPercent}%
                {comp.seoPerformance.keywordOverlap.length > 0
                  ? ` (${comp.seoPerformance.keywordOverlap.slice(0, 3).join(', ')})`
                  : ''}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Est. organic traffic</dt>
              <dd className="text-slate-500 dark:text-slate-400 text-right">
                {comp.seoPerformance.estimatedOrganicTraffic !== null
                  ? formatNullableMetric(comp.seoPerformance.estimatedOrganicTraffic)
                  : 'Requires SEO data provider'}
              </dd>
            </div>
            <div className="py-2 flex justify-between gap-4">
              <dt className="text-slate-500 dark:text-slate-400">Ranking keywords / DA / Ref. domains</dt>
              <dd className="text-slate-500 dark:text-slate-400 text-right">
                {comp.seoPerformance.rankingKeywordsCount !== null
                  ? formatNullableMetric(comp.seoPerformance.rankingKeywordsCount)
                  : 'Requires SEO data provider'}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      {/* Content & Keyword Strategy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Content Strategy
          </h4>
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-2 leading-relaxed">
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Blog strategy: </span>
              {comp.contentStrategy.blogStrategy}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Formats: </span>
              {comp.contentStrategy.contentFormats.join(', ') || 'Core landing pages'}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Landing structure: </span>
              {comp.contentStrategy.landingPageStructure}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Internal linking: </span>
              {comp.contentStrategy.internalLinkingStrategy}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Search intent: </span>
              {comp.contentStrategy.mainSearchIntent}
            </p>
          </div>
          {comp.contentStrategy.topPages.length > 0 && (
            <div className="pt-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Top visible pages
              </div>
              <ul className="space-y-1">
                {comp.contentStrategy.topPages.slice(0, 4).map((page) => (
                  <li key={page.url} className="text-xs truncate">
                    <a
                      href={page.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline max-w-full"
                    >
                      <span className="truncate">{page.title || page.url}</span>
                      <ArrowUpRight className="w-3 h-3 shrink-0" />
                    </a>
                    {page.position ? (
                      <span className="ml-1.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                        SERP #{page.position}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Keyword & Backlink Strategy
          </h4>
          <div className="text-xs text-slate-600 dark:text-slate-400 space-y-2 leading-relaxed">
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Primary keywords: </span>
              {comp.keywordStrategy.primaryKeywords.join(', ') || 'None extracted'}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Secondary keywords: </span>
              {comp.keywordStrategy.secondaryKeywords.join(', ') || 'None extracted'}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Long-tail queries: </span>
              {comp.keywordStrategy.longTailKeywords.join(', ') || 'None extracted'}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Commercial keywords: </span>
              {comp.keywordStrategy.commercialKeywords.join(', ') || 'None extracted'}
            </p>
            <p>
              <span className="font-semibold text-slate-900 dark:text-slate-200">Outperforming queries: </span>
              {comp.keywordStrategy.outperformingKeywords.join(', ') || 'None observed'}
            </p>
          </div>
          {comp.seoPerformance.backlinkOpportunities.length > 0 && (
            <div className="pt-1">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200 mb-1.5">
                Backlink opportunities
              </div>
              <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-400 list-disc pl-4">
                {comp.seoPerformance.backlinkOpportunities.slice(0, 3).map((b, i) => (
                  <li key={i}>{b}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CompetitorIntelligence({
  audit,
  onStartOrRetry,
  starting,
}: CompetitorIntelligenceProps) {
  const [activeTab, setActiveTab] = useState<IntelTab>('table');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [expandedDomain, setExpandedDomain] = useState<string | null>(null);

  const report = audit.competitorIntelligence || null;
  const status = audit.competitorStatus || (report ? 'completed' : 'pending');
  const progress = Math.max(5, Math.min(100, audit.competitorProgress || (status === 'running' ? 12 : 0)));

  const filteredCompetitors = useMemo(() => {
    const list = report?.competitors || [];
    if (typeFilter === 'all') return list;
    return list.filter((c) => c.competitorType === typeFilter);
  }, [report?.competitors, typeFilter]);

  const counts = useMemo(() => {
    const list = report?.competitors || [];
    return {
      all: list.length,
      direct: list.filter((c) => c.competitorType === 'direct_business').length,
      organic: list.filter((c) => c.competitorType === 'organic_seo').length,
      content: list.filter((c) => c.competitorType === 'content').length,
    };
  }, [report?.competitors]);

  // Running / discovering state
  if (status === 'running' || (starting && status !== 'completed')) {
    return (
      <section className="max-w-5xl mx-auto mt-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 flex items-center justify-center shrink-0">
              <Loader2 className="w-5 h-5 text-blue-600 dark:text-blue-400 animate-spin" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Competitor Intelligence
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {audit.competitorDetail || 'Discovering your top 10 organic SEO competitors...'}
              </p>
            </div>
          </div>
          <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
            {progress}%
          </span>
        </div>

        <div className="mt-5 h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-blue-600 dark:bg-blue-500 transition-all duration-500"
            style={{ width: `${progress}%` }}
          />
        </div>

        <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
          Your main website audit above is complete. Competitor discovery searches live organic results, crawls public competitor pages, and synthesizes gap opportunities in the background.
        </p>
      </section>
    );
  }

  // Pending / failed / unavailable state
  if (status !== 'completed' || !report || report.competitors.length === 0) {
    return (
      <section className="max-w-5xl mx-auto mt-10 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
              {status === 'failed' || status === 'unavailable' ? (
                <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              ) : (
                <Compass className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              )}
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">
                Competitor Intelligence
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
                {audit.competitorError ||
                  'Automatically discover your top 10 organic SEO competitors, inspect their public content strategies, and uncover keyword and content gaps.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onStartOrRetry}
            disabled={starting}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 dark:bg-blue-500 dark:hover:bg-blue-600 text-white text-sm font-semibold transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            {starting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>{status === 'failed' || status === 'unavailable' ? 'Retry Analysis' : 'Run Competitor Analysis'}</span>
          </button>
        </div>
      </section>
    );
  }

  const adv = report.competitiveAdvantage;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="max-w-5xl mx-auto mt-10 space-y-6"
    >
      {/* Header Summary Card */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-blue-600 dark:text-blue-400">
              <Compass className="w-4 h-4" />
              <span>Competitor Intelligence</span>
            </div>
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-950 dark:text-white tracking-tight">
              Top {report.competitors.length} Organic SEO Competitors
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Automatically discovered for{' '}
              <span className="font-mono font-semibold text-slate-900 dark:text-white">
                {report.domain}
              </span>{' '}
              in <span className="font-medium text-slate-900 dark:text-white">{report.targetProfile.businessNiche}</span>{' '}
              from {report.totalSerpResultsAnalyzed} live organic search results across {report.queriesExecuted.length} commercial queries.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-4 sm:gap-6 shrink-0 pt-1">
            <div>
              <div className="font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {counts.direct}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Direct business</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {counts.organic}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Organic SEO</div>
            </div>
            <div>
              <div className="font-mono text-2xl font-bold text-slate-950 dark:text-white tabular-nums">
                {counts.content}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">Content</div>
            </div>
          </div>
        </div>

        {/* Discovered queries strip */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <span>Organic queries searched</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {report.queriesExecuted.join(' · ')}
            </p>
          </div>
          <div>
            <div className="font-semibold text-slate-700 dark:text-slate-300 mb-1 flex items-center gap-1.5">
              <Target className="w-3.5 h-3.5 text-slate-400" />
              <span>Extracted core topics & keywords</span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              {[...report.targetProfile.primaryKeywords, ...report.targetProfile.secondaryKeywords]
                .slice(0, 7)
                .join(' · ')}
            </p>
          </div>
        </div>

        {/* Honest data-source limitation note */}
        <div className="mt-5 px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          <Info className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-medium text-slate-800 dark:text-slate-200">Data transparency: </span>
            Competitors, rankings, keyword overlap, and page strategies are grounded in live Google organic search results and public website crawls. Estimated organic traffic, Domain Authority, total ranking keywords, and referring domains require a dedicated SEO data provider API and are shown as <span className="font-mono">N/A</span> rather than invented.
            {report.cached ? ' Showing cached report (updated within 7 days).' : ''}
          </div>
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div
          role="tablist"
          aria-label="Competitor intelligence views"
          className="inline-flex p-1 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 self-start"
        >
          {[
            { id: 'table' as IntelTab, label: 'Comparison Table', Icon: Layers },
            { id: 'cards' as IntelTab, label: `Competitor Cards (${report.competitors.length})`, Icon: Globe },
            { id: 'advantage' as IntelTab, label: 'Your Competitive Advantage', Icon: TrendingUp },
          ].map(({ id, label, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-blue-600 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {activeTab !== 'advantage' && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'all' as TypeFilter, label: `All (${counts.all})` },
              { id: 'direct_business' as TypeFilter, label: `Direct (${counts.direct})` },
              { id: 'organic_seo' as TypeFilter, label: `Organic (${counts.organic})` },
              { id: 'content' as TypeFilter, label: `Content (${counts.content})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setTypeFilter(f.id)}
                className={`px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer whitespace-nowrap ${
                  typeFilter === f.id
                    ? 'border-blue-600 text-blue-700 bg-blue-50 dark:border-blue-500 dark:text-blue-300 dark:bg-blue-950/50 font-medium'
                    : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white bg-white dark:bg-slate-900'
                }`}
              >
                {f.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => downloadCompetitorsCsv(report.domain, report.competitors)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 bg-white dark:bg-slate-900 font-medium transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: COMPARISON TABLE */}
      {activeTab === 'table' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[820px]">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Competitor</th>
                  <th className="py-3.5 px-3">Relevance</th>
                  <th className="py-3.5 px-3">Est. Traffic</th>
                  <th className="py-3.5 px-3">Ranking KWs</th>
                  <th className="py-3.5 px-3">Ref. Domains</th>
                  <th className="py-3.5 px-3">Content Strategy</th>
                  <th className="py-3.5 px-4">Main Competitive Advantage</th>
                  <th className="py-3.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredCompetitors.map((comp) => {
                  const typeMeta = getTypeMeta(comp.competitorType);
                  const isOpen = expandedDomain === comp.domain;
                  return (
                    <React.Fragment key={comp.domain}>
                      <tr className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors align-top">
                        <td className="py-4 px-4">
                          <div className="flex items-start gap-2">
                            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 tabular-nums mt-0.5">
                              {comp.rank}.
                            </span>
                            <div className="min-w-0">
                              <a
                                href={comp.websiteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-mono font-semibold text-slate-950 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                              >
                                <span className="truncate">{comp.domain}</span>
                                <ArrowUpRight className="w-3 h-3 shrink-0 text-slate-400" />
                              </a>
                              <div className={`mt-0.5 text-[11px] font-medium ${typeMeta.textClass}`}>
                                {typeMeta.label}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-4 px-3">
                          <div className="font-mono font-semibold text-slate-950 dark:text-white tabular-nums">
                            {comp.relevanceScore}/100
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {comp.seoPerformance.keywordOverlapPercent}% overlap
                          </div>
                        </td>
                        <td className="py-4 px-3 font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                          {formatNullableMetric(comp.seoPerformance.estimatedOrganicTraffic)}
                        </td>
                        <td className="py-4 px-3 font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                          {formatNullableMetric(comp.seoPerformance.rankingKeywordsCount)}
                        </td>
                        <td className="py-4 px-3 font-mono text-slate-400 dark:text-slate-500 tabular-nums">
                          {formatNullableMetric(comp.seoPerformance.referringDomains)}
                        </td>
                        <td className="py-4 px-3 text-slate-700 dark:text-slate-300 max-w-[180px] leading-relaxed">
                          {comp.mainContentStrategySummary}
                        </td>
                        <td className="py-4 px-4 text-slate-600 dark:text-slate-400 max-w-[240px] leading-relaxed">
                          {comp.mainCompetitiveAdvantage}
                        </td>
                        <td className="py-4 px-4 text-right">
                          <button
                            type="button"
                            onClick={() => setExpandedDomain(isOpen ? null : comp.domain)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            <span>{isOpen ? 'Hide' : 'Inspect'}</span>
                            {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={8} className="px-6 pb-6 bg-slate-50/40 dark:bg-slate-900/60">
                            <CompetitorDetailDrawer comp={comp} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: COMPETITOR CARDS */}
      {activeTab === 'cards' && (
        <div className="space-y-4">
          {filteredCompetitors.map((comp) => {
            const typeMeta = getTypeMeta(comp.competitorType);
            const isOpen = expandedDomain === comp.domain;
            return (
              <div
                key={comp.domain}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums">
                        #{comp.rank}
                      </span>
                      <a
                        href={comp.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-base font-bold text-slate-950 dark:text-white hover:text-blue-600 dark:hover:text-blue-400"
                      >
                        <span>{comp.domain}</span>
                        <ArrowUpRight className="w-4 h-4 text-slate-400 shrink-0" />
                      </a>
                      <span className={`text-xs font-semibold ${typeMeta.textClass}`}>
                        {typeMeta.label}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                      {comp.overview.title}
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed max-w-3xl">
                      {comp.mainCompetitiveAdvantage}
                    </p>
                  </div>

                  <div className="flex items-center gap-5 shrink-0">
                    <div className="text-right">
                      <div className="font-mono text-lg font-bold text-slate-950 dark:text-white tabular-nums">
                        {comp.relevanceScore}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Relevance</div>
                    </div>
                    <div className="text-right">
                      <div className="font-mono text-lg font-bold text-slate-950 dark:text-white tabular-nums">
                        {comp.seoPerformance.keywordOverlapPercent}%
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Overlap</div>
                    </div>
                  </div>
                </div>

                {/* Quick factual row */}
                <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs">
                  <div className="flex flex-wrap gap-x-5 gap-y-1 text-slate-600 dark:text-slate-400">
                    <span>
                      SERP hits: <strong className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{comp.seoPerformance.serpAppearances}</strong>
                    </span>
                    <span>
                      Avg. position: <strong className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">#{comp.seoPerformance.averageSerpPosition ?? '—'}</strong>
                    </span>
                    <span>
                      Strategy: <strong className="text-slate-900 dark:text-slate-200">{comp.mainContentStrategySummary}</strong>
                    </span>
                    <span>
                      Est. traffic / DA: <strong className="font-mono text-slate-500 dark:text-slate-400">N/A</strong>
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedDomain(isOpen ? null : comp.domain)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer self-start sm:self-auto whitespace-nowrap"
                  >
                    <span>{isOpen ? 'Hide detailed analysis' : 'What are they doing? (Expand)'}</span>
                    {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                </div>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2 }}
                      className="overflow-hidden"
                    >
                      <CompetitorDetailDrawer comp={comp} />
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      )}

      {/* TAB 3: YOUR COMPETITIVE ADVANTAGE */}
      {activeTab === 'advantage' && (
        <div className="space-y-6">
          {/* Executive Summary */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
            <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              Your Competitive Advantage
            </h3>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {adv.executiveSummary}
            </p>
          </div>

          {/* Priority Action Plan (High / Medium / Low) */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-5">
            <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
              Priority Action Plan
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {[
                { key: 'high', label: 'High Priority', textClass: 'text-rose-700 dark:text-rose-400', items: adv.priorityActionPlan.high },
                { key: 'medium', label: 'Medium Priority', textClass: 'text-amber-700 dark:text-amber-400', items: adv.priorityActionPlan.medium },
                { key: 'low', label: 'Low Priority', textClass: 'text-slate-600 dark:text-slate-400', items: adv.priorityActionPlan.low },
              ].map((group) => (
                <div key={group.key} className="space-y-3">
                  <div className={`text-xs font-bold uppercase tracking-wide ${group.textClass}`}>
                    {group.label}
                  </div>
                  <div className="space-y-3">
                    {group.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-800 space-y-1.5"
                      >
                        <div className="text-sm font-semibold text-slate-950 dark:text-white">
                          {item.title}
                        </div>
                        <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                          {item.action}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          <strong className="text-slate-700 dark:text-slate-300">Why: </strong>
                          {item.rationale}
                        </p>
                        <p className="text-[11px] text-blue-700 dark:text-blue-400">
                          Impact: {item.impact}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 10 Content Opportunities */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                {adv.contentOpportunities.length} Recommended Content Opportunities
              </h3>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {adv.contentOpportunities.map((opp, idx) => (
                <div key={idx} className="py-3.5 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-5">
                  <span className="font-mono text-xs text-slate-400 dark:text-slate-500 tabular-nums shrink-0 mt-0.5 w-6">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold text-slate-950 dark:text-white">
                      {opp.title}
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {opp.angle}
                    </p>
                  </div>
                  <div className="shrink-0 text-xs text-slate-500 dark:text-slate-400 sm:text-right space-y-0.5">
                    <div className="font-medium text-slate-800 dark:text-slate-200">{opp.format}</div>
                    <div>{opp.searchIntent}</div>
                    {opp.targetKeyword && (
                      <div className="font-mono text-[11px] text-blue-600 dark:text-blue-400">
                        {opp.targetKeyword}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Keyword Gaps & Content Gaps */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Target className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Keyword Gaps
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {adv.keywordGaps.map((gap, idx) => (
                  <div key={idx} className="py-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-mono text-xs font-semibold text-slate-950 dark:text-white">
                        {gap.keyword}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {gap.intent}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {gap.opportunity}
                    </p>
                    {gap.competitorsCovering.length > 0 && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">
                        Seen on: {gap.competitorsCovering.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Content Gaps
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {adv.contentGaps.map((gap, idx) => (
                  <div key={idx} className="py-3 space-y-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-xs font-semibold text-slate-950 dark:text-white">
                        {gap.topic}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {gap.format}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                      {gap.whyItMatters}
                    </p>
                    {gap.competitorsCovering.length > 0 && (
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 font-mono truncate">
                        Competitors: {gap.competitorsCovering.join(', ')}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* SEO Improvements & Backlink Opportunities */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                SEO Improvements
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {adv.seoImprovements.map((imp, idx) => (
                  <div key={idx} className="py-3 space-y-1 text-xs">
                    <div className="font-semibold text-slate-950 dark:text-white">{imp.area}</div>
                    <p className="text-slate-500 dark:text-slate-400">{imp.currentGap}</p>
                    <p className="text-slate-700 dark:text-slate-300">{imp.recommendation}</p>
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                      Expected impact: {imp.expectedImpact}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-950 dark:text-white">
                  Backlink Opportunities
                </h3>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {adv.backlinkOpportunities.map((b, idx) => (
                  <div key={idx} className="py-3 space-y-1 text-xs">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-semibold text-slate-950 dark:text-white">
                        {b.opportunity}
                      </span>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {b.sourceType}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{b.tactic}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">{b.basedOn}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.section>
  );
}

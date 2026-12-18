import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CreditCard,
  Globe,
  Lock,
  Plus,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch, getErrorMessage } from '../../lib/api';
import type { Competitor } from '../../types';

interface Props {
  onNavigate: (path: string) => void;
}

interface TrafficDataResponse {
  startDate: string;
  endDate: string;
  gscConnected: boolean;
  ga4Connected: boolean;
  gscData: null | {
    siteUrl: string;
    clicks: number;
    impressions: number;
    ctr: number;
    avgPosition: number;
    dailyTrends: Array<{ date: string; clicks: number; impressions: number }>;
    topQueries: Array<{ query: string; clicks: number; impressions: number; ctr: number; position: number }>;
    topPages: Array<{ page: string; clicks: number; impressions: number; ctr: number; position: number }>;
  };
  ga4Data: null | {
    propertyId: string;
    totalUsers: number;
    sessions: number;
    organicSessions: number;
    dailyUsers: Array<{ date: string; users: number; sessions: number }>;
  };
  errors: string[];
}

export function TrafficAnalysisPage({ onNavigate }: Props) {
  const [range, setRange] = useState<'7' | '28' | '90' | 'custom'>('28');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [data, setData] = useState<TrafficDataResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadTraffic = useCallback(async () => {
    setLoading(true);
    try {
      const qs =
        range === 'custom' && customStart && customEnd
          ? `startDate=${encodeURIComponent(customStart)}&endDate=${encodeURIComponent(customEnd)}`
          : `days=${range === 'custom' ? '28' : range}`;
      const res = await apiFetch<TrafficDataResponse>(`/api/traffic/analytics?${qs}`);
      setData(res);
    } catch (err) {
      const today = new Date().toISOString().slice(0, 10);
      setData({
        startDate: customStart || today,
        endDate: customEnd || today,
        gscConnected: false,
        ga4Connected: false,
        gscData: null,
        ga4Data: null,
        errors: [getErrorMessage(err, 'Unable to load traffic analytics.')],
      });
    } finally {
      setLoading(false);
    }
  }, [range, customStart, customEnd]);

  useEffect(() => {
    if (range !== 'custom' || (customStart && customEnd)) {
      void loadTraffic();
    }
  }, [loadTraffic, range, customStart, customEnd]);

  const trends = data?.gscData?.dailyTrends || [];
  const maxClicks = Math.max(1, ...trends.map((t) => t.clicks));

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
            Verified Website Traffic Analytics
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
            Displays actual first-party metrics from your authorized Google Search Console and
            Google Analytics 4 properties.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
            {[
              { id: '7', label: 'Last 7 days' },
              { id: '28', label: 'Last 28 days' },
              { id: '90', label: 'Last 90 days' },
              { id: 'custom', label: 'Custom' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setRange(item.id as typeof range)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  range === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-950 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {range === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
              />
              <span className="text-xs text-slate-400 dark:text-slate-500">to</span>
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
      ) : !data?.gscConnected && !data?.ga4Connected ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto">
          <TrendingUp className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
          <h2 className="mt-4 font-display text-lg font-bold text-slate-950 dark:text-white">
            Account Authorization Required for Live Traffic Metrics
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Traffic Pilot never fabricates visitor counts or presents third-party estimates as
            actual website visitors. Authorize Google Search Console or Google Analytics 4 via
            official OAuth to view real clicks, impressions, sessions, and top queries.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/integrations')}
            className="mt-6 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
          >
            Authorize Google Analytics &amp; Search Console
          </button>
        </div>
      ) : (
        <>
          {data.errors.length > 0 && (
            <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 space-y-1">
              {data.errors.map((err, i) => (
                <div key={i}>{err}</div>
              ))}
            </div>
          )}

          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
            {[
              { label: 'Total Users (GA4)', val: data.ga4Data?.totalUsers.toLocaleString() ?? 'Not connected' },
              { label: 'Sessions (GA4)', val: data.ga4Data?.sessions.toLocaleString() ?? 'Not connected' },
              { label: 'Organic Search (GA4)', val: data.ga4Data?.organicSessions.toLocaleString() ?? 'Not connected' },
              { label: 'Search Clicks (GSC)', val: data.gscData?.clicks.toLocaleString() ?? 'Not connected' },
              { label: 'Impressions (GSC)', val: data.gscData?.impressions.toLocaleString() ?? 'Not connected' },
              {
                label: 'CTR / Avg Position',
                val: data.gscData ? `${data.gscData.ctr}% · #${data.gscData.avgPosition}` : 'Not connected',
              },
            ].map((kpi) => (
              <div key={kpi.label} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{kpi.label}</div>
                <div className="mt-1.5 font-mono text-lg font-bold tabular-nums text-slate-950 dark:text-white truncate">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {trends.length > 0 && (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
              <h2 className="font-display text-sm font-bold text-slate-950 dark:text-white mb-4">
                Search Clicks Trend ({data.startDate} to {data.endDate})
              </h2>
              <svg viewBox="0 0 700 180" className="w-full h-44 overflow-visible">
                {trends.map((pt, idx) => {
                  const x = (idx / Math.max(1, trends.length - 1)) * 680 + 10;
                  const h = (pt.clicks / maxClicks) * 140;
                  return (
                    <rect
                      key={pt.date}
                      x={x - 3}
                      y={160 - h}
                      width={Math.max(4, Math.floor(640 / trends.length) - 2)}
                      height={Math.max(2, h)}
                      rx={2}
                      className="fill-blue-600 dark:fill-blue-500"
                    >
                      <title>{`${pt.date}: ${pt.clicks} clicks, ${pt.impressions} impressions`}</title>
                    </rect>
                  );
                })}
              </svg>
            </div>
          )}

          {data.gscData && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
                  Top Search Queries
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Query</th>
                      <th className="py-2 pr-3 text-right">Clicks</th>
                      <th className="py-2 pr-3 text-right">Impr.</th>
                      <th className="py-2 text-right">Pos.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.gscData.topQueries.map((q, idx) => (
                      <tr key={`${q.query}-${idx}`}>
                        <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-slate-100">{q.query}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{q.clicks}</td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                          {q.impressions}
                        </td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{q.position}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
                <h2 className="font-display text-base font-bold text-slate-950 dark:text-white mb-4">
                  Top Landing Pages
                </h2>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                      <th className="py-2 pr-3">Page</th>
                      <th className="py-2 pr-3 text-right">Clicks</th>
                      <th className="py-2 text-right">CTR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {data.gscData.topPages.map((p, idx) => (
                      <tr key={`${p.page}-${idx}`}>
                        <td className="py-2.5 pr-3 font-mono text-slate-800 dark:text-slate-200 max-w-[240px] truncate">
                          {p.page}
                        </td>
                        <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{p.clicks}</td>
                        <td className="py-2.5 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">{p.ctr}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function CompetitorsPage({ onNavigate }: Props) {
  const { quota } = useAuth();
  const [competitors, setCompetitors] = useState<Competitor[]>([]);
  const [requiresPaidPlan, setRequiresPaidPlan] = useState(false);
  const [domainInput, setDomainInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFreePlan = Boolean((quota && quota.plan === 'free') || requiresPaidPlan);

  const loadCompetitors = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ competitors: Competitor[]; requiresPaidPlan?: boolean }>(
        '/api/competitors'
      );
      setCompetitors(res.competitors);
      setRequiresPaidPlan(Boolean(res.requiresPaidPlan));
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to load competitors.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCompetitors();
  }, [quota?.plan]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isFreePlan) return;
    setError(null);
    setAdding(true);
    try {
      const res = await apiFetch<{ competitor: Competitor }>('/api/competitors/add', {
        method: 'POST',
        body: JSON.stringify({ domain: domainInput }),
      });
      setCompetitors((prev) => [res.competitor, ...prev]);
      setDomainInput('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to add competitor.'));
    } finally {
      setAdding(false);
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/competitors/${id}`, { method: 'DELETE' });
    setCompetitors((prev) => prev.filter((c) => c._id !== id));
  };

  if (loading) {
    return <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />;
  }

  if (isFreePlan) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center max-w-2xl mx-auto mt-4 space-y-4">
        <Lock className="w-10 h-10 text-slate-700 dark:text-slate-300 mx-auto" />
        <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
          Competitor Analysis Is Available on Paid Plans
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Free plan accounts can check read-only website diagnostic and traffic reports on any public
          URL without showing competitors. Upgrade to Pro or Business to unlock automatic
          10-competitor discovery and custom competitor benchmarking.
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
      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-950 dark:text-white">
              Competitor Intelligence
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
              Automatically discovers up to 10 relevant competing websites per audit via search
              grounding and lets you inspect any competitor&apos;s public page structure. Third-party
              traffic estimates are explicitly labeled and never claim private analytics access.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard/audit')}
            className="px-4 py-2 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Refresh via Audit
          </button>
        </div>

        <form onSubmit={handleAdd} className="mt-5 flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            required
            value={domainInput}
            onChange={(e) => setDomainInput(e.target.value)}
            placeholder="https://competitor-domain.com"
            className="flex-1 px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm font-mono focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
          />
          <button
            type="submit"
            disabled={adding}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{adding ? 'Inspecting...' : 'Add Competitor Domain'}</span>
          </button>
        </form>

        {error && (
          <div className="mt-3 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="h-48 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl animate-pulse" />
      ) : competitors.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Globe className="w-8 h-8 text-slate-400 dark:text-slate-500 mx-auto" />
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">
            No competitors recorded yet. Run a website audit to discover 10 search-grounded
            competitors or add a competitor domain manually above.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {competitors.map((comp) => (
            <div key={comp._id} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {comp.source === 'manual'
                      ? 'Manual Public Inspection'
                      : 'Third-Party Search Grounded Estimate'}
                  </div>
                  <h2 className="font-mono text-lg font-bold text-slate-950 dark:text-white mt-0.5">
                    {comp.domain}
                  </h2>
                </div>
                <button
                  type="button"
                  aria-label="Remove competitor"
                  onClick={() => void handleDelete(comp._id)}
                  className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800">
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Est. Organic Traffic</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {comp.estimatedOrganicTraffic}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500 dark:text-slate-400">Ranking Keywords Est.</div>
                  <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">
                    {comp.rankingKeywordsEstimate}
                  </div>
                </div>
              </div>

              {comp.strategyComparison && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{comp.strategyComparison}</p>
              )}

              {comp.contentTopics.length > 0 && (
                <div className="text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Content Topics</div>
                  <div className="text-slate-600 dark:text-slate-300">{comp.contentTopics.join(' · ')}</div>
                </div>
              )}

              {comp.keywordGaps.length > 0 && (
                <div className="text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Keyword Gaps</div>
                  <div className="text-slate-600 dark:text-slate-300">{comp.keywordGaps.join(' · ')}</div>
                </div>
              )}

              {comp.backlinkOpportunities.length > 0 && (
                <div className="text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 mb-1">Backlink Opportunities</div>
                  <div className="text-slate-600 dark:text-slate-300">{comp.backlinkOpportunities.join(' · ')}</div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

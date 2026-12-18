import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Globe,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractDomainFromInput } from '../lib/api';
import { EASE_OUT_EXPO, RevealSection, StaggerCard, StaggerGrid } from '../components/MotionPrimitives';

interface PublicHomeProps {
  onNavigate: (path: string) => void;
}

const FAQS = [
  {
    q: 'Why do I need an account before viewing my full website audit?',
    a: 'Traffic Pilot runs real multi-page crawls, queries PageSpeed and search intelligence APIs, and saves your site reports and audit history in your private workspace. Creating an account keeps your diagnostics isolated and protected.',
  },
  {
    q: 'Does Traffic Pilot guess my website traffic numbers?',
    a: 'No. We strictly separate directly measured technical and on-page metrics from third-party competitor estimates. Live visitor, click, and impression metrics are only shown after you authorize Google Search Console or Google Analytics 4 via official OAuth.',
  },
  {
    q: 'Can Traffic Pilot modify my website?',
    a: 'Never. Traffic Pilot is strictly a read-only diagnostic and recommendations tool. It never connects to edit your CMS or alter your website—it provides clear reports, 10-competitor analysis, and copy-ready guidance for you to follow safely.',
  },
  {
    q: 'What if my site is built on WordPress, Shopify, Webflow, or custom code?',
    a: 'The crawler, scoring engine, 10-competitor discovery, and AI recommendations work on any publicly accessible website. On Paid plans (Pro and Business), Traffic Pilot generates copy-ready HTML, metadata, and step-by-step instructions to follow safely in any platform.',
  },
];

export function PublicHome({ onNavigate }: PublicHomeProps) {
  const { user, quota, setPendingAuditUrl } = useAuth();
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const isPlanLimitReached = Boolean(user && quota?.limitReached);
  const isFreeConsumed = Boolean(user && quota?.freePlanConsumed);
  const typedDomain = extractDomainFromInput(urlInput);
  const isNewDomainEntered = Boolean(
    typedDomain && quota && !quota.auditedDomains.includes(typedDomain)
  );

  const handleAuditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);

    if (isPlanLimitReached) {
      return;
    }

    let candidate = urlInput.trim();
    if (!candidate) {
      setUrlError('Please enter your website URL to begin an audit.');
      return;
    }
    if (!/^https?:\/\//i.test(candidate)) {
      candidate = `https://${candidate}`;
    }

    try {
      const parsed = new URL(candidate);
      if (!parsed.hostname.includes('.')) {
        setUrlError('Enter a valid domain name such as https://yourwebsite.com.');
        return;
      }
      const normalized = `${parsed.protocol}//${parsed.hostname}${parsed.pathname === '/' ? '' : parsed.pathname}`;
      setPendingAuditUrl(normalized);
      if (user) {
        onNavigate('/dashboard/audit');
      } else {
        onNavigate('/signup');
      }
    } catch {
      setUrlError('Please enter a valid URL (example: https://yourwebsite.com).');
    }
  };

  return (
    <div>
      {/* 1. HERO SECTION */}
      <section className="relative bg-slate-950 text-white overflow-hidden border-b border-slate-800/80">
        <div
          className="absolute inset-0 pointer-events-none opacity-40"
          style={{
            background:
              'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.28), transparent 55%), radial-gradient(circle at 85% 80%, rgba(30, 64, 175, 0.22), transparent 50%)',
          }}
        />
        <div className="relative max-w-7xl mx-auto px-6 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.42, ease: EASE_OUT_EXPO }}
            className="lg:col-span-7 flex flex-col justify-center"
          >
            <p className="text-sm font-medium text-blue-400 tracking-wide mb-4">
              Traffic Pilot · Website Growth Diagnostics for US Businesses
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white text-balance leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)' }}
            >
              Your Website Deserves More Traffic.
            </h1>
            <p className="mt-5 text-lg text-slate-300 leading-relaxed max-w-2xl">
              Discover what&apos;s preventing your website from growing. Analyze your SEO, uncover
              missed opportunities, and get AI-powered recommendations to attract more visitors.
            </p>

            {/* Primary Public Website Audit Entry */}
            <form onSubmit={handleAuditSubmit} className="mt-8 max-w-2xl">
              <div className="flex flex-col sm:flex-row gap-3 p-2 bg-slate-900/90 border border-slate-700/80 rounded-xl">
                <div className="flex-1 flex items-center gap-3 px-3">
                  <Globe className="w-5 h-5 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    aria-label="Website URL"
                    value={urlInput}
                    onChange={(e) => {
                      setUrlInput(e.target.value);
                      if (urlError) setUrlError(null);
                    }}
                    placeholder="https://yourwebsite.com"
                    className="w-full py-2.5 bg-transparent text-white placeholder-slate-400 text-base focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isPlanLimitReached}
                  aria-disabled={isPlanLimitReached}
                  title={
                    isPlanLimitReached
                      ? 'Free plan limit consumed — upgrade to a paid plan to audit more websites'
                      : undefined
                  }
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-400 disabled:border disabled:border-slate-700 disabled:cursor-not-allowed text-white font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlanLimitReached && <Lock className="w-4 h-4" />}
                  <span>Audit My Website</span>
                  {!isPlanLimitReached && <ArrowRight className="w-4 h-4" />}
                </button>
              </div>
              {isPlanLimitReached && quota && (
                <div
                  role="alert"
                  className="mt-3 p-4 rounded-xl bg-amber-950/70 border border-amber-700/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left"
                >
                  <div className="flex items-start gap-2.5 text-xs text-amber-100">
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-amber-200">
                        {isFreeConsumed
                          ? `Free Plan Limit Consumed (${quota.auditsUsed}/${quota.monthlyAuditLimit} websites audited)`
                          : `Monthly Audit Limit Reached (${quota.auditsUsed}/${quota.monthlyAuditLimit})`}
                      </div>
                      <p className="mt-0.5 text-amber-200/90 leading-relaxed">
                        {isFreeConsumed && isNewDomainEntered && typedDomain
                          ? `You entered ${typedDomain}, but your Free account has already audited ${quota.monthlyAuditLimit} websites. Upgrade to a paid plan to audit another link.`
                          : 'You have consumed the Free version limit. Please upgrade to a paid plan (Pro or Business) to continue auditing websites.'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/dashboard/billing')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Upgrade to Paid Plan</span>
                  </button>
                </div>
              )}
              {urlError && (
                <p className="mt-2.5 text-sm text-rose-400" role="alert">
                  {urlError}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                <span>Real HTTP multi-page crawl</span>
                <span aria-hidden="true">·</span>
                <span>Explainable 0–100 diagnostic score</span>
                <span aria-hidden="true">·</span>
                <span>Read-only reports on any public URL</span>
              </div>
            </form>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.48, delay: 0.08, ease: EASE_OUT_EXPO }}
            className="lg:col-span-5 flex items-stretch"
          >
            <div className="w-full rounded-xl overflow-hidden border border-slate-800 bg-slate-900 relative min-h-[280px]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_analytics_workspace_1797352980472.jpg"
                  alt="Modern American business executive reviewing Traffic Pilot website diagnostics"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover lg:h-full"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-900">
                  <BarChart3 className="w-10 h-10 text-blue-400 mb-3" />
                  <div className="text-sm font-semibold text-white">Traffic Pilot Workspace</div>
                  <div className="text-xs text-slate-400 mt-1">
                    SEO, Technical &amp; Competitor Intelligence
                  </div>
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent pointer-events-none" />
              <div className="absolute bottom-5 left-5 right-5 text-white">
                <div className="text-xs text-blue-300 font-medium">Find What&apos;s Holding Your Website Back</div>
                <div className="text-sm text-slate-200 mt-1">
                  Pinpoint crawl blockers, weak search intent alignment, and speed bottlenecks in minutes.
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* 2. WEBSITE TRAFFIC PROBLEM INDICATORS */}
      <section className="py-16 lg:py-20 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
              Why Most Business Websites Struggle to Attract Organic Visitors
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Low traffic is rarely random. Most sites lose qualified buyers to four measurable,
              fixable structural gaps.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Hidden Indexability & Crawl Errors',
                desc: 'Broken internal links, missing XML sitemaps, or accidental noindex tags prevent search engines from discovering key revenue pages.',
              },
              {
                num: '02',
                title: 'Unclear Title & Search Intent Signals',
                desc: 'Generic homepage titles, duplicate metadata, and missing H1 structure make it harder for Google and buyers to match your offer.',
              },
              {
                num: '03',
                title: 'Slow Mobile Rendering & Core Web Vitals',
                desc: 'Render-blocking scripts and slow server TTFB push mobile visitors back to search results before your headline loads.',
              },
              {
                num: '04',
                title: 'Competitor Keyword & Content Gaps',
                desc: 'Competing US businesses capture high-intent search queries simply because their pages cover buyer questions you left unanswered.',
              },
            ].map((item) => (
              <StaggerCard
                key={item.num}
                className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/70 flex flex-col justify-between transition-colors hover:border-blue-300 dark:hover:border-blue-700"
              >
                <div>
                  <div className="font-mono text-xs font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    {item.num}
                  </div>
                  <h3 className="mt-3 font-display text-lg font-semibold text-slate-950 dark:text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
                </div>
              </StaggerCard>
            ))}
          </StaggerGrid>
        </div>
      </section>

      {/* 3. HOW TRAFFIC PILOT WORKS */}
      <section className="py-16 lg:py-20 bg-slate-50 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="flex flex-col md:flex-row md:items-end justify-between gap-6">
            <div className="max-w-2xl">
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
                From URL Entry to Actionable Growth Recommendations
              </h2>
              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Every stage separates real measured telemetry from estimates and keeps your website
                untouched—giving you clear guidance to follow safely.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/how-it-works')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 whitespace-nowrap shrink-0 cursor-pointer group"
            >
              <span>See Full Workflow</span>
              <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
            </button>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                step: '01. Enter URL & Create Account',
                desc: 'Submit your website URL and sign in to isolate your private reports, audit history, and competitor intelligence.',
              },
              {
                step: '02. Multi-Page Crawl & Scoring',
                desc: 'Traffic Pilot crawls live pages, evaluates 5 weighted score categories, and queries PageSpeed Insights.',
              },
              {
                step: '03. Free Diagnostic & Traffic Reports',
                desc: 'On the Free plan, inspect any public website URL with full technical, SEO, performance, and traffic visibility—without altering the site.',
              },
              {
                step: '04. Upgrade for Competitors & AI Plans',
                desc: 'Pro & Business plans unlock 10-competitor discovery, keyword gaps, copy-ready AI recommendations, and PDF report exports.',
              },
            ].map((item) => (
              <StaggerCard
                key={item.step}
                className="p-6 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 transition-colors hover:border-blue-300 dark:hover:border-blue-700"
              >
                <h3 className="font-display text-base font-semibold text-slate-950 dark:text-white">{item.step}</h3>
                <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{item.desc}</p>
              </StaggerCard>
            ))}
          </StaggerGrid>
        </div>
      </section>

      {/* 4. FEATURES BENTO OVERVIEW */}
      <section className="py-16 lg:py-20 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="max-w-2xl">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
              Built for Transparent Diagnostics and Real Implementation
            </h2>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 lg:grid-cols-3 gap-6">
            <StaggerCard className="lg:col-span-2 p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 dark:bg-slate-900 text-white flex flex-col justify-between transition-colors hover:border-blue-700/70">
              <div>
                <div className="flex items-center gap-2.5 text-blue-400 text-sm font-medium">
                  <Search className="w-4 h-4" />
                  <span>Live Website Audit Engine</span>
                </div>
                <h3 className="mt-3 font-display text-2xl font-bold text-white">
                  Explainable 100-Point Growth Scoring
                </h3>
                <p className="mt-3 text-slate-300 text-sm leading-relaxed max-w-2xl">
                  Every score is backed by exact rule deductions across SEO (25 pts), Technical
                  Health (20 pts), Performance (20 pts), Content Quality (20 pts), and Mobile
                  Optimization (15 pts)—never fabricated scores or empty promises.
                </p>
              </div>
              <div className="mt-8 grid grid-cols-2 sm:grid-cols-5 gap-4 pt-6 border-t border-slate-800">
                {[
                  ['SEO', '25 pts'],
                  ['Technical', '20 pts'],
                  ['Performance', '20 pts'],
                  ['Content', '20 pts'],
                  ['Mobile', '15 pts'],
                ].map(([label, pts]) => (
                  <div key={label}>
                    <div className="text-xs text-slate-400">{label}</div>
                    <div className="font-mono text-base font-semibold text-white tabular-nums mt-0.5">
                      {pts}
                    </div>
                  </div>
                ))}
              </div>
            </StaggerCard>

            <StaggerCard className="p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between transition-colors hover:border-blue-300 dark:hover:border-blue-700">
              <div>
                <div className="flex items-center gap-2.5 text-blue-600 dark:text-blue-400 text-sm font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Read-Only Advisory Safety</span>
                </div>
                <h3 className="mt-3 font-display text-xl font-bold text-slate-950 dark:text-white">
                  Reports &amp; Guidance Without Site Edits
                </h3>
                <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Traffic Pilot never modifies your website or touches your CMS. Copy suggested
                  fixes, follow step-by-step guides, and track progress on your own terms.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/features')}
                className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer group"
              >
                <span>Explore all features</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </StaggerCard>

            <StaggerCard className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-blue-300 dark:hover:border-blue-700">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-sm font-medium">
                <BarChart3 className="w-4 h-4" />
                <span>Google Search Console &amp; GA4</span>
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
                Verified First-Party Traffic Analytics
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Authorize official Google OAuth to inspect clicks, impressions, CTR, average
                position, and organic sessions across 7, 28, and 90-day windows.
              </p>
            </StaggerCard>

            <StaggerCard className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-blue-300 dark:hover:border-blue-700">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-sm font-medium">
                <Layers className="w-4 h-4" />
                <span>Competitor Intelligence</span>
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
                Keyword Gaps &amp; Search Benchmarks
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Identify competing US domains, inspect their public content structure, and track
                topic opportunities—with third-party estimates clearly labeled.
              </p>
            </StaggerCard>

            <StaggerCard className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-blue-300 dark:hover:border-blue-700">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-sm font-medium">
                <Lock className="w-4 h-4" />
                <span>Enterprise Security</span>
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
                Encrypted Credentials &amp; Strict Isolation
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                AES-256-GCM integration encryption, SSRF-hardened crawling, scrypt password hashing,
                and strict per-user data isolation in MongoDB Atlas.
              </p>
            </StaggerCard>
          </StaggerGrid>
        </div>
      </section>

      {/* 5. EXAMPLE AUDIT REPORT (ILLUSTRATIVE SAMPLE) */}
      <section className="py-16 lg:py-20 bg-slate-50 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Illustrative Sample Report
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                See What Your Audit Report Reveals
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Sample diagnostic preview shown below for demonstration. Log in and submit your URL to
              generate a live report from your own website.
            </p>
          </RevealSection>

          <RevealSection className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-slate-950 text-white">
              <div>
                <div className="text-xs text-slate-400">Sample Domain · Audit Preview</div>
                <div className="font-mono text-base font-semibold mt-0.5">
                  example-us-retailer.com
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div>
                  <div className="text-xs text-slate-400">Overall Growth Score</div>
                  <div className="font-mono text-2xl font-bold tabular-nums text-white">
                    64<span className="text-sm font-normal text-slate-400">/100</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400">Rating</div>
                  <div className="text-sm font-semibold text-blue-400">Good · 6 Issues Found</div>
                </div>
              </div>
            </div>

            <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-8">
              <div className="lg:col-span-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">Sample Category Breakdown</h3>
                {[
                  { label: 'SEO Structure', score: 17, max: 25 },
                  { label: 'Technical Health', score: 15, max: 20 },
                  { label: 'Performance', score: 12, max: 20 },
                  { label: 'Content Quality', score: 11, max: 20 },
                  { label: 'Mobile Optimization', score: 9, max: 15 },
                ].map((cat, idx) => (
                  <div key={cat.label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{cat.label}</span>
                      <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                        {cat.score}/{cat.max}
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                      <motion.div
                        className="h-full bg-blue-600 rounded-full origin-left"
                        initial={{ scaleX: 0 }}
                        whileInView={{ scaleX: cat.score / cat.max }}
                        viewport={{ once: true, amount: 0.25 }}
                        transition={{ duration: 0.6, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-7 space-y-4">
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Sample Actionable Recommendation
                </h3>
                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      Homepage title tag lacks core service &amp; location keywords
                    </span>
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">High Priority</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Current title (&quot;Home - Acme Co&quot;) does not communicate your primary US
                    service offering to searchers.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400 mb-1">Current Title</div>
                      <div className="font-mono text-slate-800 dark:text-slate-200">Home - Acme Co</div>
                    </div>
                    <div className="p-3 rounded bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/80">
                      <div className="text-blue-600 dark:text-blue-400 font-medium mb-1">Suggested Title</div>
                      <div className="font-mono text-slate-950 dark:text-white">
                        Commercial HVAC &amp; Energy Audits | Acme US
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Run a live audit on your own domain to see your actual evidence.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        isPlanLimitReached ? '/dashboard/billing' : user ? '/dashboard/audit' : '/signup'
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{isPlanLimitReached ? 'Upgrade to Paid Plan' : 'Audit My Site Now'}</span>
                  </button>
                </div>
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* 6. PRICING PREVIEW */}
      <section className="py-16 lg:py-20 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Transparent Plans Built for Growing Businesses
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
              Start free with one active website and upgrade when you need deeper crawls,
              competitor intelligence, and PDF report exports.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            {[
              {
                name: 'Free',
                audience: 'For evaluating website health & traffic signals',
                price: '$0',
                features: [
                  '1 active website',
                  '3 monthly website audits (5 pages/audit)',
                  'Explainable 0–100 SEO & technical diagnostics',
                  'Competitors & AI recommendations: Paid plans only',
                ],
                cta: 'Start Free Audit',
                highlight: false,
              },
              {
                name: 'Pro',
                audience: 'For growing US businesses & teams',
                price: '$49',
                features: [
                  '1 active website with full read-only diagnostics',
                  '30 monthly audits (15 pages/audit)',
                  'Full AI recommendations & 10-competitor reports',
                  'Copy-ready implementation guides & PDF exports',
                ],
                cta: 'Choose Pro',
                highlight: true,
              },
              {
                name: 'Business',
                audience: 'For high-volume SEO teams & agencies',
                price: '$149',
                features: [
                  '1 active website with priority crawl queue',
                  '150 monthly audits (30 pages/audit)',
                  'Expanded competitor & keyword intelligence',
                  'Full audit history, PDF exports & priority support',
                ],
                cta: 'Choose Business',
                highlight: false,
              },
            ].map((plan) => (
              <StaggerCard
                key={plan.name}
                className={`p-8 rounded-xl border flex flex-col justify-between ${
                  plan.highlight
                    ? 'border-blue-600 dark:border-blue-500 bg-slate-950 dark:bg-slate-900 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-950 dark:text-white'
                }`}
              >
                <div>
                  <div className="text-sm font-semibold">{plan.name}</div>
                  <div
                    className={`text-xs mt-1 ${
                      plan.highlight ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {plan.audience}
                  </div>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="font-mono text-4xl font-bold tabular-nums">{plan.price}</span>
                    <span
                      className={`text-sm ${plan.highlight ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}
                    >
                      /month
                    </span>
                  </div>
                  <ul className="mt-6 space-y-3 text-sm">
                    {plan.features.map((feat) => (
                      <li key={feat} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className={`w-4 h-4 shrink-0 mt-0.5 ${
                            plan.highlight ? 'text-blue-400' : 'text-blue-600 dark:text-blue-400'
                          }`}
                        />
                        <span className={plan.highlight ? 'text-slate-200' : 'text-slate-700 dark:text-slate-300'}>
                          {feat}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(user ? '/dashboard/billing' : '/signup')}
                  className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    plan.highlight
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white'
                  }`}
                >
                  {plan.cta}
                </button>
              </StaggerCard>
            ))}
          </StaggerGrid>
        </div>
      </section>

      {/* 7. FAQ */}
      <section className="py-16 lg:py-20 bg-slate-50 dark:bg-slate-900/40">
        <div className="max-w-4xl mx-auto px-6">
          <RevealSection>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white text-center">
              Frequently Asked Questions
            </h2>
          </RevealSection>
          <RevealSection delay={0.05} className="mt-10 space-y-3">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 flex items-center justify-between text-left gap-4 cursor-pointer hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <span className="text-sm sm:text-base font-semibold text-slate-950 dark:text-white">
                      {item.q}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" />
                    )}
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                        className="px-6 pb-5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-100 dark:border-slate-800 pt-3"
                      >
                        {item.a}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </RevealSection>
        </div>
      </section>
    </div>
  );
}

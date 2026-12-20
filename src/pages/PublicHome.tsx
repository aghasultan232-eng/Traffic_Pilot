import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Globe,
  Layers,
  Lock,
  Search,
  ShieldCheck,
  Wallet,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { EASE_OUT_EXPO, RevealSection, StaggerCard, StaggerGrid } from '../components/MotionPrimitives';
import { ContactButtons } from '../components/ContactButtons';

interface PublicHomeProps {
  onNavigate: (path: string) => void;
}

export function PublicHome({ onNavigate }: PublicHomeProps) {
  const { user, quota, health, setPendingAuditUrl } = useAuth();
  const [urlInput, setUrlInput] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const trialLimit = health?.freeTrialAuditLimit ?? 3;
  const isPlanLimitReached = Boolean(user && quota?.limitReached);

  const faqs = [
    {
      q: 'How do I start using Traffic Pilot?',
      a: `Create a free account with your email and password to immediately receive ${trialLimit} free SEO audit reports. Your account, audits, and remaining credits are saved securely.`,
    },
    {
      q: 'What is included in the Free Trial?',
      a: `Your Free Trial gives you ${trialLimit} live diagnostic reports showing your 0–100 score, SEO gaps, technical errors, speed bottlenecks, and mobile checks. AI recommendations, 10-competitor discovery, and PDF exports unlock with Premium Access.`,
    },
    {
      q: 'How do I upgrade to Premium Access?',
      a: 'Click "Get Full Access" inside your dashboard to set your status to Payment Pending, then contact our administrator via WhatsApp or Gmail. Once payment is verified manually, the administrator immediately activates Premium Access on your account.',
    },
    {
      q: 'Does Traffic Pilot ever modify my website?',
      a: 'Never. Traffic Pilot is strictly a read-only diagnostic and recommendation tool. It never edits your CMS or code—it gives you clear reports and copy-ready guidance to apply safely yourself.',
    },
  ];

  const handleAuditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);

    if (isPlanLimitReached) {
      onNavigate('/dashboard/billing');
      return;
    }

    let candidate = urlInput.trim();
    if (!candidate) {
      setUrlError('Please enter your website URL to begin your free audit.');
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
      onNavigate(user ? '/dashboard/audit' : '/signup');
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
              Traffic Pilot · {trialLimit} Free Trial Audits · Admin-Verified Premium Access
            </p>
            <h1
              className="font-display font-bold tracking-tight text-white text-balance leading-[1.08]"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.75rem)' }}
            >
              Find Out Why Your Website Isn&apos;t Ranking on Google.
            </h1>
            <p className="mt-5 text-lg text-slate-300 leading-relaxed max-w-2xl">
              Create your account to run {trialLimit} free diagnostic SEO audit reports. When
              you&apos;re ready for AI recommendations, competitor intelligence, and PDF exports,
              request Premium Access via WhatsApp or Gmail.
            </p>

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
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isPlanLimitReached ? (
                    <>
                      <Wallet className="w-4 h-4" />
                      <span>Get Full Access</span>
                    </>
                  ) : (
                    <>
                      <span>{user ? 'Run SEO Audit' : 'Start Free Trial'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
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
                      <div className="font-semibold text-amber-200">Free Trial Credits Used</div>
                      <p className="mt-0.5 text-amber-200/90 leading-relaxed">
                        You have used all {quota.monthlyAuditLimit} audits. Request Full Access and
                        contact our administrator via WhatsApp or Gmail to unlock Premium.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('/dashboard/billing')}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" />
                    <span>Upgrade</span>
                  </button>
                </div>
              )}
              {urlError && (
                <p className="mt-2.5 text-sm text-rose-400" role="alert">
                  {urlError}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
                <span>{trialLimit} Free Trial Reports</span>
                <span aria-hidden="true">·</span>
                <span>Secure Member Account</span>
                <span aria-hidden="true">·</span>
                <span>Manual Upgrade via WhatsApp &amp; Gmail</span>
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
                  alt="Website owner reviewing Traffic Pilot ranking diagnostics"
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
                  Pinpoint crawl blockers, missing keywords, and speed bottlenecks in minutes.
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
              Why Websites Struggle to Rank on Google
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300 leading-relaxed">
              Low rankings are rarely random. Most sites miss qualified Google visitors due to four
              measurable, fixable issues.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                num: '01',
                title: 'Hidden Indexability & Crawl Errors',
                desc: 'Broken internal links, missing XML sitemaps, or accidental noindex tags prevent Google from discovering your key pages.',
              },
              {
                num: '02',
                title: 'Unclear Titles & Weak Keywords',
                desc: 'Generic homepage titles, duplicate metadata, and missing H1 structure make it harder for Google to rank your offer.',
              },
              {
                num: '03',
                title: 'Slow Mobile Speed & Core Web Vitals',
                desc: 'Render-blocking scripts and slow server response push mobile visitors away before your page loads.',
              },
              {
                num: '04',
                title: 'Competitor Content Gaps',
                desc: 'Competing websites capture top search spots simply because their pages answer questions yours left out.',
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
                Simple Membership &amp; Manual Verification Flow
              </h2>
              <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
                Try the Free Trial first, then contact us directly via WhatsApp or Gmail for Full Access.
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
                step: '01. Create Your Account',
                desc: 'Sign up with your name, email, and password to protect your audit history and remaining credits.',
              },
              {
                step: `02. Run ${trialLimit} Free Trial Audits`,
                desc: 'Inspect your 0–100 score and exact technical, SEO, speed, and mobile issues right away.',
              },
              {
                step: '03. Contact via WhatsApp or Gmail',
                desc: 'Click Get Full Access and message the administrator directly to arrange manual payment.',
              },
              {
                step: '04. Admin Activates Premium',
                desc: 'Once verified, your account unlocks AI recommendations, 10 competitors, PDF exports, and 100 audits/month.',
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
              Built for Transparent Diagnostics and Real Fixes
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
                  Explainable 100-Point Google Ranking Score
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
                Optionally connect official Google OAuth to inspect clicks, impressions, CTR,
                average position, and organic sessions across 7, 28, and 90-day windows.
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
                With Premium Access, identify 10 competing domains, inspect their public content
                structure, and discover keyword gaps keeping you behind on Google.
              </p>
            </StaggerCard>

            <StaggerCard className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-blue-300 dark:hover:border-blue-700">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 text-sm font-medium">
                <Lock className="w-4 h-4" />
                <span>Secure Member Accounts</span>
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-slate-950 dark:text-white">
                Persistent History &amp; Protected Access
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Each account stores its own audit history, subscription status, and remaining
                credits securely with encrypted sessions and administrator-controlled upgrades.
              </p>
            </StaggerCard>
          </StaggerGrid>
        </div>
      </section>

      {/* 5. EXAMPLE AUDIT REPORT */}
      <section className="py-16 lg:py-20 bg-slate-50 dark:bg-slate-900/40 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-6">
          <RevealSection className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                Illustrative Sample Report
              </p>
              <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
                See What Your Free Trial &amp; Premium Access Reveal
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Sample preview shown below. Create your free account to run {trialLimit} live audit
              reports on your own website.
            </p>
          </RevealSection>

          <RevealSection className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 bg-slate-950 text-white">
              <div>
                <div className="text-xs text-slate-400">Sample Domain · Audit Preview</div>
                <div className="font-mono text-base font-semibold mt-0.5">example-website.com</div>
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
                <h3 className="text-sm font-semibold text-slate-950 dark:text-white">
                  Sample Category Breakdown (Free Trial)
                </h3>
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
                  Sample AI Recommendation (Premium Access)
                </h3>
                <div className="p-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 space-y-3">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-semibold text-slate-950 dark:text-white">
                      Homepage title tag lacks core service &amp; location keywords
                    </span>
                    <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">High Priority</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Current title (&quot;Home - Acme Co&quot;) does not tell Google or searchers
                    what services you offer or where you operate.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-3 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                      <div className="text-slate-500 dark:text-slate-400 mb-1">Current Title</div>
                      <div className="font-mono text-slate-800 dark:text-slate-200">Home - Acme Co</div>
                    </div>
                    <div className="p-3 rounded bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800/80">
                      <div className="text-blue-600 dark:text-blue-400 font-medium mb-1">Suggested Title</div>
                      <div className="font-mono text-slate-950 dark:text-white">
                        Web Design &amp; Digital Growth | Acme Studio
                      </div>
                    </div>
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Sign up to audit your own website today.
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(user ? '/dashboard/audit' : '/signup')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Zap className="w-3.5 h-3.5" />
                    <span>{user ? 'Run Website Audit' : 'Create Free Account'}</span>
                  </button>
                </div>
              </div>
            </div>
          </RevealSection>
        </div>
      </section>

      {/* 6. MEMBERSHIP TIERS */}
      <section className="py-16 lg:py-20 bg-white dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-5xl mx-auto px-6">
          <RevealSection className="text-center max-w-2xl mx-auto">
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
              Start Free, Upgrade Directly With Our Team
            </h2>
            <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
              Test Traffic Pilot with {trialLimit} free diagnostic reports. When you want full
              access, contact our administrator via WhatsApp or Gmail for manual activation.
            </p>
          </RevealSection>

          <StaggerGrid className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              {
                name: 'Free Trial',
                audience: 'Try live ranking diagnostics with your new account',
                price: 'Free',
                sub: `${trialLimit} audits · report only`,
                features: [
                  'Secure email & password account with saved history',
                  `${trialLimit} live website audits (up to 5 pages crawled)`,
                  'Full 0–100 score, SEO, technical & speed report',
                  'AI recommendations, competitors & PDF export locked',
                ],
                cta: 'Create Free Account',
                action: user ? '/dashboard/audit' : '/signup',
                highlight: false,
              },
              {
                name: 'Premium Access',
                audience: 'Everything you need to fix Google rankings',
                price: 'Custom',
                sub: 'Activated by administrator',
                features: [
                  'Up to 100 website audits/month (25 pages/audit)',
                  'Up to 25 copy-ready AI recommendations per audit',
                  '10-competitor discovery & keyword gap analysis',
                  'Downloadable PDF audit reports & priority fixes',
                ],
                cta: 'Get Full Access',
                action: user ? '/dashboard/billing' : '/signup',
                highlight: true,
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
                  <div className="mt-5 flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-bold">{plan.price}</span>
                    <span
                      className={`text-xs ${plan.highlight ? 'text-slate-400' : 'text-slate-500 dark:text-slate-400'}`}
                    >
                      {plan.sub}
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
                  onClick={() => onNavigate(plan.action)}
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

          <div className="mt-10 text-center space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Questions about Premium Access? Contact our team directly:
            </p>
            <div className="flex justify-center">
              <ContactButtons />
            </div>
          </div>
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
            {faqs.map((item, idx) => {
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

import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Cpu,
  Globe,
  Lock,
  Search,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { apiFetch, extractDomainFromInput, getErrorMessage } from '../lib/api';
import type { PlanDefinition } from '../types';
import { useAuth } from '../context/AuthContext';
import { EASE_OUT_EXPO, RevealSection, StaggerCard, StaggerGrid } from '../components/MotionPrimitives';

interface PublicPageProps {
  onNavigate: (path: string) => void;
}

export function FeaturesPage({ onNavigate }: PublicPageProps) {
  const { user } = useAuth();
  const capabilities = [
    {
      icon: Globe,
      title: 'Live Multi-Page Website Crawler',
      desc: 'Crawls live HTML pages with SSRF protection, inspects /robots.txt and /sitemap.xml, detects broken internal links, and extracts full metadata and heading hierarchy.',
    },
    {
      icon: BarChart3,
      title: 'Explainable 100-Point Scoring',
      desc: 'Breaks down website health across SEO (25), Technical Health (20), Performance (20), Content Quality (20), and Mobile (15) with transparent per-rule deductions.',
    },
    {
      icon: Search,
      title: 'Google Search Console & GA4 Sync',
      desc: 'Connects via official Google OAuth to show verified organic clicks, impressions, CTR, average position, top queries, and landing page sessions.',
    },
    {
      icon: Cpu,
      title: 'Evidence-Grounded AI Recommendations',
      desc: 'Uses your real crawled titles, headings, and word counts to propose concrete fixes, complete with severity, difficulty, and expected impact.',
    },
    {
      icon: ShieldCheck,
      title: 'Read-Only Safety & Copy-Ready Fixes',
      desc: 'Traffic Pilot never modifies your website. Paid plans include step-by-step implementation guides and copy-ready fixes to apply safely yourself.',
    },
    {
      icon: SlidersHorizontal,
      title: 'Competitor Intelligence & History',
      desc: 'On Paid plans, discover 10 competing domains via search grounding, inspect competitor pages, compare historical audits, and export PDF reports.',
    },
  ];

  return (
    <div className="bg-white dark:bg-slate-950">
      <section className="bg-slate-950 text-white py-16 lg:py-20 border-b border-slate-800/80">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
          className="max-w-7xl mx-auto px-6 max-w-4xl"
        >
          <p className="text-sm font-medium text-blue-400">Platform Capabilities</p>
          <h1 className="mt-3 font-display text-3xl sm:text-5xl font-bold tracking-tight text-balance">
            Everything Required to Diagnose and Improve Low Website Traffic
          </h1>
          <p className="mt-4 text-lg text-slate-300 leading-relaxed">
            Traffic Pilot combines real HTTP auditing, Google Search analytics, competitor
            discovery, and read-only AI guidance inside one focused workspace.
          </p>
        </motion.div>
      </section>

      <section className="max-w-7xl mx-auto px-6 py-16">
        <StaggerGrid immediate className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {capabilities.map((cap) => (
            <StaggerCard
              key={cap.title}
              className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 transition-colors hover:border-blue-300 dark:hover:border-blue-700"
            >
              <cap.icon className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="mt-4 font-display text-lg font-bold text-slate-950 dark:text-white">{cap.title}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{cap.desc}</p>
            </StaggerCard>
          ))}
        </StaggerGrid>
      </section>

      <section className="max-w-7xl mx-auto px-6 pb-20">
        <RevealSection className="p-8 rounded-xl bg-slate-950 dark:bg-slate-900 border border-slate-800 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl font-bold">Ready to audit your live website?</h2>
            <p className="text-sm text-slate-300 mt-1">
              Run your first crawl in minutes and inspect every finding with zero guesswork.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(user ? '/dashboard/audit' : '/signup')}
            className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer group transition-colors"
          >
            <span>Start Website Audit</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </RevealSection>
      </section>
    </div>
  );
}

export function HowItWorksPage({ onNavigate }: PublicPageProps) {
  const steps = [
    {
      num: '01',
      title: 'Submit Your Website URL',
      body: 'Enter your public URL on the homepage or inside your workspace. Traffic Pilot validates that the domain resolves publicly and blocks private/internal targets.',
    },
    {
      num: '02',
      title: '10-Step Real Crawl & Scoring Pipeline',
      body: 'Our backend checks server availability, crawls internal pages, inspects robots.txt and sitemap.xml, measures TTFB and PageSpeed Insights, evaluates mobile usability, and computes your 0–100 score.',
    },
    {
      num: '03',
      title: 'Read-Only Reports & Traffic Signals',
      body: 'Free accounts inspect technical, SEO, performance, and traffic visibility on any public website URL without making any edits.',
    },
    {
      num: '04',
      title: 'Upgrade for Competitors & AI Action Plans',
      body: 'Pro and Business plans unlock 10-competitor discovery, keyword gap analysis, copy-ready AI recommendations, and PDF exports—Traffic Pilot still never touches your live site.',
    },
  ];

  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-5xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
        >
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">How It Works</p>
          <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
            A Transparent, Four-Stage Traffic Recovery Workflow
          </h1>
        </motion.div>

        <StaggerGrid immediate className="mt-12 space-y-6">
          {steps.map((s) => (
            <StaggerCard
              key={s.num}
              className="p-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900 flex flex-col sm:flex-row gap-6 items-start transition-colors hover:border-blue-300 dark:hover:border-blue-700"
            >
              <div className="font-mono text-2xl font-bold text-blue-600 dark:text-blue-400 tabular-nums shrink-0">
                {s.num}
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-slate-950 dark:text-white">{s.title}</h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{s.body}</p>
              </div>
            </StaggerCard>
          ))}
        </StaggerGrid>

        <RevealSection delay={0.12} className="mt-10 flex gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/signup')}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
          >
            Create Free Account
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/pricing')}
            className="px-6 py-3 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900 text-slate-900 dark:text-slate-100 text-sm font-semibold rounded-lg cursor-pointer transition-colors"
          >
            View Plans
          </button>
        </RevealSection>
      </div>
    </div>
  );
}

export function PricingPage({ onNavigate }: PublicPageProps) {
  const { user } = useAuth();
  const [plans, setPlans] = useState<PlanDefinition[]>([]);

  useEffect(() => {
    apiFetch<{ plans: PlanDefinition[] }>('/api/billing/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => null);
  }, []);

  const fallbackPlans: PlanDefinition[] = [
    {
      id: 'free',
      name: 'Free',
      priceMonthly: 0,
      monthlyAuditLimit: 3,
      maxCrawlPages: 5,
      competitorAnalysis: false,
      aiRecommendationsLimit: 0,
      pdfExport: false,
      oneClickOptimization: false,
      priorityProcessing: false,
    },
    {
      id: 'pro',
      name: 'Pro',
      priceMonthly: 49,
      monthlyAuditLimit: 30,
      maxCrawlPages: 15,
      competitorAnalysis: true,
      aiRecommendationsLimit: 25,
      pdfExport: true,
      oneClickOptimization: true,
      priorityProcessing: false,
    },
    {
      id: 'business',
      name: 'Business',
      priceMonthly: 149,
      monthlyAuditLimit: 150,
      maxCrawlPages: 30,
      competitorAnalysis: true,
      aiRecommendationsLimit: 100,
      pdfExport: true,
      oneClickOptimization: true,
      priorityProcessing: true,
    },
  ];

  const activePlans = plans.length ? plans : fallbackPlans;

  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-7xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
          className="text-center max-w-2xl mx-auto"
        >
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
            Pricing Built for Predictable Organic Growth
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
            Every plan includes 1 active website, SSRF-safe crawling, and strict private workspace
            isolation.
          </p>
        </motion.div>

        <StaggerGrid immediate className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          {activePlans.map((p) => {
            const highlight = p.id === 'pro';
            return (
              <StaggerCard
                key={p.id}
                className={`p-8 rounded-xl border flex flex-col justify-between ${
                  highlight
                    ? 'border-blue-600 dark:border-blue-500 bg-slate-950 dark:bg-slate-900 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-950 dark:text-white'
                }`}
              >
                <div>
                  <h2 className="font-display text-xl font-bold">{p.name}</h2>
                  <div className="mt-4 flex items-baseline gap-1">
                    <span className="font-mono text-4xl font-bold tabular-nums">
                      ${p.priceMonthly}
                    </span>
                    <span className={highlight ? 'text-slate-400 text-sm' : 'text-slate-500 dark:text-slate-400 text-sm'}>
                      /month
                    </span>
                  </div>
                  <ul className="mt-6 space-y-3 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" />
                      <span className="tabular-nums">{p.monthlyAuditLimit} audits per month</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" />
                      <span className="tabular-nums">Up to {p.maxCrawlPages} pages per crawl</span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          p.aiRecommendationsLimit > 0
                            ? 'text-blue-500 dark:text-blue-400'
                            : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      <span className="tabular-nums">
                        AI recommendations:{' '}
                        {p.aiRecommendationsLimit > 0
                          ? `Up to ${p.aiRecommendationsLimit}/audit`
                          : 'Pro & Business'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          p.competitorAnalysis ? 'text-blue-500 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      <span>
                        10 Competitors per audit: {p.competitorAnalysis ? 'Included' : 'Pro & Business'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          p.pdfExport ? 'text-blue-500 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      <span>
                        PDF audit report export:{' '}
                        {p.pdfExport ? 'Included' : 'Pro & Business'}
                      </span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(user ? '/dashboard/billing' : '/signup')}
                  className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    highlight
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white'
                  }`}
                >
                  {user ? 'Manage Plan in Billing' : `Get Started with ${p.name}`}
                </button>
              </StaggerCard>
            );
          })}
        </StaggerGrid>
      </div>
    </div>
  );
}

export function AboutPage({ onNavigate }: PublicPageProps) {
  const [imgFailed, setImgFailed] = useState(false);
  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: EASE_OUT_EXPO }}
          className="lg:col-span-6 space-y-5"
        >
          <p className="text-sm font-medium text-blue-600 dark:text-blue-400">About Traffic Pilot</p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white text-balance">
            Built to Help American Businesses Turn Invisible Websites into Reliable Growth Channels
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Too many online businesses invest in websites that fail to generate search traffic,
            qualified leads, or revenue—and get handed generic checklists or inflated vanity scores.
          </p>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Traffic Pilot takes a disciplined engineering approach: real multi-page crawling,
            transparent scoring tied to measurable evidence, verified first-party Search Console and
            GA4 telemetry, and read-only recommendations you stay 100% in control of implementing.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="px-5 py-2.5 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
            >
              Contact Our Team
            </button>
          </div>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 14, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, delay: 0.08, ease: EASE_OUT_EXPO }}
          className="lg:col-span-6"
        >
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 aspect-[4/3]">
            {!imgFailed ? (
              <img
                src="/src/assets/images/team_growth_strategy_1797352979774.jpg"
                alt="Traffic Pilot strategists reviewing search performance"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center p-8 text-slate-500 dark:text-slate-400 text-sm">
                Traffic Pilot Strategy Team
              </div>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

const CONTACT_PURPOSES = [
  'Enterprise Website Auditing',
  'Custom CMS & Analytics Integrations',
  'Billing & Paid Plan Upgrade',
  'Technical Support',
  'Partnership & General Inquiry',
];

export function ContactPage() {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [company, setCompany] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [purpose, setPurpose] = useState('');
  const [message, setMessage] = useState('');
  const [contactTrap, setContactTrap] = useState('');
  const formLoadedAtRef = useRef<number>(Date.now());
  const prefilledRef = useRef<boolean>(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<{
    text: string;
    emailSent: boolean;
    submittedAt?: string;
  } | null>(null);

  useEffect(() => {
    if (user && !prefilledRef.current) {
      prefilledRef.current = true;
      setName((prev) => prev || user.name || '');
      setEmail((prev) => prev || user.email || '');
    }
  }, [user]);

  useEffect(() => {
    if (!successMsg && !error) return;
    const timer = window.setTimeout(() => {
      setSuccessMsg(null);
      setError(null);
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [successMsg, error]);

  const nameValid = name.trim().length >= 2;
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const subjectValid = subject.trim().length >= 3;
  const companyValid = company.trim().length >= 1;
  const websiteValid = extractDomainFromInput(websiteUrl) !== null;
  const purposeValid = purpose.trim().length >= 1;
  const messageValid = message.trim().length >= 10;
  const isFormValid =
    nameValid &&
    emailValid &&
    subjectValid &&
    companyValid &&
    websiteValid &&
    purposeValid &&
    messageValid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<{
        message: string;
        emailSent?: boolean;
        submittedAt?: string;
      }>('/api/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          subject: subject.trim(),
          company: company.trim(),
          websiteUrl: websiteUrl.trim(),
          purpose: purpose.trim(),
          message: message.trim(),
          contactTrap,
          formLoadedAt: formLoadedAtRef.current,
        }),
      });
      setSuccessMsg({
        text: res.message,
        emailSent: Boolean(res.emailSent),
        submittedAt: res.submittedAt,
      });
      setName(user?.name || '');
      setEmail(user?.email || '');
      setSubject('');
      setCompany('');
      setWebsiteUrl('');
      setPurpose('');
      setMessage('');
      setContactTrap('');
      formLoadedAtRef.current = Date.now();
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to send inquiry right now. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-3xl mx-auto px-6">
        <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
          Contact Traffic Pilot
        </h1>
        <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
          Questions about website auditing, technical support, integrations, or billing? Complete
          all required fields below to send your support inquiry.
        </p>
        {user && (
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Signed in as {user.email} · Your account ID will be attached automatically for faster
            support.
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-8 space-y-5 p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900">
          {/* Anti-spam honeypot field */}
          <div className="sr-only" aria-hidden="true">
            <label htmlFor="contact-trap">Leave this field empty</label>
            <input
              id="contact-trap"
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={contactTrap}
              onChange={(e) => setContactTrap(e.target.value)}
            />
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                key="contact-error"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-200"
              >
                {error}
              </motion.div>
            )}
            {successMsg && (
              <motion.div
                key="contact-success"
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className={`p-3.5 rounded-lg border text-sm space-y-1 ${
                  successMsg.emailSent
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                    : 'bg-amber-50 dark:bg-amber-950/60 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
                }`}
              >
                <p>{successMsg.text}</p>
                {successMsg.submittedAt && (
                  <p className="text-xs opacity-80">
                    Recorded on {new Date(successMsg.submittedAt).toLocaleString()}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Jane Doe"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="email"
                required
                placeholder="jane@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
              {email.trim().length > 0 && !emailValid && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  Enter a valid email address.
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Subject <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Help with Google Search Console setup"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
              {subject.trim().length > 0 && !subjectValid && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  Subject must be at least 3 characters.
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Purpose <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <select
                required
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              >
                <option value="">Select inquiry purpose...</option>
                {CONTACT_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Company <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Acme Inc."
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Website URL <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="https://example.com"
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
              {websiteUrl.trim().length > 0 && !websiteValid && (
                <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                  Enter a valid website URL (example: https://example.com).
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Message <span className="text-rose-600 dark:text-rose-400">*</span>
            </label>
            <textarea
              required
              rows={4}
              placeholder="Describe your question, website issue, or support request (minimum 10 characters)..."
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
            />
            {message.trim().length > 0 && !messageValid && (
              <p className="mt-1 text-xs text-rose-600 dark:text-rose-400">
                Please enter at least 10 characters.
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting || !isFormValid}
              aria-disabled={submitting || !isFormValid}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
            >
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
            {!isFormValid && (
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Fill in all required fields accurately to enable Send Message.
              </span>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

export function LegalPage({ type }: { type: 'privacy' | 'terms' }) {
  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-3xl mx-auto px-6 space-y-6 text-slate-700 dark:text-slate-300 text-sm leading-relaxed">
        <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-medium">
          <Lock className="w-4 h-4" />
          <span>Traffic Pilot Legal</span>
        </div>
        <h1 className="font-display text-3xl font-bold text-slate-950 dark:text-white">
          {type === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">Effective Date: December 2026</p>

        {type === 'privacy' ? (
          <>
            <p>
              Traffic Pilot collects account information (name, email address, hashed credentials)
              and website audit data solely to operate diagnostics, competitor intelligence, and
              read-only recommendations.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Third-Party Authorizations &amp; Credential Protection
            </h2>
            <p>
              Read-only OAuth tokens for Google Search Console and Google Analytics 4 are encrypted
              at rest using AES-256-GCM and isolated by authenticated user ID in MongoDB Atlas.
              Traffic Pilot never shares private analytics data across accounts.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Data Retention &amp; Deletion
            </h2>
            <p>
              You may disconnect integrations or request account deletion at any time via Settings
              or by contacting support.
            </p>
          </>
        ) : (
          <>
            <p>
              By accessing Traffic Pilot, you confirm that you only submit publicly accessible
              websites for read-only diagnostic inspection in compliance with applicable laws.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Read-Only Diagnostics &amp; Advisory Recommendations
            </h2>
            <p>
              Traffic Pilot operates strictly in read-only mode when crawling public pages and
              never modifies your website or CMS. Implementation of any recommendation remains
              entirely under your control, and Traffic Pilot does not guarantee specific search
              engine rankings or future traffic volume.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Subscriptions &amp; Usage Limits
            </h2>
            <p>
              Paid subscriptions are billed monthly through Stripe and remain active until canceled
              through the billing portal.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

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
import { ContactButtons } from '../components/ContactButtons';
import { EASE_OUT_EXPO, RevealSection, StaggerCard, StaggerGrid } from '../components/MotionPrimitives';

interface PublicPageProps {
  onNavigate: (path: string) => void;
}

export function FeaturesPage({ onNavigate }: PublicPageProps) {
  const { user, health } = useAuth();
  const trialLimit = health?.freeTrialAuditLimit ?? 3;
  const capabilities = [
    {
      icon: Globe,
      title: 'Live Multi-Page Website Crawler',
      desc: 'Crawls live HTML pages with safety checks, inspects /robots.txt and /sitemap.xml, detects broken internal links, and extracts full metadata and heading hierarchy.',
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
      desc: 'Unlocked with Premium Access: uses your real crawled titles, headings, and word counts to propose copy-ready fixes with clear impact and priority.',
    },
    {
      icon: ShieldCheck,
      title: 'Read-Only Safety & Zero Site Edits',
      desc: 'Traffic Pilot never modifies your website. Follow step-by-step instructions safely inside your own CMS or codebase.',
    },
    {
      icon: SlidersHorizontal,
      title: 'Competitor Intelligence & PDF Reports',
      desc: 'With Premium Access, discover 10 competing domains via search grounding, inspect competitor pages, compare historical audits, and export PDF reports.',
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
            Everything Needed to Find Why Your Website Isn&apos;t Ranking
          </h1>
          <p className="mt-4 text-lg text-slate-300 leading-relaxed">
            Traffic Pilot combines real HTTP auditing, Google Search analytics, competitor
            discovery, and read-only AI recommendations inside a secure member workspace.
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
            <h2 className="font-display text-2xl font-bold">
              Ready for your {trialLimit} free trial reports?
            </h2>
            <p className="text-sm text-slate-300 mt-1">
              Create your account in seconds and run your first live SEO audit.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate(user ? '/dashboard/audit' : '/signup')}
            className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 cursor-pointer group transition-colors"
          >
            <span>{user ? 'Run SEO Audit' : 'Start Free Trial'}</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5" />
          </button>
        </RevealSection>
      </section>
    </div>
  );
}

export function HowItWorksPage({ onNavigate }: PublicPageProps) {
  const { user, health } = useAuth();
  const trialLimit = health?.freeTrialAuditLimit ?? 3;
  const steps = [
    {
      num: '01',
      title: 'Create Your Account',
      body: 'Sign up with your full name, email address, and password. Your account keeps your audits, website settings, and trial credits saved securely.',
    },
    {
      num: '02',
      title: `Run ${trialLimit} Free Trial Audits`,
      body: 'Our backend crawls your pages, checks robots.txt and sitemap.xml, measures TTFB and PageSpeed Insights, and produces your full 0–100 diagnostic report.',
    },
    {
      num: '03',
      title: 'Contact via WhatsApp or Gmail',
      body: 'Ready for full access? Click "Get Full Access" to mark your request as Payment Pending, then message our administrator directly via WhatsApp or Gmail to arrange payment.',
    },
    {
      num: '04',
      title: 'Administrator Activates Premium Access',
      body: 'Once your payment is manually verified, the administrator activates Premium Access—unlocking AI recommendations, 10-competitor discovery, PDF exports, and up to 100 audits per month.',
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
            From Free Diagnostic Reports to Full Google Ranking Plan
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

        <RevealSection delay={0.12} className="mt-10 flex flex-wrap gap-4">
          <button
            type="button"
            onClick={() => onNavigate(user ? '/dashboard/audit' : '/signup')}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
          >
            {user ? 'Run Website Audit' : 'Create Free Account'}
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
  const { user, quota, health } = useAuth();
  const [plans, setPlans] = useState<PlanDefinition[]>([]);
  const trialLimit = health?.freeTrialAuditLimit ?? 3;

  useEffect(() => {
    apiFetch<{ plans: PlanDefinition[] }>('/api/billing/plans')
      .then((res) => setPlans(res.plans))
      .catch(() => null);
  }, []);

  const fallbackPlans: PlanDefinition[] = [
    {
      id: 'free_trial',
      name: 'Free Trial',
      monthlyAuditLimit: trialLimit,
      maxCrawlPages: 5,
      competitorAnalysis: false,
      aiRecommendationsLimit: 0,
      pdfExport: false,
      priorityProcessing: false,
    },
    {
      id: 'premium',
      name: 'Premium Access',
      monthlyAuditLimit: 100,
      maxCrawlPages: 25,
      competitorAnalysis: true,
      aiRecommendationsLimit: 25,
      pdfExport: true,
      priorityProcessing: true,
    },
  ];

  const activePlans = plans.length ? plans : fallbackPlans;

  return (
    <div className="bg-white dark:bg-slate-950 py-16">
      <div className="max-w-5xl mx-auto px-6">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EASE_OUT_EXPO }}
          className="text-center max-w-2xl mx-auto"
        >
          <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 dark:text-white">
            Start Free, Unlock Premium Access Directly
          </h1>
          <p className="mt-3 text-base text-slate-600 dark:text-slate-300">
            Test Traffic Pilot with {trialLimit} free diagnostic audit reports. When you&apos;re
            ready for AI recommendations and competitor intelligence, contact our administrator via
            WhatsApp or Gmail for manual verification.
          </p>
        </motion.div>

        <StaggerGrid immediate className="mt-12 grid grid-cols-1 md:grid-cols-2 gap-6">
          {activePlans.map((p) => {
            const highlight = p.id === 'premium';
            const isCurrent = Boolean(user && quota?.plan === p.id);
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
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-bold">{p.name}</h2>
                    {isCurrent && (
                      <span className="text-xs font-semibold text-emerald-400">Active</span>
                    )}
                  </div>
                  <div className="mt-4 flex items-baseline gap-2">
                    <span className="font-mono text-4xl font-bold">
                      {highlight ? 'Custom' : 'Free'}
                    </span>
                    <span className={highlight ? 'text-slate-400 text-sm' : 'text-slate-500 dark:text-slate-400 text-sm'}>
                      {highlight ? 'manual activation' : `${p.monthlyAuditLimit} trial reports`}
                    </span>
                  </div>
                  <ul className="mt-6 space-y-3 text-sm">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-blue-500 dark:text-blue-400 shrink-0" />
                      <span className="tabular-nums">
                        {p.id === 'free_trial'
                          ? `${p.monthlyAuditLimit} free trial website audits`
                          : `${p.monthlyAuditLimit} audits per month`}
                      </span>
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
                          : 'Locked (report only)'}
                      </span>
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 ${
                          p.competitorAnalysis ? 'text-blue-500 dark:text-blue-400' : 'text-slate-300 dark:text-slate-600'
                        }`}
                      />
                      <span>
                        10 Competitors per audit:{' '}
                        {p.competitorAnalysis ? 'Included' : 'Premium Access only'}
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
                        {p.pdfExport ? 'Included' : 'Premium Access only'}
                      </span>
                    </li>
                  </ul>
                </div>

                <button
                  type="button"
                  onClick={() => onNavigate(highlight ? (user ? '/dashboard/billing' : '/signup') : (user ? '/dashboard/audit' : '/signup'))}
                  className={`mt-8 w-full py-2.5 px-4 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                    highlight
                      ? 'bg-blue-600 hover:bg-blue-500 text-white'
                      : 'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border dark:border-slate-700 text-white'
                  }`}
                >
                  {highlight ? 'Get Full Access' : 'Start Free Trial'}
                </button>
              </StaggerCard>
            );
          })}
        </StaggerGrid>

        <div className="mt-10 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 text-center space-y-3">
          <h2 className="font-display text-lg font-bold text-slate-950 dark:text-white">
            Prefer to reach our administrator directly?
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Message us on WhatsApp or Gmail for payment details and quick Premium activation.
          </p>
          <div className="flex justify-center pt-1">
            <ContactButtons />
          </div>
        </div>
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
            Built to Help Website Owners Discover Why They Aren&apos;t Ranking on Google
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Too many website owners invest in building a site that never gets Google traffic—and
            only receive vague checklists or confusing jargon.
          </p>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Traffic Pilot takes a clear, practical approach: real multi-page crawling, transparent
            scoring backed by evidence, optional Search Console and GA4 sync, and read-only AI
            recommendations you stay 100% in control of applying.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="px-5 py-2.5 bg-slate-950 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
            >
              Contact Support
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
  'Premium Access & Payment Details',
  'Website Audit Question',
  'Custom CMS & Analytics Integrations',
  'Technical Support',
  'General Inquiry',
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
      setName((prev) => prev || user.fullName || user.name || '');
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
      setName(user?.fullName || user?.name || '');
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
      <div className="max-w-3xl mx-auto px-6 space-y-8">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-slate-950 dark:text-white">
            Contact Traffic Pilot
          </h1>
          <p className="mt-2 text-base text-slate-600 dark:text-slate-300">
            Reach us instantly via WhatsApp or Gmail for Premium Access, or submit the form below.
          </p>
        </div>

        <div className="p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 space-y-3">
          <div className="text-sm font-semibold text-slate-950 dark:text-white">
            Direct Contact (Fastest for Full Access Verification)
          </div>
          <ContactButtons />
        </div>

        <form onSubmit={handleSubmit} className="space-y-5 p-8 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900">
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
                placeholder="you@example.com"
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
                placeholder="e.g. Request for Premium Access"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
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
                Company / Website Name <span className="text-rose-600 dark:text-rose-400">*</span>
              </label>
              <input
                type="text"
                required
                placeholder="Your Business"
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
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <button
              type="submit"
              disabled={submitting || !isFormValid}
              aria-disabled={submitting || !isFormValid}
              className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-lg cursor-pointer transition-colors"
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
              Traffic Pilot stores your account profile (full name and email address), salted
              password hash, subscription status, audit history, and support requests securely in
              our configured database so your reports and access status persist across sessions.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Third-Party Authorizations &amp; Credential Protection
            </h2>
            <p>
              If you choose to connect Google Search Console or Google Analytics 4, read-only OAuth
              tokens are encrypted at rest. Traffic Pilot never edits your website or Google
              properties.
            </p>
            <h2 className="font-display text-lg font-semibold text-slate-950 dark:text-white pt-2">
              Support &amp; Membership Inquiries
            </h2>
            <p>
              Details submitted via the Contact page or direct WhatsApp/Gmail upgrade inquiries are
              used solely to verify manual payments and support your account.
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
              Free Trial &amp; Administrator-Activated Premium Access
            </h2>
            <p>
              New accounts start on a limited Free Trial. Requests for Premium Access place an
              account in Payment Pending status until manual payment is verified and activated by
              the Traffic Pilot administrator. The administrator may revoke or suspend access at
              any time for policy violations or expired memberships.
            </p>
          </>
        )}
      </div>
    </div>
  );
}

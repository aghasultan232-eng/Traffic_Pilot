import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch, getErrorMessage } from '../lib/api';

const UPPER_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER_CHARS = 'abcdefghijkmnopqrstuvwxyz';
const DIGIT_CHARS = '23456789';
const SYMBOL_CHARS = '!@#$%^&*-_=+?';
const ALL_CHARS = UPPER_CHARS + LOWER_CHARS + DIGIT_CHARS + SYMBOL_CHARS;

function randomIndex(max: number): number {
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    window.crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

function generateStrongPassword(length = 16): string {
  const chars = [
    UPPER_CHARS[randomIndex(UPPER_CHARS.length)],
    LOWER_CHARS[randomIndex(LOWER_CHARS.length)],
    DIGIT_CHARS[randomIndex(DIGIT_CHARS.length)],
    SYMBOL_CHARS[randomIndex(SYMBOL_CHARS.length)],
  ];
  for (let i = chars.length; i < length; i++) {
    chars.push(ALL_CHARS[randomIndex(ALL_CHARS.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

function evaluatePasswordStrength(pw: string) {
  const checks = [
    { label: '8+ characters', met: pw.length >= 8 },
    { label: 'Uppercase', met: /[A-Z]/.test(pw) },
    { label: 'Lowercase', met: /[a-z]/.test(pw) },
    { label: 'Number', met: /\d/.test(pw) },
    { label: 'Symbol', met: /[^A-Za-z0-9]/.test(pw) },
  ];
  const score = checks.filter((c) => c.met).length;
  const bonus = pw.length >= 12 ? 1 : 0;
  const total = score + bonus;

  let label = 'Weak';
  let barClass = 'bg-rose-500';
  let textClass = 'text-rose-600 dark:text-rose-400';
  let widthPct = 20;

  if (total >= 6) {
    label = 'Strong';
    barClass = 'bg-emerald-500';
    textClass = 'text-emerald-600 dark:text-emerald-400';
    widthPct = 100;
  } else if (total >= 4) {
    label = 'Good';
    barClass = 'bg-blue-500';
    textClass = 'text-blue-600 dark:text-blue-400';
    widthPct = 70;
  } else if (total >= 2) {
    label = 'Fair';
    barClass = 'bg-amber-500';
    textClass = 'text-amber-600 dark:text-amber-400';
    widthPct = 45;
  }

  return { checks, label, barClass, textClass, widthPct };
}

interface AuthPageProps {
  onNavigate: (path: string) => void;
}

function MongoStatusBanner() {
  const { mongodbConfigured, mongodbConnected, health } = useAuth();
  if (mongodbConfigured && mongodbConnected) return null;

  return (
    <div
      role="alert"
      className="mb-5 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100 text-xs flex items-start gap-2.5"
    >
      <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
      <div className="space-y-1">
        <div className="font-semibold">
          {!mongodbConfigured
            ? 'Database Not Configured'
            : 'Unable to Reach Database'}
        </div>
        <p className="text-amber-900/90 dark:text-amber-200/90 leading-relaxed">
          {!mongodbConfigured
            ? 'Account registration and sign in require MongoDB to be configured. Please ask the administrator to set the missing environment variables in Settings → Secrets.'
            : 'The server cannot currently connect to MongoDB. Please verify MONGODB_URI and database network access.'}
        </p>
        {health?.missingEnvVars && health.missingEnvVars.length > 0 && (
          <p className="font-mono text-[11px] text-amber-800 dark:text-amber-300">
            Missing: {health.missingEnvVars.join(', ')}
          </p>
        )}
      </div>
    </div>
  );
}

export function LoginPage({ onNavigate }: AuthPageProps) {
  const { login, pendingAuditUrl } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Please enter your email address and password.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await login(email.trim(), password);
      if (pendingAuditUrl) {
        onNavigate('/dashboard/audit');
      } else if (res.user.role === 'admin' && window.location.pathname === '/admin') {
        onNavigate('/admin');
      } else {
        onNavigate('/dashboard');
      }
    } catch (err) {
      setError(getErrorMessage(err, 'Could not sign in. Please check your credentials.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 lg:py-24 px-6">
      <div className="max-w-md mx-auto">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
              Sign In to Traffic Pilot
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Access your SEO audit reports, trial credits, and membership status.
            </p>
          </div>

          <MongoStatusBanner />

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => onNavigate('/forgot-password')}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="login-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((prev) => !prev)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <span>{submitting ? 'Signing In...' : 'Sign In'}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
            Don&apos;t have an account yet?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/signup')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Create free trial account
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}

export function SignupPage({ onNavigate }: AuthPageProps) {
  const { signup, pendingAuditUrl, health } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [autoSuggestion] = useState<string>(() => generateStrongPassword(16));
  const [showSuggestion, setShowSuggestion] = useState(false);
  const [usedSuggestion, setUsedSuggestion] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const trialLimit = health?.freeTrialAuditLimit ?? 3;
  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleApplySuggestion = () => {
    setPassword(autoSuggestion);
    setConfirmPassword(autoSuggestion);
    setShowPass(true);
    setUsedSuggestion(true);
    setShowSuggestion(false);
    setError(null);
    void navigator.clipboard?.writeText(autoSuggestion).catch(() => null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await signup(fullName.trim(), email.trim(), password);
      onNavigate(pendingAuditUrl ? '/dashboard/audit' : '/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Could not create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 lg:py-24 px-6">
      <div className="max-w-md mx-auto">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
              Create Your Free Trial Account
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Start with {trialLimit} free SEO audit reports. Upgrade anytime through our administrator.
            </p>
          </div>

          <MongoStatusBanner />

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="signup-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name
              </label>
              <div className="relative">
                <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-password"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={password}
                  onFocus={() => {
                    if (!password && !usedSuggestion) {
                      setShowSuggestion(true);
                    }
                  }}
                  onBlur={() => {
                    window.setTimeout(() => setShowSuggestion(false), 150);
                  }}
                  onChange={(e) => {
                    const val = e.target.value;
                    setPassword(val);
                    if (usedSuggestion && val !== autoSuggestion) {
                      setUsedSuggestion(false);
                    }
                    if (val.length === 0 && !usedSuggestion) {
                      setShowSuggestion(true);
                    } else {
                      setShowSuggestion(false);
                    }
                  }}
                  placeholder="At least 8 characters"
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((prev) => !prev)}
                  aria-label={showPass ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              {showSuggestion && !password && (
                <div
                  role="listbox"
                  aria-label="Suggested strong password"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={handleApplySuggestion}
                  className="mt-1.5 w-full rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-slate-950 shadow-md p-3 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/50 transition-colors"
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-600 dark:text-blue-400">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Use suggested strong password</span>
                  </div>
                  <div className="mt-1 font-mono text-xs text-slate-900 dark:text-slate-100 select-all">
                    {autoSuggestion}
                  </div>
                  <div className="mt-1 text-[10px] text-slate-500 dark:text-slate-400">
                    Click to auto-fill, confirm, and copy
                  </div>
                </div>
              )}

              {usedSuggestion && (
                <p className="mt-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Strong password applied to both fields and copied.</span>
                </p>
              )}

              {password.length > 0 && (
                <div className="mt-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-500 dark:text-slate-400">Password strength</span>
                    <span className={`font-semibold ${strength.textClass}`}>{strength.label}</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${strength.barClass}`}
                      style={{ width: `${strength.widthPct}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5 text-[11px]">
                    {strength.checks.map((item) => (
                      <span
                        key={item.label}
                        className={`inline-flex items-center gap-1 ${
                          item.met
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        <span>{item.label}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label htmlFor="signup-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Confirm Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="signup-confirm"
                  type={showPass ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Repeat your password"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <span>{submitting ? 'Creating Account...' : 'Create Account'}</span>
              {!submitting && <ArrowRight className="w-4 h-4" />}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Sign in
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}

export function ForgotPasswordPage({ onNavigate }: AuthPageProps) {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!email.trim()) {
      setError('Please enter your registered email address.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim() }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not process your request right now.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 lg:py-24 px-6">
      <div className="max-w-md mx-auto">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
              Reset Your Password
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Enter your registered email address and we&apos;ll send you a secure password reset link.
            </p>
          </div>

          <MongoStatusBanner />

          {error && (
            <div role="alert" className="mb-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="mb-5 p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Registered Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="forgot-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-600 dark:text-slate-400">
            Remembered your password?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/login')}
              className="font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          </p>
        </div>
      </div>
    </section>
  );
}

export function ResetPasswordPage({ onNavigate }: AuthPageProps) {
  const params = new URLSearchParams(window.location.search);
  const initialToken = params.get('token') || '';
  const [token, setToken] = useState(initialToken);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    if (!token.trim()) {
      setError('Reset token is missing. Please open the link from your email.');
      return;
    }
    if (password.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ token: token.trim(), password }),
      });
      setMessage(res.message);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not reset password. The link may have expired.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 lg:py-24 px-6">
      <div className="max-w-md mx-auto">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-sm">
          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
              Choose a New Password
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
              Enter your new password below to restore access to your account.
            </p>
          </div>

          <MongoStatusBanner />

          {error && (
            <div role="alert" className="mb-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {message ? (
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{message}</span>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
              >
                Continue to Sign In
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {!initialToken && (
                <div>
                  <label htmlFor="reset-token" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Reset Token
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      id="reset-token"
                      type="text"
                      required
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder="Paste reset token from email"
                      className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="reset-password" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reset-password"
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="reset-confirm" className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm New Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    id="reset-confirm"
                    type="password"
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repeat new password"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {submitting ? 'Updating Password...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Mail } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ApiError, apiFetch, getErrorMessage } from '../lib/api';
import { BrandLogo } from '../components/BrandLogo';

interface AuthPagesProps {
  mode: 'login' | 'signup' | 'verify-email' | 'reset-password';
  onNavigate: (path: string) => void;
}

export function AuthPages({ mode, onNavigate }: AuthPagesProps) {
  const { login, register, refreshUser, health, refreshHealth, pendingAuditUrl } = useAuth();
  const [retryingDb, setRetryingDb] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const oauthPopupRef = useRef<Window | null>(null);
  const oauthPollRef = useRef<number | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotStatus, setForgotStatus] = useState<string | null>(null);
  const [forgotSubmitting, setForgotSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [duplicateEmailHit, setDuplicateEmailHit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verifyStatus, setVerifyStatus] = useState<string | null>(null);

  const [resetNewPassword, setResetNewPassword] = useState('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetSuccess, setResetSuccess] = useState<string | null>(null);

  const stopOAuthPolling = useCallback(() => {
    if (oauthPollRef.current !== null) {
      window.clearInterval(oauthPollRef.current);
      oauthPollRef.current = null;
    }
  }, []);

  const finalizeOAuthSession = useCallback(async () => {
    const loggedInUser = await refreshUser();
    if (loggedInUser) {
      onNavigate(pendingAuditUrl ? '/dashboard/audit' : '/dashboard');
    } else {
      setError(
        'Sign-in finished in the popup, but your browser blocked the session cookie in this embedded frame. Please allow cookies for this site or open Traffic Pilot in a new tab.'
      );
    }
  }, [onNavigate, pendingAuditUrl, refreshUser]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!oauthPopupRef.current || event.source !== oauthPopupRef.current) return;

      const data = event.data as { type?: string; error?: string } | null;
      if (!data || typeof data.type !== 'string') return;

      if (data.type === 'OAUTH_AUTH_SUCCESS') {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setGoogleLoading(false);
        setError(null);
        void finalizeOAuthSession();
      } else if (data.type === 'OAUTH_AUTH_ERROR') {
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setGoogleLoading(false);
        setError(data.error || 'Sign-in could not be completed. Please try again.');
      }
    };

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopOAuthPolling();
    };
  }, [finalizeOAuthSession, stopOAuthPolling]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const oauthErr = params.get('oauth_error');
    if (oauthErr === 'google_not_configured' || oauthErr === 'apple_not_configured') {
      setError('Social sign-in is temporarily unavailable. Please sign in with your email and password.');
    } else if (oauthErr === 'access_denied') {
      setError('Sign-in was cancelled. Please try again whenever you are ready.');
    } else if (oauthErr === 'database_unavailable') {
      setError('Our service is temporarily unavailable while reconnecting. Please try again in a moment.');
    } else if (oauthErr) {
      setError('Sign-in could not be completed. Please try again.');
    }

    if (mode === 'login' && params.get('forgot') === '1') {
      setShowForgotPassword(true);
      setForgotStatus(null);
      setError(null);
    }

    if (mode === 'verify-email') {
      const token = params.get('token');
      const emailParam = params.get('email');
      if (token && emailParam) {
        apiFetch<{ message: string }>('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ token, email: emailParam }),
        })
          .then((res) => setVerifyStatus(res.message))
          .catch((err) => setError(getErrorMessage(err, 'Verification failed. Please request a new link.')));
      }
    }
  }, [mode]);

  const handleGoogleOAuth = async () => {
    setError(null);
    setDuplicateEmailHit(false);
    setGoogleLoading(true);

    // Open popup synchronously on click to avoid browser async popup blockers,
    // then navigate directly to Google's authorization URL (never framing Google).
    const popup = window.open(
      'about:blank',
      'tp_google_oauth',
      'width=540,height=680,menubar=no,toolbar=no,status=no'
    );

    if (!popup) {
      setGoogleLoading(false);
      setError('Popups were blocked by your browser. Please allow popups for this site and try again.');
      return;
    }

    oauthPopupRef.current = popup;

    try {
      const res = await apiFetch<{ url: string }>('/api/auth/google/url');
      if (popup.closed) {
        setGoogleLoading(false);
        oauthPopupRef.current = null;
        return;
      }

      popup.location.replace(res.url);

      stopOAuthPolling();
      oauthPollRef.current = window.setInterval(() => {
        if (!popup.closed) return;
        stopOAuthPolling();
        oauthPopupRef.current = null;
        setGoogleLoading(false);

        // Fallback check in case strict COOP severed window.opener before postMessage fired
        void (async () => {
          const loggedInUser = await refreshUser();
          if (loggedInUser) {
            onNavigate(pendingAuditUrl ? '/dashboard/audit' : '/dashboard');
          }
        })();
      }, 450);
    } catch (err) {
      stopOAuthPolling();
      if (!popup.closed) popup.close();
      oauthPopupRef.current = null;
      setGoogleLoading(false);
      setError(getErrorMessage(err, 'Unable to start Google Sign-In.'));
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login({ email, password, rememberMe });
      onNavigate(pendingAuditUrl ? '/dashboard/audit' : '/dashboard');
    } catch (err) {
      setError(getErrorMessage(err, 'Login failed. Please check your email and password.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDuplicateEmailHit(false);
    setSubmitting(true);
    try {
      await register({ name, email, password, confirmPassword, acceptedTerms });
      onNavigate(pendingAuditUrl ? '/dashboard/audit' : '/dashboard');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_EXISTS') {
        setDuplicateEmailHit(true);
      }
      setError(getErrorMessage(err, 'Unable to create your account. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotStatus(null);
    setError(null);
    setForgotSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      setForgotStatus(res.message);
    } catch (err) {
      setError(getErrorMessage(err, 'Could not start password reset. Please try again.'));
    } finally {
      setForgotSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (resetNewPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setError('Passwords do not match. Please enter the same password in both fields.');
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token') || '';
    const emailParam = params.get('email') || '';
    if (!token || !emailParam) {
      setError('This password reset link is incomplete or invalid. Please request a new link.');
      return;
    }
    setResetSubmitting(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email: emailParam, token, password: resetNewPassword }),
      });
      setResetSuccess(res.message);
      setEmail(emailParam);
      setPassword('');
    } catch (err) {
      setError(getErrorMessage(err, 'Unable to reset your password. Please request a new link.'));
    } finally {
      setResetSubmitting(false);
    }
  };

  const dbDisconnected = health && !health.databaseConnected;

  return (
    <div className="min-h-[82vh] bg-slate-50 dark:bg-slate-950 py-14 px-6 flex items-center justify-center">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-8">
        <div className="mb-6">
          <BrandLogo size="md" tone="auto" />
        </div>
        {dbDisconnected && (
          <div className="mb-6 p-3.5 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-2">
              <div>
                <strong>Service Temporarily Unavailable:</strong> We are having trouble connecting
                right now. Please wait a moment and try again.
              </div>
              <button
                type="button"
                disabled={retryingDb}
                onClick={async () => {
                  setRetryingDb(true);
                  try {
                    await apiFetch('/api/health?retry=1');
                    await refreshHealth();
                  } finally {
                    setRetryingDb(false);
                  }
                }}
                className="px-2.5 py-1 bg-amber-900 dark:bg-amber-700 text-white font-semibold rounded cursor-pointer disabled:opacity-60"
              >
                {retryingDb ? 'Checking...' : 'Try Again'}
              </button>
            </div>
          </div>
        )}

        {pendingAuditUrl && (mode === 'login' || mode === 'signup') && (
          <div className="mb-6 p-3.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-xs text-blue-900 dark:text-blue-100">
            <strong>Queued Audit:</strong>{' '}
            <span className="font-mono break-all">{pendingAuditUrl}</span>
            <div className="mt-1 text-blue-700 dark:text-blue-300">
              {mode === 'signup'
                ? 'Create your free account to run the live crawl and unlock your full report.'
                : 'Log in to run the live crawl and view your report.'}
            </div>
          </div>
        )}

        {mode === 'verify-email' && (
          <div className="space-y-4 text-center">
            <Mail className="w-10 h-10 text-blue-600 dark:text-blue-400 mx-auto" />
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">Email Verification</h1>
            {verifyStatus && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200">
                {verifyStatus}
              </div>
            )}
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-200">
                {error}
              </div>
            )}
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
            >
              Continue to Dashboard
            </button>
          </div>
        )}

        {mode === 'reset-password' && (
          <div className="space-y-5">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">Choose New Password</h1>
            {resetSuccess ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{resetSuccess}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(false);
                    setError(null);
                    onNavigate('/login');
                  }}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  Go to Log In
                </button>
              </div>
            ) : (
              <form onSubmit={handleResetPassword} className="space-y-4">
                {error && (
                  <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-200">
                    {error}
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    New Password (8+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetNewPassword}
                    onChange={(e) => setResetNewPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm New Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={resetConfirmPassword}
                    onChange={(e) => setResetConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={resetSubmitting}
                  className="w-full py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {resetSubmitting ? 'Updating Password...' : 'Update Password'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setShowForgotPassword(true);
                    onNavigate('/login?forgot=1');
                  }}
                  className="w-full py-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  Need a new reset link? Request another one
                </button>
              </form>
            )}
          </div>
        )}

        {(mode === 'login' || mode === 'signup') && !showForgotPassword && (
          <>
            <div className="mb-6">
              <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">
                {mode === 'signup' ? 'Create Your Traffic Pilot Account' : 'Log In to Traffic Pilot'}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-300">
                {mode === 'signup'
                  ? 'Start auditing your website and uncovering organic growth opportunities.'
                  : 'Access your website audits, analytics, and recommendations.'}
              </p>
            </div>

            {error && (
              <div className="mb-5 p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200">
                <p>{error}</p>
                {duplicateEmailHit && (
                  <button
                    type="button"
                    onClick={() => onNavigate('/login')}
                    className="mt-2 inline-block font-semibold text-blue-700 dark:text-blue-400 underline cursor-pointer"
                  >
                    Log in to your existing account
                  </button>
                )}
              </div>
            )}

            {/* OAuth Provider */}
            <div className="mb-6">
              <button
                type="button"
                disabled={googleLoading}
                onClick={() => void handleGoogleOAuth()}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 text-sm font-medium text-slate-800 dark:text-slate-100 flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
              >
                <span className="font-bold text-blue-600 dark:text-blue-400">G</span>
                <span>{googleLoading ? 'Connecting with Google...' : 'Continue with Google'}</span>
              </button>
            </div>

            <div className="relative my-5 flex items-center">
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
              <span className="px-3 text-xs text-slate-400 dark:text-slate-500">or with email</span>
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800" />
            </div>

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-slate-300 dark:border-slate-700 text-blue-600"
                    />
                    <span>Remember me for 30 days</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setShowForgotPassword(true);
                      setForgotEmail(email);
                      setForgotStatus(null);
                      setError(null);
                    }}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Signing in...' : 'Log In'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignup} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Taylor"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Work Email
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jordan@company.com"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Password (8+ characters)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirm Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
                  />
                </div>

                <label className="flex items-start gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-blue-600"
                  />
                  <span>
                    I accept the{' '}
                    <a
                      href="/terms"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/terms');
                      }}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      Terms of Service
                    </a>{' '}
                    and{' '}
                    <a
                      href="/privacy"
                      onClick={(e) => {
                        e.preventDefault();
                        onNavigate('/privacy');
                      }}
                      className="text-blue-600 dark:text-blue-400 underline"
                    >
                      Privacy Policy
                    </a>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {submitting ? 'Creating Account...' : 'Create Free Account'}
                </button>
              </form>
            )}

            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-600 dark:text-slate-400">
              {mode === 'login' ? (
                <>
                  New to Traffic Pilot?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      onNavigate('/signup');
                    }}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                  >
                    Create an account
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setDuplicateEmailHit(false);
                      onNavigate('/login');
                    }}
                    className="font-semibold text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 cursor-pointer"
                  >
                    Log in
                  </button>
                </>
              )}
            </div>
          </>
        )}

        {mode === 'login' && showForgotPassword && (
          <div className="space-y-4">
            <h1 className="font-display text-2xl font-bold text-slate-950 dark:text-white">Reset Password</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Enter your account email address and we&apos;ll send a password reset link to your inbox.
            </p>
            {error && (
              <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-sm text-rose-800 dark:text-rose-200">
                {error}
              </div>
            )}
            {forgotStatus && (
              <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-900 dark:text-emerald-100">
                {forgotStatus}
              </div>
            )}
            <form onSubmit={handleForgotSubmit} className="space-y-4">
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 text-sm focus:outline-none focus:border-blue-600 dark:focus:border-blue-500"
              />
              <div className="flex gap-3">
                <button
                  type="submit"
                  disabled={forgotSubmitting}
                  className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-lg cursor-pointer"
                >
                  {forgotSubmitting
                    ? 'Sending Reset Link...'
                    : forgotStatus
                    ? 'Resend Reset Link'
                    : 'Send Reset Link'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowForgotPassword(false);
                    setError(null);
                  }}
                  className="px-4 py-2.5 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium rounded-lg cursor-pointer"
                >
                  Back
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

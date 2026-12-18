import crypto from 'crypto';
import express from 'express';
import type { Response } from 'express';
import { env, DEFAULT_PLANS } from '../config/env.ts';
import {
  ActivityLogModel,
  SessionModel,
  SubscriptionModel,
  UserModel,
} from '../models/index.ts';
import {
  authenticate,
  rateLimit,
  requireDb,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import { ensureDatabaseConnected, isDbConnected } from '../config/db.ts';
import { sendPasswordResetEmail, sendWelcomeEmail } from '../services/email.ts';
import {
  generateRandomToken,
  hashPassword,
  hashToken,
  sanitizeString,
  verifyPassword,
} from '../utils/crypto.ts';
import {
  OAUTH_STATE_COOKIE,
  clearOAuthStateNonceCookie,
  consumeOAuthState,
  createOAuthState,
  isHttpsRequest,
  renderOAuthCallbackHtml,
  setOAuthStateNonceCookie,
  type OAuthMode,
} from '../utils/oauthPopup.ts';

const router = express.Router();

function resolveAppBaseUrl(req: express.Request): string {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && /^https?:\/\//i.test(origin)) {
    return origin.replace(/\/+$/, '');
  }
  const forwardedHost = req.headers['x-forwarded-host'];
  const host = (typeof forwardedHost === 'string' ? forwardedHost.split(',')[0] : req.get('host') || '').trim();
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = (typeof forwardedProto === 'string' ? forwardedProto.split(',')[0] : req.protocol || 'https').trim();
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return env.appUrl;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function setSessionCookie(req: express.Request, res: Response, token: string, ttlMs: number) {
  const isHttps = isHttpsRequest(req);
  const expires = new Date(Date.now() + ttlMs);
  // Avoid `Partitioned` so cookies set in top-level OAuth popups work inside the preview iframe
  res.cookie('tp_session', token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    expires,
    path: '/',
  });
}

function clearSessionCookie(req: express.Request, res: Response) {
  const isHttps = isHttpsRequest(req);
  res.clearCookie('tp_session', {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/',
  });
}

async function createSessionForUser(
  req: express.Request,
  res: Response,
  userId: string,
  rememberMe = false
): Promise<string> {
  const rawToken = generateRandomToken(32);
  const ttlMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
  const expiresAt = new Date(Date.now() + ttlMs);

  await SessionModel.create({
    userId,
    tokenHash: hashToken(rawToken),
    expiresAt,
    userAgent: sanitizeString(req.headers['user-agent'] || '', 250),
    ipAddress: sanitizeString(
      (req.headers['x-forwarded-for'] as string)?.split(',')[0] || req.socket.remoteAddress || '',
      64
    ),
  });

  setSessionCookie(req, res, rawToken, ttlMs);
  return rawToken;
}

function formatUserResponse(user: {
  _id: unknown;
  name: string;
  email: string;
  role: string;
  emailVerified: boolean;
  subscriptionPlan: string;
  authProviders?: string[];
  createdAt?: Date;
}) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role === 'admin' ? 'admin' : 'user',
    emailVerified: Boolean(user.emailVerified),
    subscriptionPlan: user.subscriptionPlan || 'free',
    authProviders: user.authProviders || ['email'],
    createdAt: user.createdAt,
  };
}

function signAppleClientSecret(): string {
  const header = Buffer.from(
    JSON.stringify({ alg: 'ES256', kid: env.appleKeyId, typ: 'JWT' })
  ).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(
    JSON.stringify({
      iss: env.appleTeamId,
      iat: now,
      exp: now + 300,
      aud: 'https://appleid.apple.com',
      sub: env.appleClientId,
    })
  ).toString('base64url');
  const signingInput = `${header}.${payload}`;
  const sign = crypto.createSign('SHA256');
  sign.update(signingInput);
  sign.end();
  const derSig = sign.sign({ key: env.applePrivateKey, dsaEncoding: 'ieee-p1363' });
  return `${signingInput}.${derSig.toString('base64url')}`;
}

// POST /api/auth/register
router.post('/register', requireDb, rateLimit('register', 10, 15 * 60 * 1000), async (req, res) => {
  try {
    const name = sanitizeString(req.body?.name, 120);
    const email = sanitizeString(req.body?.email, 180).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword =
      typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    const acceptedTerms = Boolean(req.body?.acceptedTerms);

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name.' });
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res
        .status(400)
        .json({ error: 'Password must be at least 8 characters long.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }
    if (!acceptedTerms) {
      return res
        .status(400)
        .json({ error: 'You must accept the Terms of Service and Privacy Policy.' });
    }

    const existing = await UserModel.findOne({ email }).lean();
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email already exists. Please log in using your existing account.',
        code: 'EMAIL_EXISTS',
      });
    }

    const passwordHash = await hashPassword(password);
    const verificationToken = generateRandomToken(24);

    const shouldBeAdmin = Boolean(env.adminEmail && email === env.adminEmail);

    const user = await UserModel.create({
      name,
      email,
      passwordHash,
      authProviders: ['email'],
      emailVerified: false,
      emailVerificationTokenHash: hashToken(verificationToken),
      emailVerificationExpiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      role: shouldBeAdmin ? 'admin' : 'user',
      subscriptionPlan: 'free',
      accountStatus: 'active',
      lastLoginAt: new Date(),
    });

    await SubscriptionModel.create({
      userId: user._id,
      plan: 'free',
      status: 'active',
      monthlyAuditLimit: DEFAULT_PLANS.free.monthlyAuditLimit,
      auditsUsedThisMonth: 0,
    });

    await ActivityLogModel.create({
      userId: user._id,
      action: 'user_registered',
      category: 'auth',
      title: 'Welcome to Traffic Pilot',
      details: 'Welcome to Traffic Pilot! Your journey to smarter website growth starts here.',
      severity: 'success',
    });

    const verifyUrl = `${env.appUrl}/verify-email?token=${verificationToken}&email=${encodeURIComponent(email)}`;
    const emailResult = await sendWelcomeEmail(email, name, verifyUrl);

    const sessionToken = await createSessionForUser(req, res, String(user._id), false);

    return res.status(201).json({
      message: 'Welcome to Traffic Pilot! Your journey to smarter website growth starts here.',
      emailSent: emailResult.sent,
      emailDeliveryNote: emailResult.sent
        ? 'Verification link sent to your email.'
        : 'Welcome! You can verify your email address anytime from Settings.',
      token: sessionToken,
      user: formatUserResponse(user),
    });
  } catch (err) {
    console.error('[Auth Register] Error:', err);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

// POST /api/auth/login
router.post('/login', requireDb, rateLimit('login', 12, 15 * 60 * 1000), async (req, res) => {
  try {
    const email = sanitizeString(req.body?.email, 180).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const rememberMe = Boolean(req.body?.rememberMe);

    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const user = await UserModel.findOne({ email });
    if (!user || !user.passwordHash) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (user.accountStatus !== 'active') {
      return res.status(403).json({ error: 'This account has been suspended. Contact support.' });
    }

    if (user.lockUntil && user.lockUntil > new Date()) {
      return res.status(429).json({
        error: 'Account temporarily locked due to repeated failed login attempts. Try again in 15 minutes.',
      });
    }

    const valid = await verifyPassword(password, user.passwordHash);
    if (!valid) {
      user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
      if (user.failedLoginAttempts >= 5) {
        user.lockUntil = new Date(Date.now() + 15 * 60 * 1000);
      }
      await user.save();
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastLoginAt = new Date();
    if (env.adminEmail && user.email === env.adminEmail && user.role !== 'admin') {
      user.role = 'admin';
    }
    await user.save();

    const sessionToken = await createSessionForUser(req, res, String(user._id), rememberMe);

    await ActivityLogModel.create({
      userId: user._id,
      action: 'user_login',
      category: 'auth',
      title: 'Signed in via Email & Password',
      details: `Session started (Remember me: ${rememberMe ? 'Yes' : 'No'})`,
      severity: 'info',
    });

    return res.json({
      token: sessionToken,
      user: formatUserResponse(user),
    });
  } catch (err) {
    console.error('[Auth Login] Error:', err);
    return res.status(500).json({ error: 'Login failed. Please try again.' });
  }
});

// POST /api/auth/logout
router.post('/logout', async (req: AuthenticatedRequest, res) => {
  try {
    let rawToken: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) rawToken = authHeader.slice(7).trim();
    else if (req.cookies?.tp_session) rawToken = String(req.cookies.tp_session);

    if (rawToken) {
      await SessionModel.deleteOne({ tokenHash: hashToken(rawToken) }).catch(() => null);
    }
    clearSessionCookie(req, res);
    return res.json({ success: true });
  } catch {
    clearSessionCookie(req, res);
    return res.json({ success: true });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthenticatedRequest, res) => {
  return res.json({ user: req.user });
});

// GET /api/auth/admin-bootstrap-status
router.get('/admin-bootstrap-status', requireDb, async (_req, res) => {
  const adminCount = await UserModel.countDocuments({ role: 'admin' });
  return res.json({
    hasAdmin: adminCount > 0,
    adminEmailConfigured: Boolean(env.adminEmail),
  });
});

// POST /api/auth/claim-admin (one-time bootstrap if zero admins exist)
router.post('/claim-admin', authenticate, async (req: AuthenticatedRequest, res) => {
  const adminCount = await UserModel.countDocuments({ role: 'admin' });
  if (adminCount > 0) {
    return res.status(403).json({ error: 'An administrator account already exists.' });
  }
  if (env.adminEmail && req.user!.email !== env.adminEmail) {
    return res.status(403).json({ error: 'Administrator access is restricted to the designated account owner.' });
  }
  await UserModel.updateOne({ _id: req.user!.id }, { $set: { role: 'admin' } });
  await ActivityLogModel.create({
    userId: req.user!.id,
    action: 'admin_claimed',
    category: 'security',
    title: 'Initial administrator role claimed',
    details: `${req.user!.email} claimed initial admin role`,
    severity: 'warning',
  });
  return res.json({ success: true, role: 'admin' });
});

// POST /api/auth/verify-email
router.post('/verify-email', requireDb, async (req, res) => {
  const token = sanitizeString(req.body?.token, 128);
  const email = sanitizeString(req.body?.email, 180).toLowerCase();
  if (!token || !email) {
    return res.status(400).json({ error: 'Verification token and email are required.' });
  }

  const user = await UserModel.findOne({
    email,
    emailVerificationTokenHash: hashToken(token),
    emailVerificationExpiresAt: { $gt: new Date() },
  });

  if (!user) {
    return res.status(400).json({ error: 'Verification link is invalid or has expired.' });
  }

  user.emailVerified = true;
  user.emailVerificationTokenHash = null;
  user.emailVerificationExpiresAt = null;
  await user.save();

  return res.json({ verified: true, message: 'Email address verified successfully.' });
});

// POST /api/auth/resend-verification
router.post('/resend-verification', authenticate, rateLimit('resend_verify', 5, 15 * 60 * 1000), async (req: AuthenticatedRequest, res) => {
  const user = await UserModel.findById(req.user!.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (user.emailVerified) return res.json({ message: 'Email is already verified.' });

  const token = generateRandomToken(24);
  user.emailVerificationTokenHash = hashToken(token);
  user.emailVerificationExpiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await user.save();

  const verifyUrl = `${resolveAppBaseUrl(req)}/verify-email?token=${token}&email=${encodeURIComponent(user.email)}`;
  const mail = await sendWelcomeEmail(user.email, user.name, verifyUrl);

  return res.json({
    sent: mail.sent,
    message: mail.sent
      ? 'Verification email sent.'
      : 'Verification emails are currently unavailable. Please try again later or contact support.',
  });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', requireDb, rateLimit('forgot_pw', 8, 15 * 60 * 1000), async (req, res) => {
  const email = sanitizeString(req.body?.email, 180).toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }

  let user = await UserModel.findOne({ email });
  if (!user) {
    user = await UserModel.findOne({ email: new RegExp(`^${escapeRegex(email)}$`, 'i') });
  }

  if (user) {
    const token = generateRandomToken(24);
    user.passwordResetTokenHash = hashToken(token);
    user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const baseUrl = resolveAppBaseUrl(req);
    const resetUrl = `${baseUrl}/reset-password?token=${token}&email=${encodeURIComponent(user.email)}`;
    const mailResult = await sendPasswordResetEmail(user.email, user.name, resetUrl);

    if (!mailResult.sent) {
      console.error('[Auth Forgot Password] Email delivery failed:', mailResult.reason);
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      await user.save();

      const reasonLower = (mailResult.reason || '').toLowerCase();
      if (reasonLower.includes('testing emails to your own email')) {
        return res.status(503).json({
          error:
            'Our email sender is currently in testing mode and can only deliver to the account owner email. Please use your verified email or contact support.',
        });
      }
      return res.status(503).json({
        error:
          'We could not send the password reset email right now. Please try again in a moment or contact support.',
      });
    }
  }

  return res.json({
    sent: true,
    message:
      'If an account exists for that email address, we have sent a password reset link to your inbox. Check your spam or promotions folder if you do not see it within a minute.',
  });
});

// POST /api/auth/reset-password
router.post('/reset-password', requireDb, rateLimit('reset_pw', 10, 15 * 60 * 1000), async (req, res) => {
  const email = sanitizeString(req.body?.email, 180).toLowerCase();
  const token = sanitizeString(req.body?.token, 128);
  const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !token || newPassword.length < 8) {
    return res
      .status(400)
      .json({ error: 'Please provide a valid reset link and a new password of at least 8 characters.' });
  }

  let user = await UserModel.findOne({
    email,
    passwordResetTokenHash: hashToken(token),
    passwordResetExpiresAt: { $gt: new Date() },
  });
  if (!user) {
    user = await UserModel.findOne({
      email: new RegExp(`^${escapeRegex(email)}$`, 'i'),
      passwordResetTokenHash: hashToken(token),
      passwordResetExpiresAt: { $gt: new Date() },
    });
  }

  if (!user) {
    return res.status(400).json({ error: 'This password reset link is invalid or has expired. Please request a new one.' });
  }

  user.passwordHash = await hashPassword(newPassword);
  user.passwordResetTokenHash = null;
  user.passwordResetExpiresAt = null;
  user.emailVerified = true;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  if (!user.authProviders.includes('email')) {
    user.authProviders = [...user.authProviders, 'email'];
  }
  await user.save();

  await SessionModel.deleteMany({ userId: user._id });
  await ActivityLogModel.create({
    userId: user._id,
    action: 'password_reset',
    category: 'security',
    title: 'Password was reset',
    details: 'All active sessions were invalidated after password reset.',
    severity: 'warning',
  });

  return res.json({ success: true, message: 'Password updated! You can now log in with your new password.' });
});

function buildGoogleAuthUrl(state: string): string {
  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.googleClientId);
  authUrl.searchParams.set('redirect_uri', env.googleRedirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', 'openid email profile');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('prompt', 'select_account');
  return authUrl.toString();
}

function buildAppleAuthUrl(state: string): string {
  const authUrl = new URL('https://appleid.apple.com/auth/authorize');
  authUrl.searchParams.set('client_id', env.appleClientId);
  authUrl.searchParams.set('redirect_uri', env.appleRedirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('response_mode', 'form_post');
  authUrl.searchParams.set('scope', 'name email');
  authUrl.searchParams.set('state', state);
  return authUrl.toString();
}

function sendAuthCallbackError(
  res: Response,
  mode: OAuthMode,
  statusCode: 400 | 403 | 500,
  errorSlug: string,
  message: string
) {
  if (mode === 'redirect') {
    return res.redirect(`/login?oauth_error=${encodeURIComponent(errorSlug)}`);
  }
  return res.status(statusCode).type('html').send(
    renderOAuthCallbackHtml({
      ok: false,
      eventType: 'OAUTH_AUTH_ERROR',
      title: 'Sign-In Could Not Be Completed',
      message,
      error: message,
      fallbackHref: '/login',
    })
  );
}

// GET /api/auth/google/url (preferred popup-based flow for iframe & desktop compatibility)
router.get('/google/url', (req, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    return res.status(400).json({
      error: 'Google Sign-In is temporarily unavailable. Please sign in with your email and password.',
    });
  }
  const { state, nonce } = createOAuthState({ mode: 'popup', purpose: 'google_auth' });
  setOAuthStateNonceCookie(req, res, nonce);
  return res.json({ url: buildGoogleAuthUrl(state) });
});

// GET /api/auth/google (direct redirect fallback when navigated outside an iframe)
router.get('/google', (req, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    return res.redirect('/login?oauth_error=google_not_configured');
  }
  const { state, nonce } = createOAuthState({ mode: 'redirect', purpose: 'google_auth' });
  setOAuthStateNonceCookie(req, res, nonce);
  return res.redirect(buildGoogleAuthUrl(state));
});

// GET /api/auth/google/callback (supports both with and without trailing slash)
router.get(['/google/callback', '/google/callback/'], async (req, res) => {
  let callbackMode: OAuthMode = 'popup';
  try {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const cookieNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
    clearOAuthStateNonceCookie(req, res);

    const stateCheck = consumeOAuthState(state, cookieNonce, 'google_auth');
    if (!stateCheck.valid) {
      callbackMode = stateCheck.mode;
      const errMsg =
        stateCheck.reason === 'missing_cookie'
          ? 'Browser cookies are required to complete Google Sign-In. Please allow cookies for this site or open Traffic Pilot in a new tab.'
          : 'Your Google sign-in session expired or did not match. Please try again.';
      return sendAuthCallbackError(res, callbackMode, 400, stateCheck.reason, errMsg);
    }

    callbackMode = stateCheck.entry.mode;

    if (oauthError) {
      const msg =
        oauthError === 'access_denied'
          ? 'Google sign-in was cancelled.'
          : 'Google sign-in could not be completed. Please try again.';
      return sendAuthCallbackError(res, callbackMode, 400, oauthError, msg);
    }

    if (!code) {
      return sendAuthCallbackError(
        res,
        callbackMode,
        400,
        'missing_code',
        'Google did not finish signing you in. Please try again.'
      );
    }

    if (!isDbConnected()) {
      await ensureDatabaseConnected(false);
    }
    if (!isDbConnected()) {
      return sendAuthCallbackError(
        res,
        callbackMode,
        500,
        'database_unavailable',
        'Our service is temporarily unavailable while reconnecting. Please try again in a moment.'
      );
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: env.googleRedirectUri,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      const errBody = await tokenRes.text().catch(() => '');
      console.error('[Google OAuth] Token exchange failed:', tokenRes.status, errBody.slice(0, 200));
      return sendAuthCallbackError(
        res,
        callbackMode,
        400,
        'google_token_failed',
        'Google could not complete your sign-in right now. Please try again or sign in with your email and password.'
      );
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return sendAuthCallbackError(
        res,
        callbackMode,
        400,
        'google_token_missing',
        'Google did not return an access token. Please try again.'
      );
    }

    const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      return sendAuthCallbackError(
        res,
        callbackMode,
        400,
        'google_profile_failed',
        'Could not load your Google account profile. Please try again.'
      );
    }

    const profile = (await profileRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.sub || !profile.email) {
      return sendAuthCallbackError(
        res,
        callbackMode,
        400,
        'google_email_missing',
        'Your Google account did not share an email address.'
      );
    }

    const email = profile.email.toLowerCase();
    let user = await UserModel.findOne({ $or: [{ googleId: profile.sub }, { email }] });
    let isNewUser = false;

    if (!user) {
      isNewUser = true;
      user = await UserModel.create({
        name: sanitizeString(profile.name || email.split('@')[0], 120) || 'Traffic Pilot User',
        email,
        googleId: profile.sub,
        authProviders: ['google'],
        emailVerified: Boolean(profile.email_verified),
        role: env.adminEmail && email === env.adminEmail ? 'admin' : 'user',
        subscriptionPlan: 'free',
        accountStatus: 'active',
        lastLoginAt: new Date(),
      });
      await SubscriptionModel.create({
        userId: user._id,
        plan: 'free',
        status: 'active',
        monthlyAuditLimit: DEFAULT_PLANS.free.monthlyAuditLimit,
        auditsUsedThisMonth: 0,
      });
      await ActivityLogModel.create({
        userId: user._id,
        action: 'user_registered_google',
        category: 'auth',
        title: 'Account created with Google',
        details: 'Welcome to Traffic Pilot! Signed up via Google OAuth.',
        severity: 'success',
      });
    } else {
      if (user.accountStatus !== 'active') {
        return sendAuthCallbackError(
          res,
          callbackMode,
          403,
          'account_suspended',
          'This account has been suspended. Contact support.'
        );
      }
      if (!user.googleId) user.googleId = profile.sub;
      if (!user.authProviders.includes('google')) user.authProviders.push('google');
      if (profile.email_verified) user.emailVerified = true;
      if (env.adminEmail && email === env.adminEmail && user.role !== 'admin') {
        user.role = 'admin';
      }
      user.lastLoginAt = new Date();
      await user.save();

      await ActivityLogModel.create({
        userId: user._id,
        action: 'user_login_google',
        category: 'auth',
        title: 'Signed in with Google',
        details: 'Authenticated via Google OAuth.',
        severity: 'info',
      });
    }

    await createSessionForUser(req, res, String(user._id), true);

    if (callbackMode === 'redirect') {
      return res.redirect('/dashboard');
    }

    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: true,
        eventType: 'OAUTH_AUTH_SUCCESS',
        title: isNewUser ? 'Account Created with Google' : 'Google Sign-In Successful',
        message: 'You are signed in to Traffic Pilot. This window will close automatically.',
        fallbackHref: '/dashboard',
      })
    );
  } catch (err) {
    console.error('[Google OAuth] Error:', err);
    return sendAuthCallbackError(
      res,
      callbackMode,
      500,
      'google_callback_error',
      'An unexpected error occurred while completing Google Sign-In. Please try again.'
    );
  }
});

// GET /api/auth/apple/url
router.get('/apple/url', (req, res) => {
  if (!env.appleClientId || !env.appleTeamId || !env.appleKeyId || !env.applePrivateKey) {
    return res.status(400).json({
      error:
        'Apple Sign-In is temporarily unavailable. Please sign in with your email and password.',
    });
  }
  const { state, nonce } = createOAuthState({ mode: 'popup', purpose: 'apple_auth' });
  setOAuthStateNonceCookie(req, res, nonce);
  return res.json({ url: buildAppleAuthUrl(state) });
});

// GET /api/auth/apple
router.get('/apple', (req, res) => {
  if (!env.appleClientId || !env.appleTeamId || !env.appleKeyId || !env.applePrivateKey) {
    return res.redirect('/login?oauth_error=apple_not_configured');
  }
  const { state, nonce } = createOAuthState({ mode: 'redirect', purpose: 'apple_auth' });
  setOAuthStateNonceCookie(req, res, nonce);
  return res.redirect(buildAppleAuthUrl(state));
});

// POST /api/auth/apple/callback
router.post(
  ['/apple/callback', '/apple/callback/'],
  express.urlencoded({ extended: false }),
  async (req, res) => {
    let callbackMode: OAuthMode = 'popup';
    try {
      const code = String(req.body?.code || '');
      const state = String(req.body?.state || '');
      const oauthError = String(req.body?.error || '');
      const cookieNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
      clearOAuthStateNonceCookie(req, res);

      const stateCheck = consumeOAuthState(state, cookieNonce, 'apple_auth');
      if (!stateCheck.valid) {
        callbackMode = stateCheck.mode;
        return sendAuthCallbackError(
          res,
          callbackMode,
          400,
          stateCheck.reason,
          'Your Apple Sign-In session expired or did not match. Please try again.'
        );
      }

      callbackMode = stateCheck.entry.mode;

      if (oauthError || !code) {
        return sendAuthCallbackError(
          res,
          callbackMode,
          400,
          oauthError || 'missing_code',
          'Apple Sign-In was cancelled or did not return an authorization code.'
        );
      }

      if (!isDbConnected()) {
        await ensureDatabaseConnected(false);
      }
      if (!isDbConnected()) {
        return sendAuthCallbackError(
          res,
          callbackMode,
          500,
          'database_unavailable',
          'Database connection is temporarily unavailable. Please retry in a moment.'
        );
      }

      const clientSecret = signAppleClientSecret();
      const tokenRes = await fetch('https://appleid.apple.com/auth/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: env.appleClientId,
          client_secret: clientSecret,
          code,
          grant_type: 'authorization_code',
          redirect_uri: env.appleRedirectUri,
        }),
      });

      if (!tokenRes.ok) {
        return sendAuthCallbackError(
          res,
          callbackMode,
          400,
          'apple_token_failed',
          'Apple Sign-In verification failed. Please try again.'
        );
      }

      const tokenJson = (await tokenRes.json()) as { id_token?: string };
      if (!tokenJson.id_token) {
        return sendAuthCallbackError(
          res,
          callbackMode,
          400,
          'apple_id_token_missing',
          'Apple did not return an identity token.'
        );
      }

      const payloadPart = tokenJson.id_token.split('.')[1];
      const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as {
        sub: string;
        email?: string;
        email_verified?: string | boolean;
      };

      const email = (claims.email || `${claims.sub}@privaterelay.appleid.com`).toLowerCase();
      let user = await UserModel.findOne({ $or: [{ appleId: claims.sub }, { email }] });

      if (!user) {
        let fullName = email.split('@')[0];
        if (req.body?.user) {
          try {
            const parsedUser = JSON.parse(req.body.user) as {
              name?: { firstName?: string; lastName?: string };
            };
            const combined = `${parsedUser.name?.firstName || ''} ${parsedUser.name?.lastName || ''}`.trim();
            if (combined) fullName = combined;
          } catch {
            // ignore
          }
        }

        user = await UserModel.create({
          name: sanitizeString(fullName, 120) || 'Traffic Pilot User',
          email,
          appleId: claims.sub,
          authProviders: ['apple'],
          emailVerified: true,
          role: env.adminEmail && email === env.adminEmail ? 'admin' : 'user',
          subscriptionPlan: 'free',
          accountStatus: 'active',
          lastLoginAt: new Date(),
        });
        await SubscriptionModel.create({
          userId: user._id,
          plan: 'free',
          status: 'active',
          monthlyAuditLimit: DEFAULT_PLANS.free.monthlyAuditLimit,
          auditsUsedThisMonth: 0,
        });
      } else {
        if (user.accountStatus !== 'active') {
          return sendAuthCallbackError(
            res,
            callbackMode,
            403,
            'account_suspended',
            'This account has been suspended. Contact support.'
          );
        }
        if (!user.appleId) user.appleId = claims.sub;
        if (!user.authProviders.includes('apple')) user.authProviders.push('apple');
        user.lastLoginAt = new Date();
        await user.save();
      }

      await createSessionForUser(req, res, String(user._id), true);

      if (callbackMode === 'redirect') {
        return res.redirect('/dashboard');
      }

      return res.status(200).type('html').send(
        renderOAuthCallbackHtml({
          ok: true,
          eventType: 'OAUTH_AUTH_SUCCESS',
          title: 'Apple Sign-In Successful',
          message: 'You are signed in to Traffic Pilot. This window will close automatically.',
          fallbackHref: '/dashboard',
        })
      );
    } catch (err) {
      console.error('[Apple OAuth] Error:', err);
      return sendAuthCallbackError(
        res,
        callbackMode,
        500,
        'apple_callback_error',
        'An unexpected error occurred while completing Apple Sign-In.'
      );
    }
  }
);

export default router;

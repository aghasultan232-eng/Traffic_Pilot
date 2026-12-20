import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import {
  env,
  getDefaultPlans,
  getMissingRequiredEnvVars,
  getPublicConfigStatus,
} from '../config/env.ts';
import { connectMongoDB, getMongoError, isMongoConfigured, isMongoConnected } from '../config/db.ts';
import {
  AuditHistoryModel,
  CompetitorModel,
  ContactRequestModel,
  IntegrationModel,
  NotificationModel,
  UserModel,
  UserSubscriptionModel,
  WebsiteModel,
} from '../models/index.ts';
import {
  clearAuthCookie,
  extractAuthToken,
  loadAuthContext,
  rateLimit,
  requireAdmin,
  requireAuth,
  requireMongo,
  requirePremium,
  setAuthCookie,
  signAuthJwt,
  type AuthRequest,
} from '../middleware/auth.ts';
import {
  addUserNotification,
  buildContactLinks,
  canonicalizeEmail,
  computeQuotaStatus,
  ensureUserSubscription,
  isAdminEmail,
  isSubscriptionEffectivelyPremium,
  serializeUser,
} from '../services/access.ts';
import {
  buildInitialAuditSteps,
  generateRecommendationsForAudit,
  isAuditJobActive,
  requestAuditCancel,
  runAuditJob,
} from '../services/auditRunner.ts';
import {
  sendContactInquiryEmail,
  sendPasswordResetEmail,
  sendUpgradeRequestEmail,
} from '../services/email.ts';
import {
  exchangeGoogleCode,
  fetchGa4Report,
  fetchGoogleAnalyticsAccounts,
  fetchGoogleSearchConsoleSites,
  fetchGscReport,
  refreshGoogleAccessToken,
} from '../services/googleAnalytics.ts';
import { safeFetchPublicUrl, validatePublicWebsiteUrl } from '../services/ssrf.ts';
import {
  decryptSecrets,
  encryptSecrets,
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
  renderOAuthCallbackHtml,
  setOAuthStateNonceCookie,
} from '../utils/oauthPopup.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';
import * as cheerio from 'cheerio';

const router = express.Router();

function isValidObjectId(id: string): boolean {
  return mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(id)) === id;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 200;
}

function resolveBaseUrl(req: express.Request): string {
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  const proto =
    ((req.headers['x-forwarded-proto'] as string) || '').split(',')[0].trim() ||
    req.protocol ||
    'http';
  if (host) {
    return `${proto}://${host}`.replace(/\/+$/, '');
  }
  return env.appUrl;
}

function resolveCallbackBaseUrl(req: express.Request): string {
  if (process.env.GOOGLE_OAUTH_REDIRECT_URI?.trim()) {
    try {
      return new URL(process.env.GOOGLE_OAUTH_REDIRECT_URI.trim()).origin;
    } catch {
      // fall through
    }
  }
  if (process.env.APP_URL?.trim() && !process.env.APP_URL.includes('localhost')) {
    return env.appUrl;
  }
  return resolveBaseUrl(req);
}

function formatAuditDoc(doc: Record<string, unknown>, includeDetails = false) {
  const findings = Array.isArray(doc.findings) ? doc.findings : [];
  const recommendations = Array.isArray(doc.recommendations) ? doc.recommendations : [];
  const out: Record<string, unknown> = {
    _id: String(doc._id),
    userId: String(doc.userId),
    websiteId: String(doc.websiteId),
    domain: doc.domain,
    url: doc.url,
    overallScore: doc.overallScore ?? 0,
    seoScore: doc.seoScore ?? 0,
    technicalScore: doc.technicalScore ?? 0,
    performanceScore: doc.performanceScore ?? 0,
    contentScore: doc.contentScore ?? 0,
    mobileScore: doc.mobileScore ?? 0,
    scoreLabel: doc.scoreLabel || 'Pending',
    scoreBreakdown: doc.scoreBreakdown || {},
    crawlSummary: doc.crawlSummary || {},
    seoMetrics: doc.seoMetrics || {},
    performanceMetrics: doc.performanceMetrics || {},
    contentMetrics: doc.contentMetrics || {},
    mobileMetrics: doc.mobileMetrics || {},
    organicOpportunities: doc.organicOpportunities || {},
    pageSpeedData: doc.pageSpeedData || null,
    findingsCount: doc.findingsCount ?? findings.length,
    criticalCount: doc.criticalCount ?? 0,
    recommendationsCount: doc.recommendationsCount ?? recommendations.length,
    competitorData: Array.isArray(doc.competitorData) ? doc.competitorData : [],
    auditDate: doc.auditDate ? new Date(doc.auditDate as string).toISOString() : new Date().toISOString(),
    auditStatus: doc.auditStatus || 'queued',
    currentStep: doc.currentStep ?? 0,
    steps: Array.isArray(doc.steps) ? doc.steps : [],
    errorMessage: doc.errorMessage || null,
    aiAnalysisStatus: doc.aiAnalysisStatus || 'pending',
    isTrialAudit: Boolean(doc.isTrialAudit),
  };
  if (includeDetails) {
    out.findings = findings;
    out.recommendations = recommendations;
  }
  return out;
}

// ==================== HEALTH & PUBLIC CONFIG ====================
router.get('/health', async (_req, res) => {
  if (isMongoConfigured() && !isMongoConnected()) {
    await connectMongoDB().catch(() => false);
  }
  const connected = isMongoConnected();
  return res.json({
    ok: true,
    mongodbConfigured: isMongoConfigured(),
    mongodbConnected: connected,
    databaseConnected: connected,
    databaseError: connected ? null : getMongoError(),
    missingEnvVars: getMissingRequiredEnvVars(),
    config: getPublicConfigStatus(),
  });
});

router.get('/config/public', (_req, res) => {
  return res.json({
    freeTrialAuditLimit: env.freeTrialAuditLimit,
    mongodbConfigured: isMongoConfigured(),
    mongodbConnected: isMongoConnected(),
    adminEmailConfigured: Boolean(env.adminEmail),
    contact: buildContactLinks(),
    plans: Object.values(getDefaultPlans()),
  });
});

router.get('/billing/plans', (_req, res) => {
  return res.json({
    plans: Object.values(getDefaultPlans()),
    freeTrialAuditLimit: env.freeTrialAuditLimit,
    contact: buildContactLinks(),
  });
});

// ==================== AUTHENTICATION ====================
router.post(
  '/auth/signup',
  requireMongo,
  rateLimit('auth_signup', 8, 15 * 60 * 1000),
  async (req, res) => {
    try {
      const fullName = sanitizeString(req.body?.fullName || req.body?.name, 120);
      const email = sanitizeString(req.body?.email, 200).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!fullName || fullName.length < 2) {
        return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
      }
      if (password.length > 128) {
        return res.status(400).json({ error: 'Password is too long.' });
      }

      const canonical = canonicalizeEmail(email);
      const existing = await UserModel.findOne({
        $or: [{ email }, { canonicalEmail: canonical }],
      }).lean();

      if (existing) {
        return res.status(409).json({
          error: 'An account with this email already exists. Please sign in instead.',
          code: 'EMAIL_EXISTS',
        });
      }

      const passwordHash = await hashPassword(password);
      const role = isAdminEmail(email) ? 'admin' : 'user';
      const user = await UserModel.create({
        fullName,
        email,
        canonicalEmail: canonical,
        passwordHash,
        role,
        accountStatus: 'active',
        tokenVersion: 0,
        lastLoginAt: new Date(),
      });

      const sub = await UserSubscriptionModel.create({
        userId: user._id,
        status: 'free_trial',
        trialAuditLimit: env.freeTrialAuditLimit,
        premiumMonthlyLimit: 100,
        auditsUsed: 0,
      });

      await addUserNotification({
        userId: user._id,
        action: 'account_created',
        category: 'security',
        title: `Welcome to Traffic Pilot, ${fullName}`,
        details: `Your free trial includes ${env.freeTrialAuditLimit} SEO diagnostic audits.`,
        severity: 'success',
      });

      const token = signAuthJwt(user);
      setAuthCookie(req, res, token);

      const quota = await computeQuotaStatus(user, sub);
      return res.status(201).json({
        user: serializeUser(user, sub),
        quota,
        contact: buildContactLinks({
          email: user.email,
          fullName: user.fullName,
          userId: String(user._id),
          subscriptionStatus: sub.status,
        }),
      });
    } catch (err) {
      const code = (err as { code?: number })?.code;
      if (code === 11000) {
        return res.status(409).json({
          error: 'An account with this email already exists. Please sign in instead.',
        });
      }
      console.error('[Traffic Pilot Auth] Signup error:', err);
      return res.status(500).json({
        error: 'We could not create your account right now. Please try again.',
      });
    }
  }
);

router.post(
  '/auth/login',
  requireMongo,
  rateLimit('auth_login', 12, 15 * 60 * 1000),
  async (req, res) => {
    try {
      const email = sanitizeString(req.body?.email, 200).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!isValidEmail(email) || !password) {
        return res.status(400).json({ error: 'Please enter your email and password.' });
      }

      const user = await UserModel.findOne({ email });
      if (!user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const valid = await verifyPassword(password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      if (user.accountStatus === 'suspended' || user.accountStatus === 'revoked') {
        return res.status(403).json({
          error:
            user.accountStatus === 'revoked'
              ? 'Your account access has been revoked by the administrator. Please contact us via WhatsApp or Gmail.'
              : 'Your account is currently suspended. Please contact us via WhatsApp or Gmail.',
          code: 'ACCOUNT_DISABLED',
        });
      }

      const expectedRole = isAdminEmail(user.email) ? 'admin' : 'user';
      user.role = expectedRole;
      user.lastLoginAt = new Date();
      await user.save();

      const sub = await ensureUserSubscription(user._id);
      const token = signAuthJwt(user);
      setAuthCookie(req, res, token);

      const quota = await computeQuotaStatus(user, sub);
      return res.json({
        user: serializeUser(user, sub),
        quota,
        contact: buildContactLinks({
          email: user.email,
          fullName: user.fullName,
          userId: String(user._id),
          subscriptionStatus: sub.status,
        }),
      });
    } catch (err) {
      console.error('[Traffic Pilot Auth] Login error:', err);
      return res.status(500).json({
        error: 'Unable to sign you in right now. Please try again.',
      });
    }
  }
);

router.post('/auth/logout', async (req: AuthRequest, res) => {
  try {
    const token = extractAuthToken(req);
    if (token && isMongoConnected()) {
      const ctx = await loadAuthContext(req);
      if (ctx) {
        ctx.user.tokenVersion = (ctx.user.tokenVersion || 0) + 1;
        await ctx.user.save();
      }
    }
  } catch {
    // always clear cookie even if DB revocation fails
  }
  clearAuthCookie(req, res);
  return res.json({ success: true });
});

router.get('/auth/me', async (req: AuthRequest, res) => {
  if (!isMongoConfigured()) {
    return res.json({
      authenticated: false,
      user: null,
      quota: null,
      mongodbConfigured: false,
      mongodbConnected: false,
      contact: buildContactLinks(),
    });
  }

  if (!isMongoConnected()) {
    await connectMongoDB().catch(() => false);
  }

  const ctx = await loadAuthContext(req);
  if (!ctx) {
    return res.json({
      authenticated: false,
      user: null,
      quota: null,
      mongodbConfigured: true,
      mongodbConnected: isMongoConnected(),
      contact: buildContactLinks(),
    });
  }

  if (ctx.user.accountStatus !== 'active') {
    clearAuthCookie(req, res);
    return res.json({
      authenticated: false,
      user: null,
      quota: null,
      mongodbConfigured: true,
      mongodbConnected: true,
      contact: buildContactLinks(),
      disabledReason: ctx.user.accountStatus,
    });
  }

  const quota = await computeQuotaStatus(ctx.user, ctx.sub);
  return res.json({
    authenticated: true,
    user: serializeUser(ctx.user, ctx.sub),
    quota,
    mongodbConfigured: true,
    mongodbConnected: true,
    contact: buildContactLinks({
      email: ctx.user.email,
      fullName: ctx.user.fullName,
      userId: String(ctx.user._id),
      subscriptionStatus: ctx.sub.status,
    }),
  });
});

router.post(
  '/auth/forgot-password',
  requireMongo,
  rateLimit('auth_forgot', 5, 15 * 60 * 1000),
  async (req, res) => {
    try {
      const email = sanitizeString(req.body?.email, 200).toLowerCase();
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }

      const user = await UserModel.findOne({ email });
      if (user) {
        const rawToken = generateRandomToken(32);
        user.passwordResetTokenHash = hashToken(rawToken);
        user.passwordResetExpiresAt = new Date(Date.now() + 60 * 60 * 1000);
        await user.save();

        const resetUrl = `${resolveBaseUrl(req)}/reset-password?token=${encodeURIComponent(rawToken)}`;
        const mailRes = await sendPasswordResetEmail(user.email, user.fullName, resetUrl);
        if (!mailRes.sent) {
          console.warn('[Traffic Pilot Auth] Password reset email not sent:', mailRes.reason);
        }
      }

      return res.json({
        message:
          'If an account exists for that email address, we have sent password reset instructions. Please check your inbox and spam folder.',
      });
    } catch (err) {
      console.error('[Traffic Pilot Auth] Forgot password error:', err);
      return res.status(500).json({
        error: 'We could not process your password reset request right now. Please try again.',
      });
    }
  }
);

router.post(
  '/auth/reset-password',
  requireMongo,
  rateLimit('auth_reset', 8, 15 * 60 * 1000),
  async (req, res) => {
    try {
      const token = sanitizeString(req.body?.token, 200);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!token || token.length < 20) {
        return res.status(400).json({ error: 'Invalid or missing password reset token.' });
      }
      if (password.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }

      const tokenHash = hashToken(token);
      const user = await UserModel.findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
      });

      if (!user) {
        return res.status(400).json({
          error: 'This password reset link is invalid or has expired. Please request a new one.',
        });
      }

      user.passwordHash = await hashPassword(password);
      user.passwordResetTokenHash = null;
      user.passwordResetExpiresAt = null;
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      await user.save();

      clearAuthCookie(req, res);

      return res.json({
        message: 'Your password has been reset. You can now sign in with your new password.',
      });
    } catch (err) {
      console.error('[Traffic Pilot Auth] Reset password error:', err);
      return res.status(500).json({
        error: 'Could not reset your password right now. Please try again.',
      });
    }
  }
);

// ==================== PUBLIC CONTACT FORM ====================
router.post(
  '/contact',
  requireMongo,
  rateLimit('contact_submit', 8, 15 * 60 * 1000),
  async (req: AuthRequest, res) => {
    try {
      const name = sanitizeString(req.body?.name, 120);
      const email = sanitizeString(req.body?.email, 200).toLowerCase();
      const subject = sanitizeString(req.body?.subject, 200) || 'Support Inquiry';
      const company = sanitizeString(req.body?.company, 150);
      const websiteUrl = sanitizeString(req.body?.websiteUrl, 300);
      const purpose = sanitizeString(req.body?.purpose, 100) || 'General Support';
      const message = sanitizeString(req.body?.message, 4000);

      if (!name || name.length < 2) {
        return res.status(400).json({ error: 'Please enter your full name.' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (!message || message.length < 5) {
        return res.status(400).json({ error: 'Please enter your message.' });
      }

      const authCtx = await loadAuthContext(req).catch(() => null);
      const ipAddress =
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
        req.socket.remoteAddress ||
        '';

      const doc = await ContactRequestModel.create({
        userId: authCtx?.user._id || null,
        name,
        email,
        channel: 'contact_form',
        subject,
        company,
        websiteUrl,
        purpose,
        message,
        ipAddress: ipAddress.slice(0, 64),
        emailStatus: 'pending',
        status: 'new',
      });

      const recipient = env.contactEmail || env.adminEmail;
      if (recipient) {
        const mailRes = await sendContactInquiryEmail({
          to: recipient,
          inquiryId: String(doc._id).slice(-6),
          name,
          email,
          subject,
          purpose,
          company,
          websiteUrl,
          message,
          userId: authCtx ? String(authCtx.user._id) : null,
          accountEmail: authCtx?.user.email || null,
          submittedAt: doc.createdAt || new Date(),
        });
        doc.emailStatus = mailRes.sent ? 'sent' : 'failed';
        doc.emailError = mailRes.sent ? null : mailRes.reason || null;
        if (mailRes.sent) doc.emailSentAt = new Date();
        await doc.save();
      } else {
        doc.emailStatus = 'not_configured';
        await doc.save();
      }

      return res.status(201).json({
        inquiryId: String(doc._id).slice(-6),
        submittedAt: (doc.createdAt || new Date()).toISOString(),
        message: 'Your inquiry has been received. Our team at Traffic Pilot will respond within one business day.',
      });
    } catch (err) {
      console.error('[Traffic Pilot Contact] Error:', err);
      return res.status(500).json({
        error: 'We could not send your message right now. Please try again.',
      });
    }
  }
);

// ==================== MEMBERSHIP & MANUAL PAYMENT WORKFLOW ====================
router.get('/membership/status', requireAuth, async (req: AuthRequest, res) => {
  const user = req.authUser!;
  const sub = req.authSub!;
  const quota = await computeQuotaStatus(user, sub);
  return res.json({
    subscription: {
      status: quota.subscriptionStatus,
      plan: quota.plan,
      isPremium: quota.isPremium,
      auditsUsed: quota.auditsUsed,
      trialAuditLimit: sub.trialAuditLimit,
      monthlyAuditLimit: quota.monthlyAuditLimit,
      accessExpiresAt: quota.accessExpiresAt,
      paymentRequestedAt: quota.paymentRequestedAt,
    },
    quota,
    contact: buildContactLinks({
      email: user.email,
      fullName: user.fullName,
      userId: String(user._id),
      subscriptionStatus: quota.subscriptionStatus,
    }),
    plans: Object.values(getDefaultPlans(sub.trialAuditLimit)),
  });
});

router.post(
  '/membership/request-upgrade',
  requireAuth,
  rateLimit('membership_upgrade', 10, 15 * 60 * 1000),
  async (req: AuthRequest, res) => {
    const user = req.authUser!;
    const sub = req.authSub!;

    if (isSubscriptionEffectivelyPremium(sub)) {
      const quota = await computeQuotaStatus(user, sub);
      return res.json({
        alreadyPremium: true,
        message: 'Your account already has active Premium Access.',
        quota,
        contact: buildContactLinks({
          email: user.email,
          fullName: user.fullName,
          userId: String(user._id),
          subscriptionStatus: sub.status,
        }),
      });
    }

    const now = new Date();
    // Strictly set payment_pending — NEVER auto-activate premium!
    sub.status = 'payment_pending';
    sub.paymentRequestedAt = now;
    await sub.save();

    await ContactRequestModel.create({
      userId: user._id,
      name: user.fullName,
      email: user.email,
      channel: 'upgrade_request',
      subject: 'Request for Full Access - AI SEO Audit',
      purpose: 'Full Access Purchase',
      message: sanitizeString(req.body?.note, 1000) || `User requested Full Access upgrade (${user.email}).`,
      status: 'new',
    });

    await addUserNotification({
      userId: user._id,
      action: 'upgrade_requested',
      category: 'membership',
      title: 'Full Access request submitted (Payment Pending)',
      details:
        'Please contact the administrator via WhatsApp or Gmail to complete manual payment verification.',
      severity: 'info',
    });

    const recipient = env.contactEmail || env.adminEmail;
    if (recipient) {
      void sendUpgradeRequestEmail({
        to: recipient,
        userId: String(user._id),
        name: user.fullName,
        email: user.email,
        auditsUsed: sub.auditsUsed,
        trialAuditLimit: sub.trialAuditLimit,
        requestedAt: now,
      }).catch(() => null);
    }

    const quota = await computeQuotaStatus(user, sub);
    return res.json({
      subscriptionStatus: 'payment_pending',
      quota,
      contact: buildContactLinks({
        email: user.email,
        fullName: user.fullName,
        userId: String(user._id),
        subscriptionStatus: 'payment_pending',
      }),
      message:
        'Your status is now Payment Pending. Please contact the administrator via WhatsApp or Gmail below to receive payment details. Once verified, Full Access will be activated.',
    });
  }
);

router.post(
  '/membership/log-contact',
  requireAuth,
  rateLimit('log_contact', 20, 15 * 60 * 1000),
  async (req: AuthRequest, res) => {
    const channelRaw = sanitizeString(req.body?.channel, 20);
    const channel = channelRaw === 'whatsapp' ? 'whatsapp' : 'gmail';
    const user = req.authUser!;
    await ContactRequestModel.create({
      userId: user._id,
      name: user.fullName,
      email: user.email,
      channel,
      subject: 'Request for Full Access - AI SEO Audit',
      purpose: 'Manual Payment Contact',
      message: `User opened ${channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'} contact to inquire about full access.`,
      status: 'new',
    }).catch(() => null);
    return res.json({ ok: true });
  }
);

// ==================== WEBSITES (PROTECTED) ====================
router.get('/websites/active', requireAuth, async (req: AuthRequest, res) => {
  const site =
    (await WebsiteModel.findOne({ userId: req.authUser!._id, isActive: true }).lean()) ||
    (await WebsiteModel.findOne({ userId: req.authUser!._id }).sort({ createdAt: -1 }).lean());
  return res.json({ website: site || null });
});

router.post('/websites/connect', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawUrl = sanitizeString(req.body?.url, 500);
    let validation: Awaited<ReturnType<typeof validatePublicWebsiteUrl>>;
    try {
      validation = await validatePublicWebsiteUrl(rawUrl);
    } catch (e) {
      return res.status(400).json({ error: toUserFriendlyError(e, 'Please enter a valid website URL.', 'website') });
    }

    const userId = req.authUser!._id;
    await WebsiteModel.updateMany({ userId }, { $set: { isActive: false } });

    const existing = await WebsiteModel.findOne({ userId, domain: validation.domain });
    if (existing) {
      existing.url = validation.normalizedUrl;
      existing.isActive = true;
      await existing.save();
      return res.json({ website: existing.toObject() });
    }

    const created = await WebsiteModel.create({
      userId,
      domain: validation.domain,
      url: validation.normalizedUrl,
      websiteName: validation.domain,
      verificationStatus: 'pending',
      verificationMethod: 'dns_txt',
      verificationToken: `tp-verify-${crypto.randomBytes(8).toString('hex')}`,
      cmsPlatform: 'none',
      isActive: true,
    });

    await addUserNotification({
      userId,
      action: 'website_connected',
      category: 'website',
      title: `Connected ${validation.domain}`,
      details: 'Ready for live SEO diagnostic audits.',
      severity: 'info',
    });

    return res.status(201).json({ website: created.toObject() });
  } catch (err) {
    console.error('[Traffic Pilot Website] Connect error:', err);
    return res.status(500).json({ error: 'Unable to save this website right now.' });
  }
});

// ==================== AUDITS (PROTECTED + BACKEND QUOTA ENFORCED) ====================
router.post(
  '/audits/start',
  requireAuth,
  rateLimit('audit_start', 15, 10 * 60 * 1000),
  async (req: AuthRequest, res) => {
    try {
      const user = req.authUser!;
      const sub = req.authSub!;
      const rawUrl = sanitizeString(req.body?.url, 500);

      // Authoritative backend quota check BEFORE creating website or queuing audit
      const quotaBefore = await computeQuotaStatus(user, sub);
      if (quotaBefore.limitReached) {
        return res.status(402).json({
          error: quotaBefore.isPremium
            ? `You have reached your monthly limit of ${quotaBefore.monthlyAuditLimit} audits. Please contact support via WhatsApp or Gmail.`
            : `You have used all ${quotaBefore.monthlyAuditLimit} free trial SEO audits. Click "Get Full Access" and contact us via WhatsApp or Gmail to unlock Premium Access.`,
          code: 'AUDIT_LIMIT_REACHED',
          quota: quotaBefore,
        });
      }

      let validation: Awaited<ReturnType<typeof validatePublicWebsiteUrl>>;
      try {
        validation = await validatePublicWebsiteUrl(rawUrl);
      } catch (e) {
        return res.status(400).json({
          error: toUserFriendlyError(e, 'Please enter a valid public website URL.', 'audit'),
        });
      }

      await WebsiteModel.updateMany({ userId: user._id }, { $set: { isActive: false } });
      let website = await WebsiteModel.findOne({ userId: user._id, domain: validation.domain });
      if (!website) {
        website = await WebsiteModel.create({
          userId: user._id,
          domain: validation.domain,
          url: validation.normalizedUrl,
          websiteName: validation.domain,
          verificationStatus: 'pending',
          verificationMethod: 'dns_txt',
          verificationToken: `tp-verify-${crypto.randomBytes(8).toString('hex')}`,
          isActive: true,
        });
      } else {
        website.url = validation.normalizedUrl;
        website.isActive = true;
        await website.save();
      }

      // Double-check limit atomically immediately before inserting queued job
      const quotaCheck = await computeQuotaStatus(user, sub);
      if (quotaCheck.limitReached) {
        return res.status(402).json({
          error: `You have used all ${quotaCheck.monthlyAuditLimit} free trial SEO audits. Upgrade to continue auditing.`,
          code: 'AUDIT_LIMIT_REACHED',
          quota: quotaCheck,
        });
      }

      const audit = await AuditHistoryModel.create({
        userId: user._id,
        websiteId: website._id,
        domain: validation.domain,
        url: validation.normalizedUrl,
        scoreLabel: 'Pending',
        auditDate: new Date(),
        auditStatus: 'queued',
        currentStep: 0,
        steps: buildInitialAuditSteps(),
        isTrialAudit: !quotaCheck.isPremium,
      });

      setImmediate(() => {
        void runAuditJob({
          auditId: String(audit._id),
          websiteId: String(website._id),
          targetUrl: validation.normalizedUrl!,
          userId: String(user._id),
        });
      });

      return res.status(201).json({
        audit: formatAuditDoc(audit.toObject(), true),
        website: website.toObject(),
        quota: await computeQuotaStatus(user, sub),
      });
    } catch (err) {
      console.error('[Traffic Pilot Audit] Start error:', err);
      return res.status(500).json({ error: 'Unable to start the website audit right now.' });
    }
  }
);

router.get('/audits', requireAuth, async (req: AuthRequest, res) => {
  const docs = await AuditHistoryModel.find({ userId: req.authUser!._id })
    .sort({ auditDate: -1 })
    .limit(100)
    .lean();
  const isPremium = Boolean(req.isPremium);
  return res.json({
    audits: docs.map((d) => {
      const formatted = formatAuditDoc(d as Record<string, unknown>, false);
      if (!isPremium) formatted.competitorData = [];
      return formatted;
    }),
  });
});

router.get('/audits/latest', requireAuth, async (req: AuthRequest, res) => {
  const userId = req.authUser!._id;
  const docs = await AuditHistoryModel.find({ userId })
    .sort({ auditDate: -1 })
    .limit(2)
    .lean();
  if (!docs.length) {
    return res.json({
      audit: null,
      previousAudit: null,
      findings: [],
      recommendations: [],
    });
  }

  const latest = docs[0] as Record<string, unknown>;
  const prev = docs[1] as Record<string, unknown> | undefined;
  const isPremium = Boolean(req.isPremium);
  const formattedLatest = formatAuditDoc(latest, false);
  if (!isPremium) formattedLatest.competitorData = [];

  return res.json({
    audit: formattedLatest,
    previousAudit: prev ? formatAuditDoc(prev, false) : null,
    findings: Array.isArray(latest.findings) ? latest.findings : [],
    recommendations: isPremium && Array.isArray(latest.recommendations) ? latest.recommendations : [],
  });
});

router.get('/audits/compare', requireAuth, async (req: AuthRequest, res) => {
  const aId = sanitizeString(req.query?.a, 40);
  const bId = sanitizeString(req.query?.b, 40);
  if (!isValidObjectId(aId) || !isValidObjectId(bId)) {
    return res.status(400).json({ error: 'Please select two valid audits to compare.' });
  }
  const userId = req.authUser!._id;
  const [auditA, auditB] = await Promise.all([
    AuditHistoryModel.findOne({ _id: aId, userId }).lean(),
    AuditHistoryModel.findOne({ _id: bId, userId }).lean(),
  ]);
  if (!auditA || !auditB) {
    return res.status(404).json({ error: 'Selected audits were not found.' });
  }
  return res.json({
    auditA: formatAuditDoc(auditA as Record<string, unknown>, false),
    auditB: formatAuditDoc(auditB as Record<string, unknown>, false),
  });
});

router.get('/audits/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'Audit not found.' });
  }
  const doc = await AuditHistoryModel.findOne({ _id: id, userId: req.authUser!._id }).lean();
  if (!doc) {
    return res.status(404).json({ error: 'Audit not found.' });
  }
  const d = doc as Record<string, unknown>;
  const isPremium = Boolean(req.isPremium);
  const formatted = formatAuditDoc(d, false);
  if (!isPremium) formatted.competitorData = [];

  return res.json({
    audit: formatted,
    findings: Array.isArray(d.findings) ? d.findings : [],
    recommendations: isPremium && Array.isArray(d.recommendations) ? d.recommendations : [],
    isRunning: isAuditJobActive(id),
  });
});

router.post('/audits/:id/generate-recommendations', requireAuth, requirePremium, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'Audit not found.' });
  }
  try {
    const result = await generateRecommendationsForAudit({
      auditId: id,
      userId: String(req.authUser!._id),
    });
    return res.json({
      audit: formatAuditDoc(result.audit as Record<string, unknown>, false),
      recommendations: result.recommendations,
    });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(err, 'Could not generate AI recommendations right now.', 'audit'),
    });
  }
});

router.post('/audits/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'Audit not found.' });
  }
  const audit = await AuditHistoryModel.findOne({ _id: id, userId: req.authUser!._id });
  if (!audit) {
    return res.status(404).json({ error: 'Audit not found.' });
  }
  requestAuditCancel(id);
  audit.auditStatus = 'failed';
  audit.errorMessage = 'Audit cancelled by user.';
  await audit.save();
  return res.json({ audit: formatAuditDoc(audit.toObject(), false) });
});

router.patch('/recommendations/:id', requireAuth, requirePremium, async (req: AuthRequest, res) => {
  const recId = sanitizeString(req.params.id, 60);
  const status = sanitizeString(req.body?.status, 20);
  if (!['open', 'applied', 'ignored'].includes(status)) {
    return res.status(400).json({ error: 'Invalid recommendation status.' });
  }
  const audit = await AuditHistoryModel.findOne({
    userId: req.authUser!._id,
    'recommendations._id': recId,
  });
  if (!audit) {
    return res.status(404).json({ error: 'Recommendation not found.' });
  }
  const recs = Array.isArray(audit.recommendations) ? audit.recommendations : [];
  let updated: Record<string, unknown> | null = null;
  for (const r of recs) {
    const rec = r as Record<string, unknown>;
    if (String(rec._id) === recId) {
      rec.status = status;
      rec.updatedAt = new Date().toISOString();
      updated = rec;
      break;
    }
  }
  audit.markModified('recommendations');
  await audit.save();
  return res.json({ recommendation: updated });
});

// ==================== COMPETITORS (PREMIUM ONLY) ====================
router.get('/competitors', requireAuth, async (req: AuthRequest, res) => {
  if (!req.isPremium) {
    return res.json({ competitors: [], locked: true, requiresPaidPlan: true });
  }
  const list = await CompetitorModel.find({ userId: req.authUser!._id })
    .sort({ createdAt: -1 })
    .lean();
  return res.json({ competitors: list, locked: false, requiresPaidPlan: false });
});

router.post('/competitors/add', requireAuth, requirePremium, async (req: AuthRequest, res) => {
  try {
    const rawDomain = sanitizeString(req.body?.domain, 250);
    let validation: Awaited<ReturnType<typeof validatePublicWebsiteUrl>>;
    try {
      validation = await validatePublicWebsiteUrl(
        rawDomain.startsWith('http') ? rawDomain : `https://${rawDomain}`
      );
    } catch (e) {
      return res.status(400).json({
        error: toUserFriendlyError(e, 'Please enter a valid competitor domain.', 'website'),
      });
    }

    const userId = req.authUser!._id;
    const site =
      (await WebsiteModel.findOne({ userId, isActive: true }).lean()) ||
      (await WebsiteModel.findOne({ userId }).sort({ createdAt: -1 }).lean());
    if (!site) {
      return res.status(400).json({ error: 'Please connect your website first.' });
    }

    let snapshot: Record<string, unknown> = { unreachable: true };
    try {
      const fetchRes = await safeFetchPublicUrl(validation.normalizedUrl, { timeoutMs: 8000 });
      const $ = cheerio.load(fetchRes.bodyText || '');
      snapshot = {
        statusCode: fetchRes.status,
        ttfbMs: fetchRes.ttfbMs,
        title: $('title').first().text().trim().slice(0, 140),
        h1: $('h1').first().text().trim().slice(0, 140),
        wordCount: $('body').text().trim().split(/\s+/).filter(Boolean).length,
      };
    } catch {
      snapshot = { unreachable: true };
    }

    const created = await CompetitorModel.create({
      userId,
      websiteId: site._id,
      domain: validation.domain,
      source: 'manual',
      estimatedOrganicTraffic: 'Not estimated',
      rankingKeywordsEstimate: 'Not estimated',
      topPages: [],
      contentTopics: [],
      keywordGaps: [],
      backlinkOpportunities: [],
      strategyComparison: 'Manual competitor benchmark added.',
      publicSnapshot: snapshot,
      isEstimate: true,
    });

    return res.status(201).json({ competitor: created.toObject() });
  } catch (err) {
    console.error('[Traffic Pilot Competitors] Add error:', err);
    return res.status(500).json({ error: 'Unable to add competitor right now.' });
  }
});

router.delete('/competitors/:id', requireAuth, requirePremium, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'Competitor not found.' });
  }
  await CompetitorModel.deleteOne({ _id: id, userId: req.authUser!._id });
  return res.json({ deleted: true });
});

// ==================== GOOGLE INTEGRATIONS (PROTECTED, USER-SCOPED) ====================
router.get('/integrations', requireAuth, async (req: AuthRequest, res) => {
  const items = await IntegrationModel.find({ userId: req.authUser!._id })
    .select('-encryptedCredentials')
    .lean();
  return res.json({
    integrations: items,
    googleConfigured: Boolean(env.googleClientId && env.googleClientSecret),
  });
});

router.get('/integrations/google/connect', requireAuth, (req: AuthRequest, res) => {
  if (!env.googleClientId || !env.googleClientSecret) {
    return res.status(400).json({
      error: 'Google Search Console / GA4 OAuth is not configured on this server yet.',
    });
  }
  const provider =
    req.query.provider === 'google_analytics_4' ? 'google_analytics_4' : 'google_search_console';
  const callbackUrl = `${resolveCallbackBaseUrl(req)}/api/integrations/google/callback`;
  const { state, nonce } = createOAuthState({
    mode: req.query.mode === 'redirect' ? 'redirect' : 'popup',
    purpose: 'google_integration',
    userId: String(req.authUser!._id),
    provider,
  });
  setOAuthStateNonceCookie(req, res, nonce);

  const scopes =
    provider === 'google_analytics_4'
      ? ['https://www.googleapis.com/auth/analytics.readonly']
      : ['https://www.googleapis.com/auth/webmasters.readonly'];

  const params = new URLSearchParams({
    client_id: env.googleClientId,
    redirect_uri: callbackUrl,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    scope: scopes.join(' '),
    state,
  });
  return res.json({ authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

router.get(['/integrations/google/callback', '/integrations/google/callback/'], async (req, res) => {
  const code = sanitizeString(req.query.code, 2000);
  const stateStr = sanitizeString(req.query.state, 2000);
  const errParam = sanitizeString(req.query.error, 200);
  const cookieNonce =
    typeof req.cookies?.[OAUTH_STATE_COOKIE] === 'string'
      ? req.cookies[OAUTH_STATE_COOKIE]
      : undefined;

  if (errParam) {
    clearOAuthStateNonceCookie(req, res);
    return res.status(400).send(
      renderOAuthCallbackHtml({
        ok: false,
        eventType: 'OAUTH_INTEGRATION_ERROR',
        title: 'Google Connection Cancelled',
        message: 'Google did not authorize access. You can close this window and try again.',
        error: errParam,
        fallbackHref: '/dashboard/integrations',
      })
    );
  }

  const check = consumeOAuthState(stateStr, cookieNonce, 'google_integration');
  clearOAuthStateNonceCookie(req, res);
  if (!check.valid || !code || !check.entry.userId || !isValidObjectId(check.entry.userId)) {
    return res.status(400).send(
      renderOAuthCallbackHtml({
        ok: false,
        eventType: 'OAUTH_INTEGRATION_ERROR',
        title: 'Connection Session Expired',
        message: 'Your Google connection session expired. Please try again from Integrations.',
        error: 'invalid_state',
        fallbackHref: '/dashboard/integrations',
      })
    );
  }

  const provider =
    check.entry.provider === 'google_analytics_4' ? 'google_analytics_4' : 'google_search_console';
  const callbackUrl = `${resolveCallbackBaseUrl(req)}/api/integrations/google/callback`;

  try {
    if (!isMongoConnected()) await connectMongoDB();
    const tokens = await exchangeGoogleCode({ code, redirectUri: callbackUrl });
    const encrypted = encryptSecrets(tokens as unknown as Record<string, unknown>);

    let metadata: Record<string, unknown> = {};
    if (tokens.access_token) {
      if (provider === 'google_search_console') {
        const sites = await fetchGoogleSearchConsoleSites(tokens.access_token).catch(() => []);
        metadata = { sites, selectedSite: sites[0] || null };
      } else {
        const properties = await fetchGoogleAnalyticsAccounts(tokens.access_token).catch(() => []);
        metadata = { properties, selectedProperty: properties[0] || null };
      }
    }

    await IntegrationModel.findOneAndUpdate(
      { userId: check.entry.userId, provider },
      {
        $set: {
          status: 'connected',
          encryptedCredentials: encrypted,
          metadata,
          lastVerifiedAt: new Date(),
          lastError: null,
        },
      },
      { upsert: true, new: true }
    );

    return res.send(
      renderOAuthCallbackHtml({
        ok: true,
        eventType: 'OAUTH_INTEGRATION_SUCCESS',
        title: 'Google Account Connected',
        message: 'Your Google account is now connected to Traffic Pilot.',
        provider,
        fallbackHref: '/dashboard/integrations',
      })
    );
  } catch (err) {
    console.error('[Traffic Pilot Google OAuth] Callback failed:', err);
    return res.status(500).send(
      renderOAuthCallbackHtml({
        ok: false,
        eventType: 'OAUTH_INTEGRATION_ERROR',
        title: 'Connection Failed',
        message: 'Could not finish connecting your Google account. Please try again.',
        error: 'exchange_failed',
        provider,
        fallbackHref: '/dashboard/integrations',
      })
    );
  }
});

router.post('/integrations/:provider/disconnect', requireAuth, async (req: AuthRequest, res) => {
  const provider = sanitizeString(req.params.provider, 40);
  if (!['google_search_console', 'google_analytics_4'].includes(provider)) {
    return res.status(400).json({ error: 'Unknown integration provider.' });
  }
  await IntegrationModel.findOneAndUpdate(
    { userId: req.authUser!._id, provider },
    { $set: { status: 'disconnected', encryptedCredentials: null, lastError: null } }
  );
  return res.json({ disconnected: true });
});

router.get('/traffic/analytics', requireAuth, async (req: AuthRequest, res) => {
  const days = Math.max(7, Math.min(90, Number(req.query.days || 28)));
  const endDate = new Date().toISOString().slice(0, 10);
  const startDate = new Date(Date.now() - days * 86400 * 1000).toISOString().slice(0, 10);
  const userId = req.authUser!._id;
  const [gscInt, ga4Int] = await Promise.all([
    IntegrationModel.findOne({ userId, provider: 'google_search_console', status: 'connected' }).lean(),
    IntegrationModel.findOne({ userId, provider: 'google_analytics_4', status: 'connected' }).lean(),
  ]);

  let gscData: Record<string, unknown> | null = null;
  let ga4Data: Record<string, unknown> | null = null;
  let gscError: string | null = null;
  let ga4Error: string | null = null;

  if (gscInt?.encryptedCredentials) {
    try {
      const creds = decryptSecrets<{ access_token?: string; refresh_token?: string }>(
        gscInt.encryptedCredentials
      );
      let accessToken = creds?.access_token || '';
      if (creds?.refresh_token) {
        const refreshed = await refreshGoogleAccessToken(creds.refresh_token);
        if (refreshed?.access_token) accessToken = refreshed.access_token;
      }
      const meta = (gscInt.metadata || {}) as { selectedSite?: { siteUrl?: string } | string };
      const siteUrl =
        typeof meta.selectedSite === 'string' ? meta.selectedSite : meta.selectedSite?.siteUrl;
      if (accessToken && siteUrl) {
        gscData = (await fetchGscReport({ accessToken, siteUrl, startDate, endDate })) as unknown as Record<string, unknown>;
      }
    } catch (e) {
      gscError = toUserFriendlyError(e, 'Unable to load Google Search Console data.', 'integrations');
    }
  }

  if (ga4Int?.encryptedCredentials) {
    try {
      const creds = decryptSecrets<{ access_token?: string; refresh_token?: string }>(
        ga4Int.encryptedCredentials
      );
      let accessToken = creds?.access_token || '';
      if (creds?.refresh_token) {
        const refreshed = await refreshGoogleAccessToken(creds.refresh_token);
        if (refreshed?.access_token) accessToken = refreshed.access_token;
      }
      const meta = (ga4Int.metadata || {}) as { selectedProperty?: { propertyId?: string } | string };
      const propertyId =
        typeof meta.selectedProperty === 'string'
          ? meta.selectedProperty
          : meta.selectedProperty?.propertyId;
      if (accessToken && propertyId) {
        ga4Data = (await fetchGa4Report({ accessToken, propertyId, startDate, endDate })) as unknown as Record<string, unknown>;
      }
    } catch (e) {
      ga4Error = toUserFriendlyError(e, 'Unable to load Google Analytics 4 data.', 'integrations');
    }
  }

  return res.json({
    days,
    gscConnected: Boolean(gscInt),
    ga4Connected: Boolean(ga4Int),
    gscData,
    ga4Data,
    gscError,
    ga4Error,
  });
});

// ==================== NOTIFICATIONS & ACCOUNT PROFILE ====================
router.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  const list = await NotificationModel.find({ userId: req.authUser!._id })
    .sort({ createdAt: -1 })
    .limit(30)
    .lean();
  const unreadCount = list.filter((n) => !n.read).length;
  return res.json({ notifications: list, unreadCount });
});

router.post('/notifications/mark-read', requireAuth, async (req: AuthRequest, res) => {
  await NotificationModel.updateMany(
    { userId: req.authUser!._id, read: false },
    { $set: { read: true } }
  );
  return res.json({ success: true });
});

router.patch('/account/profile', requireAuth, async (req: AuthRequest, res) => {
  // Strictly allow ONLY fullName updates; ignore role, email, subscriptionStatus, auditsUsed, etc.
  const fullName = sanitizeString(req.body?.fullName || req.body?.name, 120);
  if (!fullName || fullName.length < 2) {
    return res.status(400).json({ error: 'Please enter a valid full name (at least 2 characters).' });
  }
  const user = req.authUser!;
  user.fullName = fullName;
  await user.save();
  return res.json({
    user: serializeUser(user, req.authSub!),
    message: 'Changes saved successfully.',
  });
});

// ==================== ADMIN DASHBOARD (STRICTLY ADMIN_EMAIL ONLY) ====================
router.get('/admin/overview', requireAdmin, async (_req: AuthRequest, res) => {
  const [users, subs, auditCounts, contactRequests] = await Promise.all([
    UserModel.find({}).select('-passwordHash -passwordResetTokenHash').sort({ createdAt: -1 }).lean(),
    UserSubscriptionModel.find({}).lean(),
    AuditHistoryModel.aggregate([
      { $match: { auditStatus: 'completed' } },
      { $group: { _id: '$userId', count: { $sum: 1 }, domains: { $addToSet: '$domain' } } },
    ]),
    ContactRequestModel.find({}).sort({ createdAt: -1 }).limit(100).lean(),
  ]);

  const subByUser = new Map<string, Record<string, unknown>>();
  for (const s of subs) {
    subByUser.set(String(s.userId), s as unknown as Record<string, unknown>);
  }

  const auditByUser = new Map<string, { count: number; domains: string[] }>();
  for (const a of auditCounts) {
    auditByUser.set(String(a._id), { count: a.count, domains: a.domains || [] });
  }

  let freeTrialUsers = 0;
  let paymentPendingUsers = 0;
  let premiumUsers = 0;

  const userRows = users.map((u) => {
    const id = String(u._id);
    const sub = subByUser.get(id);
    const auditInfo = auditByUser.get(id) || { count: 0, domains: [] };
    const statusRaw = String(sub?.status || 'free_trial');
    const expiresAt = sub?.accessExpiresAt ? new Date(sub.accessExpiresAt as string) : null;
    const isExpired = statusRaw === 'premium' && expiresAt && expiresAt.getTime() <= Date.now();
    const effectiveStatus = isExpired ? 'free_trial' : statusRaw;

    if (effectiveStatus === 'premium') premiumUsers += 1;
    else if (effectiveStatus === 'payment_pending') paymentPendingUsers += 1;
    else freeTrialUsers += 1;

    const auditsUsed = Math.max(Number(sub?.auditsUsed || 0), auditInfo.count);
    const auditLimit =
      effectiveStatus === 'premium'
        ? Number(sub?.premiumMonthlyLimit || 100)
        : Number(sub?.trialAuditLimit || env.freeTrialAuditLimit);

    return {
      id,
      fullName: u.fullName,
      email: u.email,
      role: isAdminEmail(String(u.email)) ? 'admin' : 'user',
      accountStatus: u.accountStatus || 'active',
      subscriptionStatus: effectiveStatus,
      auditsUsed,
      trialAuditLimit: Number(sub?.trialAuditLimit || env.freeTrialAuditLimit),
      auditLimit,
      auditsRemaining: Math.max(0, auditLimit - auditsUsed),
      auditedDomains: auditInfo.domains.slice(0, 10),
      accessExpiresAt: expiresAt ? expiresAt.toISOString() : null,
      paymentRequestedAt: sub?.paymentRequestedAt
        ? new Date(sub.paymentRequestedAt as string).toISOString()
        : null,
      activatedAt: sub?.activatedAt ? new Date(sub.activatedAt as string).toISOString() : null,
      adminNote: String(sub?.adminNote || ''),
      createdAt: u.createdAt ? new Date(u.createdAt as string).toISOString() : null,
      lastLoginAt: u.lastLoginAt ? new Date(u.lastLoginAt as string).toISOString() : null,
    };
  });

  return res.json({
    stats: {
      totalUsers: userRows.length,
      freeTrialUsers,
      paymentPendingUsers,
      premiumUsers,
      totalAuditsCompleted: userRows.reduce((s, r) => s + r.auditsUsed, 0),
      pendingContacts: contactRequests.filter((c) => c.status === 'new').length,
    },
    recentRegistrations: userRows.slice(0, 6),
    users: userRows,
    contactRequests: contactRequests.map((c) => ({
      _id: String(c._id),
      userId: c.userId ? String(c.userId) : null,
      name: c.name,
      email: c.email,
      channel: c.channel,
      subject: c.subject,
      purpose: c.purpose,
      message: c.message,
      status: c.status,
      createdAt: c.createdAt ? new Date(c.createdAt as string).toISOString() : null,
    })),
    configStatus: getPublicConfigStatus(),
  });
});

router.get('/admin/users/:id', requireAdmin, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const user = await UserModel.findById(id).select('-passwordHash -passwordResetTokenHash').lean();
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const [sub, audits, contacts] = await Promise.all([
    UserSubscriptionModel.findOne({ userId: id }).lean(),
    AuditHistoryModel.find({ userId: id })
      .select('domain url overallScore scoreLabel auditStatus auditDate findingsCount criticalCount isTrialAudit')
      .sort({ auditDate: -1 })
      .limit(25)
      .lean(),
    ContactRequestModel.find({ userId: id }).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  return res.json({
    user: {
      id: String(user._id),
      fullName: user.fullName,
      email: user.email,
      role: isAdminEmail(String(user.email)) ? 'admin' : 'user',
      accountStatus: user.accountStatus,
      createdAt: user.createdAt,
      lastLoginAt: user.lastLoginAt,
    },
    subscription: sub,
    audits: audits.map((a) => ({
      _id: String(a._id),
      domain: a.domain,
      url: a.url,
      overallScore: a.overallScore,
      scoreLabel: a.scoreLabel,
      auditStatus: a.auditStatus,
      auditDate: a.auditDate,
      findingsCount: a.findingsCount,
      criticalCount: a.criticalCount,
      isTrialAudit: a.isTrialAudit,
    })),
    contacts,
  });
});

router.post('/admin/users/:id/activate', requireAdmin, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const user = await UserModel.findById(id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }

  const expiresInDays = Number(req.body?.expiresInDays || 0);
  const accessExpiresAt =
    Number.isFinite(expiresInDays) && expiresInDays > 0
      ? new Date(Date.now() + Math.min(3650, Math.round(expiresInDays)) * 86400 * 1000)
      : null;
  const adminNote = sanitizeString(req.body?.adminNote, 400);

  const sub = await ensureUserSubscription(user._id);
  sub.status = 'premium';
  sub.activatedAt = new Date();
  sub.activatedBy = req.authUser!.email;
  sub.revokedAt = null;
  sub.accessExpiresAt = accessExpiresAt;
  if (adminNote) sub.adminNote = adminNote;
  await sub.save();

  await addUserNotification({
    userId: user._id,
    action: 'premium_activated',
    category: 'membership',
    title: 'Premium Access Activated',
    details: accessExpiresAt
      ? `Full access is active until ${accessExpiresAt.toLocaleDateString()}.`
      : 'Your administrator has activated full Premium Access.',
    severity: 'success',
  });

  return res.json({
    message: `Premium Access activated for ${user.email}.`,
    subscription: sub,
  });
});

router.post('/admin/users/:id/revoke', requireAdmin, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const user = await UserModel.findById(id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const sub = await ensureUserSubscription(user._id);
  sub.status = 'free_trial';
  sub.revokedAt = new Date();
  sub.accessExpiresAt = null;
  await sub.save();

  await addUserNotification({
    userId: user._id,
    action: 'premium_revoked',
    category: 'membership',
    title: 'Premium Access Revoked',
    details: 'Your account has been moved back to Free Trial status. Contact support if needed.',
    severity: 'warning',
  });

  return res.json({
    message: `Full Access revoked for ${user.email}.`,
    subscription: sub,
  });
});

router.post('/admin/users/:id/reset-trial', requireAdmin, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const user = await UserModel.findById(id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  const sub = await ensureUserSubscription(user._id);
  const completedCount = await AuditHistoryModel.countDocuments({
    userId: user._id,
    auditStatus: 'completed',
  });
  const newLimit = Number(req.body?.trialAuditLimit || 0);
  const creditsToGrant =
    Number.isFinite(newLimit) && newLimit >= 1 && newLimit <= 100
      ? Math.round(newLimit)
      : env.freeTrialAuditLimit;
  sub.trialAuditLimit = completedCount + creditsToGrant;
  sub.auditsUsed = completedCount;
  await sub.save();

  await addUserNotification({
    userId: user._id,
    action: 'trial_reset',
    category: 'admin',
    title: 'Trial Audit Credits Reset',
    details: `An administrator granted ${creditsToGrant} fresh trial audit credits.`,
    severity: 'info',
  });

  return res.json({
    message: `Reset trial credits for ${user.email} (${creditsToGrant} audits available).`,
    subscription: sub,
  });
});

router.patch('/admin/users/:id/status', requireAdmin, async (req: AuthRequest, res) => {
  const id = sanitizeString(req.params.id, 40);
  const nextStatus = sanitizeString(req.body?.accountStatus, 20);
  if (!isValidObjectId(id)) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (!['active', 'suspended', 'revoked'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Invalid account status.' });
  }
  if (String(req.authUser!._id) === id && nextStatus !== 'active') {
    return res.status(400).json({ error: 'You cannot disable your own administrator account.' });
  }

  const user = await UserModel.findById(id);
  if (!user) {
    return res.status(404).json({ error: 'User not found.' });
  }
  user.accountStatus = nextStatus as 'active' | 'suspended' | 'revoked';
  if (nextStatus !== 'active') {
    // Immediately invalidate all active sessions/JWTs for this user
    user.tokenVersion = (user.tokenVersion || 0) + 1;
  }
  await user.save();

  return res.json({
    message: `Account status for ${user.email} updated to ${nextStatus}.`,
    accountStatus: user.accountStatus,
  });
});

export default router;

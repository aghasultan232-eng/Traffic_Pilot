import express from 'express';
import Stripe from 'stripe';
import * as cheerio from 'cheerio';
import { DEFAULT_PLANS, env, getPublicConfigStatus } from '../config/env.ts';
import { ensureDatabaseConnected, getDbError, isDbConnected } from '../config/db.ts';
import {
  ActivityLogModel,
  AuditFindingModel,
  AuditModel,
  CompetitorModel,
  ContactInquiryModel,
  IntegrationModel,
  PlanConfigModel,
  RecommendationModel,
  SubscriptionModel,
  UserModel,
  WebsiteModel,
} from '../models/index.ts';
import {
  authenticate,
  optionalAuthenticate,
  rateLimit,
  requireAdmin,
  requireDb,
  type AuthenticatedRequest,
} from '../middleware/auth.ts';
import {
  buildInitialAuditSteps,
  generateRecommendationsForVerifiedAudit,
  isAuditJobActive,
  requestAuditCancel,
  runAuditJob,
} from '../services/auditRunner.ts';
import { fetchGoogleTrafficAnalytics } from '../services/googleAnalytics.ts';
import { sendContactInquiryEmail } from '../services/email.ts';
import { safeFetchPublicUrl, validatePublicWebsiteUrl } from '../services/ssrf.ts';
import {
  encryptSecrets,
  generateRandomToken,
  sanitizeString,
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

const router = express.Router();

function getStripeClient(): Stripe | null {
  if (!env.stripeSecretKey) return null;
  return new Stripe(env.stripeSecretKey);
}

// Public Health & Config Status (booleans only, never exposes secrets)
router.get('/health', async (req, res) => {
  if (!isDbConnected() && env.mongodbUri) {
    await ensureDatabaseConnected(req.query.retry === '1');
  }
  res.json({
    ok: true,
    databaseConnected: isDbConnected(),
    databaseError: isDbConnected() ? null : getDbError(),
    config: getPublicConfigStatus(),
    timestamp: new Date().toISOString(),
  });
});

// Public Plans list
router.get('/billing/plans', async (_req, res) => {
  try {
    if (isDbConnected()) {
      const customPlans = await PlanConfigModel.find().lean();
      if (customPlans.length > 0) {
        const merged = { ...DEFAULT_PLANS };
        for (const p of customPlans) {
          const id = p.planId as 'free' | 'pro' | 'business';
          if (merged[id]) {
            merged[id] = {
              id,
              name: p.name,
              priceMonthly: p.priceMonthly,
              monthlyAuditLimit: p.monthlyAuditLimit,
              maxCrawlPages: p.maxCrawlPages,
              competitorAnalysis: id === 'free' ? false : p.competitorAnalysis,
              aiRecommendationsLimit: id === 'free' ? 0 : p.aiRecommendationsLimit,
              pdfExport: p.pdfExport,
              oneClickOptimization: p.oneClickOptimization,
              priorityProcessing: p.priorityProcessing,
            };
          }
        }
        return res.json({ plans: Object.values(merged) });
      }
    }
    return res.json({ plans: Object.values(DEFAULT_PLANS) });
  } catch {
    return res.json({ plans: Object.values(DEFAULT_PLANS) });
  }
});

// Public & Authenticated Contact Support Endpoint
router.post(
  '/contact',
  requireDb,
  rateLimit('contact', 6, 15 * 60 * 1000),
  optionalAuthenticate,
  async (req: AuthenticatedRequest, res) => {
    try {
      // Honeypot & bot timing spam protection
      const honeypot = sanitizeString(req.body?.contactTrap || req.body?.websiteFax, 120);
      if (honeypot) {
        return res.status(400).json({ error: 'Unable to process inquiry.' });
      }

      const formLoadedAt = Number(req.body?.formLoadedAt || 0);
      if (Number.isFinite(formLoadedAt) && formLoadedAt > 0 && Date.now() - formLoadedAt < 1000) {
        return res.status(400).json({
          error: 'Please take a moment to review your inquiry before submitting.',
        });
      }

      const name = sanitizeString(req.body?.name, 120);
      const email = sanitizeString(req.body?.email, 180).toLowerCase();
      const subject = sanitizeString(req.body?.subject, 160);
      const company = sanitizeString(req.body?.company, 140);
      const rawWebsiteUrl = sanitizeString(req.body?.websiteUrl, 250);
      const purpose = sanitizeString(req.body?.purpose, 120) || 'Technical Support';
      const message = sanitizeString(req.body?.message, 3000);

      if (
        name.length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        subject.length < 3 ||
        !company ||
        !rawWebsiteUrl ||
        !purpose ||
        message.length < 10
      ) {
        return res.status(400).json({
          error:
            'All fields are required (Subject at least 3 characters, Message at least 10 characters, and a valid Email & Website URL).',
        });
      }

      // Guard against link-spam blasts
      const urlMatches = message.match(/https?:\/\//gi) || [];
      if (urlMatches.length > 6) {
        return res.status(400).json({
          error: 'Message contains too many links. Please keep your inquiry focused.',
        });
      }

      let normalizedWebsiteUrl = rawWebsiteUrl;
      if (!/^https?:\/\//i.test(normalizedWebsiteUrl)) {
        normalizedWebsiteUrl = `https://${normalizedWebsiteUrl}`;
      }
      try {
        const parsed = new URL(normalizedWebsiteUrl);
        if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname.includes('.')) {
          return res
            .status(400)
            .json({ error: 'Please enter a valid Website URL (e.g. https://example.com).' });
        }
        normalizedWebsiteUrl = parsed.toString();
      } catch {
        return res
          .status(400)
          .json({ error: 'Please enter a valid Website URL (e.g. https://example.com).' });
      }

      // Prevent accidental or automated duplicate flood within 2 minutes
      const recentDuplicate = await ContactInquiryModel.findOne({
        email,
        message,
        createdAt: { $gte: new Date(Date.now() - 120_000) },
      })
        .select('_id')
        .lean();

      if (recentDuplicate) {
        return res.status(429).json({
          error: 'This message was already submitted. Please wait a couple of minutes before sending again.',
        });
      }

      const submittedAt = new Date();
      const userId = req.user?.id || null;
      const accountEmail = req.user?.email || null;

      // Always persist inquiry in MongoDB first, even if email delivery fails
      const inquiry = await ContactInquiryModel.create({
        userId,
        accountEmail,
        name,
        email,
        subject,
        company,
        websiteUrl: normalizedWebsiteUrl,
        purpose,
        message,
        submittedAt,
        ipAddress: sanitizeString(req.ip || '', 64),
        emailStatus: 'pending',
      });

      const emailResult = await sendContactInquiryEmail({
        to: env.contactRecipientEmail,
        inquiryId: String(inquiry._id),
        name,
        email,
        subject,
        purpose,
        company,
        websiteUrl: normalizedWebsiteUrl,
        message,
        userId,
        accountEmail,
        submittedAt,
      });

      const smtpConfigured = Boolean(env.smtpHost && env.smtpUser && env.smtpPass);
      try {
        await ContactInquiryModel.updateOne(
          { _id: inquiry._id },
          {
            $set: {
              emailStatus: emailResult.sent
                ? 'sent'
                : smtpConfigured
                ? 'failed'
                : 'not_configured',
              emailError: emailResult.sent ? null : emailResult.reason || 'Delivery failed',
              emailSentAt: emailResult.sent ? new Date() : null,
            },
          }
        );
      } catch {
        // Non-fatal if status update fails
      }

      if (userId) {
        void ActivityLogModel.create({
          userId,
          action: 'support_inquiry_submitted',
          category: 'security',
          title: `Support inquiry submitted: ${subject}`,
          details: `Reference #${String(inquiry._id).slice(-6)} · Email forwarded: ${emailResult.sent ? 'Yes' : 'Queued/Saved'}`,
          severity: emailResult.sent ? 'info' : 'warning',
        }).catch(() => null);
      }

      return res.status(201).json({
        success: true,
        emailSent: emailResult.sent,
        inquiryId: String(inquiry._id),
        submittedAt: submittedAt.toISOString(),
        message: emailResult.sent
          ? `Your support inquiry (#${String(inquiry._id).slice(-6)}) has been sent to Traffic Pilot. Our team will reply within one business day.`
          : `Your support inquiry (#${String(inquiry._id).slice(-6)}) has been saved with Traffic Pilot. Our team has recorded your message.`,
      });
    } catch {
      return res.status(500).json({ error: 'Could not submit inquiry. Please try again.' });
    }
  }
);

async function getUserQuotaStatus(
  userId: string,
  fallbackPlan?: 'free' | 'pro' | 'business'
) {
  const userDoc = await UserModel.findById(userId).select('subscriptionPlan').lean();
  const resolvedPlan =
    (userDoc?.subscriptionPlan as 'free' | 'pro' | 'business') || fallbackPlan || 'free';

  const customPlan = await PlanConfigModel.findOne({ planId: resolvedPlan }).lean();
  const monthlyAuditLimit =
    customPlan?.monthlyAuditLimit ?? DEFAULT_PLANS[resolvedPlan].monthlyAuditLimit;

  let sub = await SubscriptionModel.findOne({ userId });
  if (!sub) {
    sub = await SubscriptionModel.create({
      userId,
      plan: resolvedPlan,
      status: 'active',
      monthlyAuditLimit,
      auditsUsedThisMonth: 0,
    });
  } else if (sub.plan !== resolvedPlan || sub.monthlyAuditLimit !== monthlyAuditLimit) {
    sub.plan = resolvedPlan;
    sub.monthlyAuditLimit = monthlyAuditLimit;
    await sub.save();
  }

  const staleThreshold = new Date(Date.now() - 180_000);
  const [completedAudits, inFlightAudits] = await Promise.all([
    AuditModel.find({ userId, auditStatus: 'completed' }).select('domain').lean(),
    AuditModel.countDocuments({
      userId,
      auditStatus: { $in: ['queued', 'running'] },
      updatedAt: { $gte: staleThreshold },
    }),
  ]);

  const auditedDomains = Array.from(
    new Set(
      completedAudits
        .map((a) => String(a.domain || '').trim().toLowerCase())
        .filter(Boolean)
    )
  );

  const rawUsed = Number(sub.auditsUsedThisMonth || 0);
  const auditsUsed =
    resolvedPlan === 'free' ? Math.max(rawUsed, auditedDomains.length) : rawUsed;
  const freePlanConsumed =
    resolvedPlan === 'free' &&
    (auditsUsed >= monthlyAuditLimit || auditedDomains.length >= monthlyAuditLimit);
  const limitReached = freePlanConsumed || auditsUsed + inFlightAudits >= monthlyAuditLimit;

  const subObj = sub.toObject ? sub.toObject() : sub;
  return {
    subscription: {
      ...subObj,
      auditsUsedThisMonth: auditsUsed,
      monthlyAuditLimit,
    },
    quota: {
      plan: resolvedPlan,
      auditsUsed,
      monthlyAuditLimit,
      auditsRemaining: Math.max(0, monthlyAuditLimit - auditsUsed),
      auditedWebsitesCount: auditedDomains.length,
      auditedDomains,
      inFlightAudits,
      limitReached,
      freePlanConsumed,
    },
  };
}

// ==================== WEBSITES (1 active website per user) ====================
router.get('/websites/active', authenticate, async (req: AuthenticatedRequest, res) => {
  const website = await WebsiteModel.findOne({ userId: req.user!.id, isActive: true }).lean();
  const previousWebsites = await WebsiteModel.find({ userId: req.user!.id, isActive: false })
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean();
  return res.json({ website, previousWebsites });
});

router.post('/websites/connect', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const rawUrl = sanitizeString(req.body?.url, 300);
    const validated = await validatePublicWebsiteUrl(rawUrl);

    const existingSame = await WebsiteModel.findOne({
      userId: req.user!.id,
      domain: validated.domain,
    });

    if (!existingSame) {
      const { quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
      if (quota.freePlanConsumed) {
        return res.status(403).json({
          error: `You have already consumed all ${quota.monthlyAuditLimit} free website audits on the Free plan. Please upgrade to a paid plan (Pro or Business) to add and audit another website.`,
          code: 'FREE_PLAN_LIMIT_REACHED',
          quota,
        });
      }
    }

    await WebsiteModel.updateMany(
      { userId: req.user!.id, isActive: true },
      { $set: { isActive: false } }
    );

    if (existingSame) {
      existingSame.isActive = true;
      existingSame.url = validated.normalizedUrl;
      await existingSame.save();
      await ActivityLogModel.create({
        userId: req.user!.id,
        action: 'website_switched',
        category: 'website',
        title: `Active website set to ${validated.domain}`,
        details: validated.normalizedUrl,
        severity: 'info',
      });
      return res.json({ website: existingSame });
    }

    const verificationToken = `tp-verify-${generateRandomToken(12)}`;
    const website = await WebsiteModel.create({
      userId: req.user!.id,
      domain: validated.domain,
      url: validated.normalizedUrl,
      websiteName: validated.domain,
      verificationStatus: 'pending',
      verificationMethod: 'html_meta',
      verificationToken,
      isActive: true,
    });

    await ActivityLogModel.create({
      userId: req.user!.id,
      action: 'website_connected',
      category: 'website',
      title: `Connected website ${validated.domain}`,
      details: `URL: ${validated.normalizedUrl} · Ready for read-only audit`,
      severity: 'info',
    });

    return res.status(201).json({ website });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'Please enter a valid website URL (example: https://yourbusiness.com).',
        'website'
      ),
    });
  }
});

router.post('/websites/verify', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error:
      'Website ownership verification is no longer required. Traffic Pilot operates strictly in read-only mode, and competitors and AI recommendations are gated by plan tier (Pro or Business).',
  });
});

// ==================== AUDITS ====================
router.post('/audits/start', authenticate, rateLimit('audit_start', 8, 10 * 60 * 1000), async (req: AuthenticatedRequest, res) => {
  try {
    const userId = req.user!.id;
    const requestedUrl = sanitizeString(req.body?.url, 300);

    // Check subscription & monthly/free-plan limit
    const { quota } = await getUserQuotaStatus(userId, req.user!.subscriptionPlan);

    if (quota.limitReached) {
      return res.status(403).json({
        error:
          quota.freePlanConsumed
            ? `You have consumed all ${quota.monthlyAuditLimit} free website audits on the Free plan. Please upgrade to a paid plan (Pro or Business) to audit another website.`
            : `Monthly audit limit (${quota.monthlyAuditLimit}) reached on your ${quota.plan.toUpperCase()} plan. Upgrade your subscription to run more audits.`,
        code: quota.freePlanConsumed ? 'FREE_PLAN_LIMIT_REACHED' : 'AUDIT_LIMIT_REACHED',
        quota,
      });
    }

    let website = await WebsiteModel.findOne({ userId, isActive: true });

    if (requestedUrl) {
      const validated = await validatePublicWebsiteUrl(requestedUrl);
      if (!website || website.domain !== validated.domain) {
        await WebsiteModel.updateMany({ userId, isActive: true }, { $set: { isActive: false } });
        const existingDomainSite = await WebsiteModel.findOne({ userId, domain: validated.domain });
        if (existingDomainSite) {
          existingDomainSite.isActive = true;
          existingDomainSite.url = validated.normalizedUrl;
          await existingDomainSite.save();
          website = existingDomainSite;
        } else {
          website = await WebsiteModel.create({
            userId,
            domain: validated.domain,
            url: validated.normalizedUrl,
            websiteName: validated.domain,
            verificationStatus: 'pending',
            verificationMethod: 'html_meta',
            verificationToken: `tp-verify-${generateRandomToken(12)}`,
            isActive: true,
          });
        }
      }
    }

    if (!website) {
      return res.status(400).json({ error: 'Please connect a website URL before running an audit.' });
    }

    // Mark any previously orphaned/stalled running audits for this website as failed
    await AuditModel.updateMany(
      { userId, websiteId: website._id, auditStatus: { $in: ['queued', 'running'] } },
      {
        $set: {
          auditStatus: 'failed',
          errorMessage: 'Superseded by a newer website audit.',
        },
      }
    );

    const audit = await AuditModel.create({
      userId,
      websiteId: website._id,
      domain: website.domain,
      url: website.url,
      auditStatus: 'queued',
      currentStep: 0,
      steps: buildInitialAuditSteps(),
      auditDate: new Date(),
    });

    // Run in background
    void runAuditJob({
      auditId: String(audit._id),
      userId,
      websiteId: String(website._id),
      targetUrl: website.url,
    });

    return res.status(202).json({ audit, website });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'We could not start your website audit right now. Please check your website URL and try again.',
        'audit'
      ),
    });
  }
});

router.get('/audits', authenticate, async (req: AuthenticatedRequest, res) => {
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 15)));
  const skip = (page - 1) * limit;

  const [audits, total] = await Promise.all([
    AuditModel.find({ userId: req.user!.id })
      .sort({ auditDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditModel.countDocuments({ userId: req.user!.id }),
  ]);

  return res.json({ audits, total, page, limit });
});

async function recoverIfStaleAudit<
  T extends {
    _id: unknown;
    auditStatus: string;
    currentStep?: number;
    updatedAt?: Date;
    auditDate?: Date;
    errorMessage?: string | null;
  },
>(audit: T | null): Promise<T | null> {
  if (!audit) return null;
  if (audit.auditStatus !== 'queued' && audit.auditStatus !== 'running') return audit;

  const id = String(audit._id);
  const lastTouch = new Date(audit.updatedAt || audit.auditDate || Date.now()).getTime();
  const ageMs = Date.now() - lastTouch;
  const active = isAuditJobActive(id);

  if ((!active && ageMs > 5000) || ageMs > 180_000) {
    const stepNum = Math.max(1, Number(audit.currentStep || 1));
    const msg = `Audit stopped at step ${stepNum} (${Math.round((stepNum / 10) * 100)}%) because the background task timed out or the server restarted. Click "Audit My Website" to run a fresh audit.`;
    await AuditModel.updateOne(
      { _id: audit._id, auditStatus: { $in: ['queued', 'running'] } },
      { $set: { auditStatus: 'failed', errorMessage: msg } }
    );
    return {
      ...audit,
      auditStatus: 'failed',
      errorMessage: msg,
    };
  }

  return audit;
}

router.get('/audits/latest', authenticate, async (req: AuthenticatedRequest, res) => {
  const [{ quota }, website] = await Promise.all([
    getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan),
    WebsiteModel.findOne({ userId: req.user!.id, isActive: true }).lean(),
  ]);
  const isPaidPlan = quota.plan !== 'free';

  const query: Record<string, unknown> = { userId: req.user!.id };
  if (website) query.websiteId = website._id;

  const latestRaw = await AuditModel.findOne(query).sort({ auditDate: -1 }).lean();
  const latest = await recoverIfStaleAudit(latestRaw);
  const previous = latest
    ? await AuditModel.findOne({
        ...query,
        _id: { $ne: latest._id },
        auditStatus: 'completed',
      })
        .sort({ auditDate: -1 })
        .lean()
    : null;

  if (!latest) {
    return res.json({
      audit: null,
      previousAudit: null,
      findings: [],
      recommendations: [],
    });
  }

  const [findings, recommendations] = await Promise.all([
    AuditFindingModel.find({ auditId: latest._id, userId: req.user!.id }).lean(),
    isPaidPlan
      ? RecommendationModel.find({ auditId: latest._id, userId: req.user!.id }).lean()
      : Promise.resolve([]),
  ]);

  const sanitizedAudit = isPaidPlan
    ? latest
    : {
        ...latest,
        competitorData: [],
        organicOpportunities: latest.organicOpportunities
          ? { ...latest.organicOpportunities, keywordOpportunities: [] }
          : latest.organicOpportunities,
      };

  return res.json({
    audit: sanitizedAudit,
    previousAudit: previous,
    findings,
    recommendations,
  });
});

router.get('/audits/compare', authenticate, async (req: AuthenticatedRequest, res) => {
  const idA = sanitizeString(req.query.a, 64);
  const idB = sanitizeString(req.query.b, 64);
  if (!idA || !idB) {
    return res.status(400).json({ error: 'Two audit IDs are required for comparison.' });
  }

  const [auditA, auditB] = await Promise.all([
    AuditModel.findOne({ _id: idA, userId: req.user!.id }).lean(),
    AuditModel.findOne({ _id: idB, userId: req.user!.id }).lean(),
  ]);

  if (!auditA || !auditB) {
    return res.status(404).json({ error: 'One or both audits were not found.' });
  }

  return res.json({ auditA, auditB });
});

router.get('/audits/:id', authenticate, async (req: AuthenticatedRequest, res) => {
  const [{ quota }, auditRaw] = await Promise.all([
    getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan),
    AuditModel.findOne({
      _id: req.params.id,
      userId: req.user!.id,
    }).lean(),
  ]);
  const audit = await recoverIfStaleAudit(auditRaw);
  if (!audit) return res.status(404).json({ error: 'Audit not found.' });

  const isPaidPlan = quota.plan !== 'free';

  const [findings, recommendations] = await Promise.all([
    AuditFindingModel.find({ auditId: audit._id, userId: req.user!.id }).lean(),
    isPaidPlan
      ? RecommendationModel.find({ auditId: audit._id, userId: req.user!.id }).lean()
      : Promise.resolve([]),
  ]);

  const sanitizedAudit = isPaidPlan
    ? audit
    : {
        ...audit,
        competitorData: [],
        organicOpportunities: audit.organicOpportunities
          ? { ...audit.organicOpportunities, keywordOpportunities: [] }
          : audit.organicOpportunities,
      };

  return res.json({
    audit: sanitizedAudit,
    findings,
    recommendations,
  });
});

router.post(
  '/audits/:id/generate-recommendations',
  authenticate,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
      if (quota.plan === 'free') {
        return res.status(403).json({
          error:
            'AI recommendations and competitor analysis are available on Paid plans (Pro and Business). Please upgrade your plan to unlock them.',
        });
      }

      const audit = await AuditModel.findOne({
        _id: req.params.id,
        userId: req.user!.id,
      }).lean();
      if (!audit) return res.status(404).json({ error: 'Audit not found.' });

      const result = await generateRecommendationsForVerifiedAudit({
        auditId: String(audit._id),
        userId: req.user!.id,
      });

      return res.json({
        audit: result.audit,
        recommendations: result.recommendations,
      });
    } catch (err) {
      return res.status(400).json({
        error: toUserFriendlyError(
          err,
          'We could not generate recommendations for this audit right now. Please try again in a moment.',
          'audit'
        ),
      });
    }
  }
);

router.post('/audits/:id/cancel', authenticate, async (req: AuthenticatedRequest, res) => {
  const audit = await AuditModel.findOne({
    _id: req.params.id,
    userId: req.user!.id,
  });
  if (!audit) return res.status(404).json({ error: 'Audit not found.' });

  if (audit.auditStatus === 'queued' || audit.auditStatus === 'running') {
    requestAuditCancel(String(audit._id));
    audit.auditStatus = 'failed';
    audit.errorMessage = 'Audit cancelled by user.';
    await audit.save();
  }

  return res.json({ audit });
});

router.patch('/recommendations/:id', authenticate, async (req: AuthenticatedRequest, res) => {
  const status = req.body?.status;
  if (!['open', 'applied', 'ignored'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status.' });
  }

  const { quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
  if (quota.plan === 'free') {
    return res.status(403).json({
      error: 'AI recommendations are available on Paid plans (Pro and Business).',
    });
  }

  const existing = await RecommendationModel.findOne({
    _id: req.params.id,
    userId: req.user!.id,
  }).lean();
  if (!existing) return res.status(404).json({ error: 'Recommendation not found.' });

  const rec = await RecommendationModel.findOneAndUpdate(
    { _id: req.params.id, userId: req.user!.id },
    { $set: { status } },
    { new: true }
  ).lean();

  return res.json({ recommendation: rec });
});

// ==================== COMPETITORS (PAID PLANS ONLY) ====================
router.get('/competitors', authenticate, async (req: AuthenticatedRequest, res) => {
  const { quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
  if (quota.plan === 'free') {
    return res.json({ competitors: [], requiresPaidPlan: true });
  }

  const website = await WebsiteModel.findOne({ userId: req.user!.id, isActive: true }).lean();
  if (!website) return res.json({ competitors: [], requiresPaidPlan: false });

  const competitors = await CompetitorModel.find({
    userId: req.user!.id,
    websiteId: website._id,
  })
    .sort({ createdAt: -1 })
    .lean();

  return res.json({ competitors, requiresPaidPlan: false });
});

router.post('/competitors/add', authenticate, async (req: AuthenticatedRequest, res) => {
  try {
    const { quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
    if (quota.plan === 'free') {
      return res.status(403).json({
        error:
          'Competitor analysis is available on Paid plans (Pro and Business). Please upgrade your plan to add and inspect competitors.',
      });
    }

    const website = await WebsiteModel.findOne({ userId: req.user!.id, isActive: true }).lean();
    if (!website) {
      return res.status(400).json({ error: 'Connect your active website before adding competitors.' });
    }

    const rawDomain = sanitizeString(req.body?.domain, 200);
    const validated = await validatePublicWebsiteUrl(rawDomain);
    if (validated.domain === website.domain) {
      return res.status(400).json({ error: 'Cannot add your own active website as a competitor.' });
    }

    // Fetch public homepage of competitor to inspect real public metadata
    let publicSnapshot: Record<string, unknown> = {};
    let topTopics: string[] = [];
    try {
      const fetchRes = await safeFetchPublicUrl(validated.normalizedUrl, { timeoutMs: 8000 });
      const $ = cheerio.load(fetchRes.bodyText);
      const title = $('title').first().text().trim();
      const h1 = $('h1').first().text().trim();
      const h2s = $('h2')
        .map((_, el) => $(el).text().trim())
        .get()
        .filter(Boolean)
        .slice(0, 6);
      const wordCount = $('body').text().replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).length;
      publicSnapshot = {
        statusCode: fetchRes.status,
        ttfbMs: fetchRes.ttfbMs,
        title,
        h1,
        wordCount,
      };
      topTopics = [h1, ...h2s].filter(Boolean);
    } catch {
      publicSnapshot = { unreachable: true };
    }

    const competitor = await CompetitorModel.create({
      userId: req.user!.id,
      websiteId: website._id,
      domain: validated.domain,
      source: 'manual',
      estimatedOrganicTraffic: 'Requires SEO Data Provider API',
      rankingKeywordsEstimate: 'Requires SEO Data Provider API',
      topPages: [validated.normalizedUrl],
      contentTopics: topTopics,
      keywordGaps: [],
      backlinkOpportunities: [],
      strategyComparison:
        typeof publicSnapshot.title === 'string' && publicSnapshot.title
          ? `Public homepage title: "${publicSnapshot.title}" (${publicSnapshot.wordCount || 0} words, ${publicSnapshot.ttfbMs || 0}ms TTFB).`
          : 'Competitor domain added manually for public tracking.',
      publicSnapshot,
      isEstimate: true,
    });

    return res.status(201).json({ competitor });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'We could not add that competitor website right now. Please check the URL and try again.',
        'website'
      ),
    });
  }
});

router.delete('/competitors/:id', authenticate, async (req: AuthenticatedRequest, res) => {
  await CompetitorModel.deleteOne({ _id: req.params.id, userId: req.user!.id });
  return res.json({ success: true });
});

// ==================== READ-ONLY GUARANTEE (NO AUTOMATED SITE EDITS) ====================
router.get('/optimizations', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.json({ jobs: [] });
});

router.post('/optimizations/preview', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error:
      'Automated website modifications are disabled. Traffic Pilot provides reports and recommendations for you to apply manually.',
  });
});

router.post('/optimizations/apply', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error:
      'Automated website modifications are disabled. Traffic Pilot never edits your website directly.',
  });
});

router.post('/optimizations/:id/rollback', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error: 'Automated website modifications are disabled.',
  });
});

// ==================== INTEGRATIONS & TRAFFIC ANALYTICS ====================
router.get('/integrations', authenticate, async (req: AuthenticatedRequest, res) => {
  const userIntegrations = await IntegrationModel.find({ userId: req.user!.id })
    .select('-encryptedCredentials')
    .lean();

  const configStatus = getPublicConfigStatus();

  return res.json({
    integrations: userIntegrations,
    googleOAuthConfigured: configStatus.googleOAuthConfigured,
  });
});

router.post('/integrations/wordpress', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error:
      'Direct CMS write integrations are disabled. Traffic Pilot is a read-only diagnostic and recommendation tool.',
  });
});

router.post('/integrations/shopify', authenticate, async (_req: AuthenticatedRequest, res) => {
  return res.status(410).json({
    error:
      'Direct CMS write integrations are disabled. Traffic Pilot is a read-only diagnostic and recommendation tool.',
  });
});

// Google Search Console & GA4 OAuth Connect
router.get('/integrations/google/connect', authenticate, (req: AuthenticatedRequest, res) => {
  const provider = req.query.provider as 'google_search_console' | 'google_analytics_4';
  if (!['google_search_console', 'google_analytics_4'].includes(provider)) {
    return res.status(400).json({ error: 'Invalid Google integration provider.' });
  }
  if (!env.googleClientId || !env.googleClientSecret) {
    return res.status(400).json({
      error: 'Google account connections are temporarily unavailable. Please try again later or contact support.',
      missingConfig: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
    });
  }

  const { state, nonce } = createOAuthState({
    mode: 'popup',
    purpose: 'google_integration',
    userId: req.user!.id,
    provider,
  });
  setOAuthStateNonceCookie(req, res, nonce);

  const scope =
    provider === 'google_search_console'
      ? 'https://www.googleapis.com/auth/webmasters.readonly'
      : 'https://www.googleapis.com/auth/analytics.readonly';

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', env.googleClientId);
  authUrl.searchParams.set('redirect_uri', `${env.appUrl}/api/integrations/google/callback`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', scope);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);

  return res.json({ authUrl: authUrl.toString() });
});

router.get(['/integrations/google/callback', '/integrations/google/callback/'], async (req, res) => {
  const sendIntError = (status: 400 | 500, message: string, provider?: string) =>
    res.status(status).type('html').send(
      renderOAuthCallbackHtml({
        ok: false,
        eventType: 'OAUTH_INTEGRATION_ERROR',
        title: 'Google Integration Failed',
        message,
        error: message,
        provider,
        fallbackHref: '/dashboard/integrations',
      })
    );

  try {
    const oauthError = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const cookieNonce = req.cookies?.[OAUTH_STATE_COOKIE] as string | undefined;
    clearOAuthStateNonceCookie(req, res);

    const stateCheck = consumeOAuthState(state, cookieNonce, 'google_integration');
    if (!stateCheck.valid || !stateCheck.entry.userId || !stateCheck.entry.provider) {
      const msg =
        !stateCheck.valid && stateCheck.reason === 'missing_cookie'
          ? 'Browser cookies are required to finish connecting Google. Please allow cookies for this site or open Traffic Pilot in a new tab.'
          : 'Your Google authorization session expired or did not match. Please try again.';
      return sendIntError(400, msg);
    }

    const { userId, provider } = stateCheck.entry;

    if (oauthError) {
      return sendIntError(
        400,
        oauthError === 'access_denied'
          ? 'Google authorization was cancelled.'
          : 'Google could not connect your account. Please try again.',
        provider
      );
    }

    if (!code) {
      return sendIntError(400, 'Google did not complete the connection. Please try again.', provider);
    }

    if (!isDbConnected()) {
      await ensureDatabaseConnected(false);
    }
    if (!isDbConnected()) {
      return sendIntError(
        500,
        'Our service is temporarily unavailable while reconnecting. Please try again in a moment.',
        provider
      );
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: env.googleClientId,
        client_secret: env.googleClientSecret,
        redirect_uri: `${env.appUrl}/api/integrations/google/callback`,
        grant_type: 'authorization_code',
      }),
    });

    if (!tokenRes.ok) {
      return sendIntError(
        400,
        'We could not finish connecting your Google account right now. Please try again in a moment.',
        provider
      );
    }

    const tokens = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
    };

    if (!tokens.access_token) {
      return sendIntError(400, 'We could not finish connecting your Google account. Please try again.', provider);
    }

    const encryptedCredentials = encryptSecrets({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Date.now() + (tokens.expires_in || 3600) * 1000,
      scope: tokens.scope,
    });

    await IntegrationModel.findOneAndUpdate(
      { userId, provider },
      {
        $set: {
          status: 'connected',
          encryptedCredentials,
          metadata: { scope: tokens.scope },
          lastVerifiedAt: new Date(),
          lastError: null,
        },
      },
      { upsert: true }
    );

    await ActivityLogModel.create({
      userId,
      action: 'google_integration_connected',
      category: 'integration',
      title: `Connected ${provider.replace(/_/g, ' ')}`,
      details: 'Authorized via Google OAuth 2.0',
      severity: 'success',
    });

    return res.status(200).type('html').send(
      renderOAuthCallbackHtml({
        ok: true,
        eventType: 'OAUTH_INTEGRATION_SUCCESS',
        title: 'Google Integration Connected',
        message: `Connected ${provider.replace(/_/g, ' ')}. This window will close automatically.`,
        provider,
        fallbackHref: '/dashboard/integrations',
      })
    );
  } catch (err) {
    console.error('[Google Integration OAuth] Error:', err);
    return sendIntError(500, 'An unexpected error occurred while connecting Google.');
  }
});

router.post('/integrations/:provider/disconnect', authenticate, async (req: AuthenticatedRequest, res) => {
  const allowedProviders = [
    'google_search_console',
    'google_analytics_4',
    'wordpress',
    'shopify',
    'pagespeed_insights',
    'seo_provider',
  ];
  if (!allowedProviders.includes(req.params.provider)) {
    return res.status(400).json({ error: 'Invalid integration provider.' });
  }
  await IntegrationModel.findOneAndUpdate(
    { userId: req.user!.id, provider: req.params.provider },
    { $set: { status: 'disconnected', encryptedCredentials: null, lastError: null } }
  );
  await ActivityLogModel.create({
    userId: req.user!.id,
    action: 'integration_disconnected',
    category: 'integration',
    title: `Disconnected ${req.params.provider.replace(/_/g, ' ')}`,
    details: 'User disconnected integration credentials.',
    severity: 'warning',
  });
  return res.json({ success: true });
});

router.get('/traffic/analytics', authenticate, async (req: AuthenticatedRequest, res) => {
  const days = Number(req.query.days || 28);
  const customStart = sanitizeString(req.query.startDate, 20);
  const customEnd = sanitizeString(req.query.endDate, 20);

  const endDate = customEnd || new Date().toISOString().slice(0, 10);
  const startDate =
    customStart || new Date(Date.now() - Math.max(1, days) * 86400 * 1000).toISOString().slice(0, 10);

  const website = await WebsiteModel.findOne({ userId: req.user!.id, isActive: true }).lean();
  const data = await fetchGoogleTrafficAnalytics({
    userId: req.user!.id,
    startDate,
    endDate,
    domain: website?.domain,
  });

  return res.json({ startDate, endDate, ...data });
});

// ==================== BILLING (STRIPE) ====================
function resolveClientAppUrl(req: express.Request): string {
  const originHeader = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(originHeader)) {
    return originHeader.replace(/\/+$/, '');
  }
  const forwardedHost =
    typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0].trim()
      : '';
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : 'https';
  if (forwardedHost && /^[a-z0-9.-]+(:\d+)?$/i.test(forwardedHost)) {
    return `${forwardedProto === 'http' ? 'http' : 'https'}://${forwardedHost}`;
  }
  return env.appUrl;
}

async function applyActivatedPlan(params: {
  userId: string;
  plan: 'pro' | 'business';
  stripeCustomerId: string;
  stripeSubscriptionId: string;
  details: string;
}) {
  const customPlan = await PlanConfigModel.findOne({ planId: params.plan }).lean();
  const limit = customPlan?.monthlyAuditLimit ?? DEFAULT_PLANS[params.plan].monthlyAuditLimit;

  await UserModel.updateOne(
    { _id: params.userId },
    {
      $set: {
        subscriptionPlan: params.plan,
        ...(params.stripeCustomerId ? { stripeCustomerId: params.stripeCustomerId } : {}),
      },
    }
  );
  await SubscriptionModel.findOneAndUpdate(
    { userId: params.userId },
    {
      $set: {
        plan: params.plan,
        status: 'active',
        stripeCustomerId: params.stripeCustomerId,
        stripeSubscriptionId: params.stripeSubscriptionId,
        monthlyAuditLimit: limit,
      },
    },
    { upsert: true }
  );

  await ActivityLogModel.create({
    userId: params.userId,
    action: 'subscription_upgraded',
    category: 'billing',
    title: `Upgraded to ${params.plan.toUpperCase()} plan`,
    details: params.details,
    severity: 'success',
  });
}

router.get('/billing/subscription', authenticate, async (req: AuthenticatedRequest, res) => {
  const { subscription, quota } = await getUserQuotaStatus(req.user!.id, req.user!.subscriptionPlan);
  return res.json({
    subscription,
    quota,
    stripeConfigured: Boolean(env.stripeSecretKey),
    stripePricesConfigured: Boolean(env.stripePricePro && env.stripePriceBusiness),
  });
});

router.post('/billing/checkout', authenticate, async (req: AuthenticatedRequest, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(400).json({
      error:
        'Online upgrades are temporarily unavailable right now. Please try again later or contact support.',
      missingConfig: [
        'STRIPE_SECRET_KEY',
        'STRIPE_PRICE_PRO_MONTHLY',
        'STRIPE_PRICE_BUSINESS_MONTHLY',
      ],
    });
  }

  const plan = req.body?.plan as 'pro' | 'business';
  if (!['pro', 'business'].includes(plan)) {
    return res.status(400).json({ error: 'Select a valid paid plan (Pro or Business).' });
  }

  try {
    const user = await UserModel.findById(req.user!.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    const ensureCustomer = async (forceNew = false): Promise<string> => {
      if (!forceNew && user.stripeCustomerId) {
        try {
          const existing = await stripe.customers.retrieve(user.stripeCustomerId);
          if (!('deleted' in existing && existing.deleted)) {
            return existing.id;
          }
        } catch {
          // Stale or different-mode Stripe customer ID; recreate cleanly below
        }
      }
      const customer = await stripe.customers.create({
        email: user.email,
        name: user.name,
        metadata: { userId: String(user._id) },
      });
      user.stripeCustomerId = customer.id;
      await user.save();
      return customer.id;
    };

    const customerId = await ensureCustomer(false);

    const configuredId = (
      plan === 'business' ? env.stripePriceBusiness : env.stripePricePro
    ).trim();
    let resolvedPriceId = '';

    if (configuredId.startsWith('price_')) {
      try {
        const retrieved = await stripe.prices.retrieve(configuredId);
        if (retrieved.active) {
          resolvedPriceId = retrieved.id;
        }
      } catch (priceErr) {
        console.warn(
          `[Traffic Pilot Billing] Configured price ${configuredId} unavailable in active Stripe mode:`,
          priceErr instanceof Error ? priceErr.message : priceErr
        );
      }
    } else if (configuredId.startsWith('prod_')) {
      try {
        const list = await stripe.prices.list({
          product: configuredId,
          active: true,
          type: 'recurring',
          limit: 1,
        });
        if (list.data[0]?.id) {
          resolvedPriceId = list.data[0].id;
        }
      } catch (prodErr) {
        console.warn(
          `[Traffic Pilot Billing] Configured product ${configuredId} lookup failed:`,
          prodErr instanceof Error ? prodErr.message : prodErr
        );
      }
    }

    const dbPlan = await PlanConfigModel.findOne({ planId: plan }).lean();
    const planDef = dbPlan || DEFAULT_PLANS[plan];

    const lineItem: Stripe.Checkout.SessionCreateParams.LineItem = resolvedPriceId
      ? { price: resolvedPriceId, quantity: 1 }
      : {
          price_data: {
            currency: 'usd',
            product_data: {
              name: `Traffic Pilot ${planDef.name} Plan`,
              description: `${planDef.monthlyAuditLimit} audits/month · Up to ${planDef.maxCrawlPages} pages/crawl`,
            },
            unit_amount: Math.max(100, Math.round(planDef.priceMonthly * 100)),
            recurring: { interval: 'month' },
          },
          quantity: 1,
        };

    const clientUrl = resolveClientAppUrl(req);
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      client_reference_id: String(user._id),
      mode: 'subscription',
      line_items: [lineItem],
      success_url: `${clientUrl}/dashboard/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/dashboard/billing?checkout=canceled`,
      metadata: { userId: String(user._id), plan },
      subscription_data: {
        metadata: { userId: String(user._id), plan },
      },
    });

    if (!session.url) {
      return res.status(500).json({
        error: 'We could not open the checkout page right now. Please try again in a moment.',
      });
    }

    return res.json({ checkoutUrl: session.url, sessionId: session.id });
  } catch (err) {
    console.error('[Traffic Pilot Billing] Checkout creation error:', err);
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'We could not open the checkout page right now. Please try again in a moment.',
        'billing'
      ),
    });
  }
});

router.post('/billing/confirm-session', authenticate, async (req: AuthenticatedRequest, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(400).json({
      error: 'Online billing is temporarily unavailable. Please contact support.',
    });
  }

  const sessionId = sanitizeString(req.body?.sessionId, 160);
  if (!sessionId || !sessionId.startsWith('cs_')) {
    return res.status(400).json({
      error: 'We could not verify this payment link. Please start your upgrade again from Billing.',
    });
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const sessionUserId = session.metadata?.userId || session.client_reference_id;
    if (sessionUserId !== req.user!.id) {
      return res.status(403).json({ error: 'This payment session belongs to a different account.' });
    }

    if (session.status !== 'complete' && session.payment_status !== 'paid') {
      return res.status(400).json({
        error: 'Your payment has not finished yet. Complete checkout first, then click Sync Plan Now.',
        status: session.status,
        paymentStatus: session.payment_status,
      });
    }

    const plan = (session.metadata?.plan as 'pro' | 'business') || 'pro';
    await applyActivatedPlan({
      userId: req.user!.id,
      plan: ['pro', 'business'].includes(plan) ? plan : 'pro',
      stripeCustomerId: String(session.customer || ''),
      stripeSubscriptionId: String(session.subscription || ''),
      details: `Confirmed Stripe checkout session ${session.id}.`,
    });

    const { subscription, quota } = await getUserQuotaStatus(req.user!.id, plan);
    return res.json({ confirmed: true, plan, subscription, quota });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'We could not verify your payment yet. If you just paid, please wait a few seconds and click Sync Plan Now.',
        'billing'
      ),
    });
  }
});

router.post('/billing/portal', authenticate, async (req: AuthenticatedRequest, res) => {
  const stripe = getStripeClient();
  if (!stripe) {
    return res.status(400).json({
      error: 'Billing management is temporarily unavailable. Please contact support.',
    });
  }

  try {
    const user = await UserModel.findById(req.user!.id);
    if (!user) return res.status(404).json({ error: 'Account not found.' });

    let customerId = user.stripeCustomerId;
    if (customerId) {
      try {
        const existing = await stripe.customers.retrieve(customerId);
        if ('deleted' in existing && existing.deleted) customerId = '';
      } catch {
        customerId = '';
      }
    }

    if (!customerId) {
      return res.status(400).json({
        error:
          'You do not have an active billing profile yet. Upgrade to a paid plan first to manage billing.',
      });
    }

    const clientUrl = resolveClientAppUrl(req);
    const portal = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${clientUrl}/dashboard/billing`,
    });
    return res.json({ portalUrl: portal.url });
  } catch (err) {
    return res.status(400).json({
      error: toUserFriendlyError(
        err,
        'We could not open your billing portal right now. Please try again later or contact support.',
        'billing'
      ),
    });
  }
});

export async function handleStripeWebhook(req: express.Request, res: express.Response) {
  const stripe = getStripeClient();
  if (!stripe || !env.stripeWebhookSecret) {
    return res.status(400).send('Stripe webhook secret not configured.');
  }

  const sig = req.headers['stripe-signature'];
  if (!sig || typeof sig !== 'string') {
    return res.status(400).send('Missing Stripe signature header.');
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(req.body, sig, env.stripeWebhookSecret);
  } catch (err) {
    return res
      .status(400)
      .send(`Webhook signature verification failed: ${err instanceof Error ? err.message : ''}`);
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const userId = session.metadata?.userId || session.client_reference_id;
    const plan = (session.metadata?.plan as 'pro' | 'business') || 'pro';
    if (userId) {
      await applyActivatedPlan({
        userId,
        plan: ['pro', 'business'].includes(plan) ? plan : 'pro',
        stripeCustomerId: String(session.customer || ''),
        stripeSubscriptionId: String(session.subscription || ''),
        details: 'Confirmed via Stripe webhook.',
      });
    }
  } else if (event.type === 'customer.subscription.updated') {
    const subObj = event.data.object as Stripe.Subscription;
    const sub = await SubscriptionModel.findOne({ stripeSubscriptionId: subObj.id });
    if (sub) {
      const mappedStatus =
        subObj.status === 'active' || subObj.status === 'trialing'
          ? 'active'
          : subObj.status === 'past_due'
          ? 'past_due'
          : subObj.status === 'canceled'
          ? 'canceled'
          : 'incomplete';
      sub.status = mappedStatus;
      if (mappedStatus === 'canceled') {
        sub.plan = 'free';
        sub.monthlyAuditLimit = DEFAULT_PLANS.free.monthlyAuditLimit;
        await UserModel.updateOne({ _id: sub.userId }, { $set: { subscriptionPlan: 'free' } });
      }
      await sub.save();
    }
  } else if (event.type === 'customer.subscription.deleted') {
    const subObj = event.data.object as Stripe.Subscription;
    const sub = await SubscriptionModel.findOne({ stripeSubscriptionId: subObj.id });
    if (sub) {
      sub.plan = 'free';
      sub.status = 'canceled';
      sub.monthlyAuditLimit = DEFAULT_PLANS.free.monthlyAuditLimit;
      await sub.save();
      await UserModel.updateOne({ _id: sub.userId }, { $set: { subscriptionPlan: 'free' } });
    }
  }

  return res.json({ received: true });
}

// ==================== NOTIFICATIONS & SETTINGS ====================
router.get('/notifications', authenticate, async (req: AuthenticatedRequest, res) => {
  const logs = await ActivityLogModel.find({ userId: req.user!.id })
    .sort({ createdAt: -1 })
    .limit(40)
    .lean();
  const unreadCount = logs.filter((l) => !l.read).length;
  return res.json({ notifications: logs, unreadCount });
});

router.post('/notifications/mark-read', authenticate, async (req: AuthenticatedRequest, res) => {
  await ActivityLogModel.updateMany(
    { userId: req.user!.id, read: false },
    { $set: { read: true } }
  );
  return res.json({ success: true });
});

router.patch('/account/profile', authenticate, async (req: AuthenticatedRequest, res) => {
  const name = sanitizeString(req.body?.name, 120);
  if (!name || name.length < 2) {
    return res.status(400).json({ error: 'Name must be at least 2 characters.' });
  }
  const user = await UserModel.findByIdAndUpdate(
    req.user!.id,
    { $set: { name } },
    { new: true }
  ).lean();
  return res.json({ user });
});

// ==================== ADMIN PANEL (Server-side RBAC) ====================
router.get('/admin/overview', authenticate, requireAdmin, async (_req, res) => {
  const [
    totalUsers,
    totalWebsites,
    totalAudits,
    runningAudits,
    failedAudits,
    paidSubscriptions,
    users,
    recentAudits,
    errorLogs,
    integrations,
    inquiries,
  ] = await Promise.all([
    UserModel.countDocuments(),
    WebsiteModel.countDocuments({ isActive: true }),
    AuditModel.countDocuments(),
    AuditModel.countDocuments({ auditStatus: { $in: ['queued', 'running'] } }),
    AuditModel.countDocuments({ auditStatus: 'failed' }),
    SubscriptionModel.countDocuments({ plan: { $in: ['pro', 'business'] }, status: 'active' }),
    UserModel.find().select('-passwordHash -emailVerificationTokenHash -passwordResetTokenHash').sort({ createdAt: -1 }).limit(50).lean(),
    AuditModel.find().sort({ auditDate: -1 }).limit(30).lean(),
    ActivityLogModel.find({ severity: 'error' }).sort({ createdAt: -1 }).limit(30).lean(),
    IntegrationModel.find().select('-encryptedCredentials').sort({ updatedAt: -1 }).limit(40).lean(),
    ContactInquiryModel.find().sort({ createdAt: -1 }).limit(25).lean(),
  ]);

  return res.json({
    metrics: {
      totalUsers,
      totalWebsites,
      totalAudits,
      runningAudits,
      failedAudits,
      paidSubscriptions,
    },
    users,
    recentAudits,
    errorLogs,
    integrations,
    inquiries,
    configStatus: getPublicConfigStatus(),
  });
});

router.patch('/admin/users/:id', authenticate, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const role = req.body?.role;
  const accountStatus = req.body?.accountStatus;
  const subscriptionPlan = req.body?.subscriptionPlan;
  const update: Record<string, unknown> = {};
  if (['user', 'admin'].includes(role)) update.role = role;
  if (['active', 'suspended'].includes(accountStatus)) update.accountStatus = accountStatus;
  if (['free', 'pro', 'business'].includes(subscriptionPlan)) {
    update.subscriptionPlan = subscriptionPlan;
    await SubscriptionModel.findOneAndUpdate(
      { userId: req.params.id },
      {
        $set: {
          plan: subscriptionPlan,
          monthlyAuditLimit: DEFAULT_PLANS[subscriptionPlan as 'free' | 'pro' | 'business'].monthlyAuditLimit,
        },
      },
      { upsert: true }
    );
  }

  const updated = await UserModel.findByIdAndUpdate(req.params.id, { $set: update }, { new: true })
    .select('-passwordHash')
    .lean();
  return res.json({ user: updated });
});

router.put('/admin/plans/:planId', authenticate, requireAdmin, async (req: AuthenticatedRequest, res) => {
  const planId = req.params.planId as 'free' | 'pro' | 'business';
  if (!['free', 'pro', 'business'].includes(planId)) {
    return res.status(400).json({ error: 'Invalid plan ID.' });
  }
  const base = DEFAULT_PLANS[planId];
  const doc = await PlanConfigModel.findOneAndUpdate(
    { planId },
    {
      $set: {
        planId,
        name: sanitizeString(req.body?.name, 50) || base.name,
        priceMonthly: Number(req.body?.priceMonthly ?? base.priceMonthly),
        monthlyAuditLimit: Number(req.body?.monthlyAuditLimit ?? base.monthlyAuditLimit),
        maxCrawlPages: Number(req.body?.maxCrawlPages ?? base.maxCrawlPages),
        competitorAnalysis:
          planId === 'free'
            ? false
            : Boolean(req.body?.competitorAnalysis ?? base.competitorAnalysis),
        aiRecommendationsLimit:
          planId === 'free'
            ? 0
            : Number(req.body?.aiRecommendationsLimit ?? base.aiRecommendationsLimit),
        pdfExport: Boolean(req.body?.pdfExport ?? base.pdfExport),
        oneClickOptimization: Boolean(req.body?.oneClickOptimization ?? base.oneClickOptimization),
        priorityProcessing: Boolean(req.body?.priorityProcessing ?? base.priorityProcessing),
      },
    },
    { upsert: true, new: true }
  ).lean();

  return res.json({ plan: doc });
});

export default router;

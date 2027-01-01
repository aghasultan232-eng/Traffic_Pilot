import express, { type Request, type Response, type NextFunction } from 'express';
import mongoose from 'mongoose';
import {
  connectMongoDB,
  getMongoError,
  isMongoConfigured,
  isMongoConnected,
} from '../config/db.ts';
import { getPublicBrandingConfig, getPublicConfigStatus } from '../config/env.ts';
import {
  buildBrowserTrialQuery,
  buildLifetimeTrialQuery,
  clearAgencyCookie,
  hasValidAgencySession,
  rateLimit,
  resolveVisitorIdentity,
  setAgencyCookie,
  verifyAgencyAccessKey,
} from '../middleware/trial.ts';
import { AuditModel, TrialRecordModel } from '../models/index.ts';
import {
  buildInitialAuditSteps,
  runAnonymousAuditJob,
} from '../services/auditRunner.ts';
import {
  isCompetitorJobActive,
  runCompetitorIntelligenceJob,
} from '../services/competitorIntelligence.ts';
import { validatePublicWebsiteUrl } from '../services/ssrf.ts';
import { isVercelRuntime, scheduleBackgroundTask } from '../utils/background.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';

const router = express.Router();

const TRIAL_USED_MESSAGE =
  'Your free trial has been used. Unlock full access to continue analyzing websites.';

function sanitizeUrlInput(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, 500);
}

const ALLOWED_MARKETS = new Map<string, { country: string; language: string }>([
  ['us', { country: 'us', language: 'en' }],
  ['uk', { country: 'gb', language: 'en' }],
  ['gb', { country: 'gb', language: 'en' }],
  ['ca', { country: 'ca', language: 'en' }],
  ['au', { country: 'au', language: 'en' }],
  ['pk', { country: 'pk', language: 'en' }],
  ['ae', { country: 'ae', language: 'en' }],
  ['in', { country: 'in', language: 'en' }],
  ['de', { country: 'de', language: 'de' }],
  ['fr', { country: 'fr', language: 'fr' }],
]);

function resolveMarket(input: unknown): { country: string; language: string } {
  const key = typeof input === 'string' ? input.trim().toLowerCase() : 'us';
  return ALLOWED_MARKETS.get(key) || { country: 'us', language: 'en' };
}

function serializeAudit(doc: Record<string, unknown>) {
  const { visitorIdHash: _v, ipHash: _i, fingerprintHash: _f, __v: _ver, ...safe } = doc;
  return {
    ...safe,
    _id: String(doc._id),
    auditDate:
      doc.auditDate instanceof Date
        ? doc.auditDate.toISOString()
        : typeof doc.auditDate === 'string'
        ? doc.auditDate
        : new Date().toISOString(),
  };
}

async function requireMongo(_req: Request, res: Response, next: NextFunction) {
  if (!isMongoConfigured()) {
    return res.status(503).json({
      error: 'Database is not configured yet. Please try again later.',
      code: 'MONGODB_UNAVAILABLE',
    });
  }
  if (!isMongoConnected()) {
    const ok = await connectMongoDB();
    if (!ok) {
      return res.status(503).json({
        error: 'Unable to reach our database right now. Please try again in a moment.',
        code: 'MONGODB_UNAVAILABLE',
      });
    }
  }
  return next();
}

// ==================== PUBLIC WHITE-LABEL CONFIG ====================
router.get('/config', (req, res) => {
  return res.json({
    ...getPublicBrandingConfig(),
    agencyAuthenticated: hasValidAgencySession(req),
  });
});

// ==================== OPTIONAL AGENCY STAFF ACCESS ====================
router.post('/agency/login', rateLimit('agency_login', 10, 15 * 60 * 1000), (req, res) => {
  if (!getPublicConfigStatus().agencyAccessEnabled) {
    return res.status(404).json({ error: 'Agency staff access is not enabled on this deployment.' });
  }
  const key = req.body?.accessKey;
  if (!verifyAgencyAccessKey(key)) {
    return res.status(401).json({ error: 'Invalid staff access key. Please check and try again.' });
  }
  setAgencyCookie(req, res);
  return res.json({ ok: true, agencyAuthenticated: true });
});

router.post('/agency/logout', (req, res) => {
  clearAgencyCookie(req, res);
  return res.json({ ok: true, agencyAuthenticated: false });
});

// ==================== HEALTH CHECK ====================
router.get('/health', async (_req, res) => {
  if (isMongoConfigured() && !isMongoConnected()) {
    await connectMongoDB();
  }
  const connected = isMongoConnected();
  return res.json({
    ok: connected,
    mongodbConfigured: isMongoConfigured(),
    mongodbConnected: connected,
    databaseError: connected ? null : getMongoError(),
    services: getPublicConfigStatus(),
  });
});

// ==================== LIFETIME TRIAL STATUS ====================
router.get(
  '/trial/status',
  requireMongo,
  rateLimit('trial_status', 45, 60 * 1000),
  async (req, res) => {
    try {
      const isAgency = hasValidAgencySession(req);
      const identity = resolveVisitorIdentity(req, res);
      const lifetimeQuery = buildLifetimeTrialQuery(identity);
      const browserQuery = buildBrowserTrialQuery(identity);

      if (isAgency) {
        const latestAgencyAudit = await AuditModel.findOne({ ...browserQuery })
          .sort({ createdAt: -1 })
          .lean();
        return res.json({
          trialUsed: false,
          agencyAuthenticated: true,
          status: 'eligible',
          message: null,
          audit: latestAgencyAudit ? serializeAudit(latestAgencyAudit as Record<string, unknown>) : null,
        });
      }

      // Permanent lifetime check: visitorIdHash, browser fingerprintHash, OR HMAC ipHash
      const usedTrial = await TrialRecordModel.findOne({ ...lifetimeQuery, used: true })
        .sort({ usedAt: -1 })
        .lean();

      if (usedTrial) {
        // Only return the saved audit report if it belongs to this same browser
        const ownedAudit = await AuditModel.findOne({
          _id: usedTrial.auditId,
          ...browserQuery,
        }).lean();

        return res.json({
          trialUsed: true,
          agencyAuthenticated: false,
          status: 'trial_used',
          message: TRIAL_USED_MESSAGE,
          usedAt: usedTrial.usedAt ? new Date(usedTrial.usedAt).toISOString() : null,
          audit: ownedAudit ? serializeAudit(ownedAudit as Record<string, unknown>) : null,
        });
      }

      // Resume any currently running audit for this visitor/network on refresh
      const activeAudit = await AuditModel.findOne({
        ...browserQuery,
        auditStatus: { $in: ['queued', 'running'] },
      })
        .sort({ createdAt: -1 })
        .lean();

      return res.json({
        trialUsed: false,
        agencyAuthenticated: false,
        status: 'eligible',
        message: null,
        audit: activeAudit ? serializeAudit(activeAudit as Record<string, unknown>) : null,
      });
    } catch (err) {
      console.error('[Traffic Pilot] Trial status error:', err);
      return res.status(500).json({
        error: 'Unable to check trial status right now. Please refresh and try again.',
      });
    }
  }
);

// ==================== START AUDIT (1 LIFETIME FREE TRIAL PER VISITOR & IP HASH; UNLIMITED FOR AGENCY STAFF) ====================
router.post(
  '/audit/start',
  requireMongo,
  rateLimit('audit_start', 20, 10 * 60 * 1000),
  async (req, res) => {
    try {
      const isAgency = hasValidAgencySession(req);
      const identity = resolveVisitorIdentity(req, res);
      const lifetimeQuery = buildLifetimeTrialQuery(identity);
      const browserQuery = buildBrowserTrialQuery(identity);
      const market = resolveMarket(req.body?.country);

      // 1. Permanent lifetime enforcement for public visitors (agency staff bypasses trial wall)
      if (!isAgency) {
        const existingTrial = await TrialRecordModel.findOne({ ...lifetimeQuery, used: true })
          .sort({ usedAt: -1 })
          .lean();

        if (existingTrial) {
          const ownedAudit = await AuditModel.findOne({
            _id: existingTrial.auditId,
            ...browserQuery,
          }).lean();

          return res.status(403).json({
            error: TRIAL_USED_MESSAGE,
            code: 'TRIAL_USED',
            status: 'trial_used',
            trialUsed: true,
            audit: ownedAudit ? serializeAudit(ownedAudit as Record<string, unknown>) : null,
          });
        }
      }

      // 2. Prevent concurrent duplicate audits from the same visitor or network IP hash
      const inFlight = await AuditModel.findOne({
        ...lifetimeQuery,
        auditStatus: { $in: ['queued', 'running'] },
      })
        .sort({ createdAt: -1 })
        .lean();

      if (inFlight) {
        const ownedInFlight =
          inFlight.visitorIdHash === identity.visitorIdHash ||
          (Boolean(identity.fingerprintHash) &&
            inFlight.fingerprintHash === identity.fingerprintHash);
        if (ownedInFlight) {
          return res.status(200).json({
            audit: serializeAudit(inFlight as Record<string, unknown>),
            resumed: true,
          });
        }
        return res.status(429).json({
          error: 'An audit from this network is currently in progress. Please wait for it to finish.',
          code: 'AUDIT_IN_PROGRESS',
        });
      }

      // 3. Validate public website URL BEFORE starting (invalid URLs never consume the trial)
      const rawUrl = sanitizeUrlInput(req.body?.url);
      let validated: Awaited<ReturnType<typeof validatePublicWebsiteUrl>>;
      try {
        validated = await validatePublicWebsiteUrl(rawUrl);
      } catch (e) {
        return res.status(400).json({
          error: toUserFriendlyError(
            e,
            'Please enter a valid public website URL (example: https://example.com).',
            'website'
          ),
          code: 'INVALID_URL',
        });
      }

      // 4. Create queued audit document and start real async audit job
      const audit = await AuditModel.create({
        visitorIdHash: identity.visitorIdHash,
        ipHash: identity.ipHash,
        fingerprintHash: identity.fingerprintHash,
        domain: validated.domain,
        url: validated.normalizedUrl,
        auditStatus: 'queued',
        currentStep: 0,
        steps: buildInitialAuditSteps(),
        auditDate: new Date(),
        targetCountry: market.country,
        targetLanguage: market.language,
        isAgencyAudit: isAgency,
      });

      scheduleBackgroundTask(
        'Background audit',
        runAnonymousAuditJob({
          auditId: String(audit._id),
          targetUrl: validated.normalizedUrl,
          visitorIdHash: identity.visitorIdHash,
          ipHash: identity.ipHash,
          fingerprintHash: identity.fingerprintHash,
          isAgencyAudit: isAgency,
          countryCode: market.country,
          languageCode: market.language,
          awaitCompetitors: isVercelRuntime(),
        })
      );

      return res.status(201).json({
        audit: serializeAudit(audit.toObject() as unknown as Record<string, unknown>),
      });
    } catch (err) {
      console.error('[Traffic Pilot] Start audit error:', err);
      return res.status(500).json({
        error: 'Unable to start the website audit right now. Please try again in a moment.',
      });
    }
  }
);

// ==================== GET AUDIT STATUS / RESULT ====================
router.get(
  '/audit/:id',
  requireMongo,
  rateLimit('audit_poll', 90, 60 * 1000),
  async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ error: 'Audit report not found.' });
      }

      const identity = resolveVisitorIdentity(req, res);
      const browserQuery = buildBrowserTrialQuery(identity);
      const lifetimeQuery = buildLifetimeTrialQuery(identity);

      const audit = await AuditModel.findOne({ _id: id, ...browserQuery }).lean();
      if (!audit) {
        return res.status(404).json({ error: 'Audit report not found.' });
      }

      const isAgency = hasValidAgencySession(req);
      const trialUsed = isAgency
        ? false
        : Boolean(await TrialRecordModel.exists({ ...lifetimeQuery, used: true }));

      return res.json({
        audit: serializeAudit(audit as Record<string, unknown>),
        trialUsed,
        agencyAuthenticated: isAgency,
        status: trialUsed ? 'trial_used' : 'eligible',
        message: trialUsed ? TRIAL_USED_MESSAGE : null,
      });
    } catch (err) {
      console.error('[Traffic Pilot] Fetch audit error:', err);
      return res.status(500).json({
        error: 'Unable to load the audit report right now.',
      });
    }
  }
);

// ==================== TRIGGER / RETRY COMPETITOR INTELLIGENCE (OWNED COMPLETED AUDIT ONLY) ====================
router.post(
  '/audit/:id/competitors',
  requireMongo,
  rateLimit('competitor_trigger', 8, 10 * 60 * 1000),
  async (req, res) => {
    try {
      const id = String(req.params.id || '').trim();
      if (!mongoose.Types.ObjectId.isValid(id)) {
        return res.status(404).json({ error: 'Audit report not found.' });
      }

      const identity = resolveVisitorIdentity(req, res);
      const browserQuery = buildBrowserTrialQuery(identity);

      const audit = await AuditModel.findOne({ _id: id, ...browserQuery }).lean();
      if (!audit) {
        return res.status(404).json({ error: 'Audit report not found.' });
      }

      if (audit.auditStatus !== 'completed') {
        return res.status(409).json({
          error: 'Competitor analysis starts automatically once the website audit completes.',
        });
      }

      const forceRefresh = Boolean(req.body?.forceRefresh);
      if (
        audit.competitorStatus === 'completed' &&
        audit.competitorIntelligence &&
        !forceRefresh
      ) {
        return res.json({
          audit: serializeAudit(audit as Record<string, unknown>),
          alreadyCompleted: true,
        });
      }

      if (isCompetitorJobActive(id) || audit.competitorStatus === 'running') {
        return res.status(202).json({
          audit: serializeAudit(audit as Record<string, unknown>),
          running: true,
        });
      }

      const seoMetrics = (audit.seoMetrics || {}) as Record<string, unknown>;
      const contentMetrics = (audit.contentMetrics || {}) as Record<string, unknown>;
      const crawlSummary = (audit.crawlSummary || {}) as {
        pages?: Array<{
          url?: string;
          title?: string;
          h1Primary?: string;
          metaDescription?: string;
        }>;
      };
      const pagesSummary = (crawlSummary.pages || []).slice(0, 5).map((p) => ({
        url: String(p.url || audit.url),
        title: String(p.title || ''),
        h1: String(p.h1Primary || ''),
        metaDescription: String(p.metaDescription || ''),
      }));

      await AuditModel.updateOne(
        { _id: id },
        {
          $set: {
            competitorStatus: 'running',
            competitorProgress: 5,
            competitorDetail: 'Starting automatic SEO competitor discovery',
            competitorError: null,
            competitorUpdatedAt: new Date(),
          },
        }
      );

      scheduleBackgroundTask(
        'Competitor intelligence',
        runCompetitorIntelligenceJob({
          auditId: id,
          domain: String(audit.domain),
          targetUrl: String(audit.url),
          homepageTitle: String(seoMetrics.homepageTitle || ''),
          homepageMetaDescription: String(seoMetrics.homepageMetaDescription || ''),
          homepageH1s: seoMetrics.h1Primary ? [String(seoMetrics.h1Primary)] : [],
          homepageTextSnippet: `${String(seoMetrics.homepageTitle || '')} ${String(seoMetrics.homepageMetaDescription || '')} ${String(seoMetrics.h1Primary || '')}`.trim(),
          homepageWordCount: Number(contentMetrics.homepageWordCount || 0),
          homepageHasSchema: Boolean(seoMetrics.hasJsonLd),
          homepageInternalLinksCount: Number(contentMetrics.internalLinksCount || 0),
          pagesSummary,
          countryCode: String((audit as { targetCountry?: string }).targetCountry || 'us'),
          languageCode: String((audit as { targetLanguage?: string }).targetLanguage || 'en'),
          forceRefresh,
        })
      );

      const updated = await AuditModel.findOne({ _id: id }).lean();
      return res.status(202).json({
        audit: updated
          ? serializeAudit(updated as Record<string, unknown>)
          : serializeAudit(audit as Record<string, unknown>),
        started: true,
      });
    } catch (err) {
      console.error('[Traffic Pilot] Competitor endpoint error:', err);
      return res.status(500).json({
        error: 'Unable to start competitor analysis right now.',
      });
    }
  }
);

export default router;

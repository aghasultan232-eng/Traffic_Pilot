import crypto from 'crypto';
import { getDefaultPlans } from '../config/env.ts';
import {
  AuditHistoryModel,
  CompetitorModel,
  UserModel,
  UserSubscriptionModel,
  WebsiteModel,
} from '../models/index.ts';
import {
  addUserNotification,
  isSubscriptionEffectivelyPremium,
} from './access.ts';
import {
  checkAvailabilityAndCrawlHomepage,
  crawlRemainingPagesAndChecks,
  runPageSpeedChecks,
} from './crawler.ts';
import { sendAuditCompleteEmail } from './email.ts';
import {
  discoverCompetitorsWithSearchGrounding,
  generateAuditAiRecommendations,
} from './gemini.ts';
import { calculateExplainableScore, type ComputedFinding } from './scoring.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';

const globalAuditState = globalThis as typeof globalThis & {
  __tpActiveAuditJobs?: Set<string>;
  __tpCancelledAuditJobs?: Set<string>;
};

const activeAuditJobs = (globalAuditState.__tpActiveAuditJobs ??= new Set<string>());
const cancelledAuditJobs = (globalAuditState.__tpCancelledAuditJobs ??= new Set<string>());

export function isAuditJobActive(auditId: string): boolean {
  return activeAuditJobs.has(auditId);
}

export function requestAuditCancel(auditId: string): void {
  cancelledAuditJobs.add(auditId);
  activeAuditJobs.delete(auditId);
}

function genId(): string {
  return crypto.randomBytes(12).toString('hex');
}

const AUDIT_STEPS = [
  'Checking website availability',
  'Crawling website pages',
  'Analyzing SEO structure',
  'Checking page performance',
  'Analyzing content quality',
  'Checking mobile usability',
  'Discovering keyword opportunities',
  'Analyzing competitors',
  'Generating AI recommendations',
  'Preparing final report',
];

export function buildInitialAuditSteps() {
  return AUDIT_STEPS.map((label, idx) => ({
    step: idx + 1,
    label,
    status: 'pending' as const,
    detail: '',
  }));
}

async function updateStep(
  auditId: string,
  stepNumber: number,
  status: 'running' | 'completed' | 'failed',
  detail = ''
) {
  await AuditHistoryModel.updateOne(
    { _id: auditId, 'steps.step': stepNumber },
    {
      $set: {
        currentStep: stepNumber,
        'steps.$.status': status,
        'steps.$.detail': detail,
      },
    }
  ).catch(() => null);
}

function buildRuleBasedFallbackRecommendations(
  findings: ComputedFinding[],
  homepageUrl: string,
  homepageTitle: string,
  homepageMeta: string
) {
  return findings.slice(0, 6).map((f) => {
    const isTitle = f.title.toLowerCase().includes('title');
    const isMeta = f.title.toLowerCase().includes('meta description');
    const isH1 = f.title.toLowerCase().includes('h1');
    return {
      title: f.title,
      problemDescription: f.description,
      whyItMatters:
        'Resolving technical and on-page search friction helps Google crawl, understand, and rank your pages for people searching for your business.',
      affectedUrl: f.affectedUrl || homepageUrl,
      severity: f.severity,
      priority:
        f.severity === 'critical'
          ? 'Critical'
          : f.severity === 'high'
          ? 'High'
          : f.severity === 'medium'
          ? 'Medium'
          : 'Low',
      suggestedSolution: `Address "${f.title}" on ${f.affectedUrl || homepageUrl} based on measured crawl evidence (${f.evidence}).`,
      currentValue: isTitle ? homepageTitle : isMeta ? homepageMeta : f.evidence,
      suggestedValue: '',
      expectedBenefit: 'Improves crawlability, snippet clarity, and organic search relevance.',
      difficulty: f.category === 'seo' ? 'Easy' : 'Moderate',
      estimatedEffort: f.category === 'seo' ? '15 minutes' : '45 minutes',
      technicalRequirements:
        f.category === 'seo' ? 'CMS page metadata editor' : 'Server or template update',
      optimizationType: isTitle
        ? 'title_tag'
        : isMeta
        ? 'meta_description'
        : isH1
        ? 'heading'
        : 'technical_guide',
      sourceType: 'rule_engine' as const,
    };
  });
}

function normalizeRecommendation(
  rec: Partial<{
    title: string;
    problemDescription: string;
    whyItMatters: string;
    affectedUrl: string;
    severity: string;
    priority: string;
    suggestedSolution: string;
    currentValue: string;
    suggestedValue: string;
    expectedBenefit: string;
    difficulty: string;
    estimatedEffort: string;
    technicalRequirements: string;
    optimizationType: string;
    sourceType: 'ai_recommendation' | 'rule_engine';
  }>,
  fallbackUrl: string
) {
  const validSeverities = ['critical', 'high', 'medium', 'low'] as const;
  const sevRaw = String(rec.severity || 'medium').toLowerCase();
  const severity = (validSeverities.includes(sevRaw as (typeof validSeverities)[number])
    ? sevRaw
    : 'medium') as (typeof validSeverities)[number];

  const validPriorities = ['Critical', 'High', 'Medium', 'Low'] as const;
  const priRaw = String(rec.priority || '').trim();
  const matchedPri = validPriorities.find((p) => p.toLowerCase() === priRaw.toLowerCase());
  const priority =
    matchedPri ||
    (severity === 'critical'
      ? 'Critical'
      : severity === 'high'
      ? 'High'
      : severity === 'low'
      ? 'Low'
      : 'Medium');

  const validDiff = ['Easy', 'Moderate', 'Advanced'] as const;
  const diffRaw = String(rec.difficulty || '').trim();
  const difficulty =
    validDiff.find((d) => d.toLowerCase() === diffRaw.toLowerCase()) || 'Moderate';

  const validTypes = [
    'title_tag',
    'meta_description',
    'heading',
    'alt_text',
    'content',
    'technical_guide',
  ] as const;
  const typeRaw = String(rec.optimizationType || 'technical_guide').toLowerCase();
  const optimizationType = (validTypes.includes(typeRaw as (typeof validTypes)[number])
    ? typeRaw
    : 'technical_guide') as (typeof validTypes)[number];

  return {
    title: String(rec.title || 'SEO Optimization Opportunity').trim().slice(0, 240),
    problemDescription: String(
      rec.problemDescription || 'Detected an on-page or technical optimization opportunity.'
    ).trim(),
    whyItMatters: String(
      rec.whyItMatters ||
        'Improving crawl clarity and relevance helps Google rank your pages for qualified traffic.'
    ).trim(),
    affectedUrl: String(rec.affectedUrl || fallbackUrl).trim() || fallbackUrl,
    severity,
    priority,
    suggestedSolution: String(
      rec.suggestedSolution || 'Review the affected page and apply the recommended update.'
    ).trim(),
    currentValue: String(rec.currentValue || ''),
    suggestedValue: String(rec.suggestedValue || ''),
    expectedBenefit: String(
      rec.expectedBenefit || 'Supports stronger organic visibility and click-through performance.'
    ).trim(),
    difficulty,
    estimatedEffort: String(rec.estimatedEffort || '15 minutes').trim() || '15 minutes',
    technicalRequirements:
      String(rec.technicalRequirements || 'CMS editor or HTML access').trim() ||
      'CMS editor or HTML access',
    optimizationType,
    sourceType: rec.sourceType || 'ai_recommendation',
  };
}

class AuditCancelledError extends Error {
  constructor() {
    super('Audit cancelled by user.');
  }
}

function throwIfCancelled(auditId: string) {
  if (cancelledAuditJobs.has(auditId)) {
    throw new AuditCancelledError();
  }
}

export async function runAuditJob(params: {
  auditId: string;
  websiteId: string;
  targetUrl: string;
  userId: string;
}) {
  const { auditId, websiteId, targetUrl, userId } = params;
  activeAuditJobs.add(auditId);

  try {
    await AuditHistoryModel.updateOne(
      { _id: auditId, userId },
      { $set: { auditStatus: 'running' } }
    );

    const sub = await UserSubscriptionModel.findOne({ userId });
    const isPaidPlan = Boolean(sub && isSubscriptionEffectivelyPremium(sub));
    const planKey = isPaidPlan ? 'premium' : 'free_trial';
    const planLimits = getDefaultPlans()[planKey];

    // Step 1
    await updateStep(auditId, 1, 'running', `Connecting to ${targetUrl}`);
    const avail = await checkAvailabilityAndCrawlHomepage(targetUrl);
    await updateStep(
      auditId,
      1,
      'completed',
      `HTTP ${avail.homeRes.status} · ${avail.homeRes.ttfbMs} ms TTFB`
    );

    // Step 2
    await updateStep(auditId, 2, 'running', `Crawling up to ${planLimits.maxCrawlPages} pages`);
    const crawlSub = await crawlRemainingPagesAndChecks({
      origin: avail.origin,
      homepage: avail.homepage,
      maxPages: planLimits.maxCrawlPages,
    });
    await updateStep(
      auditId,
      2,
      'completed',
      `Crawled ${crawlSub.pages.length} page(s) · ${crawlSub.brokenLinks.length} broken link(s)`
    );

    // Step 3
    await updateStep(auditId, 3, 'running', 'Inspecting titles, headings, canonicals, and schema');
    const totalImages = crawlSub.pages.reduce((s, p) => s + p.totalImages, 0);
    const missingAltImages = crawlSub.pages.reduce((s, p) => s + p.imagesWithoutAlt, 0);
    await updateStep(
      auditId,
      3,
      'completed',
      `${crawlSub.duplicateTitles.length} duplicate titles · ${missingAltImages}/${totalImages} images missing alt`
    );

    // Step 4
    await updateStep(auditId, 4, 'running', 'Querying PageSpeed Insights & Core Web Vitals');
    const psi = await runPageSpeedChecks(avail.homeRes.finalUrl);
    await updateStep(
      auditId,
      4,
      'completed',
      psi.mobile.available
        ? `Mobile PSI: ${psi.mobile.performanceScore}/100 · LCP ${psi.mobile.lcpMs ?? 'N/A'}ms`
        : `Direct HTTP TTFB: ${avail.homeRes.ttfbMs} ms`
    );

    const fullCrawl = {
      normalizedUrl: avail.homeRes.finalUrl,
      domain: avail.validated.domain,
      isHttps: avail.homeRes.finalUrl.startsWith('https://'),
      availabilityOk: avail.homeRes.ok,
      homepageStatus: avail.homeRes.status,
      homepageTtfbMs: avail.homeRes.ttfbMs,
      redirectCount: avail.homeRes.redirectCount,
      robotsTxtFound: crawlSub.robotsTxtFound,
      robotsDisallowsAll: crawlSub.robotsDisallowsAll,
      sitemapFound: crawlSub.sitemapFound,
      sitemapUrlCount: crawlSub.sitemapUrlCount,
      pages: crawlSub.pages,
      brokenLinks: crawlSub.brokenLinks,
      duplicateTitles: crawlSub.duplicateTitles,
      duplicateMetaDescriptions: crawlSub.duplicateMetaDescriptions,
      pageSpeedMobile: psi.mobile,
      pageSpeedDesktop: psi.desktop,
    };

    // Step 5
    await updateStep(auditId, 5, 'running', 'Evaluating content depth and search intent');
    const avgWords = Math.round(
      crawlSub.pages.reduce((s, p) => s + p.wordCount, 0) / Math.max(1, crawlSub.pages.length)
    );
    await updateStep(auditId, 5, 'completed', `Average ${avgWords} words across crawled pages`);

    // Step 6
    await updateStep(auditId, 6, 'running', 'Checking viewport configuration and mobile scores');
    await updateStep(
      auditId,
      6,
      'completed',
      avail.homepage.hasViewportMeta ? 'Viewport meta configured' : 'Missing mobile viewport meta'
    );

    const scoreResult = calculateExplainableScore(fullCrawl);

    throwIfCancelled(auditId);

    // Step 7: Keyword & search intent signals (Premium only)
    await updateStep(auditId, 7, 'running', 'Inspecting on-page keyword & topic signals');
    let aiResult: Awaited<ReturnType<typeof generateAuditAiRecommendations>> = {
      available: false,
      reason: 'locked_free_plan',
      keywordOpportunities: [],
      recommendations: [],
    };

    if (isPaidPlan) {
      aiResult = await generateAuditAiRecommendations({
        domain: fullCrawl.domain,
        url: fullCrawl.normalizedUrl,
        pagesCrawled: fullCrawl.pages.length,
        homepageTitle: avail.homepage.title,
        homepageMetaDescription: avail.homepage.metaDescription,
        homepageH1s: avail.homepage.h1s,
        homepageWordCount: avail.homepage.wordCount,
        homepageTextSnippet: avail.homepage.textSnippet,
        topHeadings: avail.homepage.h1s,
        issuesSummary: scoreResult.findings.map((f) => `${f.severity.toUpperCase()}: ${f.title}`),
        pagesSummary: fullCrawl.pages.map((p) => ({
          url: p.url,
          title: p.title,
          metaDescription: p.metaDescription,
          h1: p.h1s[0] || '',
          wordCount: p.wordCount,
          missingAltCount: p.imagesWithoutAlt,
        })),
      });
      await updateStep(
        auditId,
        7,
        'completed',
        aiResult.available
          ? `Identified ${aiResult.keywordOpportunities.length} keyword opportunities`
          : 'Extracted on-page keyword signals'
      );
    } else {
      await updateStep(
        auditId,
        7,
        'completed',
        'Locked — Upgrade to Premium Access for AI keyword insights'
      );
    }

    throwIfCancelled(auditId);

    // Step 8: Competitors (Premium only)
    let competitorList: Awaited<
      ReturnType<typeof discoverCompetitorsWithSearchGrounding>
    >['competitors'] = [];
    if (isPaidPlan) {
      await updateStep(auditId, 8, 'running', `Identifying 10 competitors for ${fullCrawl.domain}`);
      const compRes = await discoverCompetitorsWithSearchGrounding({
        domain: fullCrawl.domain,
        homepageTitle: avail.homepage.title,
        homepageTextSnippet: avail.homepage.textSnippet,
        topHeadings: avail.homepage.h1s,
      });
      competitorList = compRes.competitors.slice(0, 10);
      const competitorDetail = compRes.available
        ? `Identified ${competitorList.length} relevant competitors`
        : toUserFriendlyError(compRes.reason, 'Competitor lookup is temporarily unavailable.', 'audit');
      await updateStep(auditId, 8, 'completed', competitorDetail);
    } else {
      await updateStep(
        auditId,
        8,
        'completed',
        'Locked — Upgrade to Premium Access for competitor analysis'
      );
    }

    throwIfCancelled(auditId);

    // Step 9: AI recommendations (Premium only)
    let combinedRecs: Array<ReturnType<typeof normalizeRecommendation>> = [];
    if (isPaidPlan) {
      await updateStep(auditId, 9, 'running', 'Synthesizing prioritized AI recommendations');
      const ruleRecs = buildRuleBasedFallbackRecommendations(
        scoreResult.findings,
        avail.homepage.url,
        avail.homepage.title,
        avail.homepage.metaDescription
      );
      const rawCombinedRecs = [
        ...aiResult.recommendations.slice(0, planLimits.aiRecommendationsLimit).map((r) => ({
          ...r,
          sourceType: 'ai_recommendation' as const,
        })),
        ...(aiResult.available && aiResult.recommendations.length > 0 ? [] : ruleRecs),
      ];
      combinedRecs = rawCombinedRecs.map((r) => normalizeRecommendation(r, avail.homepage.url));
      await updateStep(
        auditId,
        9,
        'completed',
        aiResult.available && aiResult.recommendations.length > 0
          ? `Generated ${combinedRecs.length} AI-backed recommendations`
          : `Generated ${combinedRecs.length} diagnostic recommendations`
      );
    } else {
      await updateStep(
        auditId,
        9,
        'completed',
        'Locked — Free trial includes the diagnostic report only'
      );
    }

    // Step 10: Persist findings, recommendations, competitors & completed audit in MongoDB
    await updateStep(auditId, 10, 'running', 'Saving audit report and findings');
    const criticalCount = scoreResult.findings.filter((f) => f.severity === 'critical').length;
    const nowIso = new Date().toISOString();

    const storedFindings = scoreResult.findings.map((f) => ({
      _id: genId(),
      category: f.category,
      severity: f.severity,
      title: f.title,
      description: f.description,
      affectedUrl: f.affectedUrl || avail.homepage.url,
      evidence: f.evidence || '',
      measurementType: f.measurementType,
      scoreImpact: f.scoreImpact || 0,
      createdAt: nowIso,
    }));

    const storedRecs = isPaidPlan
      ? combinedRecs.map((r) => ({
          _id: genId(),
          auditId,
          ...r,
          status: 'open' as const,
          createdAt: nowIso,
          updatedAt: nowIso,
        }))
      : [];

    if (isPaidPlan && competitorList.length > 0) {
      await CompetitorModel.deleteMany({ userId, websiteId, source: 'search_grounded' });
      await CompetitorModel.insertMany(
        competitorList.map((c) => ({
          userId,
          websiteId,
          auditId,
          domain: c.domain,
          source: 'search_grounded',
          estimatedOrganicTraffic: c.estimatedOrganicTraffic,
          rankingKeywordsEstimate: c.rankingKeywordsEstimate,
          topPages: c.topPages,
          contentTopics: c.contentTopics,
          keywordGaps: c.keywordGaps,
          backlinkOpportunities: c.backlinkOpportunities,
          strategyComparison: c.strategyComparison,
          publicSnapshot: null,
          isEstimate: true,
        }))
      );
    }

    await AuditHistoryModel.updateOne(
      { _id: auditId, userId },
      {
        $set: {
          overallScore: scoreResult.overallScore,
          seoScore: scoreResult.seoScore,
          technicalScore: scoreResult.technicalScore,
          performanceScore: scoreResult.performanceScore,
          contentScore: scoreResult.contentScore,
          mobileScore: scoreResult.mobileScore,
          scoreLabel: scoreResult.scoreLabel,
          scoreBreakdown: scoreResult.scoreBreakdown,
          crawlSummary: {
            pagesCrawled: fullCrawl.pages.length,
            homepageStatus: fullCrawl.homepageStatus,
            homepageTtfbMs: fullCrawl.homepageTtfbMs,
            isHttps: fullCrawl.isHttps,
            robotsTxtFound: fullCrawl.robotsTxtFound,
            robotsDisallowsAll: fullCrawl.robotsDisallowsAll,
            sitemapFound: fullCrawl.sitemapFound,
            sitemapUrlCount: fullCrawl.sitemapUrlCount,
            brokenLinks: fullCrawl.brokenLinks,
            pages: fullCrawl.pages.map((p) => ({
              url: p.url,
              statusCode: p.statusCode,
              ttfbMs: p.ttfbMs,
              title: p.title,
              titleLength: p.titleLength,
              metaDescription: p.metaDescription,
              metaDescriptionLength: p.metaDescriptionLength,
              h1Count: p.h1s.length,
              h1Primary: p.h1s[0] || '',
              wordCount: p.wordCount,
              imagesWithoutAlt: p.imagesWithoutAlt,
              totalImages: p.totalImages,
              hasViewportMeta: p.hasViewportMeta,
              hasJsonLd: p.hasJsonLd,
              canonicalUrl: p.canonicalUrl,
            })),
          },
          seoMetrics: {
            homepageTitle: avail.homepage.title,
            homepageTitleLength: avail.homepage.titleLength,
            homepageMetaDescription: avail.homepage.metaDescription,
            homepageMetaLength: avail.homepage.metaDescriptionLength,
            h1Count: avail.homepage.h1s.length,
            h1Primary: avail.homepage.h1s[0] || '',
            canonicalUrl: avail.homepage.canonicalUrl,
            hasJsonLd: avail.homepage.hasJsonLd,
            hasOpenGraph: avail.homepage.hasOpenGraph,
            duplicateTitlesCount: fullCrawl.duplicateTitles.length,
            duplicateMetaCount: fullCrawl.duplicateMetaDescriptions.length,
            totalImages,
            missingAltImages,
          },
          performanceMetrics: {
            ttfbMs: avail.homepage.ttfbMs,
            htmlSizeBytes: avail.homepage.htmlSizeBytes,
            renderBlockingScripts: avail.homepage.renderBlockingScripts,
            stylesheetsCount: avail.homepage.stylesheetsCount,
            cacheControl: avail.homepage.cacheControl,
          },
          contentMetrics: {
            homepageWordCount: avail.homepage.wordCount,
            averageWordCount: avgWords,
            thinPagesCount: fullCrawl.pages.filter((p) => p.wordCount < 250).length,
            h2Count: avail.homepage.h2Count,
            internalLinksCount: avail.homepage.internalLinks.length,
          },
          mobileMetrics: {
            hasViewportMeta: avail.homepage.hasViewportMeta,
            mobilePerformanceScore: psi.mobile.performanceScore,
            mobileAccessibilityScore: psi.mobile.accessibilityScore,
          },
          organicOpportunities: {
            keywordOpportunities: isPaidPlan ? aiResult.keywordOpportunities : [],
            weakPages: fullCrawl.pages
              .filter((p) => !p.metaDescription || p.wordCount < 300 || p.h1s.length === 0)
              .map((p) => p.url),
          },
          pageSpeedData: {
            mobile: psi.mobile,
            desktop: psi.desktop,
          },
          findings: storedFindings,
          recommendations: storedRecs,
          findingsCount: storedFindings.length,
          criticalCount,
          recommendationsCount: storedRecs.length,
          competitorData: isPaidPlan ? competitorList : [],
          aiAnalysisStatus: isPaidPlan
            ? aiResult.available
              ? 'completed'
              : toUserFriendlyError(
                  aiResult.reason,
                  'AI recommendations are temporarily unavailable.',
                  'audit'
                )
            : 'locked_free_plan',
          auditStatus: 'completed',
          isTrialAudit: !isPaidPlan,
        },
      }
    );

    await WebsiteModel.updateOne(
      { _id: websiteId, userId },
      { $set: { websiteName: avail.homepage.title || fullCrawl.domain } }
    );

    // Atomically increment completed audit usage in UserSubscriptions
    await UserSubscriptionModel.updateOne(
      { userId },
      { $inc: { auditsUsed: 1 } }
    );

    await addUserNotification({
      userId,
      action: 'audit_completed',
      category: 'audit',
      title: `Audit completed for ${fullCrawl.domain}`,
      details: `Score: ${scoreResult.overallScore}/100 (${scoreResult.scoreLabel}) · ${criticalCount} critical issue(s)${
        isPaidPlan ? ` · ${competitorList.length} competitors` : ' · Free trial report'
      }`,
      severity: criticalCount > 0 ? 'warning' : 'success',
    });

    const userDoc = await UserModel.findById(userId).select('email').lean();
    if (userDoc?.email) {
      void sendAuditCompleteEmail(
        userDoc.email,
        fullCrawl.domain,
        scoreResult.overallScore,
        criticalCount
      ).catch((mailErr) => {
        console.error('[Traffic Pilot Audit Runner] Notification email error:', mailErr);
      });
    }

    await updateStep(auditId, 10, 'completed', 'Audit report ready');
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : 'Website audit failed';
    console.error('[Traffic Pilot Audit Runner] Failed:', rawMessage);
    const friendlyMessage =
      err instanceof AuditCancelledError
        ? 'This website audit was cancelled.'
        : toUserFriendlyError(
            err,
            'We were unable to finish auditing this website. Please verify the site is online and try again.',
            'audit'
          );
    await AuditHistoryModel.updateOne(
      { _id: auditId, userId },
      { $set: { auditStatus: 'failed', errorMessage: friendlyMessage } }
    ).catch(() => null);
    await addUserNotification({
      userId,
      action: err instanceof AuditCancelledError ? 'audit_cancelled' : 'audit_failed',
      category: 'audit',
      title: err instanceof AuditCancelledError
        ? `Audit cancelled for ${targetUrl}`
        : `Audit failed for ${targetUrl}`,
      details: friendlyMessage,
      severity: 'error',
    });
  } finally {
    activeAuditJobs.delete(auditId);
    cancelledAuditJobs.delete(auditId);
  }
}

export async function generateRecommendationsForAudit(params: {
  auditId: string;
  userId: string;
}) {
  const { auditId, userId } = params;
  const audit = await AuditHistoryModel.findOne({ _id: auditId, userId });
  if (!audit) throw new Error('Audit not found.');
  if (audit.auditStatus !== 'completed') {
    throw new Error('Audit must be completed before generating recommendations.');
  }

  const sub = await UserSubscriptionModel.findOne({ userId });
  if (!sub || !isSubscriptionEffectivelyPremium(sub)) {
    throw new Error(
      'AI recommendations and competitor analysis require Premium Access. Click "Get Full Access" to contact us via WhatsApp or Gmail.'
    );
  }

  const planLimits = getDefaultPlans().premium;
  const existingRecs = Array.isArray(audit.recommendations) ? audit.recommendations : [];
  const existingCompetitors = Array.isArray(audit.competitorData) ? audit.competitorData : [];
  if (existingRecs.length > 0 && existingCompetitors.length > 0) {
    return { audit: audit.toObject(), recommendations: existingRecs };
  }

  const findings = (Array.isArray(audit.findings) ? audit.findings : []) as Array<{
    category: ComputedFinding['category'];
    severity: ComputedFinding['severity'];
    title: string;
    description: string;
    affectedUrl?: string;
    evidence?: string;
    measurementType: ComputedFinding['measurementType'];
    scoreImpact?: number;
  }>;
  const seoMetrics = (audit.seoMetrics || {}) as {
    homepageTitle?: string;
    homepageMetaDescription?: string;
    h1Primary?: string;
  };
  const contentMetrics = (audit.contentMetrics || {}) as { homepageWordCount?: number };
  const crawlPages =
    ((audit.crawlSummary as {
      pages?: Array<{
        url: string;
        title?: string;
        metaDescription?: string;
        h1Primary?: string;
        wordCount?: number;
        imagesWithoutAlt?: number;
      }>;
    })?.pages || []);

  let competitorList = existingCompetitors;
  if (competitorList.length === 0) {
    const compRes = await discoverCompetitorsWithSearchGrounding({
      domain: audit.domain,
      homepageTitle: seoMetrics.homepageTitle || audit.domain,
      homepageTextSnippet: seoMetrics.homepageMetaDescription || seoMetrics.homepageTitle || '',
      topHeadings: seoMetrics.h1Primary ? [seoMetrics.h1Primary] : [],
    });
    competitorList = compRes.competitors.slice(0, 10);
    if (competitorList.length > 0) {
      await CompetitorModel.deleteMany({
        userId,
        websiteId: audit.websiteId,
        source: 'search_grounded',
      });
      await CompetitorModel.insertMany(
        competitorList.map((c: unknown) => {
          const item = c as Record<string, unknown>;
          return {
            userId,
            websiteId: audit.websiteId,
            auditId: audit._id,
            domain: String(item.domain || ''),
            source: 'search_grounded',
            estimatedOrganicTraffic: String(item.estimatedOrganicTraffic || 'N/A'),
            rankingKeywordsEstimate: String(item.rankingKeywordsEstimate || 'N/A'),
            topPages: Array.isArray(item.topPages) ? item.topPages : [],
            contentTopics: Array.isArray(item.contentTopics) ? item.contentTopics : [],
            keywordGaps: Array.isArray(item.keywordGaps) ? item.keywordGaps : [],
            backlinkOpportunities: Array.isArray(item.backlinkOpportunities)
              ? item.backlinkOpportunities
              : [],
            strategyComparison: String(item.strategyComparison || ''),
            publicSnapshot: null,
            isEstimate: true,
          };
        })
      );
    }
  }

  if (existingRecs.length > 0) {
    audit.competitorData = competitorList;
    audit.markModified('competitorData');
    await audit.save();
    return { audit: audit.toObject(), recommendations: existingRecs };
  }

  const aiResult = await generateAuditAiRecommendations({
    domain: audit.domain,
    url: audit.url,
    pagesCrawled: crawlPages.length || 1,
    homepageTitle: seoMetrics.homepageTitle || audit.domain,
    homepageMetaDescription: seoMetrics.homepageMetaDescription || '',
    homepageH1s: seoMetrics.h1Primary ? [seoMetrics.h1Primary] : [],
    homepageWordCount: contentMetrics.homepageWordCount || 0,
    homepageTextSnippet: seoMetrics.homepageMetaDescription || seoMetrics.homepageTitle || '',
    topHeadings: seoMetrics.h1Primary ? [seoMetrics.h1Primary] : [],
    issuesSummary: findings.map((f) => `${f.severity.toUpperCase()}: ${f.title}`),
    pagesSummary: crawlPages.slice(0, 5).map((p) => ({
      url: p.url,
      title: p.title || '',
      metaDescription: p.metaDescription || '',
      h1: p.h1Primary || '',
      wordCount: p.wordCount || 0,
      missingAltCount: p.imagesWithoutAlt || 0,
    })),
  });

  const computedFindings: ComputedFinding[] = findings.map((f) => ({
    category: f.category,
    severity: f.severity,
    title: f.title,
    description: f.description,
    affectedUrl: f.affectedUrl || audit.url,
    evidence: f.evidence || '',
    measurementType: f.measurementType,
    scoreImpact: f.scoreImpact || 0,
  }));

  const ruleRecs = buildRuleBasedFallbackRecommendations(
    computedFindings,
    audit.url,
    seoMetrics.homepageTitle || '',
    seoMetrics.homepageMetaDescription || ''
  );

  const rawCombinedRecs = [
    ...aiResult.recommendations.slice(0, planLimits.aiRecommendationsLimit).map((r) => ({
      ...r,
      sourceType: 'ai_recommendation' as const,
    })),
    ...(aiResult.available && aiResult.recommendations.length > 0 ? [] : ruleRecs),
  ];
  const nowIso = new Date().toISOString();
  const createdRecs = rawCombinedRecs.map((r) => ({
    _id: genId(),
    auditId: String(audit._id),
    ...normalizeRecommendation(r, audit.url),
    status: 'open' as const,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  audit.recommendations = createdRecs;
  audit.recommendationsCount = createdRecs.length;
  audit.competitorData = competitorList;
  audit.aiAnalysisStatus = aiResult.available
    ? 'completed'
    : toUserFriendlyError(
        aiResult.reason,
        'AI recommendations are temporarily unavailable.',
        'audit'
      );
  audit.organicOpportunities = {
    ...((audit.organicOpportunities as Record<string, unknown>) || {}),
    keywordOpportunities: aiResult.keywordOpportunities,
  };
  audit.markModified('recommendations');
  audit.markModified('competitorData');
  audit.markModified('organicOpportunities');
  await audit.save();

  await updateStep(
    String(audit._id),
    8,
    'completed',
    competitorList.length > 0
      ? `Identified ${competitorList.length} relevant competitors`
      : 'Competitor lookup unavailable'
  );
  await updateStep(
    String(audit._id),
    9,
    'completed',
    aiResult.available && aiResult.recommendations.length > 0
      ? `Generated ${createdRecs.length} AI-backed recommendations`
      : `Generated ${createdRecs.length} diagnostic recommendations`
  );

  return { audit: audit.toObject(), recommendations: createdRecs };
}

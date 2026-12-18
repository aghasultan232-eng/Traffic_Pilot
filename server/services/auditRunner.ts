import { DEFAULT_PLANS } from '../config/env.ts';
import {
  ActivityLogModel,
  AuditFindingModel,
  AuditModel,
  CompetitorModel,
  PlanConfigModel,
  RecommendationModel,
  SubscriptionModel,
  UserModel,
  WebsiteModel,
} from '../models/index.ts';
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
  await AuditModel.updateOne(
    { _id: auditId, 'steps.step': stepNumber },
    {
      $set: {
        currentStep: stepNumber,
        'steps.$.status': status,
        'steps.$.detail': detail,
      },
    }
  );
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
        'Resolving technical and on-page search friction helps search engines crawl, understand, and surface your pages for high-intent US buyers.',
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
    problemDescription:
      String(rec.problemDescription || 'Detected an on-page or technical optimization opportunity.').trim(),
    whyItMatters:
      String(
        rec.whyItMatters ||
          'Improving crawl clarity and relevance helps search engines rank your pages for qualified traffic.'
      ).trim(),
    affectedUrl: String(rec.affectedUrl || fallbackUrl).trim() || fallbackUrl,
    severity,
    priority,
    suggestedSolution:
      String(rec.suggestedSolution || 'Review the affected page and apply the recommended update.').trim(),
    currentValue: String(rec.currentValue || ''),
    suggestedValue: String(rec.suggestedValue || ''),
    expectedBenefit:
      String(rec.expectedBenefit || 'Supports stronger organic visibility and click-through performance.').trim(),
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
  userId: string;
  websiteId: string;
  targetUrl: string;
}) {
  const { auditId, userId, websiteId, targetUrl } = params;
  activeAuditJobs.add(auditId);

  try {
    await AuditModel.updateOne({ _id: auditId }, { $set: { auditStatus: 'running' } });

    const user = await UserModel.findById(userId).lean();
    const planKey = (user?.subscriptionPlan as 'free' | 'pro' | 'business') || 'free';
    const isPaidPlan = planKey !== 'free';
    const customPlan = await PlanConfigModel.findOne({ planId: planKey }).lean();
    const planLimits = customPlan || DEFAULT_PLANS[planKey];

    // Step 1: Checking website availability
    await updateStep(auditId, 1, 'running', `Connecting to ${targetUrl}`);
    const avail = await checkAvailabilityAndCrawlHomepage(targetUrl);
    await updateStep(
      auditId,
      1,
      'completed',
      `HTTP ${avail.homeRes.status} · ${avail.homeRes.ttfbMs} ms TTFB`
    );

    // Step 2: Crawling website pages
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

    // Step 3: Analyzing SEO structure
    await updateStep(auditId, 3, 'running', 'Inspecting titles, headings, canonicals, and schema');
    const totalImages = crawlSub.pages.reduce((s, p) => s + p.totalImages, 0);
    const missingAltImages = crawlSub.pages.reduce((s, p) => s + p.imagesWithoutAlt, 0);
    await updateStep(
      auditId,
      3,
      'completed',
      `${crawlSub.duplicateTitles.length} duplicate titles · ${missingAltImages}/${totalImages} images missing alt`
    );

    // Step 4: Checking page performance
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

    // Step 5: Analyzing content quality
    await updateStep(auditId, 5, 'running', 'Evaluating content depth and search intent');
    const avgWords = Math.round(
      crawlSub.pages.reduce((s, p) => s + p.wordCount, 0) / Math.max(1, crawlSub.pages.length)
    );
    await updateStep(auditId, 5, 'completed', `Average ${avgWords} words across crawled pages`);

    // Step 6: Checking mobile usability
    await updateStep(auditId, 6, 'running', 'Checking viewport configuration and mobile scores');
    await updateStep(
      auditId,
      6,
      'completed',
      avail.homepage.hasViewportMeta ? 'Viewport meta configured' : 'Missing mobile viewport meta'
    );

    const scoreResult = calculateExplainableScore(fullCrawl);

    throwIfCancelled(auditId);

    // Step 7: Keyword & search intent signals (Paid plans only)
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
        'Recorded page diagnostics (AI insights available on Paid plans)'
      );
    }

    throwIfCancelled(auditId);

    // Step 8: Analyzing top 10 competitors (Paid plans only)
    let competitorList: Awaited<ReturnType<typeof discoverCompetitorsWithSearchGrounding>>['competitors'] = [];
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
        'Skipped — Competitor analysis is available on Paid plans (Pro & Business)'
      );
    }

    throwIfCancelled(auditId);

    // Step 9: Generating AI recommendations (Paid plans only)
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
        'Skipped — AI recommendations are available on Paid plans (Pro & Business)'
      );
    }

    // Step 10: Preparing final report & persisting all collections
    await updateStep(auditId, 10, 'running', 'Saving audit report and findings');

    if (scoreResult.findings.length > 0) {
      await AuditFindingModel.insertMany(
        scoreResult.findings.map((f) => ({
          userId,
          auditId,
          websiteId,
          ...f,
        }))
      );
    }

    if (isPaidPlan && combinedRecs.length > 0) {
      await RecommendationModel.insertMany(
        combinedRecs.map((r) => ({
          userId,
          auditId,
          websiteId,
          ...r,
        }))
      );
    }

    if (isPaidPlan && competitorList.length > 0) {
      await CompetitorModel.deleteMany({ userId, websiteId, source: 'search_grounded' });
      await CompetitorModel.insertMany(
        competitorList.map((c) => ({
          userId,
          websiteId,
          auditId,
          ...c,
          source: 'search_grounded',
          isEstimate: true,
        }))
      );
    }

    const criticalCount = scoreResult.findings.filter((f) => f.severity === 'critical').length;

    await AuditModel.updateOne(
      { _id: auditId },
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
          findingsCount: scoreResult.findings.length,
          criticalCount,
          recommendationsCount: combinedRecs.length,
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
        },
      }
    );

    await WebsiteModel.updateOne(
      { _id: websiteId },
      { $set: { websiteName: avail.homepage.title || fullCrawl.domain } }
    );

    await SubscriptionModel.updateOne(
      { userId },
      { $inc: { auditsUsedThisMonth: 1 } }
    );

    await ActivityLogModel.create({
      userId,
      action: 'audit_completed',
      category: 'audit',
      title: `Audit completed for ${fullCrawl.domain}`,
      details: `Score: ${scoreResult.overallScore}/100 (${scoreResult.scoreLabel}) · ${criticalCount} critical issue(s) · ${competitorList.length} competitors`,
      severity: criticalCount > 0 ? 'warning' : 'success',
    });

    if (user?.email) {
      void sendAuditCompleteEmail(
        user.email,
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
    await AuditModel.updateOne(
      { _id: auditId },
      {
        $set: {
          auditStatus: 'failed',
          errorMessage: friendlyMessage,
        },
      }
    );
    await ActivityLogModel.create({
      userId,
      action: err instanceof AuditCancelledError ? 'audit_cancelled' : 'audit_failed',
      category: 'audit',
      title: err instanceof AuditCancelledError ? `Audit cancelled for ${targetUrl}` : `Audit failed for ${targetUrl}`,
      details: friendlyMessage,
      severity: 'error',
    });
  } finally {
    activeAuditJobs.delete(auditId);
    cancelledAuditJobs.delete(auditId);
  }
}

export async function generateRecommendationsForVerifiedAudit(params: {
  auditId: string;
  userId: string;
}) {
  const { auditId, userId } = params;
  const audit = await AuditModel.findOne({ _id: auditId, userId }).lean();
  if (!audit) throw new Error('Audit not found.');
  if (audit.auditStatus !== 'completed') {
    throw new Error('Audit must be completed before generating recommendations.');
  }

  const user = await UserModel.findById(userId).lean();
  const planKey = (user?.subscriptionPlan as 'free' | 'pro' | 'business') || 'free';
  if (planKey === 'free') {
    throw new Error('AI recommendations and competitor analysis require a Paid plan (Pro or Business).');
  }

  const customPlan = await PlanConfigModel.findOne({ planId: planKey }).lean();
  const planLimits = customPlan || DEFAULT_PLANS[planKey];

  const existingRecs = await RecommendationModel.find({ auditId: audit._id, userId }).lean();
  const existingCompetitors = Array.isArray(audit.competitorData) ? audit.competitorData : [];
  if (existingRecs.length > 0 && existingCompetitors.length > 0) {
    return { audit, recommendations: existingRecs };
  }

  const findings = await AuditFindingModel.find({ auditId: audit._id, userId }).lean();
  const seoMetrics = (audit.seoMetrics || {}) as {
    homepageTitle?: string;
    homepageMetaDescription?: string;
    h1Primary?: string;
  };
  const contentMetrics = (audit.contentMetrics || {}) as { homepageWordCount?: number };
  const crawlPages =
    ((audit.crawlSummary as { pages?: Array<{
      url: string;
      title?: string;
      metaDescription?: string;
      h1Primary?: string;
      wordCount?: number;
      imagesWithoutAlt?: number;
    }> })?.pages || []);

  let competitorList: Array<Record<string, unknown>> = existingCompetitors as Array<
    Record<string, unknown>
  >;
  if (competitorList.length === 0) {
    const compRes = await discoverCompetitorsWithSearchGrounding({
      domain: audit.domain,
      homepageTitle: seoMetrics.homepageTitle || audit.domain,
      homepageTextSnippet: seoMetrics.homepageMetaDescription || seoMetrics.homepageTitle || '',
      topHeadings: seoMetrics.h1Primary ? [seoMetrics.h1Primary] : [],
    });
    competitorList = compRes.competitors.slice(0, 10) as unknown as Array<
      Record<string, unknown>
    >;
    if (competitorList.length > 0) {
      await CompetitorModel.deleteMany({
        userId,
        websiteId: audit.websiteId,
        source: 'search_grounded',
      });
      await CompetitorModel.insertMany(
        competitorList.map((c) => ({
          userId,
          websiteId: audit.websiteId,
          auditId: audit._id,
          ...c,
          source: 'search_grounded',
          isEstimate: true,
        }))
      );
    }
  }

  if (existingRecs.length > 0) {
    const updatedAudit = await AuditModel.findOneAndUpdate(
      { _id: audit._id },
      { $set: { competitorData: competitorList } },
      { new: true }
    ).lean();
    return { audit: updatedAudit || audit, recommendations: existingRecs };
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
    category: f.category as ComputedFinding['category'],
    severity: f.severity as ComputedFinding['severity'],
    title: f.title,
    description: f.description,
    affectedUrl: f.affectedUrl || audit.url,
    evidence: f.evidence || '',
    measurementType: f.measurementType as ComputedFinding['measurementType'],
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
  const combinedRecs = rawCombinedRecs.map((r) => normalizeRecommendation(r, audit.url));

  const inserted =
    combinedRecs.length > 0
      ? await RecommendationModel.insertMany(
          combinedRecs.map((r) => ({
            userId,
            auditId: audit._id,
            websiteId: audit.websiteId,
            ...r,
          }))
        )
      : [];

  const updatedAudit = await AuditModel.findOneAndUpdate(
    { _id: audit._id },
    {
      $set: {
        recommendationsCount: inserted.length,
        competitorData: competitorList,
        aiAnalysisStatus: aiResult.available
          ? 'completed'
          : toUserFriendlyError(
              aiResult.reason,
              'AI recommendations are temporarily unavailable.',
              'audit'
            ),
        'organicOpportunities.keywordOpportunities': aiResult.keywordOpportunities,
      },
    },
    { new: true }
  ).lean();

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
      ? `Generated ${inserted.length} AI-backed recommendations`
      : `Generated ${inserted.length} diagnostic recommendations`
  );

  return {
    audit: updatedAudit || audit,
    recommendations: inserted,
  };
}

import crypto from 'crypto';
import { env } from '../config/env.ts';
import { AuditModel, TrialRecordModel } from '../models/index.ts';
import {
  checkAvailabilityAndCrawlHomepage,
  crawlRemainingPagesAndChecks,
  runPageSpeedChecks,
} from './crawler.ts';
import { generateAuditAiRecommendations } from './gemini.ts';
import {
  buildCompetitorJobInputFromCrawledPages,
  runCompetitorIntelligenceJob,
} from './competitorIntelligence.ts';
import { calculateExplainableScore, type ComputedFinding } from './scoring.ts';
import { toUserFriendlyError } from '../utils/userErrors.ts';

const globalAuditState = globalThis as typeof globalThis & {
  __tpActiveAuditJobs?: Set<string>;
};

const activeAuditJobs = (globalAuditState.__tpActiveAuditJobs ??= new Set<string>());

export function isAuditJobActive(auditId: string): boolean {
  return activeAuditJobs.has(auditId);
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
  'Generating improvement suggestions',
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
  ).catch(() => null);
}

function buildRuleBasedSuggestions(
  findings: ComputedFinding[],
  homepageUrl: string,
  homepageTitle: string,
  homepageMeta: string
) {
  return findings.slice(0, env.maxRecommendations).map((f) => {
    const isTitle = f.title.toLowerCase().includes('title');
    const isMeta = f.title.toLowerCase().includes('meta description');
    const isH1 = f.title.toLowerCase().includes('h1');
    return {
      title: f.title,
      problemDescription: f.description,
      whyItMatters:
        'Resolving technical and on-page search issues helps Google crawl, understand, and rank your pages more effectively.',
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
      expectedBenefit: 'Improves crawlability, search snippet clarity, and organic visibility.',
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
    title: String(rec.title || 'SEO Improvement Opportunity').trim().slice(0, 240),
    problemDescription: String(
      rec.problemDescription || 'Detected an on-page or technical improvement opportunity.'
    ).trim(),
    whyItMatters: String(
      rec.whyItMatters ||
        'Improving crawl clarity and relevance helps search engines index and rank your pages.'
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

export async function runAnonymousAuditJob(params: {
  auditId: string;
  targetUrl: string;
  visitorIdHash: string;
  ipHash: string;
  fingerprintHash: string;
  isAgencyAudit?: boolean;
  countryCode?: string;
  languageCode?: string;
  awaitCompetitors?: boolean;
}) {
  const {
    auditId,
    targetUrl,
    visitorIdHash,
    ipHash,
    fingerprintHash,
    isAgencyAudit,
    countryCode,
    languageCode,
    awaitCompetitors,
  } = params;
  activeAuditJobs.add(auditId);

  try {
    await AuditModel.updateOne({ _id: auditId }, { $set: { auditStatus: 'running' } });

    // Step 1: Availability & homepage HTML fetch
    await updateStep(auditId, 1, 'running', `Connecting to ${targetUrl}`);
    const avail = await checkAvailabilityAndCrawlHomepage(targetUrl);
    await updateStep(
      auditId,
      1,
      'completed',
      `HTTP ${avail.homeRes.status} · ${avail.homeRes.ttfbMs} ms response`
    );

    // Step 2: Crawl internal pages, robots.txt, sitemap.xml, broken links
    await updateStep(auditId, 2, 'running', `Scanning up to ${env.maxCrawlPages} pages`);
    const crawlSub = await crawlRemainingPagesAndChecks({
      origin: avail.origin,
      homepage: avail.homepage,
      maxPages: env.maxCrawlPages,
    });
    await updateStep(
      auditId,
      2,
      'completed',
      `Crawled ${crawlSub.pages.length} page(s) · ${crawlSub.brokenLinks.length} broken link(s)`
    );

    // Step 3: SEO structure checks
    await updateStep(auditId, 3, 'running', 'Inspecting titles, headings, canonicals, and schema');
    const totalImages = crawlSub.pages.reduce((s, p) => s + p.totalImages, 0);
    const missingAltImages = crawlSub.pages.reduce((s, p) => s + p.imagesWithoutAlt, 0);
    await updateStep(
      auditId,
      3,
      'completed',
      `${crawlSub.duplicateTitles.length} duplicate titles · ${missingAltImages}/${totalImages} images missing alt`
    );

    // Step 4: Performance & Google PageSpeed Insights
    await updateStep(auditId, 4, 'running', 'Checking speed & Core Web Vitals');
    const psi = await runPageSpeedChecks(avail.homeRes.finalUrl);
    await updateStep(
      auditId,
      4,
      'completed',
      psi.mobile.available
        ? `Mobile speed: ${psi.mobile.performanceScore}/100`
        : `Server response: ${avail.homeRes.ttfbMs} ms`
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

    // Step 5: Content depth
    await updateStep(auditId, 5, 'running', 'Evaluating content depth and structure');
    const avgWords = Math.round(
      crawlSub.pages.reduce((s, p) => s + p.wordCount, 0) / Math.max(1, crawlSub.pages.length)
    );
    await updateStep(auditId, 5, 'completed', `Average ${avgWords} words per page`);

    // Step 6: Mobile usability
    await updateStep(auditId, 6, 'running', 'Checking mobile viewport and accessibility');
    await updateStep(
      auditId,
      6,
      'completed',
      avail.homepage.hasViewportMeta ? 'Mobile viewport configured' : 'Missing mobile viewport tag'
    );

    const scoreResult = calculateExplainableScore(fullCrawl);

    // Step 7: Improvement suggestions (real Gemini analysis with rule-based fallback)
    await updateStep(auditId, 7, 'running', 'Generating actionable improvement suggestions');
    const aiResult = await generateAuditAiRecommendations({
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

    const ruleRecs = buildRuleBasedSuggestions(
      scoreResult.findings,
      avail.homepage.url,
      avail.homepage.title,
      avail.homepage.metaDescription
    );

    const rawCombined =
      aiResult.available && aiResult.recommendations.length > 0
        ? aiResult.recommendations.slice(0, env.maxRecommendations).map((r) => ({
            ...r,
            sourceType: 'ai_recommendation' as const,
          }))
        : ruleRecs;

    const combinedRecs = rawCombined.map((r) => normalizeRecommendation(r, avail.homepage.url));

    await updateStep(
      auditId,
      7,
      'completed',
      `Prepared ${combinedRecs.length} improvement suggestion(s)`
    );

    // Step 8: Persist completed audit & mark one-time trial as USED
    await updateStep(auditId, 8, 'running', 'Preparing final report');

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

    const storedRecs = combinedRecs.map((r) => ({
      _id: genId(),
      auditId,
      ...r,
      createdAt: nowIso,
    }));

    await AuditModel.updateOne(
      { _id: auditId },
      {
        $set: {
          domain: fullCrawl.domain,
          url: fullCrawl.normalizedUrl,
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
            keywordOpportunities: aiResult.keywordOpportunities,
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
          aiAnalysisStatus: aiResult.available ? 'completed' : 'diagnostic_rules',
          auditStatus: 'completed',
          competitorStatus: 'running',
          competitorProgress: 5,
          competitorDetail: 'Queued automatic SEO competitor discovery',
          competitorError: null,
        },
      }
    );

    // Permanently mark visitor and network IP hash as trial_used ONLY after successful public completion.
    // Agency staff audits skip trial consumption so teams can run unlimited client audits.
    if (!isAgencyAudit) {
      try {
        await TrialRecordModel.create({
          visitorIdHash,
          ipHash,
          fingerprintHash,
          status: 'trial_used',
          used: true,
          auditId,
          auditedDomain: fullCrawl.domain,
          auditedUrl: fullCrawl.normalizedUrl,
          usedAt: new Date(),
        });
      } catch (dupErr: unknown) {
        const code = (dupErr as { code?: number })?.code;
        if (code !== 11000) throw dupErr;
      }
    }

    await updateStep(auditId, 8, 'completed', 'Audit report ready');

    // Launch async competitor discovery so it never delays or fails the main audit.
    // On Vercel serverless, awaiting it inside waitUntil keeps the container alive until done.
    const competitorInput = buildCompetitorJobInputFromCrawledPages(
      auditId,
      fullCrawl.domain,
      fullCrawl.normalizedUrl,
      avail.homepage,
      fullCrawl.pages,
      countryCode || 'us',
      languageCode || 'en'
    );
    const compPromise = runCompetitorIntelligenceJob(competitorInput).catch((compErr) => {
      console.error('[Traffic Pilot] Background competitor job error:', compErr);
    });
    if (awaitCompetitors) {
      await compPromise;
    }
  } catch (err) {
    const rawMessage = err instanceof Error ? err.message : 'Website audit failed';
    console.error('[Traffic Pilot Audit Runner] Failed:', rawMessage);
    const friendlyMessage = toUserFriendlyError(
      err,
      'We were unable to finish auditing this website. Please verify the site is online and try again.',
      'audit'
    );
    await AuditModel.updateOne(
      { _id: auditId },
      { $set: { auditStatus: 'failed', errorMessage: friendlyMessage } }
    ).catch(() => null);
  } finally {
    activeAuditJobs.delete(auditId);
  }
}

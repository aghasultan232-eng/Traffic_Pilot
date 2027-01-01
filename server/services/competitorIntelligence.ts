import { GoogleGenAI } from '@google/genai';
import * as cheerio from 'cheerio';
import { env } from '../config/env.ts';
import { AuditModel, CompetitorCacheModel } from '../models/index.ts';
import { safeFetchPublicUrl } from './ssrf.ts';
import type { CrawledPageData } from './crawler.ts';

const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const globalCompetitorState = globalThis as typeof globalThis & {
  __tpActiveCompetitorJobs?: Set<string>;
};
const activeCompetitorJobs = (globalCompetitorState.__tpActiveCompetitorJobs ??= new Set<string>());

export function isCompetitorJobActive(auditId: string): boolean {
  return activeCompetitorJobs.has(auditId);
}

// ==================== SHARED REPORT TYPES ====================

export type CompetitorType = 'direct_business' | 'organic_seo' | 'content';

export interface TargetSiteProfile {
  industry: string;
  businessNiche: string;
  businessCategory: string;
  productsOrServices: string[];
  targetAudience: string;
  mainTopics: string[];
  primaryKeywords: string[];
  secondaryKeywords: string[];
  searchQueries: string[];
}

export interface CompetitorTopPage {
  url: string;
  title: string;
  source: 'serp' | 'crawl';
  position?: number;
}

export interface CompetitorSeoPerformance {
  estimatedOrganicTraffic: number | null;
  rankingKeywordsCount: number | null;
  domainAuthority: number | null;
  referringDomains: number | null;
  metricsUnavailableReason: string;
  serpAppearances: number;
  averageSerpPosition: number | null;
  queriesMatched: string[];
  keywordOverlap: string[];
  keywordOverlapPercent: number;
  backlinkOpportunities: string[];
}

export interface CompetitorContentStrategy {
  topPages: CompetitorTopPage[];
  contentTopics: string[];
  blogStrategy: string;
  contentFormats: string[];
  landingPageStructure: string;
  internalLinkingStrategy: string;
  mainSearchIntent: string;
}

export interface CompetitorKeywordStrategy {
  primaryKeywords: string[];
  secondaryKeywords: string[];
  longTailKeywords: string[];
  commercialKeywords: string[];
  outperformingKeywords: string[];
}

export interface CompetitorWhatTheyAreDoing {
  attractingOrganicVisitors: string;
  contentPublishing: string;
  promotedServicesOrProducts: string;
  targetedKeywords: string;
  pageCompetitiveness: string;
  workingSeoStrategies: string;
  opportunitiesToLearn: string;
}

export interface CompetitorProfile {
  rank: number;
  domain: string;
  websiteUrl: string;
  competitorType: CompetitorType;
  relevanceScore: number;
  crawlStatus: 'crawled' | 'limited';
  overview: {
    domain: string;
    websiteUrl: string;
    title: string;
    businessCategory: string;
    productsOrServices: string[];
    targetAudience: string;
  };
  seoPerformance: CompetitorSeoPerformance;
  contentStrategy: CompetitorContentStrategy;
  keywordStrategy: CompetitorKeywordStrategy;
  whatTheyAreDoing: CompetitorWhatTheyAreDoing;
  mainContentStrategySummary: string;
  mainCompetitiveAdvantage: string;
  evidenceSummary: {
    wordCount: number;
    internalLinksCount: number;
    hasBlog: boolean;
    hasSchema: boolean;
    schemaTypes: string[];
    h1: string;
  };
}

export interface CompetitiveAdvantagePlan {
  executiveSummary: string;
  keywordGaps: Array<{
    keyword: string;
    intent: string;
    competitorsCovering: string[];
    opportunity: string;
  }>;
  contentGaps: Array<{
    topic: string;
    format: string;
    competitorsCovering: string[];
    whyItMatters: string;
  }>;
  seoImprovements: Array<{
    area: string;
    currentGap: string;
    recommendation: string;
    expectedImpact: string;
  }>;
  contentOpportunities: Array<{
    title: string;
    format: string;
    targetKeyword: string;
    searchIntent: string;
    angle: string;
  }>;
  backlinkOpportunities: Array<{
    opportunity: string;
    sourceType: string;
    tactic: string;
    basedOn: string;
  }>;
  priorityActionPlan: {
    high: Array<{ title: string; action: string; rationale: string; impact: string }>;
    medium: Array<{ title: string; action: string; rationale: string; impact: string }>;
    low: Array<{ title: string; action: string; rationale: string; impact: string }>;
  };
}

export interface CompetitorIntelligenceReport {
  domain: string;
  targetUrl: string;
  generatedAt: string;
  cached: boolean;
  targetProfile: TargetSiteProfile;
  queriesExecuted: string[];
  totalSerpResultsAnalyzed: number;
  competitors: CompetitorProfile[];
  competitiveAdvantage: CompetitiveAdvantagePlan;
  dataSources: string[];
  limitations: string[];
}

// ==================== EXCLUSION LISTS ====================

const SOCIAL_AND_UGC_DOMAINS = [
  'facebook.com',
  'fb.com',
  'instagram.com',
  'linkedin.com',
  'twitter.com',
  'x.com',
  'youtube.com',
  'youtu.be',
  'tiktok.com',
  'pinterest.com',
  'reddit.com',
  'quora.com',
  'threads.net',
  'snapchat.com',
  'discord.com',
  'discord.gg',
  't.me',
  'telegram.org',
  'medium.com',
  'substack.com',
  'tumblr.com',
  'flickr.com',
  'vimeo.com',
  'dailymotion.com',
];

const SEARCH_ENGINE_DOMAINS = [
  'google.com',
  'bing.com',
  'yahoo.com',
  'duckduckgo.com',
  'baidu.com',
  'yandex.com',
  'ecosia.org',
  'ask.com',
  'aol.com',
];

const DIRECTORY_AND_MARKETPLACE_DOMAINS = [
  'wikipedia.org',
  'wikimedia.org',
  'wiktionary.org',
  'britannica.com',
  'merriam-webster.com',
  'dictionary.com',
  'thesaurus.com',
  'yelp.com',
  'yellowpages.com',
  'bbb.org',
  'tripadvisor.com',
  'foursquare.com',
  'mapquest.com',
  'crunchbase.com',
  'pitchbook.com',
  'zoominfo.com',
  'apollo.io',
  'dnb.com',
  'g2.com',
  'capterra.com',
  'getapp.com',
  'softwareadvice.com',
  'trustradius.com',
  'clutch.co',
  'goodfirms.co',
  'designrush.com',
  'sortlist.com',
  'upwork.com',
  'fiverr.com',
  'freelancer.com',
  'toptal.com',
  'trustpilot.com',
  'sitejabber.com',
  'glassdoor.com',
  'indeed.com',
  'ziprecruiter.com',
  'monster.com',
  'careerbuilder.com',
  'amazon.com',
  'ebay.com',
  'etsy.com',
  'walmart.com',
  'target.com',
  'bestbuy.com',
  'alibaba.com',
  'aliexpress.com',
  'producthunt.com',
  'alternativeto.net',
  'sourceforge.net',
  'github.com',
  'gitlab.com',
  'bitbucket.org',
  'stackoverflow.com',
  'stackexchange.com',
  'apps.apple.com',
  'play.google.com',
  'chromewebstore.google.com',
  'chrome.google.com',
  'addons.mozilla.org',
  'archive.org',
  'slideshare.net',
  'scribd.com',
  'issuu.com',
  'coursera.org',
  'udemy.com',
  'edx.org',
  'skillshare.com',
  'khanacademy.org',
  'eventbrite.com',
  'meetup.com',
];

const NEWS_AND_MEDIA_DOMAINS = [
  'nytimes.com',
  'washingtonpost.com',
  'bbc.com',
  'bbc.co.uk',
  'cnn.com',
  'forbes.com',
  'bloomberg.com',
  'reuters.com',
  'apnews.com',
  'wsj.com',
  'ft.com',
  'cnbc.com',
  'businessinsider.com',
  'insider.com',
  'usatoday.com',
  'theguardian.com',
  'huffpost.com',
  'vox.com',
  'theverge.com',
  'techcrunch.com',
  'wired.com',
  'mashable.com',
  'zdnet.com',
  'cnet.com',
  'engadget.com',
  'arstechnica.com',
  'venturebeat.com',
  'fastcompany.com',
  'inc.com',
  'entrepreneur.com',
  'time.com',
  'newsweek.com',
  'nbcnews.com',
  'abcnews.go.com',
  'cbsnews.com',
  'foxnews.com',
  'axios.com',
  'politico.com',
  'economist.com',
  'npr.org',
  'investopedia.com',
  'pcmag.com',
  'techradar.com',
  'tomsguide.com',
  'zapier.com', // general aggregator blogs occasionally appear for SMB queries — keep only if target is automation? Handled below
];

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'our',
  'was', 'were', 'have', 'has', 'had', 'not', 'but', 'all', 'can', 'will', 'more',
  'about', 'into', 'than', 'then', 'when', 'where', 'what', 'which', 'how', 'why',
  'who', 'its', 'their', 'they', 'them', 'also', 'just', 'one', 'two', 'new', 'best',
  'top', 'free', 'online', 'home', 'page', 'site', 'website', 'web', 'com', 'org',
  'net', 'get', 'use', 'make', 'made', 'like', 'help', 'learn', 'read', 'view',
]);

// ==================== HELPERS ====================

function createGeminiClient(): GoogleGenAI | null {
  if (!env.geminiApiKey) return null;
  return new GoogleGenAI({
    apiKey: env.geminiApiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`)),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function parseJsonObject<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function normalizeRootDomain(input: string): string {
  try {
    const url = /^https?:\/\//i.test(input) ? new URL(input) : new URL(`https://${input}`);
    return url.hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return input
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .split('/')[0]
      .split('?')[0]
      .trim();
  }
}

function matchesDomainList(domain: string, list: string[]): boolean {
  return list.some((entry) => domain === entry || domain.endsWith(`.${entry}`));
}

function isExcludedDomain(domain: string, targetDomain: string, targetProfile: TargetSiteProfile): boolean {
  if (!domain || !domain.includes('.')) return true;
  if (domain === targetDomain || domain.endsWith(`.${targetDomain}`) || targetDomain.endsWith(`.${domain}`)) {
    return true;
  }

  // Filter out Google country variants & subdomains
  if (/^(?:[a-z]+\.)?google\.[a-z.]+$/.test(domain)) return true;

  // Exclude .gov / .edu unless target itself is one
  const isTargetGovEdu = /\.(gov|edu|mil)(?:\.[a-z]{2})?$/.test(targetDomain);
  if (!isTargetGovEdu && /\.(gov|edu|mil)(?:\.[a-z]{2})?$/.test(domain)) return true;

  if (matchesDomainList(domain, SOCIAL_AND_UGC_DOMAINS)) return true;
  if (matchesDomainList(domain, SEARCH_ENGINE_DOMAINS)) return true;
  if (matchesDomainList(domain, DIRECTORY_AND_MARKETPLACE_DOMAINS)) return true;

  // Allow news/media sites ONLY if target industry is actually news/media/publishing
  const industryLower = `${targetProfile.industry} ${targetProfile.businessNiche} ${targetProfile.businessCategory}`.toLowerCase();
  const isTargetNews = /\b(news|media|journalism|magazine|newspaper|publishing)\b/.test(industryLower);
  const isTargetAutomation = /\b(automation|workflow|integration|no-code|ipaas)\b/.test(industryLower);
  if (!isTargetNews && matchesDomainList(domain, NEWS_AND_MEDIA_DOMAINS)) {
    if (domain === 'zapier.com' && isTargetAutomation) return false;
    return true;
  }

  return false;
}

function tokenize(text: string): string[] {
  return (text || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));
}

function cleanStringArray(val: unknown, max: number): string[] {
  if (!Array.isArray(val)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of val) {
    const s = String(item || '').replace(/\s+/g, ' ').trim();
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s.slice(0, 140));
    if (out.length >= max) break;
  }
  return out;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, idx: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function run() {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  }

  const workers = Array.from({ length: Math.min(limit, items.length) }, () => run());
  await Promise.all(workers);
  return results;
}

async function updateCompetitorProgress(
  auditId: string,
  status: 'pending' | 'running' | 'completed' | 'failed' | 'unavailable',
  progress: number,
  detail: string,
  extra: Record<string, unknown> = {}
) {
  await AuditModel.updateOne(
    { _id: auditId },
    {
      $set: {
        competitorStatus: status,
        competitorProgress: progress,
        competitorDetail: detail,
        competitorUpdatedAt: new Date(),
        ...extra,
      },
    }
  ).catch(() => null);
}

// ==================== STAGE 1: NICHE & KEYWORD EXTRACTION ====================

function buildDeterministicProfile(input: {
  domain: string;
  homepageTitle: string;
  homepageMetaDescription: string;
  homepageH1s: string[];
  homepageTextSnippet: string;
}): TargetSiteProfile {
  const rawTokens = tokenize(
    `${input.homepageTitle} ${input.homepageH1s.join(' ')} ${input.homepageMetaDescription}`
  );
  const counts = new Map<string, number>();
  for (const t of rawTokens) counts.set(t, (counts.get(t) || 0) + 1);
  const topTerms = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([t]) => t);

  const brandBase = input.domain.split('.')[0].replace(/-/g, ' ');
  const primaryKeywords = topTerms.slice(0, 4);
  const corePhrase = input.homepageH1s[0] || input.homepageTitle.split(/[|\-–—]/)[0]?.trim() || brandBase;
  const searchQueries = [
    `${corePhrase}`.slice(0, 70),
    `best ${primaryKeywords.slice(0, 3).join(' ')}`,
    `${primaryKeywords.slice(0, 2).join(' ')} services`,
    `${brandBase} alternatives`,
  ]
    .map((q) => q.replace(/\s+/g, ' ').trim())
    .filter((q) => q.length >= 4);

  return {
    industry: primaryKeywords.slice(0, 2).join(' ') || 'General Online Business',
    businessNiche: corePhrase.slice(0, 100),
    businessCategory: corePhrase.slice(0, 80),
    productsOrServices: input.homepageH1s.slice(0, 3),
    targetAudience: 'Online customers and decision-makers',
    mainTopics: primaryKeywords.slice(0, 5),
    primaryKeywords,
    secondaryKeywords: topTerms.slice(4, 8),
    searchQueries: [...new Set(searchQueries)].slice(0, 5),
  };
}

async function extractTargetSiteProfile(input: {
  domain: string;
  url: string;
  homepageTitle: string;
  homepageMetaDescription: string;
  homepageH1s: string[];
  homepageTextSnippet: string;
  pagesSummary: Array<{ url: string; title: string; h1: string; metaDescription: string }>;
}): Promise<TargetSiteProfile> {
  const fallback = buildDeterministicProfile(input);
  const ai = createGeminiClient();
  if (!ai) return fallback;

  const compactContext = {
    domain: input.domain,
    url: input.url,
    title: input.homepageTitle.slice(0, 140),
    metaDescription: input.homepageMetaDescription.slice(0, 240),
    h1s: input.homepageH1s.slice(0, 4),
    snippet: input.homepageTextSnippet.slice(0, 700),
    pages: input.pagesSummary.slice(0, 5).map((p) => ({
      url: p.url,
      title: p.title.slice(0, 100),
      h1: p.h1.slice(0, 100),
    })),
  };

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are an SEO researcher analyzing a crawled website to discover its real organic search competitors. ' +
          'Identify the site\'s exact business niche, industry, offerings, target audience, topics, keywords, and 5 Google search queries that real potential customers use to find direct competing businesses and SEO leaders. ' +
          'Avoid overly brand-only queries; include 4 unbranded commercial/solution queries and 1 "[brand] alternatives" query (only if it is a known product/SaaS/service; otherwise use another commercial query). ' +
          'Keep every query concise (2 to 6 words). Return valid JSON only.',
        input: `Analyze this website crawl evidence and return JSON matching the schema:\n${JSON.stringify(compactContext)}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              industry: { type: 'string' },
              businessNiche: { type: 'string' },
              businessCategory: { type: 'string' },
              productsOrServices: { type: 'array', items: { type: 'string' } },
              targetAudience: { type: 'string' },
              mainTopics: { type: 'array', items: { type: 'string' } },
              primaryKeywords: { type: 'array', items: { type: 'string' } },
              secondaryKeywords: { type: 'array', items: { type: 'string' } },
              searchQueries: { type: 'array', items: { type: 'string' } },
            },
            required: [
              'industry',
              'businessNiche',
              'businessCategory',
              'productsOrServices',
              'targetAudience',
              'mainTopics',
              'primaryKeywords',
              'secondaryKeywords',
              'searchQueries',
            ],
          },
        },
        store: false,
      }),
      35000,
      'Gemini niche extraction'
    );

    const parsed = parseJsonObject<Partial<TargetSiteProfile>>(interaction.output_text, {});
    const searchQueries = cleanStringArray(parsed.searchQueries, 6);
    const primaryKeywords = cleanStringArray(parsed.primaryKeywords, 6);

    if (searchQueries.length < 2) return fallback;

    return {
      industry: String(parsed.industry || fallback.industry).trim().slice(0, 100),
      businessNiche: String(parsed.businessNiche || fallback.businessNiche).trim().slice(0, 140),
      businessCategory: String(parsed.businessCategory || fallback.businessCategory).trim().slice(0, 100),
      productsOrServices: cleanStringArray(parsed.productsOrServices, 6).length
        ? cleanStringArray(parsed.productsOrServices, 6)
        : fallback.productsOrServices,
      targetAudience: String(parsed.targetAudience || fallback.targetAudience).trim().slice(0, 160),
      mainTopics: cleanStringArray(parsed.mainTopics, 6).length
        ? cleanStringArray(parsed.mainTopics, 6)
        : fallback.mainTopics,
      primaryKeywords: primaryKeywords.length ? primaryKeywords : fallback.primaryKeywords,
      secondaryKeywords: cleanStringArray(parsed.secondaryKeywords, 8),
      searchQueries,
    };
  } catch (err) {
    console.warn(
      '[Traffic Pilot Competitors] Niche extraction fallback:',
      err instanceof Error ? err.message : err
    );
    return fallback;
  }
}

// ==================== STAGE 2: REAL ORGANIC SERP SEARCH (SERPER API) ====================

interface SerperOrganicItem {
  title?: string;
  link?: string;
  snippet?: string;
  position?: number;
}

interface RawSerpHit {
  query: string;
  title: string;
  link: string;
  domain: string;
  snippet: string;
  position: number;
}

async function searchSerperOrganic(
  query: string,
  countryCode = 'us',
  languageCode = 'en'
): Promise<RawSerpHit[]> {
  if (!env.serperApiKey) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch('https://google.serper.dev/search', {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'X-API-KEY': env.serperApiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        q: query,
        num: 10,
        gl: countryCode,
        hl: languageCode,
      }),
    });

    if (!res.ok) {
      console.warn(`[Traffic Pilot Serper] HTTP ${res.status} for query "${query}"`);
      return [];
    }

    const data = (await res.json()) as { organic?: SerperOrganicItem[] };
    const organic = Array.isArray(data.organic) ? data.organic : [];
    const hits: RawSerpHit[] = [];

    for (let i = 0; i < organic.length; i++) {
      const item = organic[i];
      if (!item?.link || !item?.title) continue;
      if (!/^https?:\/\//i.test(item.link)) continue;
      const domain = normalizeRootDomain(item.link);
      if (!domain) continue;
      hits.push({
        query,
        title: String(item.title).trim(),
        link: String(item.link).trim(),
        domain,
        snippet: String(item.snippet || '').trim(),
        position: typeof item.position === 'number' && item.position > 0 ? item.position : i + 1,
      });
    }

    return hits;
  } catch (err) {
    console.warn(
      `[Traffic Pilot Serper] Error for "${query}":`,
      err instanceof Error ? err.message : err
    );
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// ==================== STAGE 3: CANDIDATE SCORING ====================

interface CandidateDomain {
  domain: string;
  websiteUrl: string;
  serpAppearances: number;
  positions: number[];
  averagePosition: number;
  queriesMatched: string[];
  serpHits: RawSerpHit[];
  relevanceScore: number;
}

function rankCompetitorCandidates(
  hits: RawSerpHit[],
  targetDomain: string,
  targetProfile: TargetSiteProfile
): CandidateDomain[] {
  const byDomain = new Map<string, CandidateDomain>();
  const targetKeywords = new Set(
    tokenize(
      [
        ...targetProfile.primaryKeywords,
        ...targetProfile.secondaryKeywords,
        ...targetProfile.mainTopics,
        targetProfile.businessNiche,
        targetProfile.industry,
      ].join(' ')
    )
  );

  for (const hit of hits) {
    if (isExcludedDomain(hit.domain, targetDomain, targetProfile)) continue;

    let candidate = byDomain.get(hit.domain);
    if (!candidate) {
      candidate = {
        domain: hit.domain,
        websiteUrl: `https://${hit.domain}`,
        serpAppearances: 0,
        positions: [],
        averagePosition: hit.position,
        queriesMatched: [],
        serpHits: [],
        relevanceScore: 0,
      };
      byDomain.set(hit.domain, candidate);
    }

    candidate.serpAppearances += 1;
    candidate.positions.push(hit.position);
    candidate.serpHits.push(hit);
    if (!candidate.queriesMatched.includes(hit.query)) {
      candidate.queriesMatched.push(hit.query);
    }
  }

  const maxQueries = Math.max(1, targetProfile.searchQueries.length);
  const candidates = [...byDomain.values()].map((c) => {
    const avgPos = c.positions.reduce((s, p) => s + p, 0) / Math.max(1, c.positions.length);
    c.averagePosition = Math.round(avgPos * 10) / 10;

    // Keyword overlap against real SERP titles & snippets
    const combinedText = c.serpHits.map((h) => `${h.title} ${h.snippet}`).join(' ');
    const candTokens = new Set(tokenize(combinedText));
    let matchedCount = 0;
    for (const kw of targetKeywords) {
      if (candTokens.has(kw)) matchedCount += 1;
    }
    const overlapRatio = targetKeywords.size > 0 ? matchedCount / Math.min(targetKeywords.size, 12) : 0;

    // Deterministic weighted relevance score (0-99)
    const frequencyScore = Math.min(1, c.queriesMatched.length / Math.min(maxQueries, 4)) * 45;
    const positionScore = Math.max(0, (11 - Math.min(avgPos, 10)) / 10) * 30;
    const overlapScore = Math.min(1, overlapRatio) * 24;
    c.relevanceScore = Math.max(18, Math.min(99, Math.round(frequencyScore + positionScore + overlapScore)));

    return c;
  });

  candidates.sort((a, b) => {
    if (b.queriesMatched.length !== a.queriesMatched.length) {
      return b.queriesMatched.length - a.queriesMatched.length;
    }
    if (b.relevanceScore !== a.relevanceScore) {
      return b.relevanceScore - a.relevanceScore;
    }
    return a.averagePosition - b.averagePosition;
  });

  return candidates.slice(0, 10);
}

// ==================== STAGE 4: PUBLIC COMPETITOR CRAWLING ====================

interface CrawledCompetitorData {
  domain: string;
  websiteUrl: string;
  crawlStatus: 'crawled' | 'limited';
  title: string;
  metaDescription: string;
  h1s: string[];
  h2s: string[];
  wordCount: number;
  textSnippet: string;
  internalLinksCount: number;
  hasBlog: boolean;
  hasSchema: boolean;
  schemaTypes: string[];
  contentFormatClues: string[];
  detectedLinks: Array<{ url: string; label: string }>;
  keywordOverlap: string[];
  keywordOverlapPercent: number;
  topPages: CompetitorTopPage[];
}

function extractSchemaTypes($: cheerio.CheerioAPI): string[] {
  const types = new Set<string>();
  $('script[type="application/ld+json"]').each((_, el) => {
    const text = $(el).text().trim();
    if (!text) return;
    try {
      const parsed = JSON.parse(text) as unknown;
      const visit = (node: unknown) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) {
          node.forEach(visit);
          return;
        }
        const obj = node as Record<string, unknown>;
        if (typeof obj['@type'] === 'string') types.add(obj['@type']);
        if (Array.isArray(obj['@type'])) {
          obj['@type'].forEach((t) => {
            if (typeof t === 'string') types.add(t);
          });
        }
        if (obj['@graph']) visit(obj['@graph']);
      };
      visit(parsed);
    } catch {
      // ignore malformed JSON-LD on third-party sites
    }
  });
  return [...types].slice(0, 5);
}

function computeKeywordOverlap(
  targetProfile: TargetSiteProfile,
  haystackText: string
): { matched: string[]; percent: number } {
  const phrases = [
    ...targetProfile.primaryKeywords,
    ...targetProfile.secondaryKeywords,
    ...targetProfile.mainTopics,
  ]
    .map((p) => p.trim())
    .filter(Boolean);

  const uniquePhrases = [...new Set(phrases.map((p) => p.toLowerCase()))];
  const lowerHaystack = haystackText.toLowerCase();
  const matched: string[] = [];

  for (const phrase of uniquePhrases) {
    if (lowerHaystack.includes(phrase)) {
      matched.push(phrase);
    } else {
      const words = tokenize(phrase);
      if (words.length >= 2 && words.filter((w) => lowerHaystack.includes(w)).length >= Math.ceil(words.length * 0.6)) {
        matched.push(phrase);
      }
    }
  }

  const denom = Math.max(1, uniquePhrases.length);
  return {
    matched: matched.slice(0, 8),
    percent: Math.min(100, Math.round((matched.length / denom) * 100)),
  };
}

async function crawlCompetitorSite(
  candidate: CandidateDomain,
  targetProfile: TargetSiteProfile
): Promise<CrawledCompetitorData> {
  const serpTopPages: CompetitorTopPage[] = [];
  const seenUrls = new Set<string>();
  for (const hit of candidate.serpHits) {
    const cleanUrl = hit.link.split('#')[0];
    if (seenUrls.has(cleanUrl)) continue;
    seenUrls.add(cleanUrl);
    serpTopPages.push({
      url: cleanUrl,
      title: hit.title.slice(0, 120),
      source: 'serp',
      position: hit.position,
    });
    if (serpTopPages.length >= 4) break;
  }

  const serpCombinedText = candidate.serpHits.map((h) => `${h.title} ${h.snippet}`).join(' ');
  const fallbackOverlap = computeKeywordOverlap(targetProfile, serpCombinedText);

  const baseResult: CrawledCompetitorData = {
    domain: candidate.domain,
    websiteUrl: candidate.websiteUrl,
    crawlStatus: 'limited',
    title: candidate.serpHits[0]?.title || candidate.domain,
    metaDescription: candidate.serpHits[0]?.snippet || '',
    h1s: [],
    h2s: [],
    wordCount: 0,
    textSnippet: serpCombinedText.slice(0, 500),
    internalLinksCount: 0,
    hasBlog: candidate.serpHits.some((h) => /\/(blog|articles|insights|resources|guides)\b/i.test(h.link)),
    hasSchema: false,
    schemaTypes: [],
    contentFormatClues: [],
    detectedLinks: [],
    keywordOverlap: fallbackOverlap.matched,
    keywordOverlapPercent: fallbackOverlap.percent,
    topPages: serpTopPages,
  };

  try {
    const res = await safeFetchPublicUrl(candidate.websiteUrl, {
      timeoutMs: 6500,
      maxBytes: 420_000,
      method: 'GET',
    });

    if (!res.ok || !res.bodyText || res.status >= 400) {
      return baseResult;
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType && !contentType.includes('html') && !contentType.includes('xml')) {
      return baseResult;
    }

    const $ = cheerio.load(res.bodyText);
    const title = $('title').first().text().replace(/\s+/g, ' ').trim() || baseResult.title;
    const metaDescription =
      $('meta[name="description"]').attr('content')?.replace(/\s+/g, ' ').trim() ||
      $('meta[property="og:description"]').attr('content')?.replace(/\s+/g, ' ').trim() ||
      baseResult.metaDescription;

    const h1s = $('h1')
      .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter(Boolean)
      .slice(0, 3);

    const h2s = $('h2')
      .map((_, el) => $(el).text().replace(/\s+/g, ' ').trim())
      .get()
      .filter((t) => t.length >= 3 && t.length <= 120)
      .slice(0, 8);

    const schemaTypes = extractSchemaTypes($);

    // Inspect internal links for content format & blog detection
    const finalOrigin = (() => {
      try {
        return new URL(res.finalUrl).origin;
      } catch {
        return candidate.websiteUrl;
      }
    })();

    const internalSet = new Set<string>();
    const detectedLinks: Array<{ url: string; label: string }> = [];
    const formatClues = new Set<string>();
    let hasBlog = baseResult.hasBlog;

    $('a[href]').each((_, el) => {
      const href = $(el).attr('href')?.trim() || '';
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:')) {
        return;
      }
      try {
        const abs = new URL(href, res.finalUrl);
        if (abs.origin === finalOrigin) {
          const clean = `${abs.origin}${abs.pathname}`.replace(/\/$/, '') || abs.origin;
          internalSet.add(clean);
          const pathLower = abs.pathname.toLowerCase();
          const label = $(el).text().replace(/\s+/g, ' ').trim().slice(0, 60);

          if (/\/(blog|articles|insights|newsroom|journal)\b/.test(pathLower)) {
            hasBlog = true;
            formatClues.add('Blog / Articles');
          }
          if (/\/(guide|guides|ebook|playbook|whitepaper|resources|learn|academy)\b/.test(pathLower)) {
            formatClues.add('Guides & Resources');
          }
          if (/\/(case-stud|customers|stories|testimonials|portfolio)\b/.test(pathLower)) {
            formatClues.add('Case Studies');
          }
          if (/\/(tool|tools|calculator|template|templates|checklist|benchmark)\b/.test(pathLower)) {
            formatClues.add('Tools & Templates');
          }
          if (/\/(compare|comparison|vs|alternatives)\b/.test(pathLower)) {
            formatClues.add('Comparison Pages');
          }
          if (/\/(pricing|plans|packages)\b/.test(pathLower)) {
            formatClues.add('Pricing Pages');
          }
          if (/\/(docs|documentation|help|faq|knowledge)\b/.test(pathLower)) {
            formatClues.add('Docs & FAQ');
          }
          if (/\/(webinar|video|podcast|events)\b/.test(pathLower)) {
            formatClues.add('Video / Webinars');
          }

          if (
            detectedLinks.length < 5 &&
            label.length >= 4 &&
            /\/(blog|guides|resources|pricing|features|services|solutions|case-studies|templates|tools|compare)\b/.test(pathLower)
          ) {
            if (!detectedLinks.some((d) => d.url === clean)) {
              detectedLinks.push({ url: clean, label });
            }
          }
        }
      } catch {
        // ignore invalid hrefs
      }
    });

    // Clean body text for word count & snippet
    $('script, style, noscript, svg, nav, footer').remove();
    const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
    const words = bodyText ? bodyText.split(' ').filter(Boolean) : [];
    const wordCount = words.length;
    const textSnippet = bodyText.slice(0, 580);

    // Combine real crawled overlap with SERP overlap
    const overlap = computeKeywordOverlap(
      targetProfile,
      `${title} ${metaDescription} ${h1s.join(' ')} ${h2s.join(' ')} ${textSnippet} ${serpCombinedText}`
    );

    const combinedPages = [...serpTopPages];
    for (const d of detectedLinks) {
      if (combinedPages.length >= 6) break;
      if (!combinedPages.some((p) => p.url.replace(/\/$/, '') === d.url)) {
        combinedPages.push({ url: d.url, title: d.label, source: 'crawl' });
      }
    }

    return {
      domain: candidate.domain,
      websiteUrl: res.finalUrl.startsWith('http') ? res.finalUrl : candidate.websiteUrl,
      crawlStatus: 'crawled',
      title: title.slice(0, 140),
      metaDescription: metaDescription.slice(0, 260),
      h1s,
      h2s,
      wordCount,
      textSnippet,
      internalLinksCount: internalSet.size,
      hasBlog,
      hasSchema: schemaTypes.length > 0,
      schemaTypes,
      contentFormatClues: [...formatClues].slice(0, 6),
      detectedLinks,
      keywordOverlap: overlap.matched,
      keywordOverlapPercent: overlap.percent,
      topPages: combinedPages,
    };
  } catch {
    return baseResult;
  }
}

// ==================== STAGE 5: AI STRATEGY SYNTHESIS (BATCHED 5+5) ====================

interface SynthesizedCompetitorAI {
  domain: string;
  competitorType: CompetitorType;
  businessCategory: string;
  productsOrServices: string[];
  targetAudience: string;
  mainContentStrategySummary: string;
  mainCompetitiveAdvantage: string;
  backlinkOpportunities: string[];
  contentTopics: string[];
  blogStrategy: string;
  contentFormats: string[];
  landingPageStructure: string;
  internalLinkingStrategy: string;
  mainSearchIntent: string;
  primaryKeywords: string[];
  secondaryKeywords: string[];
  longTailKeywords: string[];
  commercialKeywords: string[];
  outperformingKeywords: string[];
  whatTheyAreDoing: CompetitorWhatTheyAreDoing;
}

async function synthesizeCompetitorBatch(
  targetDomain: string,
  targetProfile: TargetSiteProfile,
  batch: Array<{ candidate: CandidateDomain; crawl: CrawledCompetitorData }>
): Promise<Map<string, SynthesizedCompetitorAI>> {
  const resultMap = new Map<string, SynthesizedCompetitorAI>();
  const ai = createGeminiClient();
  if (!ai || batch.length === 0) return resultMap;

  const evidencePayload = batch.map(({ candidate, crawl }) => ({
    domain: candidate.domain,
    websiteUrl: crawl.websiteUrl,
    serpAppearances: candidate.serpAppearances,
    averageSerpPosition: candidate.averagePosition,
    queriesMatched: candidate.queriesMatched,
    serpSnippets: candidate.serpHits.slice(0, 3).map((h) => ({
      query: h.query,
      pos: h.position,
      title: h.title.slice(0, 90),
      snippet: h.snippet.slice(0, 170),
    })),
    crawlStatus: crawl.crawlStatus,
    pageTitle: crawl.title.slice(0, 120),
    metaDescription: crawl.metaDescription.slice(0, 200),
    h1s: crawl.h1s.slice(0, 2),
    h2s: crawl.h2s.slice(0, 6),
    wordCount: crawl.wordCount,
    internalLinksCount: crawl.internalLinksCount,
    hasBlog: crawl.hasBlog,
    schemaTypes: crawl.schemaTypes,
    contentFormatClues: crawl.contentFormatClues,
    keywordOverlap: crawl.keywordOverlap,
    snippet: crawl.textSnippet.slice(0, 380),
  }));

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a senior SEO competitive analyst. Analyze the supplied REAL public crawl and SERP evidence for each competitor competing with the target website. ' +
          'STRICT HONESTY RULE: Never invent traffic figures, Domain Authority numbers, backlink counts, or private analytics. Base every statement strictly on the provided SERP snippets, titles, headings, internal links, and page text. ' +
          'Keep every answer crisp, practical, and concise (1-2 sentences max per explanation field). ' +
          'Classify each competitor as exactly one of: "direct_business" (offers the same core product/service), "organic_seo" (competes on the same commercial/search queries), or "content" (attracts the same audience via guides/articles/resources). ' +
          'Return valid JSON matching: {"competitors":[{...}]} with one entry per domain.',
        input:
          `Target Website: ${targetDomain}\n` +
          `Target Niche: ${targetProfile.businessNiche} | Industry: ${targetProfile.industry}\n` +
          `Target Offerings: ${targetProfile.productsOrServices.join(', ')}\n` +
          `Target Audience: ${targetProfile.targetAudience}\n\n` +
          `Real Competitor Evidence:\n${JSON.stringify(evidencePayload)}\n\n` +
          'Return JSON strictly matching:\n' +
          '{"competitors":[{"domain":"","competitorType":"direct_business|organic_seo|content","businessCategory":"","productsOrServices":[""],"targetAudience":"","mainContentStrategySummary":"","mainCompetitiveAdvantage":"","backlinkOpportunities":[""],"contentTopics":[""],"blogStrategy":"","contentFormats":[""],"landingPageStructure":"","internalLinkingStrategy":"","mainSearchIntent":"","primaryKeywords":[""],"secondaryKeywords":[""],"longTailKeywords":[""],"commercialKeywords":[""],"outperformingKeywords":[""],"whatTheyAreDoing":{"attractingOrganicVisitors":"","contentPublishing":"","promotedServicesOrProducts":"","targetedKeywords":"","pageCompetitiveness":"","workingSeoStrategies":"","opportunitiesToLearn":""}}]}',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        store: false,
      }),
      55000,
      'Gemini competitor batch synthesis'
    );

    const parsed = parseJsonObject<{ competitors?: Array<Partial<SynthesizedCompetitorAI> & { whatTheyAreDoing?: Partial<CompetitorWhatTheyAreDoing> }> }>(
      interaction.output_text,
      { competitors: [] }
    );

    for (const item of parsed.competitors || []) {
      if (!item?.domain) continue;
      const dom = normalizeRootDomain(String(item.domain));
      const validType: CompetitorType =
        item.competitorType === 'direct_business' ||
        item.competitorType === 'organic_seo' ||
        item.competitorType === 'content'
          ? item.competitorType
          : 'organic_seo';

      const w: Partial<CompetitorWhatTheyAreDoing> = item.whatTheyAreDoing || {};
      resultMap.set(dom, {
        domain: dom,
        competitorType: validType,
        businessCategory: String(item.businessCategory || '').trim().slice(0, 100),
        productsOrServices: cleanStringArray(item.productsOrServices, 5),
        targetAudience: String(item.targetAudience || '').trim().slice(0, 160),
        mainContentStrategySummary: String(item.mainContentStrategySummary || '').trim().slice(0, 220),
        mainCompetitiveAdvantage: String(item.mainCompetitiveAdvantage || '').trim().slice(0, 220),
        backlinkOpportunities: cleanStringArray(item.backlinkOpportunities, 4),
        contentTopics: cleanStringArray(item.contentTopics, 5),
        blogStrategy: String(item.blogStrategy || '').trim().slice(0, 220),
        contentFormats: cleanStringArray(item.contentFormats, 5),
        landingPageStructure: String(item.landingPageStructure || '').trim().slice(0, 220),
        internalLinkingStrategy: String(item.internalLinkingStrategy || '').trim().slice(0, 220),
        mainSearchIntent: String(item.mainSearchIntent || '').trim().slice(0, 140),
        primaryKeywords: cleanStringArray(item.primaryKeywords, 5),
        secondaryKeywords: cleanStringArray(item.secondaryKeywords, 5),
        longTailKeywords: cleanStringArray(item.longTailKeywords, 4),
        commercialKeywords: cleanStringArray(item.commercialKeywords, 4),
        outperformingKeywords: cleanStringArray(item.outperformingKeywords, 5),
        whatTheyAreDoing: {
          attractingOrganicVisitors: String(w.attractingOrganicVisitors || '').trim(),
          contentPublishing: String(w.contentPublishing || '').trim(),
          promotedServicesOrProducts: String(w.promotedServicesOrProducts || '').trim(),
          targetedKeywords: String(w.targetedKeywords || '').trim(),
          pageCompetitiveness: String(w.pageCompetitiveness || '').trim(),
          workingSeoStrategies: String(w.workingSeoStrategies || '').trim(),
          opportunitiesToLearn: String(w.opportunitiesToLearn || '').trim(),
        },
      });
    }
  } catch (err) {
    console.warn(
      '[Traffic Pilot Competitors] Batch synthesis fallback:',
      err instanceof Error ? err.message : err
    );
  }

  return resultMap;
}

function buildCompetitorFallbackProfile(
  rank: number,
  candidate: CandidateDomain,
  crawl: CrawledCompetitorData,
  targetProfile: TargetSiteProfile
): CompetitorProfile {
  const isContentHeavy = crawl.hasBlog && crawl.contentFormatClues.some((c) => /guide|blog|article/i.test(c));
  const competitorType: CompetitorType =
    candidate.queriesMatched.length >= 2
      ? 'direct_business'
      : isContentHeavy
      ? 'content'
      : 'organic_seo';

  const topQueryList = candidate.queriesMatched.join(', ');
  return {
    rank,
    domain: candidate.domain,
    websiteUrl: crawl.websiteUrl,
    competitorType,
    relevanceScore: candidate.relevanceScore,
    crawlStatus: crawl.crawlStatus,
    overview: {
      domain: candidate.domain,
      websiteUrl: crawl.websiteUrl,
      title: crawl.title,
      businessCategory: targetProfile.businessCategory || targetProfile.industry,
      productsOrServices: crawl.h1s.length ? crawl.h1s.slice(0, 3) : targetProfile.productsOrServices.slice(0, 2),
      targetAudience: targetProfile.targetAudience,
    },
    seoPerformance: {
      estimatedOrganicTraffic: null,
      rankingKeywordsCount: null,
      domainAuthority: null,
      referringDomains: null,
      metricsUnavailableReason:
        'Requires a dedicated SEO data provider API (such as DataForSEO, Semrush, or Ahrefs).',
      serpAppearances: candidate.serpAppearances,
      averageSerpPosition: candidate.averagePosition,
      queriesMatched: candidate.queriesMatched,
      keywordOverlap: crawl.keywordOverlap,
      keywordOverlapPercent: crawl.keywordOverlapPercent,
      backlinkOpportunities: [
        'Analyze publicly linked resources, guides, or partner pages on this domain for outreach targets.',
        'Create a deeper resource covering the same search query to earn editorial citations.',
      ],
    },
    contentStrategy: {
      topPages: crawl.topPages,
      contentTopics: crawl.keywordOverlap.length ? crawl.keywordOverlap.slice(0, 5) : targetProfile.mainTopics.slice(0, 4),
      blogStrategy: crawl.hasBlog
        ? 'Public blog/resource links were detected on the site, supporting ongoing topical organic traffic.'
        : 'No prominent blog section was detected on the crawled homepage; relies mainly on core landing pages.',
      contentFormats: crawl.contentFormatClues.length
        ? crawl.contentFormatClues
        : ['Core landing pages'],
      landingPageStructure: crawl.h1s.length
        ? `Opens with H1 "${crawl.h1s[0]}" and ${crawl.h2s.length} H2 section heading(s)${crawl.wordCount ? ` (~${crawl.wordCount} visible words)` : ''}.`
        : 'Structure could not be fully parsed from public HTML.',
      internalLinkingStrategy:
        crawl.internalLinksCount > 0
          ? `Detected ${crawl.internalLinksCount} unique internal links from the homepage.`
          : 'Internal link count unavailable due to limited public HTML access.',
      mainSearchIntent: 'Commercial & informational discovery',
    },
    keywordStrategy: {
      primaryKeywords: crawl.keywordOverlap.slice(0, 4),
      secondaryKeywords: targetProfile.secondaryKeywords.slice(0, 4),
      longTailKeywords: candidate.queriesMatched.slice(0, 3),
      commercialKeywords: candidate.queriesMatched.slice(0, 3),
      outperformingKeywords: candidate.queriesMatched.slice(0, 4),
    },
    whatTheyAreDoing: {
      attractingOrganicVisitors: `Appeared ${candidate.serpAppearances} time(s) in live organic search results for: ${topQueryList}.`,
      contentPublishing: crawl.hasBlog
        ? `Uses content formats including ${crawl.contentFormatClues.join(', ') || 'blog articles and landing pages'}.`
        : 'Focuses primarily on core landing and service pages.',
      promotedServicesOrProducts: crawl.title,
      targetedKeywords: `Visible overlap with queries: ${topQueryList}.`,
      pageCompetitiveness: crawl.crawlStatus === 'crawled'
        ? `Strong topical metadata ("${crawl.title}") with ${crawl.wordCount} words and ${crawl.internalLinksCount} homepage internal links.`
        : 'Ranks prominently in organic search snippets for relevant target queries.',
      workingSeoStrategies: crawl.hasSchema
        ? `Implements structured data (${crawl.schemaTypes.join(', ')}) and clear keyword alignment in titles.`
        : 'Aligns page titles and snippets closely with commercial search queries.',
      opportunitiesToLearn: `Review their top visible ranking page(s) and publish more comprehensive, faster-loading pages for ${candidate.queriesMatched[0] || 'overlapping queries'}.`,
    },
    mainContentStrategySummary: crawl.contentFormatClues.length
      ? crawl.contentFormatClues.slice(0, 2).join(' & ')
      : 'Core landing page SEO',
    mainCompetitiveAdvantage: `Ranks in live SERP results (avg. position #${candidate.averagePosition}) across ${candidate.queriesMatched.length} target query/queries.`,
    evidenceSummary: {
      wordCount: crawl.wordCount,
      internalLinksCount: crawl.internalLinksCount,
      hasBlog: crawl.hasBlog,
      hasSchema: crawl.hasSchema,
      schemaTypes: crawl.schemaTypes,
      h1: crawl.h1s[0] || '',
    },
  };
}

// ==================== STAGE 6: "YOUR COMPETITIVE ADVANTAGE" ACTION PLAN ====================

function buildFallbackActionPlan(
  targetDomain: string,
  targetProfile: TargetSiteProfile,
  competitors: CompetitorProfile[]
): CompetitiveAdvantagePlan {
  const topCompDomains = competitors.slice(0, 3).map((c) => c.domain);
  const queries = targetProfile.searchQueries;
  const primaryKws = targetProfile.primaryKeywords;

  const contentOpportunities = Array.from({ length: 10 }, (_, idx) => {
    const topicSeed =
      queries[idx % Math.max(1, queries.length)] ||
      primaryKws[idx % Math.max(1, primaryKws.length)] ||
      targetProfile.businessNiche;
    const formats = [
      'Comprehensive Guide',
      'Comparison Landing Page',
      'How-To Tutorial',
      'Checklist & Template',
      'Case Study',
      'Solution Page',
      'FAQ Hub',
      'Industry Benchmark',
      'Beginner Playbook',
      'Buyer Guide',
    ];
    return {
      title: `${formats[idx]}: ${topicSeed}`,
      format: formats[idx],
      targetKeyword: topicSeed,
      searchIntent: idx % 2 === 0 ? 'Commercial' : 'Informational',
      angle: `Build deeper, clearer guidance than current top results on ${topCompDomains[0] || 'competing sites'} for "${topicSeed}".`,
    };
  });

  return {
    executiveSummary: `${targetDomain} competes across ${targetProfile.businessNiche} against ${competitors.length} real organic search competitors. Focusing on targeted commercial landing pages, structured data, and deeper topical content will close visibility gaps across your core queries.`,
    keywordGaps: queries.slice(0, 5).map((q) => ({
      keyword: q,
      intent: 'Commercial / Research',
      competitorsCovering: competitors
        .filter((c) => c.seoPerformance.queriesMatched.includes(q))
        .slice(0, 3)
        .map((c) => c.domain),
      opportunity: 'Create or strengthen a dedicated landing page targeting this exact search query.',
    })),
    contentGaps: [
      {
        topic: `${targetProfile.businessNiche} buyer guide`,
        format: 'Long-form guide',
        competitorsCovering: topCompDomains,
        whyItMatters: 'Captures prospects actively evaluating options before committing.',
      },
      {
        topic: 'Side-by-side comparison & alternatives pages',
        format: 'Comparison page',
        competitorsCovering: topCompDomains.slice(0, 2),
        whyItMatters: 'Converts high-intent searchers comparing providers.',
      },
      {
        topic: 'Structured FAQ and schema-enhanced resource hub',
        format: 'FAQ / Knowledge hub',
        competitorsCovering: competitors.filter((c) => c.evidenceSummary.hasSchema).slice(0, 3).map((c) => c.domain),
        whyItMatters: 'Improves crawl clarity and eligibility for rich search results.',
      },
    ],
    seoImprovements: [
      {
        area: 'On-page metadata & H1 alignment',
        currentGap: 'Competitors align page titles and snippets directly with commercial search queries.',
        recommendation: 'Include your top target keywords clearly in title tags, meta descriptions, and primary H1s.',
        expectedImpact: 'Higher click-through rate and clearer topical relevance.',
      },
      {
        area: 'Structured data (JSON-LD)',
        currentGap: `${competitors.filter((c) => c.evidenceSummary.hasSchema).length} of ${competitors.length} competitors use detected schema markup.`,
        recommendation: 'Implement Organization, Service/Product, and FAQ schema where appropriate.',
        expectedImpact: 'Better machine readability and search snippet presence.',
      },
      {
        area: 'Internal linking depth',
        currentGap: 'Top competitors connect core landing pages to supporting guides and resource hubs.',
        recommendation: 'Build topic clusters linking supporting articles directly to your primary conversion pages.',
        expectedImpact: 'Distributes ranking authority to high-converting pages.',
      },
    ],
    contentOpportunities,
    backlinkOpportunities: [
      {
        opportunity: 'Industry resource list & directory outreach',
        sourceType: 'Niche publications & resource pages',
        tactic: 'Pitch a genuinely useful guide or free tool to sites curating niche resources.',
        basedOn: `Top SERP competitors frequently pair core pages with guides and resource hubs.`,
      },
      {
        opportunity: 'Original data or benchmark study',
        sourceType: 'Blogs & trade writers',
        tactic: 'Publish original findings or practical benchmarks that journalists and bloggers cite.',
        basedOn: 'Earns passive editorial links without relying on paid placements.',
      },
    ],
    priorityActionPlan: {
      high: [
        {
          title: 'Target top commercial query gaps',
          action: `Build or optimize landing pages specifically for: ${queries.slice(0, 2).join(', ')}.`,
          rationale: 'Multiple direct competitors consistently appear for these exact queries.',
          impact: 'Fastest path to capturing high-intent organic visitors.',
        },
        {
          title: 'Strengthen title tags and H1 structure',
          action: 'Align homepage and core service page metadata with primary buyer keywords.',
          rationale: 'Matches how top-ranking competitors frame their search snippets.',
          impact: 'Improves both relevance signals and search click-through rate.',
        },
      ],
      medium: [
        {
          title: 'Launch a structured content hub',
          action: 'Publish 3–5 practical guides answering common buyer questions and link them to core pages.',
          rationale: `${competitors.filter((c) => c.evidenceSummary.hasBlog).length} of ${competitors.length} competitors leverage blogs or guides.`,
          impact: 'Expands non-branded long-tail keyword coverage over time.',
        },
        {
          title: 'Add JSON-LD schema markup',
          action: 'Deploy valid Organization and FAQ/Product schema across key pages.',
          rationale: 'Keeps technical parity with schema-enabled competitors.',
          impact: 'Enhances search engine understanding of your offerings.',
        },
      ],
      low: [
        {
          title: 'Build linkable tools or comparison assets',
          action: 'Create a free template, checklist, or comparison page worth referencing.',
          rationale: 'Supports long-term organic backlink acquisition.',
          impact: 'Compounds domain authority and referral traffic.',
        },
      ],
    },
  };
}

async function generateCompetitiveAdvantagePlan(
  targetDomain: string,
  targetProfile: TargetSiteProfile,
  targetHomepageSummary: { title: string; wordCount: number; hasSchema: boolean; internalLinksCount: number },
  competitors: CompetitorProfile[]
): Promise<CompetitiveAdvantagePlan> {
  const fallback = buildFallbackActionPlan(targetDomain, targetProfile, competitors);
  const ai = createGeminiClient();
  if (!ai || competitors.length === 0) return fallback;

  const compactCompetitors = competitors.map((c) => ({
    domain: c.domain,
    type: c.competitorType,
    avgPos: c.seoPerformance.averageSerpPosition,
    queries: c.seoPerformance.queriesMatched,
    overlap: c.seoPerformance.keywordOverlap,
    formats: c.contentStrategy.contentFormats,
    topics: c.contentStrategy.contentTopics.slice(0, 3),
    outperforming: c.keywordStrategy.outperformingKeywords.slice(0, 3),
    hasBlog: c.evidenceSummary.hasBlog,
    hasSchema: c.evidenceSummary.hasSchema,
    wordCount: c.evidenceSummary.wordCount,
    advantage: c.mainCompetitiveAdvantage,
  }));

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are an executive SEO strategist building a personalized "Your Competitive Advantage" action plan. ' +
          'Base EVERY gap and recommendation strictly on the provided target website facts and the 10 analyzed real competitors. ' +
          'Never invent traffic counts, backlink numbers, or rankings. ' +
          'Include EXACTLY 10 specific, actionable items in contentOpportunities (articles, landing pages, or guides). ' +
          'Include clear rationale and impact for high, medium, and low items in priorityActionPlan. ' +
          'Keep strings concise and crisp. Return valid JSON only.',
        input:
          `Target Website: ${targetDomain}\n` +
          `Target Profile: ${JSON.stringify(targetProfile)}\n` +
          `Target Homepage Facts: ${JSON.stringify(targetHomepageSummary)}\n` +
          `10 Real Competitors Analyzed: ${JSON.stringify(compactCompetitors)}\n\n` +
          'Return JSON strictly matching:\n' +
          '{"executiveSummary":"","keywordGaps":[{"keyword":"","intent":"","competitorsCovering":[""],"opportunity":""}],"contentGaps":[{"topic":"","format":"","competitorsCovering":[""],"whyItMatters":""}],"seoImprovements":[{"area":"","currentGap":"","recommendation":"","expectedImpact":""}],"contentOpportunities":[{"title":"","format":"","targetKeyword":"","searchIntent":"","angle":""}],"backlinkOpportunities":[{"opportunity":"","sourceType":"","tactic":"","basedOn":""}],"priorityActionPlan":{"high":[{"title":"","action":"","rationale":"","impact":""}],"medium":[{"title":"","action":"","rationale":"","impact":""}],"low":[{"title":"","action":"","rationale":"","impact":""}]}}',
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        store: false,
      }),
      55000,
      'Gemini competitive advantage plan'
    );

    const parsed = parseJsonObject<Partial<CompetitiveAdvantagePlan>>(interaction.output_text, {});

    if (!parsed.executiveSummary || !Array.isArray(parsed.contentOpportunities) || parsed.contentOpportunities.length < 3) {
      return fallback;
    }

    const high = Array.isArray(parsed.priorityActionPlan?.high) ? parsed.priorityActionPlan.high.slice(0, 4) : fallback.priorityActionPlan.high;
    const medium = Array.isArray(parsed.priorityActionPlan?.medium) ? parsed.priorityActionPlan.medium.slice(0, 4) : fallback.priorityActionPlan.medium;
    const low = Array.isArray(parsed.priorityActionPlan?.low) ? parsed.priorityActionPlan.low.slice(0, 4) : fallback.priorityActionPlan.low;

    return {
      executiveSummary: String(parsed.executiveSummary || fallback.executiveSummary).trim(),
      keywordGaps: Array.isArray(parsed.keywordGaps) && parsed.keywordGaps.length
        ? parsed.keywordGaps.slice(0, 8).map((k) => ({
            keyword: String(k.keyword || '').trim(),
            intent: String(k.intent || 'Commercial').trim(),
            competitorsCovering: cleanStringArray(k.competitorsCovering, 4),
            opportunity: String(k.opportunity || '').trim(),
          }))
        : fallback.keywordGaps,
      contentGaps: Array.isArray(parsed.contentGaps) && parsed.contentGaps.length
        ? parsed.contentGaps.slice(0, 6).map((c) => ({
            topic: String(c.topic || '').trim(),
            format: String(c.format || 'Guide').trim(),
            competitorsCovering: cleanStringArray(c.competitorsCovering, 4),
            whyItMatters: String(c.whyItMatters || '').trim(),
          }))
        : fallback.contentGaps,
      seoImprovements: Array.isArray(parsed.seoImprovements) && parsed.seoImprovements.length
        ? parsed.seoImprovements.slice(0, 6).map((s) => ({
            area: String(s.area || '').trim(),
            currentGap: String(s.currentGap || '').trim(),
            recommendation: String(s.recommendation || '').trim(),
            expectedImpact: String(s.expectedImpact || '').trim(),
          }))
        : fallback.seoImprovements,
      contentOpportunities: parsed.contentOpportunities.slice(0, 10).map((o) => ({
        title: String(o.title || '').trim(),
        format: String(o.format || 'Guide').trim(),
        targetKeyword: String(o.targetKeyword || '').trim(),
        searchIntent: String(o.searchIntent || 'Informational').trim(),
        angle: String(o.angle || '').trim(),
      })),
      backlinkOpportunities: Array.isArray(parsed.backlinkOpportunities) && parsed.backlinkOpportunities.length
        ? parsed.backlinkOpportunities.slice(0, 5).map((b) => ({
            opportunity: String(b.opportunity || '').trim(),
            sourceType: String(b.sourceType || '').trim(),
            tactic: String(b.tactic || '').trim(),
            basedOn: String(b.basedOn || '').trim(),
          }))
        : fallback.backlinkOpportunities,
      priorityActionPlan: {
        high: high.map((i) => ({
          title: String(i.title || '').trim(),
          action: String(i.action || '').trim(),
          rationale: String(i.rationale || '').trim(),
          impact: String(i.impact || '').trim(),
        })),
        medium: medium.map((i) => ({
          title: String(i.title || '').trim(),
          action: String(i.action || '').trim(),
          rationale: String(i.rationale || '').trim(),
          impact: String(i.impact || '').trim(),
        })),
        low: low.map((i) => ({
          title: String(i.title || '').trim(),
          action: String(i.action || '').trim(),
          rationale: String(i.rationale || '').trim(),
          impact: String(i.impact || '').trim(),
        })),
      },
    };
  } catch (err) {
    console.warn(
      '[Traffic Pilot Competitors] Action plan fallback:',
      err instanceof Error ? err.message : err
    );
    return fallback;
  }
}

// ==================== MAIN ORCHESTRATOR ====================

export interface CompetitorJobInput {
  auditId: string;
  domain: string;
  targetUrl: string;
  homepageTitle: string;
  homepageMetaDescription: string;
  homepageH1s: string[];
  homepageTextSnippet: string;
  homepageWordCount: number;
  homepageHasSchema: boolean;
  homepageInternalLinksCount: number;
  pagesSummary: Array<{ url: string; title: string; h1: string; metaDescription: string }>;
  countryCode?: string;
  languageCode?: string;
  forceRefresh?: boolean;
}

export function buildCompetitorJobInputFromCrawledPages(
  auditId: string,
  domain: string,
  targetUrl: string,
  homepage: CrawledPageData,
  pages: CrawledPageData[],
  countryCode = 'us',
  languageCode = 'en'
): CompetitorJobInput {
  return {
    auditId,
    domain,
    targetUrl,
    homepageTitle: homepage.title,
    homepageMetaDescription: homepage.metaDescription,
    homepageH1s: homepage.h1s,
    homepageTextSnippet: homepage.textSnippet,
    homepageWordCount: homepage.wordCount,
    homepageHasSchema: homepage.hasJsonLd,
    homepageInternalLinksCount: homepage.internalLinks.length,
    pagesSummary: pages.map((p) => ({
      url: p.url,
      title: p.title,
      h1: p.h1s[0] || '',
      metaDescription: p.metaDescription,
    })),
    countryCode,
    languageCode,
  };
}

export async function runCompetitorIntelligencePipeline(
  input: CompetitorJobInput,
  onProgress?: (progress: number, detail: string) => Promise<void>
): Promise<{ status: 'completed' | 'unavailable'; report?: CompetitorIntelligenceReport; reason?: string }> {
  const domain = normalizeRootDomain(input.domain);
  const countryCode = (input.countryCode || 'us').toLowerCase().slice(0, 5);
  const languageCode = (input.languageCode || 'en').toLowerCase().slice(0, 5);
  const cacheKey = countryCode === 'us' && languageCode === 'en' ? domain : `${domain}__${countryCode}_${languageCode}`;

  // Check MongoDB domain+market cache first
  if (!input.forceRefresh) {
    const cachedDoc = await CompetitorCacheModel.findOne({ domain: cacheKey }).lean().catch(() => null);
    if (cachedDoc && cachedDoc.report && cachedDoc.generatedAt) {
      const ageMs = Date.now() - new Date(cachedDoc.generatedAt).getTime();
      const report = cachedDoc.report as CompetitorIntelligenceReport;
      if (ageMs < CACHE_TTL_MS && Array.isArray(report.competitors) && report.competitors.length > 0) {
        return {
          status: 'completed',
          report: { ...report, cached: true },
        };
      }
    }
  }

  // Require real search API key (never invent fake competitors)
  if (!env.serperApiKey) {
    return {
      status: 'unavailable',
      reason: 'Organic search discovery requires a configured SERP search API key.',
    };
  }

  // Stage 1: Extract niche, offerings, keywords & search queries
  await onProgress?.(15, 'Analyzing website niche, topics, and search keywords');
  const targetProfile = await extractTargetSiteProfile({
    domain,
    url: input.targetUrl,
    homepageTitle: input.homepageTitle,
    homepageMetaDescription: input.homepageMetaDescription,
    homepageH1s: input.homepageH1s,
    homepageTextSnippet: input.homepageTextSnippet,
    pagesSummary: input.pagesSummary,
  });

  // Stage 2: Execute real organic Google searches via Serper API
  await onProgress?.(
    32,
    `Searching live organic results (${countryCode.toUpperCase()}/${languageCode}) across ${targetProfile.searchQueries.length} queries`
  );
  const allSerpHitsNested = await mapWithConcurrency(
    targetProfile.searchQueries,
    3,
    (q) => searchSerperOrganic(q, countryCode, languageCode)
  );
  const allSerpHits = allSerpHitsNested.flat();

  if (allSerpHits.length === 0) {
    return {
      status: 'unavailable',
      reason: 'No organic search results could be retrieved for this website right now.',
    };
  }

  // Stage 3: Filter & rank top 10 genuine competitors
  await onProgress?.(48, `Filtering ${allSerpHits.length} organic results to identify top 10 competitors`);
  const topCandidates = rankCompetitorCandidates(allSerpHits, domain, targetProfile);

  if (topCandidates.length === 0) {
    return {
      status: 'unavailable',
      reason: 'Not enough relevant non-directory competitors were found for this niche.',
    };
  }

  // Stage 4: Crawl public HTML for all discovered competitors concurrently
  await onProgress?.(62, `Crawling ${topCandidates.length} competing websites for content & SEO signals`);
  const crawledList = await mapWithConcurrency(topCandidates, 4, (cand) =>
    crawlCompetitorSite(cand, targetProfile)
  );

  // Stage 5: AI Strategy Synthesis (2 parallel batches of up to 5 competitors each)
  await onProgress?.(78, 'Synthesizing competitor strategies and keyword insights');
  const paired = topCandidates.map((candidate, idx) => ({ candidate, crawl: crawledList[idx] }));
  const batchA = paired.slice(0, 5);
  const batchB = paired.slice(5, 10);

  const [synthA, synthB] = await Promise.all([
    synthesizeCompetitorBatch(domain, targetProfile, batchA),
    batchB.length > 0 ? synthesizeCompetitorBatch(domain, targetProfile, batchB) : Promise.resolve(new Map<string, SynthesizedCompetitorAI>()),
  ]);

  const synthAll = new Map<string, SynthesizedCompetitorAI>([...synthA.entries(), ...synthB.entries()]);

  const competitors: CompetitorProfile[] = paired.map(({ candidate, crawl }, idx) => {
    const base = buildCompetitorFallbackProfile(idx + 1, candidate, crawl, targetProfile);
    const ai = synthAll.get(candidate.domain);
    if (!ai) return base;

    return {
      ...base,
      competitorType: ai.competitorType,
      overview: {
        ...base.overview,
        businessCategory: ai.businessCategory || base.overview.businessCategory,
        productsOrServices: ai.productsOrServices.length ? ai.productsOrServices : base.overview.productsOrServices,
        targetAudience: ai.targetAudience || base.overview.targetAudience,
      },
      seoPerformance: {
        ...base.seoPerformance,
        backlinkOpportunities: ai.backlinkOpportunities.length
          ? ai.backlinkOpportunities
          : base.seoPerformance.backlinkOpportunities,
      },
      contentStrategy: {
        ...base.contentStrategy,
        contentTopics: ai.contentTopics.length ? ai.contentTopics : base.contentStrategy.contentTopics,
        blogStrategy: ai.blogStrategy || base.contentStrategy.blogStrategy,
        contentFormats: ai.contentFormats.length ? ai.contentFormats : base.contentStrategy.contentFormats,
        landingPageStructure: ai.landingPageStructure || base.contentStrategy.landingPageStructure,
        internalLinkingStrategy: ai.internalLinkingStrategy || base.contentStrategy.internalLinkingStrategy,
        mainSearchIntent: ai.mainSearchIntent || base.contentStrategy.mainSearchIntent,
      },
      keywordStrategy: {
        primaryKeywords: ai.primaryKeywords.length ? ai.primaryKeywords : base.keywordStrategy.primaryKeywords,
        secondaryKeywords: ai.secondaryKeywords.length ? ai.secondaryKeywords : base.keywordStrategy.secondaryKeywords,
        longTailKeywords: ai.longTailKeywords.length ? ai.longTailKeywords : base.keywordStrategy.longTailKeywords,
        commercialKeywords: ai.commercialKeywords.length ? ai.commercialKeywords : base.keywordStrategy.commercialKeywords,
        outperformingKeywords: ai.outperformingKeywords.length
          ? ai.outperformingKeywords
          : base.keywordStrategy.outperformingKeywords,
      },
      whatTheyAreDoing: {
        attractingOrganicVisitors:
          ai.whatTheyAreDoing.attractingOrganicVisitors || base.whatTheyAreDoing.attractingOrganicVisitors,
        contentPublishing: ai.whatTheyAreDoing.contentPublishing || base.whatTheyAreDoing.contentPublishing,
        promotedServicesOrProducts:
          ai.whatTheyAreDoing.promotedServicesOrProducts || base.whatTheyAreDoing.promotedServicesOrProducts,
        targetedKeywords: ai.whatTheyAreDoing.targetedKeywords || base.whatTheyAreDoing.targetedKeywords,
        pageCompetitiveness: ai.whatTheyAreDoing.pageCompetitiveness || base.whatTheyAreDoing.pageCompetitiveness,
        workingSeoStrategies:
          ai.whatTheyAreDoing.workingSeoStrategies || base.whatTheyAreDoing.workingSeoStrategies,
        opportunitiesToLearn:
          ai.whatTheyAreDoing.opportunitiesToLearn || base.whatTheyAreDoing.opportunitiesToLearn,
      },
      mainContentStrategySummary: ai.mainContentStrategySummary || base.mainContentStrategySummary,
      mainCompetitiveAdvantage: ai.mainCompetitiveAdvantage || base.mainCompetitiveAdvantage,
    };
  });

  // Stage 6: Personalized Competitive Advantage Action Plan
  await onProgress?.(92, 'Generating your personalized competitive advantage action plan');
  const competitiveAdvantage = await generateCompetitiveAdvantagePlan(
    domain,
    targetProfile,
    {
      title: input.homepageTitle,
      wordCount: input.homepageWordCount,
      hasSchema: input.homepageHasSchema,
      internalLinksCount: input.homepageInternalLinksCount,
    },
    competitors
  );

  const report: CompetitorIntelligenceReport = {
    domain,
    targetUrl: input.targetUrl,
    generatedAt: new Date().toISOString(),
    cached: false,
    targetProfile,
    queriesExecuted: targetProfile.searchQueries,
    totalSerpResultsAnalyzed: allSerpHits.length,
    competitors,
    competitiveAdvantage,
    dataSources: [
      'Live Google organic search results (Serper Search API)',
      'Real-time public website crawling & HTML structure analysis',
      env.geminiApiKey
        ? 'AI strategy synthesis grounded strictly in crawled content & SERP evidence'
        : 'Deterministic keyword & content structure synthesis',
    ],
    limitations: [
      'Estimated organic traffic, total ranking keywords, Domain Authority, and referring domains are private third-party metrics and require a paid SEO data provider API (e.g., DataForSEO, Semrush, or Ahrefs). These metrics are intentionally left blank rather than fabricated.',
      'Some websites restrict automated public HTML crawling; when restricted, insights rely on live organic SERP titles, URLs, and snippets.',
      'Results are cached per domain in MongoDB for 7 days to avoid redundant API calls.',
    ],
  };

  // Persist to domain+market cache collection
  await CompetitorCacheModel.updateOne(
    { domain: cacheKey },
    {
      $set: {
        domain: cacheKey,
        targetUrl: input.targetUrl,
        report,
        generatedAt: new Date(),
      },
    },
    { upsert: true }
  ).catch((err) => {
    console.warn('[Traffic Pilot Competitors] Cache write warning:', err instanceof Error ? err.message : err);
  });

  return { status: 'completed', report };
}

export async function runCompetitorIntelligenceJob(input: CompetitorJobInput): Promise<void> {
  if (activeCompetitorJobs.has(input.auditId)) return;
  activeCompetitorJobs.add(input.auditId);

  try {
    await updateCompetitorProgress(
      input.auditId,
      'running',
      10,
      'Starting automatic SEO competitor discovery',
      { competitorError: null }
    );

    const outcome = await runCompetitorIntelligencePipeline(input, async (progress, detail) => {
      await updateCompetitorProgress(input.auditId, 'running', progress, detail);
    });

    if (outcome.status === 'completed' && outcome.report) {
      await updateCompetitorProgress(
        input.auditId,
        'completed',
        100,
        `Analyzed ${outcome.report.competitors.length} organic competitors`,
        {
          competitorIntelligence: outcome.report,
          competitorError: null,
        }
      );
    } else {
      await updateCompetitorProgress(
        input.auditId,
        'unavailable',
        0,
        outcome.reason || 'Competitor intelligence is unavailable right now.',
        {
          competitorError: outcome.reason || 'Competitor intelligence is unavailable right now.',
        }
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Competitor intelligence failed';
    console.error('[Traffic Pilot Competitor Job] Failed:', msg);
    await updateCompetitorProgress(
      input.auditId,
      'failed',
      0,
      'Unable to complete competitor discovery right now.',
      {
        competitorError: 'Unable to complete competitor analysis right now. You can retry without using another trial.',
      }
    );
  } finally {
    activeCompetitorJobs.delete(input.auditId);
  }
}

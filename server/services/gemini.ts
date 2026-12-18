import { GoogleGenAI } from '@google/genai';
import { env } from '../config/env.ts';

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
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    return fallback;
  }
}

export interface CrawlEvidenceInput {
  domain: string;
  url: string;
  pagesCrawled: number;
  homepageTitle: string;
  homepageMetaDescription: string;
  homepageH1s: string[];
  homepageWordCount: number;
  homepageTextSnippet: string;
  topHeadings: string[];
  issuesSummary: string[];
  pagesSummary: Array<{
    url: string;
    title: string;
    metaDescription: string;
    h1: string;
    wordCount: number;
    missingAltCount: number;
  }>;
}

export interface GeneratedAiRecommendation {
  title: string;
  problemDescription: string;
  whyItMatters: string;
  affectedUrl: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  priority: 'Critical' | 'High' | 'Medium' | 'Low';
  suggestedSolution: string;
  currentValue: string;
  suggestedValue: string;
  expectedBenefit: string;
  difficulty: 'Easy' | 'Moderate' | 'Advanced';
  estimatedEffort: string;
  technicalRequirements: string;
  optimizationType:
    | 'title_tag'
    | 'meta_description'
    | 'heading'
    | 'alt_text'
    | 'content'
    | 'technical_guide';
}

export async function generateAuditAiRecommendations(evidence: CrawlEvidenceInput): Promise<{
  available: boolean;
  reason?: string;
  keywordOpportunities: Array<{
    keyword: string;
    intent: string;
    opportunityReason: string;
    suggestedTargetUrl: string;
  }>;
  recommendations: GeneratedAiRecommendation[];
}> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      available: false,
      reason: 'AI recommendations are temporarily unavailable; diagnostic crawl recommendations are shown below.',
      keywordOpportunities: [],
      recommendations: [],
    };
  }

  const compactEvidence: CrawlEvidenceInput = {
    ...evidence,
    homepageH1s: evidence.homepageH1s.slice(0, 3),
    homepageTextSnippet: evidence.homepageTextSnippet.slice(0, 350),
    topHeadings: evidence.topHeadings.slice(0, 5),
    issuesSummary: evidence.issuesSummary.slice(0, 12),
    pagesSummary: evidence.pagesSummary.slice(0, 5).map((p) => ({
      ...p,
      title: p.title.slice(0, 110),
      metaDescription: p.metaDescription.slice(0, 180),
      h1: p.h1.slice(0, 110),
    })),
  };

  try {
    const interaction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'You are a senior technical SEO strategist advising US online businesses. ' +
          'Analyze ONLY the provided real crawl evidence. Never invent metrics or rankings. ' +
          'Keep every string concise (1-2 sentences max). ' +
          'Return valid JSON matching exactly: ' +
          '{"keywordOpportunities":[{"keyword":"","intent":"","opportunityReason":"","suggestedTargetUrl":""}],' +
          '"recommendations":[{"title":"","problemDescription":"","whyItMatters":"","affectedUrl":"","severity":"critical|high|medium|low","priority":"Critical|High|Medium|Low","suggestedSolution":"","currentValue":"","suggestedValue":"","expectedBenefit":"","difficulty":"Easy|Moderate|Advanced","estimatedEffort":"","technicalRequirements":"","optimizationType":"title_tag|meta_description|heading|alt_text|content|technical_guide"}]}. ' +
          'Include 4-5 recommendations and 4 keywordOpportunities.',
        input:
          `Analyze this real website crawl evidence for ${compactEvidence.url} (${compactEvidence.domain}):\n` +
          `${JSON.stringify(compactEvidence)}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        store: false,
      }),
      50000,
      'Gemini audit recommendation synthesis'
    );

    const raw = interaction.output_text?.trim();
    if (!raw) {
      return {
        available: false,
        reason: 'AI provider returned an empty response.',
        keywordOpportunities: [],
        recommendations: [],
      };
    }

    const parsed = parseJsonObject<{
      keywordOpportunities?: Array<{
        keyword: string;
        intent: string;
        opportunityReason: string;
        suggestedTargetUrl: string;
      }>;
      recommendations?: GeneratedAiRecommendation[];
    }>(raw, {});

    const recommendations = Array.isArray(parsed.recommendations) ? parsed.recommendations : [];
    const keywordOpportunities = Array.isArray(parsed.keywordOpportunities)
      ? parsed.keywordOpportunities
      : [];

    if (recommendations.length === 0) {
      return {
        available: false,
        reason: 'AI synthesis returned no actionable recommendations; diagnostic rules applied.',
        keywordOpportunities,
        recommendations: [],
      };
    }

    return {
      available: true,
      keywordOpportunities,
      recommendations,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Gemini API request failed';
    console.warn('[Traffic Pilot Gemini] Recommendation synthesis fallback:', reason);
    return {
      available: false,
      reason: 'AI recommendations are temporarily unavailable; diagnostic crawl recommendations are shown below.',
      keywordOpportunities: [],
      recommendations: [],
    };
  }
}

export interface DiscoveredCompetitor {
  domain: string;
  topPages: string[];
  contentTopics: string[];
  keywordGaps: string[];
  backlinkOpportunities: string[];
  strategyComparison: string;
  estimatedOrganicTraffic: string;
  rankingKeywordsEstimate: string;
}

export async function discoverCompetitorsWithSearchGrounding(params: {
  domain: string;
  homepageTitle: string;
  homepageTextSnippet: string;
  topHeadings: string[];
}): Promise<{
  available: boolean;
  reason?: string;
  competitors: DiscoveredCompetitor[];
}> {
  const ai = createGeminiClient();
  if (!ai) {
    return {
      available: false,
      reason: 'Competitor analysis is temporarily unavailable.',
      competitors: [],
    };
  }

  try {
    const searchInteraction = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        tools: [{ type: 'google_search' }],
        system_instruction:
          'You are an SEO competitive intelligence researcher. Search Google to identify 10 real competitor websites competing in the same market, niche, or topic space as the target domain. Be concise. Do not fabricate private analytics numbers.',
        input:
          `Target domain: ${params.domain}\n` +
          `Homepage title: ${params.homepageTitle}\n` +
          `Key headings: ${params.topHeadings.slice(0, 6).join(' | ')}\n` +
          `Site summary: ${params.homepageTextSnippet.slice(0, 350)}\n\n` +
          `List 10 distinct real competing websites/domains in the same industry as ${params.domain}, along with their primary public pages/topics, content gaps compared to ${params.domain}, and backlink opportunities.`,
        generation_config: { thinking_level: 'low' },
        store: false,
      }),
      45000,
      'Gemini competitor search'
    );

    const groundedText = searchInteraction.output_text || '';
    const citedUrls: string[] = [];
    for (const step of searchInteraction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url) {
                citedUrls.push(ann.url);
              }
            }
          }
        }
      }
    }

    const structured = await withTimeout(
      ai.interactions.create({
        model: 'gemini-4-hydrogen',
        system_instruction:
          'Return valid JSON matching: {"competitors":[{"domain":"","topPages":[""],"contentTopics":[""],"keywordGaps":[""],"backlinkOpportunities":[""],"strategyComparison":""}]}. Return 10 unique competitor objects when possible. Keep each string concise (1 sentence max).',
        input:
          `Extract 10 distinct real competitor domains (excluding ${params.domain}) from these search findings:\n\n` +
          `${groundedText.slice(0, 5000)}\n\nCited URLs: ${citedUrls.slice(0, 25).join(', ')}`,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
        },
        store: false,
      }),
      35000,
      'Gemini competitor extraction'
    );

    const parsed = parseJsonObject<{
      competitors?: Array<
        Partial<Omit<DiscoveredCompetitor, 'estimatedOrganicTraffic' | 'rankingKeywordsEstimate'>>
      >;
    }>(structured.output_text, { competitors: [] });

    const seenDomains = new Set<string>();
    const targetDomainLower = params.domain.replace(/^www\./i, '').toLowerCase();
    const cleaned: DiscoveredCompetitor[] = [];

    for (const c of parsed.competitors || []) {
      if (!c.domain) continue;
      const normalizedDomain = String(c.domain)
        .replace(/^https?:\/\//i, '')
        .replace(/^www\./i, '')
        .split('/')[0]
        .trim()
        .toLowerCase();
      if (
        !normalizedDomain ||
        !normalizedDomain.includes('.') ||
        normalizedDomain === targetDomainLower ||
        normalizedDomain.includes(targetDomainLower) ||
        seenDomains.has(normalizedDomain)
      ) {
        continue;
      }
      seenDomains.add(normalizedDomain);
      cleaned.push({
        domain: normalizedDomain,
        topPages: Array.isArray(c.topPages) ? c.topPages.map(String).slice(0, 3) : [],
        contentTopics: Array.isArray(c.contentTopics) ? c.contentTopics.map(String).slice(0, 4) : [],
        keywordGaps: Array.isArray(c.keywordGaps) ? c.keywordGaps.map(String).slice(0, 4) : [],
        backlinkOpportunities: Array.isArray(c.backlinkOpportunities)
          ? c.backlinkOpportunities.map(String).slice(0, 3)
          : [],
        strategyComparison: String(c.strategyComparison || ''),
        estimatedOrganicTraffic: 'Requires SEO Data Provider API',
        rankingKeywordsEstimate: 'Requires SEO Data Provider API',
      });
      if (cleaned.length >= 10) break;
    }

    return { available: true, competitors: cleaned };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Competitor discovery failed';
    console.warn('[Traffic Pilot Gemini] Competitor discovery fallback:', reason);
    return {
      available: false,
      reason: 'Competitor analysis is temporarily unavailable right now.',
      competitors: [],
    };
  }
}

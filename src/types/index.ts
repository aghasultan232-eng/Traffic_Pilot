export interface AuditStep {
  step: number;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  detail: string;
}

export interface AuditFinding {
  _id: string;
  category: 'seo' | 'technical' | 'performance' | 'content' | 'mobile';
  severity: 'critical' | 'high' | 'medium' | 'low';
  title: string;
  description: string;
  affectedUrl: string;
  evidence: string;
  measurementType: 'measured' | 'third_party_estimate' | 'ai_analysis';
  scoreImpact: number;
  createdAt?: string;
}

export interface AuditRecommendation {
  _id: string;
  auditId: string;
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
  sourceType: 'ai_recommendation' | 'rule_engine';
}

export interface ScoreDeduction {
  category: 'seo' | 'technical' | 'performance' | 'content' | 'mobile';
  rule: string;
  pointsDeducted: number;
  reason: string;
}

export interface PageSpeedMetrics {
  available: boolean;
  strategy?: 'mobile' | 'desktop';
  performanceScore: number | null;
  seoScore: number | null;
  accessibilityScore: number | null;
  bestPracticesScore: number | null;
  lcpMs: number | null;
  fcpMs: number | null;
  cls: number | null;
  inpOrTbtMs: number | null;
  speedIndexMs: number | null;
  error?: string;
}

export interface CrawledPageSummary {
  url: string;
  statusCode: number;
  ttfbMs: number;
  title: string;
  titleLength: number;
  metaDescription: string;
  metaDescriptionLength: number;
  h1Count: number;
  h1Primary: string;
  wordCount: number;
  imagesWithoutAlt: number;
  totalImages: number;
  hasViewportMeta: boolean;
  hasJsonLd: boolean;
  canonicalUrl: string;
}

export interface KeywordOpportunity {
  keyword: string;
  intent: string;
  opportunityReason: string;
  suggestedTargetUrl: string;
}

export interface AuditReport {
  _id: string;
  domain: string;
  url: string;
  overallScore: number;
  seoScore: number;
  technicalScore: number;
  performanceScore: number;
  contentScore: number;
  mobileScore: number;
  scoreLabel: 'Critical' | 'Needs Improvement' | 'Good' | 'Very Good' | 'Excellent' | 'Pending';
  scoreBreakdown?: {
    maxScores?: { seo: number; technical: number; performance: number; content: number; mobile: number };
    deductions?: ScoreDeduction[];
    disclaimer?: string;
  };
  crawlSummary?: {
    pagesCrawled?: number;
    homepageStatus?: number;
    homepageTtfbMs?: number;
    isHttps?: boolean;
    robotsTxtFound?: boolean;
    robotsDisallowsAll?: boolean;
    sitemapFound?: boolean;
    sitemapUrlCount?: number;
    brokenLinks?: Array<{ sourceUrl?: string; targetUrl: string; reason: string; statusCode?: number }>;
    pages?: CrawledPageSummary[];
  };
  seoMetrics?: {
    homepageTitle?: string;
    homepageTitleLength?: number;
    homepageMetaDescription?: string;
    homepageMetaLength?: number;
    h1Count?: number;
    h1Primary?: string;
    canonicalUrl?: string;
    hasJsonLd?: boolean;
    hasOpenGraph?: boolean;
    duplicateTitlesCount?: number;
    duplicateMetaCount?: number;
    totalImages?: number;
    missingAltImages?: number;
  };
  performanceMetrics?: {
    ttfbMs?: number;
    htmlSizeBytes?: number;
    renderBlockingScripts?: number;
    stylesheetsCount?: number;
    cacheControl?: string;
  };
  contentMetrics?: {
    homepageWordCount?: number;
    averageWordCount?: number;
    thinPagesCount?: number;
    h2Count?: number;
    internalLinksCount?: number;
  };
  mobileMetrics?: {
    hasViewportMeta?: boolean;
    mobilePerformanceScore?: number | null;
    mobileAccessibilityScore?: number | null;
  };
  organicOpportunities?: {
    keywordOpportunities?: KeywordOpportunity[];
    weakPages?: string[];
  };
  pageSpeedData?: {
    mobile?: PageSpeedMetrics;
    desktop?: PageSpeedMetrics;
  } | null;
  findings: AuditFinding[];
  recommendations: AuditRecommendation[];
  findingsCount: number;
  criticalCount: number;
  recommendationsCount: number;
  auditDate: string;
  auditStatus: 'queued' | 'running' | 'completed' | 'failed';
  currentStep: number;
  steps: AuditStep[];
  errorMessage?: string | null;
  aiAnalysisStatus?: string;
  competitorStatus?: 'pending' | 'running' | 'completed' | 'failed' | 'unavailable';
  competitorProgress?: number;
  competitorDetail?: string;
  competitorError?: string | null;
  competitorUpdatedAt?: string | null;
  competitorIntelligence?: CompetitorIntelligenceReport | null;
  targetCountry?: string;
  targetLanguage?: string;
  isAgencyAudit?: boolean;
}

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
  seoPerformance: {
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
  };
  contentStrategy: {
    topPages: CompetitorTopPage[];
    contentTopics: string[];
    blogStrategy: string;
    contentFormats: string[];
    landingPageStructure: string;
    internalLinkingStrategy: string;
    mainSearchIntent: string;
  };
  keywordStrategy: {
    primaryKeywords: string[];
    secondaryKeywords: string[];
    longTailKeywords: string[];
    commercialKeywords: string[];
    outperformingKeywords: string[];
  };
  whatTheyAreDoing: {
    attractingOrganicVisitors: string;
    contentPublishing: string;
    promotedServicesOrProducts: string;
    targetedKeywords: string;
    pageCompetitiveness: string;
    workingSeoStrategies: string;
    opportunitiesToLearn: string;
  };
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

export interface PublicBrandingConfig {
  brandName: string;
  brandTagline: string;
  ctaLabel: string;
  ctaUrl: string;
  contactEmail: string;
  agencyAccessEnabled: boolean;
  agencyAuthenticated: boolean;
  maxCrawlPages: number;
}

export interface TrialStatusResponse {
  trialUsed: boolean;
  agencyAuthenticated?: boolean;
  status?: 'eligible' | 'trial_used';
  message: string | null;
  usedAt?: string | null;
  audit: AuditReport | null;
}

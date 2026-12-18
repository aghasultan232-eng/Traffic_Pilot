export interface User {
  id: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  subscriptionPlan: 'free' | 'pro' | 'business';
  authProviders: string[];
  createdAt?: string;
}

export interface HealthStatus {
  ok: boolean;
  databaseConnected: boolean;
  databaseError: string | null;
  config: {
    mongodbConfigured: boolean;
    geminiConfigured: boolean;
    googleOAuthConfigured: boolean;
    appleOAuthConfigured: boolean;
    stripeConfigured: boolean;
    stripeWebhookConfigured: boolean;
    smtpConfigured: boolean;
    pagespeedKeyConfigured: boolean;
    serperConfigured: boolean;
  };
}

export interface Website {
  _id: string;
  userId: string;
  domain: string;
  url: string;
  websiteName: string;
  verificationStatus: 'pending' | 'verified' | 'failed';
  verificationMethod: 'dns_txt' | 'html_file' | 'html_meta' | 'cms_oauth';
  verificationToken: string;
  verifiedAt?: string | null;
  cmsPlatform: 'none' | 'wordpress' | 'shopify' | 'other';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AuditStep {
  step: number;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  detail?: string;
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

export interface Audit {
  _id: string;
  userId: string;
  websiteId: string;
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
    maxScores: { seo: number; technical: number; performance: number; content: number; mobile: number };
    deductions: Array<{
      category: string;
      rule: string;
      pointsDeducted: number;
      reason: string;
    }>;
    disclaimer: string;
  };
  crawlSummary?: {
    pagesCrawled: number;
    homepageStatus: number;
    homepageTtfbMs: number;
    isHttps: boolean;
    robotsTxtFound: boolean;
    robotsDisallowsAll: boolean;
    sitemapFound: boolean;
    sitemapUrlCount: number;
    brokenLinks: Array<{ sourceUrl: string; targetUrl: string; statusCode: number; reason: string }>;
    pages: CrawledPageSummary[];
  };
  seoMetrics?: {
    homepageTitle: string;
    homepageTitleLength: number;
    homepageMetaDescription: string;
    homepageMetaLength: number;
    h1Count: number;
    h1Primary: string;
    canonicalUrl: string;
    hasJsonLd: boolean;
    hasOpenGraph: boolean;
    duplicateTitlesCount: number;
    duplicateMetaCount: number;
    totalImages: number;
    missingAltImages: number;
  };
  performanceMetrics?: {
    ttfbMs: number;
    htmlSizeBytes: number;
    renderBlockingScripts: number;
    stylesheetsCount: number;
    cacheControl: string;
  };
  contentMetrics?: {
    homepageWordCount: number;
    averageWordCount: number;
    thinPagesCount: number;
    h2Count: number;
    internalLinksCount: number;
  };
  mobileMetrics?: {
    hasViewportMeta: boolean;
    mobilePerformanceScore: number | null;
    mobileAccessibilityScore: number | null;
  };
  organicOpportunities?: {
    keywordOpportunities: Array<{
      keyword: string;
      intent: string;
      opportunityReason: string;
      suggestedTargetUrl: string;
    }>;
    weakPages: string[];
  };
  pageSpeedData?: {
    mobile: {
      available: boolean;
      performanceScore: number | null;
      seoScore: number | null;
      accessibilityScore: number | null;
      lcpMs: number | null;
      cls: number | null;
      inpOrTbtMs: number | null;
      fcpMs: number | null;
      error?: string;
    };
    desktop: {
      available: boolean;
      performanceScore: number | null;
      lcpMs: number | null;
      cls: number | null;
      inpOrTbtMs: number | null;
      error?: string;
    };
  };
  findingsCount: number;
  criticalCount: number;
  recommendationsCount: number;
  competitorData?: Array<Omit<Competitor, '_id' | 'source' | 'isEstimate' | 'createdAt'>>;
  websiteVerificationStatus?: 'pending' | 'verified' | 'failed';
  auditDate: string;
  auditStatus: 'queued' | 'running' | 'completed' | 'failed';
  currentStep: number;
  steps: AuditStep[];
  errorMessage?: string | null;
  aiAnalysisStatus?: string;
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
}

export interface Recommendation {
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
  optimizationType: 'title_tag' | 'meta_description' | 'heading' | 'alt_text' | 'content' | 'technical_guide';
  sourceType: 'ai_recommendation' | 'rule_engine';
  status: 'open' | 'applied' | 'ignored';
}

export interface Competitor {
  _id: string;
  domain: string;
  source: 'search_grounded' | 'manual' | 'seo_api';
  estimatedOrganicTraffic: string;
  rankingKeywordsEstimate: string;
  topPages: string[];
  contentTopics: string[];
  keywordGaps: string[];
  backlinkOpportunities: string[];
  strategyComparison: string;
  publicSnapshot?: {
    statusCode?: number;
    ttfbMs?: number;
    title?: string;
    h1?: string;
    wordCount?: number;
    unreachable?: boolean;
  };
  isEstimate: boolean;
  createdAt: string;
}

export interface OptimizationJob {
  _id: string;
  platform: 'wordpress' | 'shopify' | 'manual_export';
  targetUrl: string;
  targetResourceId: string;
  fieldChanged: string;
  previousValue: string;
  newValue: string;
  status: 'previewed' | 'applying' | 'verified' | 'failed' | 'rolled_back';
  verificationDetails: string;
  errorMessage?: string | null;
  appliedAt?: string | null;
  rolledBackAt?: string | null;
  createdAt: string;
}

export interface IntegrationItem {
  _id: string;
  provider:
    | 'google_search_console'
    | 'google_analytics_4'
    | 'wordpress'
    | 'shopify'
    | 'pagespeed_insights'
    | 'seo_provider';
  status: 'disconnected' | 'connected' | 'error';
  metadata: Record<string, unknown>;
  lastVerifiedAt?: string | null;
  lastError?: string | null;
}

export interface Subscription {
  _id: string;
  plan: 'free' | 'pro' | 'business';
  status: 'active' | 'past_due' | 'canceled' | 'incomplete';
  auditsUsedThisMonth: number;
  monthlyAuditLimit: number;
  currentPeriodEnd: string;
}

export interface AuditQuotaStatus {
  plan: 'free' | 'pro' | 'business';
  auditsUsed: number;
  monthlyAuditLimit: number;
  auditsRemaining: number;
  auditedWebsitesCount: number;
  auditedDomains: string[];
  inFlightAudits: number;
  limitReached: boolean;
  freePlanConsumed: boolean;
}

export interface PlanDefinition {
  id: 'free' | 'pro' | 'business';
  name: string;
  priceMonthly: number;
  monthlyAuditLimit: number;
  maxCrawlPages: number;
  competitorAnalysis: boolean;
  aiRecommendationsLimit: number;
  pdfExport: boolean;
  oneClickOptimization: boolean;
  priorityProcessing: boolean;
}

export interface NotificationItem {
  _id: string;
  action: string;
  category: string;
  title: string;
  details: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  read: boolean;
  createdAt: string;
}

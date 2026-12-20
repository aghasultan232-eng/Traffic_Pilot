export type AccountStatus = 'active' | 'suspended' | 'revoked';
export type SubscriptionStatus = 'free_trial' | 'payment_pending' | 'premium';
export type SubscriptionPlan = 'free_trial' | 'premium';

export interface User {
  id: string;
  fullName: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  accountStatus: AccountStatus;
  subscriptionStatus: SubscriptionStatus;
  subscriptionPlan: SubscriptionPlan;
  isPremium: boolean;
  createdAt?: string;
  lastLoginAt?: string | null;
}

export interface ContactLinks {
  whatsappConfigured: boolean;
  contactEmailConfigured: boolean;
  whatsappUrl: string | null;
  gmailUrl: string | null;
  mailtoUrl: string | null;
  whatsappNumber: string | null;
  contactEmail: string | null;
}

export interface HealthStatus {
  ok: boolean;
  mongodbConfigured: boolean;
  mongodbConnected: boolean;
  mongoError?: string | null;
  missingEnvVars: string[];
  freeTrialAuditLimit?: number;
  config: {
    mongodbConfigured: boolean;
    mongodbConnected: boolean;
    jwtConfigured: boolean;
    adminEmailConfigured: boolean;
    whatsappConfigured: boolean;
    contactEmailConfigured: boolean;
    geminiConfigured: boolean;
    googleOAuthConfigured: boolean;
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

export interface AuditQuotaStatus {
  subscriptionStatus: SubscriptionStatus;
  plan: SubscriptionPlan;
  isPremium: boolean;
  isExpiredPremium?: boolean;
  accountStatus: AccountStatus;
  auditsUsed: number;
  monthlyAuditLimit: number;
  trialAuditLimit: number;
  auditsRemaining: number;
  auditedWebsitesCount: number;
  auditedDomains: string[];
  inFlightAudits: number;
  limitReached: boolean;
  freePlanConsumed: boolean;
  accessExpiresAt?: string | null;
  paymentRequestedAt?: string | null;
}

export interface PlanDefinition {
  id: SubscriptionPlan;
  name: string;
  monthlyAuditLimit: number;
  maxCrawlPages: number;
  competitorAnalysis: boolean;
  aiRecommendationsLimit: number;
  pdfExport: boolean;
  priorityProcessing: boolean;
}

export interface AdminUserRow {
  id: string;
  fullName: string;
  email: string;
  role: 'user' | 'admin';
  accountStatus: AccountStatus;
  subscriptionStatus: SubscriptionStatus;
  isPremium: boolean;
  auditsUsed: number;
  trialAuditLimit: number;
  auditsRemaining: number;
  totalAuditsInDb: number;
  auditedDomains: string[];
  accessExpiresAt: string | null;
  paymentRequestedAt: string | null;
  lastPaymentChannel: string | null;
  activatedAt: string | null;
  revokedAt: string | null;
  adminNote: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminContactRequest {
  _id: string;
  userId?: string | null;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  channel: 'form' | 'whatsapp' | 'gmail';
  status: 'new' | 'reviewed' | 'resolved';
  createdAt: string;
}

export interface AdminOverviewData {
  stats: {
    totalUsers: number;
    freeTrialUsers: number;
    paymentPendingUsers: number;
    premiumUsers: number;
    suspendedOrRevokedUsers: number;
    totalAuditsRun: number;
  };
  freeTrialAuditLimit: number;
  users: AdminUserRow[];
  recentRegistrations: AdminUserRow[];
  contactRequests: AdminContactRequest[];
  configStatus: {
    mongodbConnected: boolean;
    adminEmailConfigured: boolean;
    whatsappConfigured: boolean;
    contactEmailConfigured: boolean;
    smtpConfigured: boolean;
  };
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

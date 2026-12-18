import mongoose, { Schema } from 'mongoose';

// 1. users
const UserSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, default: null },
    authProviders: { type: [String], default: ['email'] },
    googleId: { type: String, default: null, index: true },
    appleId: { type: String, default: null, index: true },
    emailVerified: { type: Boolean, default: false },
    emailVerificationTokenHash: { type: String, default: null },
    emailVerificationExpiresAt: { type: Date, default: null },
    passwordResetTokenHash: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    role: { type: String, enum: ['user', 'admin'], default: 'user' },
    subscriptionPlan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
    accountStatus: { type: String, enum: ['active', 'suspended'], default: 'active' },
    stripeCustomerId: { type: String, default: null },
    failedLoginAttempts: { type: Number, default: 0 },
    lockUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'users' }
);

// Sessions collection for revocable server-side sessions
const SessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    userAgent: { type: String, default: '' },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true, collection: 'sessions' }
);

// 2. websites
const WebsiteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    domain: { type: String, required: true, lowercase: true, trim: true },
    url: { type: String, required: true, trim: true },
    websiteName: { type: String, required: true, trim: true, maxlength: 160 },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'failed'],
      default: 'pending',
    },
    verificationMethod: {
      type: String,
      enum: ['dns_txt', 'html_file', 'html_meta', 'cms_oauth'],
      default: 'html_meta',
    },
    verificationToken: { type: String, required: true },
    verifiedAt: { type: Date, default: null },
    cmsPlatform: {
      type: String,
      enum: ['none', 'wordpress', 'shopify', 'other'],
      default: 'none',
    },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: 'websites' }
);
WebsiteSchema.index({ userId: 1, domain: 1 }, { unique: true });

// 3. audits
const AuditSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    domain: { type: String, required: true },
    url: { type: String, required: true },
    overallScore: { type: Number, default: 0 },
    seoScore: { type: Number, default: 0 },
    technicalScore: { type: Number, default: 0 },
    performanceScore: { type: Number, default: 0 },
    contentScore: { type: Number, default: 0 },
    mobileScore: { type: Number, default: 0 },
    scoreLabel: {
      type: String,
      enum: ['Critical', 'Needs Improvement', 'Good', 'Very Good', 'Excellent', 'Pending'],
      default: 'Pending',
    },
    scoreBreakdown: { type: Schema.Types.Mixed, default: {} },
    crawlSummary: { type: Schema.Types.Mixed, default: {} },
    seoMetrics: { type: Schema.Types.Mixed, default: {} },
    performanceMetrics: { type: Schema.Types.Mixed, default: {} },
    contentMetrics: { type: Schema.Types.Mixed, default: {} },
    mobileMetrics: { type: Schema.Types.Mixed, default: {} },
    organicOpportunities: { type: Schema.Types.Mixed, default: {} },
    pageSpeedData: { type: Schema.Types.Mixed, default: null },
    findingsCount: { type: Number, default: 0 },
    criticalCount: { type: Number, default: 0 },
    recommendationsCount: { type: Number, default: 0 },
    competitorData: { type: [Schema.Types.Mixed], default: [] },
    auditDate: { type: Date, default: Date.now, index: true },
    auditStatus: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed'],
      default: 'queued',
      index: true,
    },
    currentStep: { type: Number, default: 0 },
    steps: {
      type: [
        {
          step: Number,
          label: String,
          status: { type: String, enum: ['pending', 'running', 'completed', 'failed'] },
          detail: String,
        },
      ],
      default: [],
    },
    errorMessage: { type: String, default: null },
    aiAnalysisStatus: { type: String, default: 'pending' },
  },
  { timestamps: true, collection: 'audits' }
);

// 4. audit_findings
const AuditFindingSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true },
    category: {
      type: String,
      enum: ['seo', 'technical', 'performance', 'content', 'mobile'],
      required: true,
    },
    severity: {
      type: String,
      enum: ['critical', 'high', 'medium', 'low'],
      required: true,
    },
    title: { type: String, required: true },
    description: { type: String, required: true },
    affectedUrl: { type: String, default: '' },
    evidence: { type: String, default: '' },
    measurementType: {
      type: String,
      enum: ['measured', 'third_party_estimate', 'ai_analysis'],
      default: 'measured',
    },
    scoreImpact: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'audit_findings' }
);

// 5. recommendations
const RecommendationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true },
    title: { type: String, required: true },
    problemDescription: { type: String, required: true },
    whyItMatters: { type: String, required: true },
    affectedUrl: { type: String, required: true },
    severity: { type: String, enum: ['critical', 'high', 'medium', 'low'], required: true },
    priority: { type: String, enum: ['Critical', 'High', 'Medium', 'Low'], required: true },
    suggestedSolution: { type: String, required: true },
    currentValue: { type: String, default: '' },
    suggestedValue: { type: String, default: '' },
    expectedBenefit: { type: String, required: true },
    difficulty: { type: String, enum: ['Easy', 'Moderate', 'Advanced'], default: 'Easy' },
    estimatedEffort: { type: String, default: '10 minutes' },
    technicalRequirements: { type: String, default: 'CMS access or HTML template update' },
    optimizationType: {
      type: String,
      enum: ['title_tag', 'meta_description', 'heading', 'alt_text', 'content', 'technical_guide'],
      default: 'technical_guide',
    },
    sourceType: {
      type: String,
      enum: ['ai_recommendation', 'rule_engine'],
      default: 'ai_recommendation',
    },
    status: { type: String, enum: ['open', 'applied', 'ignored'], default: 'open' },
  },
  { timestamps: true, collection: 'recommendations' }
);

// 6. competitors
const CompetitorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', default: null },
    domain: { type: String, required: true, lowercase: true, trim: true },
    source: {
      type: String,
      enum: ['search_grounded', 'manual', 'seo_api'],
      default: 'search_grounded',
    },
    estimatedOrganicTraffic: { type: String, default: 'Unavailable without SEO API' },
    rankingKeywordsEstimate: { type: String, default: 'Unavailable without SEO API' },
    topPages: { type: [String], default: [] },
    contentTopics: { type: [String], default: [] },
    keywordGaps: { type: [String], default: [] },
    backlinkOpportunities: { type: [String], default: [] },
    strategyComparison: { type: String, default: '' },
    publicSnapshot: { type: Schema.Types.Mixed, default: null },
    isEstimate: { type: Boolean, default: true },
  },
  { timestamps: true, collection: 'competitors' }
);

// 7. optimization_jobs
const OptimizationJobSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    recommendationId: { type: Schema.Types.ObjectId, ref: 'Recommendation', default: null },
    platform: {
      type: String,
      enum: ['wordpress', 'shopify', 'manual_export'],
      required: true,
    },
    targetUrl: { type: String, required: true },
    targetResourceId: { type: String, default: '' },
    targetResourceType: { type: String, default: 'page' },
    fieldChanged: { type: String, required: true },
    previousValue: { type: String, default: '' },
    newValue: { type: String, required: true },
    backupSnapshot: { type: Schema.Types.Mixed, default: null },
    status: {
      type: String,
      enum: ['previewed', 'applying', 'verified', 'failed', 'rolled_back'],
      default: 'previewed',
    },
    verificationDetails: { type: String, default: '' },
    errorMessage: { type: String, default: null },
    appliedAt: { type: Date, default: null },
    rolledBackAt: { type: Date, default: null },
  },
  { timestamps: true, collection: 'optimization_jobs' }
);

// 8. integrations
const IntegrationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: {
      type: String,
      enum: [
        'google_search_console',
        'google_analytics_4',
        'wordpress',
        'shopify',
        'pagespeed_insights',
        'seo_provider',
      ],
      required: true,
    },
    status: {
      type: String,
      enum: ['disconnected', 'connected', 'error'],
      default: 'disconnected',
    },
    encryptedCredentials: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
    lastVerifiedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true, collection: 'integrations' }
);
IntegrationSchema.index({ userId: 1, provider: 1 }, { unique: true });

// 9. subscriptions
const SubscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
    status: {
      type: String,
      enum: ['active', 'past_due', 'canceled', 'incomplete'],
      default: 'active',
    },
    stripeCustomerId: { type: String, default: null },
    stripeSubscriptionId: { type: String, default: null },
    currentPeriodStart: { type: Date, default: Date.now },
    currentPeriodEnd: { type: Date, default: () => new Date(Date.now() + 30 * 86400 * 1000) },
    auditsUsedThisMonth: { type: Number, default: 0 },
    monthlyAuditLimit: { type: Number, default: 3 },
  },
  { timestamps: true, collection: 'subscriptions' }
);

// 10. activity_logs
const ActivityLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, required: true },
    category: {
      type: String,
      enum: ['auth', 'website', 'audit', 'optimization', 'integration', 'billing', 'security', 'admin'],
      required: true,
    },
    title: { type: String, required: true },
    details: { type: String, default: '' },
    severity: { type: String, enum: ['info', 'success', 'warning', 'error'], default: 'info' },
    read: { type: Boolean, default: false },
    ipAddress: { type: String, default: '' },
  },
  { timestamps: true, collection: 'activity_logs' }
);

// Public & authenticated contact/support inquiries
const ContactInquirySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    accountEmail: { type: String, default: null, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, index: true },
    subject: { type: String, required: true, trim: true },
    company: { type: String, trim: true, default: '' },
    websiteUrl: { type: String, trim: true, default: '' },
    purpose: { type: String, trim: true, default: 'Technical Support' },
    message: { type: String, required: true, trim: true },
    submittedAt: { type: Date, default: Date.now, index: true },
    ipAddress: { type: String, default: '' },
    emailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'not_configured'],
      default: 'pending',
    },
    emailError: { type: String, default: null },
    emailSentAt: { type: Date, default: null },
    status: { type: String, enum: ['new', 'reviewed'], default: 'new' },
  },
  { timestamps: true, collection: 'contact_inquiries' }
);

// Configurable Plan Overrides (Admin managed)
const PlanConfigSchema = new Schema(
  {
    planId: { type: String, enum: ['free', 'pro', 'business'], required: true, unique: true },
    name: { type: String, required: true },
    priceMonthly: { type: Number, required: true },
    monthlyAuditLimit: { type: Number, required: true },
    maxCrawlPages: { type: Number, required: true },
    competitorAnalysis: { type: Boolean, required: true },
    aiRecommendationsLimit: { type: Number, required: true },
    pdfExport: { type: Boolean, required: true },
    oneClickOptimization: { type: Boolean, required: true },
    priorityProcessing: { type: Boolean, required: true },
  },
  { timestamps: true, collection: 'plan_configs' }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const SessionModel = mongoose.models.Session || mongoose.model('Session', SessionSchema);
export const WebsiteModel = mongoose.models.Website || mongoose.model('Website', WebsiteSchema);
export const AuditModel = mongoose.models.Audit || mongoose.model('Audit', AuditSchema);
export const AuditFindingModel =
  mongoose.models.AuditFinding || mongoose.model('AuditFinding', AuditFindingSchema);
export const RecommendationModel =
  mongoose.models.Recommendation || mongoose.model('Recommendation', RecommendationSchema);
export const CompetitorModel =
  mongoose.models.Competitor || mongoose.model('Competitor', CompetitorSchema);
export const OptimizationJobModel =
  mongoose.models.OptimizationJob || mongoose.model('OptimizationJob', OptimizationJobSchema);
export const IntegrationModel =
  mongoose.models.Integration || mongoose.model('Integration', IntegrationSchema);
export const SubscriptionModel =
  mongoose.models.Subscription || mongoose.model('Subscription', SubscriptionSchema);
export const ActivityLogModel =
  mongoose.models.ActivityLog || mongoose.model('ActivityLog', ActivityLogSchema);
export const ContactInquiryModel =
  mongoose.models.ContactInquiry || mongoose.model('ContactInquiry', ContactInquirySchema);
export const PlanConfigModel =
  mongoose.models.PlanConfig || mongoose.model('PlanConfig', PlanConfigSchema);

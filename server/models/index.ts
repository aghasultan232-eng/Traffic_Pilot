import mongoose, { Schema, type HydratedDocument, type InferSchemaType } from 'mongoose';

// ==================== 1. USERS COLLECTION ====================
const userSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    canonicalEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user', required: true },
    accountStatus: {
      type: String,
      enum: ['active', 'suspended', 'revoked'],
      default: 'active',
      required: true,
    },
    tokenVersion: { type: Number, default: 0, required: true },
    passwordResetTokenHash: { type: String, default: null },
    passwordResetExpiresAt: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
  },
  {
    collection: 'Users',
    timestamps: true,
  }
);

export type UserDoc = HydratedDocument<InferSchemaType<typeof userSchema>> & {
  createdAt?: Date;
  updatedAt?: Date;
};
export const UserModel = mongoose.models.User || mongoose.model('User', userSchema);

// ==================== 2. USER SUBSCRIPTIONS COLLECTION ====================
const userSubscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    status: {
      type: String,
      enum: ['free_trial', 'payment_pending', 'premium'],
      default: 'free_trial',
      required: true,
    },
    trialAuditLimit: { type: Number, default: 3, min: 1, max: 100, required: true },
    premiumMonthlyLimit: { type: Number, default: 100, min: 1, max: 5000, required: true },
    auditsUsed: { type: Number, default: 0, min: 0, required: true },
    accessExpiresAt: { type: Date, default: null },
    paymentRequestedAt: { type: Date, default: null },
    activatedAt: { type: Date, default: null },
    activatedBy: { type: String, default: null },
    revokedAt: { type: Date, default: null },
    adminNote: { type: String, default: '', maxlength: 500 },
  },
  {
    collection: 'UserSubscriptions',
    timestamps: true,
  }
);

export type UserSubscriptionDoc = HydratedDocument<InferSchemaType<typeof userSubscriptionSchema>> & {
  createdAt?: Date;
  updatedAt?: Date;
};
export const UserSubscriptionModel =
  mongoose.models.UserSubscription || mongoose.model('UserSubscription', userSubscriptionSchema);

// ==================== 3. AUDIT HISTORY COLLECTION ====================
const auditStepSchema = new Schema(
  {
    step: { type: Number, required: true },
    label: { type: String, required: true },
    status: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    detail: { type: String, default: '' },
  },
  { _id: false }
);

const auditHistorySchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    domain: { type: String, required: true, trim: true, lowercase: true, index: true },
    url: { type: String, required: true, trim: true },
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
    findings: { type: [Schema.Types.Mixed], default: [] },
    recommendations: { type: [Schema.Types.Mixed], default: [] },
    competitorData: { type: [Schema.Types.Mixed], default: [] },
    findingsCount: { type: Number, default: 0 },
    criticalCount: { type: Number, default: 0 },
    recommendationsCount: { type: Number, default: 0 },
    auditDate: { type: Date, default: Date.now, index: true },
    auditStatus: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed'],
      default: 'queued',
      index: true,
    },
    currentStep: { type: Number, default: 0 },
    steps: { type: [auditStepSchema], default: [] },
    errorMessage: { type: String, default: null },
    aiAnalysisStatus: { type: String, default: 'pending' },
    isTrialAudit: { type: Boolean, default: true },
  },
  {
    collection: 'AuditHistory',
    timestamps: true,
  }
);

auditHistorySchema.index({ userId: 1, auditDate: -1 });

export type AuditHistoryDoc = InferSchemaType<typeof auditHistorySchema> & {
  _id: mongoose.Types.ObjectId;
};
export const AuditHistoryModel =
  mongoose.models.AuditHistory || mongoose.model('AuditHistory', auditHistorySchema);

// ==================== 4. CONTACT REQUESTS COLLECTION ====================
const contactRequestSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 200 },
    channel: {
      type: String,
      enum: ['contact_form', 'upgrade_request', 'whatsapp', 'gmail'],
      default: 'contact_form',
      required: true,
    },
    subject: { type: String, required: true, trim: true, maxlength: 200 },
    company: { type: String, default: '', trim: true, maxlength: 150 },
    websiteUrl: { type: String, default: '', trim: true, maxlength: 300 },
    purpose: { type: String, default: 'General Support', trim: true, maxlength: 100 },
    message: { type: String, required: true, trim: true, maxlength: 4000 },
    ipAddress: { type: String, default: '' },
    emailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'not_configured'],
      default: 'not_configured',
    },
    emailError: { type: String, default: null },
    emailSentAt: { type: Date, default: null },
    status: {
      type: String,
      enum: ['new', 'reviewed', 'resolved'],
      default: 'new',
    },
  },
  {
    collection: 'ContactRequests',
    timestamps: true,
  }
);

export type ContactRequestDoc = InferSchemaType<typeof contactRequestSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const ContactRequestModel =
  mongoose.models.ContactRequest || mongoose.model('ContactRequest', contactRequestSchema);

// ==================== SUPPORTING USER-SCOPED COLLECTIONS ====================
const websiteSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    domain: { type: String, required: true, trim: true, lowercase: true },
    url: { type: String, required: true, trim: true },
    websiteName: { type: String, required: true, trim: true },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'failed'],
      default: 'pending',
    },
    verificationMethod: {
      type: String,
      enum: ['dns_txt', 'html_file', 'html_meta', 'cms_oauth'],
      default: 'dns_txt',
    },
    verificationToken: { type: String, default: '' },
    verifiedAt: { type: Date, default: null },
    cmsPlatform: { type: String, enum: ['none', 'wordpress', 'shopify', 'other'], default: 'none' },
    isActive: { type: Boolean, default: true },
  },
  { collection: 'Websites', timestamps: true }
);
websiteSchema.index({ userId: 1, domain: 1 }, { unique: true });
export const WebsiteModel = mongoose.models.Website || mongoose.model('Website', websiteSchema);

const competitorSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    websiteId: { type: Schema.Types.ObjectId, ref: 'Website', required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'AuditHistory', default: null },
    domain: { type: String, required: true, trim: true, lowercase: true },
    source: { type: String, enum: ['search_grounded', 'manual', 'seo_api'], default: 'manual' },
    estimatedOrganicTraffic: { type: String, default: 'N/A' },
    rankingKeywordsEstimate: { type: String, default: 'N/A' },
    topPages: { type: [String], default: [] },
    contentTopics: { type: [String], default: [] },
    keywordGaps: { type: [String], default: [] },
    backlinkOpportunities: { type: [String], default: [] },
    strategyComparison: { type: String, default: '' },
    publicSnapshot: { type: Schema.Types.Mixed, default: null },
    isEstimate: { type: Boolean, default: true },
  },
  { collection: 'Competitors', timestamps: true }
);
export const CompetitorModel =
  mongoose.models.Competitor || mongoose.model('Competitor', competitorSchema);

const integrationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    provider: {
      type: String,
      enum: ['google_search_console', 'google_analytics_4'],
      required: true,
    },
    status: { type: String, enum: ['disconnected', 'connected', 'error'], default: 'disconnected' },
    encryptedCredentials: { type: String, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
    lastVerifiedAt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { collection: 'Integrations', timestamps: true }
);
integrationSchema.index({ userId: 1, provider: 1 }, { unique: true });
export const IntegrationModel =
  mongoose.models.Integration || mongoose.model('Integration', integrationSchema);

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, required: true },
    category: {
      type: String,
      enum: ['website', 'audit', 'integration', 'membership', 'security', 'admin'],
      default: 'audit',
    },
    title: { type: String, required: true },
    details: { type: String, default: '' },
    severity: { type: String, enum: ['info', 'success', 'warning', 'error'], default: 'info' },
    read: { type: Boolean, default: false },
  },
  { collection: 'Notifications', timestamps: true }
);
notificationSchema.index({ userId: 1, createdAt: -1 });
export const NotificationModel =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

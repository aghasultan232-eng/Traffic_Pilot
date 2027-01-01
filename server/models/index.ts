import mongoose, { Schema, type InferSchemaType } from 'mongoose';

// ==================== 1. AUDITS COLLECTION ====================
const auditStepSchema = new Schema(
  {
    step: { type: Number, required: true },
    label: { type: String, required: true },
    status: { type: String, enum: ['pending', 'running', 'completed', 'failed'], default: 'pending' },
    detail: { type: String, default: '' },
  },
  { _id: false }
);

const auditSchema = new Schema(
  {
    visitorIdHash: { type: String, required: true, index: true },
    ipHash: { type: String, required: true, index: true },
    fingerprintHash: { type: String, default: '', index: true },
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
    competitorStatus: {
      type: String,
      enum: ['pending', 'running', 'completed', 'failed', 'unavailable'],
      default: 'pending',
      index: true,
    },
    competitorProgress: { type: Number, default: 0 },
    competitorDetail: { type: String, default: '' },
    competitorError: { type: String, default: null },
    competitorUpdatedAt: { type: Date, default: null },
    competitorIntelligence: { type: Schema.Types.Mixed, default: null },
    targetCountry: { type: String, default: 'us' },
    targetLanguage: { type: String, default: 'en' },
    isAgencyAudit: { type: Boolean, default: false },
  },
  {
    collection: 'Audits',
    timestamps: true,
  }
);

auditSchema.index({ visitorIdHash: 1, auditDate: -1 });
auditSchema.index({ fingerprintHash: 1, auditDate: -1 });
auditSchema.index({ ipHash: 1, auditDate: -1 });

export type AuditDoc = InferSchemaType<typeof auditSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const AuditModel = mongoose.models.Audit || mongoose.model('Audit', auditSchema);

// ==================== 2. PERMANENT TRIAL RECORDS COLLECTION ====================
// Stores ONLY privacy-conscious HMAC-SHA256 hashes (never raw IP addresses or personal data).
// Records are permanent with zero TTL/expiry/reset logic: 1 lifetime free audit per visitor or IP hash.
const trialRecordSchema = new Schema(
  {
    visitorIdHash: { type: String, required: true, index: true },
    ipHash: { type: String, required: true, unique: true, index: true },
    fingerprintHash: { type: String, default: '', index: true },
    status: { type: String, enum: ['trial_used'], default: 'trial_used', required: true },
    used: { type: Boolean, default: true, required: true, index: true },
    auditId: { type: Schema.Types.ObjectId, ref: 'Audit', required: true },
    auditedDomain: { type: String, required: true, trim: true, lowercase: true },
    auditedUrl: { type: String, required: true, trim: true },
    usedAt: { type: Date, default: Date.now, required: true },
  },
  {
    collection: 'TrialRecords',
    timestamps: true,
  }
);

trialRecordSchema.index({ visitorIdHash: 1, used: 1 });
trialRecordSchema.index({ fingerprintHash: 1, used: 1 });
trialRecordSchema.index({ ipHash: 1, used: 1 });

export type TrialRecordDoc = InferSchemaType<typeof trialRecordSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const TrialRecordModel =
  mongoose.models.TrialRecord || mongoose.model('TrialRecord', trialRecordSchema);

// ==================== 3. COMPETITOR INTELLIGENCE CACHE COLLECTION ====================
// Caches real SERP + crawled public competitor analysis by normalized domain to avoid duplicate API calls.
const competitorCacheSchema = new Schema(
  {
    domain: { type: String, required: true, unique: true, trim: true, lowercase: true, index: true },
    targetUrl: { type: String, required: true, trim: true },
    report: { type: Schema.Types.Mixed, required: true },
    generatedAt: { type: Date, default: Date.now, index: true },
  },
  {
    collection: 'CompetitorIntelligence',
    timestamps: true,
  }
);

export type CompetitorCacheDoc = InferSchemaType<typeof competitorCacheSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const CompetitorCacheModel =
  mongoose.models.CompetitorIntelligence ||
  mongoose.model('CompetitorIntelligence', competitorCacheSchema);

// ==================== 4. TENANT-SCOPED WHITE-LABEL BRAND SETTINGS ====================
// Persists buyer/agency branding in MongoDB so updates survive restarts without editing env vars.
// Strictly scoped by tenantId (unique) so one tenant's branding cannot overwrite or leak to another.
const brandSettingsSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      default: 'default',
      index: true,
    },
    customDomain: {
      type: String,
      trim: true,
      lowercase: true,
      default: undefined,
    },
    brandName: { type: String, required: true, trim: true, maxlength: 60 },
    brandTagline: { type: String, default: '', trim: true, maxlength: 120 },
    logoDataUrl: { type: String, default: '', maxlength: 450000 },
    primaryColor: { type: String, default: '#2563EB', trim: true, maxlength: 7 },
    ctaLabel: { type: String, default: 'Get Full Access', trim: true, maxlength: 40 },
    ctaUrl: { type: String, default: '', trim: true, maxlength: 300 },
    contactEmail: { type: String, default: '', trim: true, maxlength: 120 },
    agencyWebsite: { type: String, default: '', trim: true, maxlength: 300 },
    updatedBy: { type: String, default: 'admin', trim: true, maxlength: 60 },
  },
  {
    collection: 'BrandSettings',
    timestamps: true,
  }
);

brandSettingsSchema.index({ customDomain: 1 }, { unique: true, sparse: true });

export type BrandSettingsDoc = InferSchemaType<typeof brandSettingsSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const BrandSettingsModel =
  mongoose.models.BrandSettings || mongoose.model('BrandSettings', brandSettingsSchema);

// ==================== 5. TENANT-SCOPED ADMIN CREDENTIALS ====================
// Stores scrypt-hashed admin passwords per tenantId for first-run claiming when ADMIN_ACCESS_KEY is unset.
// When ADMIN_ACCESS_KEY env var is configured, it always takes precedence over this record.
const adminCredentialSchema = new Schema(
  {
    tenantId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
      default: 'default',
      index: true,
    },
    passwordHash: { type: String, required: true },
    tokenVersion: { type: Number, default: 1, required: true },
  },
  {
    collection: 'AdminCredentials',
    timestamps: true,
  }
);

export type AdminCredentialDoc = InferSchemaType<typeof adminCredentialSchema> & {
  _id: mongoose.Types.ObjectId;
};
export const AdminCredentialModel =
  mongoose.models.AdminCredential || mongoose.model('AdminCredential', adminCredentialSchema);

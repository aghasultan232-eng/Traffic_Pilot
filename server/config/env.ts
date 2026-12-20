import crypto from 'crypto';

// Generate ephemeral per-process fallback keys only when env secrets are not set,
// never hardcoding static literal secrets in source.
const EPHEMERAL_JWT_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_ENCRYPTION_KEY = crypto.randomBytes(32);

function deriveEncryptionKey(raw?: string): Buffer {
  if (!raw || raw.trim().length < 16) {
    return EPHEMERAL_ENCRYPTION_KEY;
  }
  return crypto.createHash('sha256').update(raw.trim()).digest();
}

function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (digits.startsWith('00')) {
    return digits.slice(2);
  }
  // Convert local Pakistani mobile format (03XXXXXXXXX) to international WhatsApp format (923XXXXXXXXX)
  if (/^03\d{9}$/.test(digits)) {
    return `92${digits.slice(1)}`;
  }
  return digits;
}

export const env = {
  get port(): number {
    return Number(process.env.PORT || 3000);
  },
  get isProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  },
  get appUrl(): string {
    return (process.env.APP_URL || 'http://localhost:3000').replace(/\/+$/, '');
  },
  get mongodbUri(): string {
    return (process.env.MONGODB_URI || '').trim();
  },
  get jwtSecret(): string {
    return (
      (process.env.JWT_SECRET || '').trim() ||
      (process.env.SESSION_SECRET || '').trim() ||
      EPHEMERAL_JWT_SECRET
    );
  },
  get jwtSecretConfigured(): boolean {
    return Boolean((process.env.JWT_SECRET || '').trim() || (process.env.SESSION_SECRET || '').trim());
  },
  get encryptionKey(): Buffer {
    return deriveEncryptionKey(
      process.env.INTEGRATION_ENCRYPTION_KEY || process.env.JWT_SECRET || process.env.SESSION_SECRET
    );
  },
  get adminEmail(): string {
    return (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  },
  get whatsappNumber(): string {
    return normalizePhoneDigits(process.env.WHATSAPP_NUMBER || '');
  },
  get contactEmail(): string {
    return (
      (process.env.CONTACT_EMAIL || '').trim() ||
      (process.env.CONTACT_RECIPIENT_EMAIL || '').trim()
    );
  },
  get freeTrialAuditLimit(): number {
    const parsed = Number(process.env.FREE_TRIAL_AUDIT_LIMIT || 3);
    if (!Number.isFinite(parsed) || parsed < 1) return 3;
    return Math.min(100, Math.round(parsed));
  },
  get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY || '').trim();
  },
  get googleClientId(): string {
    return (process.env.GOOGLE_CLIENT_ID || '').trim();
  },
  get googleClientSecret(): string {
    return (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  },
  get googleRedirectUri(): string {
    return (
      (process.env.GOOGLE_OAUTH_REDIRECT_URI || '').trim() ||
      `${this.appUrl}/api/integrations/google/callback`
    );
  },
  get pagespeedApiKey(): string {
    return (process.env.PAGESPEED_API_KEY || '').trim();
  },
  get serperApiKey(): string {
    return (process.env.SERPER_API_KEY || '').trim();
  },
  get smtpHost(): string {
    return (process.env.SMTP_HOST || '').trim();
  },
  get smtpPort(): number {
    return Number(process.env.SMTP_PORT || 587);
  },
  get smtpUser(): string {
    return (process.env.SMTP_USER || '').trim();
  },
  get smtpPass(): string {
    return (process.env.SMTP_PASS || '').trim();
  },
  get emailFrom(): string {
    const configured = (process.env.EMAIL_FROM || '').trim();
    if (configured) return configured;
    if (this.smtpHost.toLowerCase().includes('resend.com')) {
      return 'Traffic Pilot <onboarding@resend.dev>';
    }
    if (this.smtpHost.toLowerCase().includes('gmail') && this.smtpUser.includes('@')) {
      return `Traffic Pilot <${this.smtpUser}>`;
    }
    return 'Traffic Pilot <no-reply@trafficpilot.io>';
  },
};

export interface PlanDefinition {
  id: 'free_trial' | 'premium';
  name: string;
  monthlyAuditLimit: number;
  maxCrawlPages: number;
  competitorAnalysis: boolean;
  aiRecommendationsLimit: number;
  pdfExport: boolean;
  priorityProcessing: boolean;
}

export function getDefaultPlans(
  freeTrialLimit = env.freeTrialAuditLimit
): Record<'free_trial' | 'premium', PlanDefinition> {
  return {
    free_trial: {
      id: 'free_trial',
      name: 'Free Trial',
      monthlyAuditLimit: freeTrialLimit,
      maxCrawlPages: 5,
      competitorAnalysis: false,
      aiRecommendationsLimit: 0,
      pdfExport: false,
      priorityProcessing: false,
    },
    premium: {
      id: 'premium',
      name: 'Premium Access',
      monthlyAuditLimit: 100,
      maxCrawlPages: 25,
      competitorAnalysis: true,
      aiRecommendationsLimit: 25,
      pdfExport: true,
      priorityProcessing: true,
    },
  };
}

export const DEFAULT_PLANS = getDefaultPlans(3);

export function getPublicConfigStatus() {
  return {
    storageMode: 'mongodb' as const,
    mongodbConfigured: Boolean(env.mongodbUri),
    jwtSecretConfigured: env.jwtSecretConfigured,
    adminEmailConfigured: Boolean(env.adminEmail),
    whatsappConfigured: Boolean(env.whatsappNumber),
    contactEmailConfigured: Boolean(env.contactEmail),
    geminiConfigured: Boolean(env.geminiApiKey),
    googleOAuthConfigured: Boolean(env.googleClientId && env.googleClientSecret),
    smtpConfigured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
    pagespeedKeyConfigured: Boolean(env.pagespeedApiKey),
    serperConfigured: Boolean(env.serperApiKey),
  };
}

export function getMissingRequiredEnvVars(): string[] {
  const missing: string[] = [];
  if (!env.mongodbUri) missing.push('MONGODB_URI');
  if (!env.jwtSecretConfigured) missing.push('JWT_SECRET');
  if (!env.adminEmail) missing.push('ADMIN_EMAIL');
  if (!env.whatsappNumber) missing.push('WHATSAPP_NUMBER');
  if (!env.contactEmail) missing.push('CONTACT_EMAIL');
  return missing;
}

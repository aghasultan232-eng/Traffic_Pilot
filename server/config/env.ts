import crypto from 'crypto';

// Generate ephemeral per-process fallback keys only when env secrets are not set,
// never hardcoding static literal secrets in source.
const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');
const EPHEMERAL_ENCRYPTION_KEY = crypto.randomBytes(32);

function deriveEncryptionKey(raw?: string): Buffer {
  if (!raw || raw.trim().length < 16) {
    return EPHEMERAL_ENCRYPTION_KEY;
  }
  return crypto.createHash('sha256').update(raw.trim()).digest();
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
  get sessionSecret(): string {
    return (process.env.SESSION_SECRET || '').trim() || EPHEMERAL_SESSION_SECRET;
  },
  get encryptionKey(): Buffer {
    return deriveEncryptionKey(process.env.INTEGRATION_ENCRYPTION_KEY || process.env.SESSION_SECRET);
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
      `${this.appUrl}/api/auth/google/callback`
    );
  },
  get appleClientId(): string {
    return (process.env.APPLE_CLIENT_ID || '').trim();
  },
  get appleTeamId(): string {
    return (process.env.APPLE_TEAM_ID || '').trim();
  },
  get appleKeyId(): string {
    return (process.env.APPLE_KEY_ID || '').trim();
  },
  get applePrivateKey(): string {
    return (process.env.APPLE_PRIVATE_KEY || '').replace(/\\n/g, '\n').trim();
  },
  get appleRedirectUri(): string {
    return (
      (process.env.APPLE_REDIRECT_URI || '').trim() ||
      `${this.appUrl}/api/auth/apple/callback`
    );
  },
  get pagespeedApiKey(): string {
    return (process.env.PAGESPEED_API_KEY || '').trim();
  },
  get serperApiKey(): string {
    return (process.env.SERPER_API_KEY || '').trim();
  },
  get stripeSecretKey(): string {
    return (process.env.STRIPE_SECRET_KEY || '').trim();
  },
  get stripeWebhookSecret(): string {
    return (process.env.STRIPE_WEBHOOK_SECRET || '').trim();
  },
  get stripePricePro(): string {
    return (process.env.STRIPE_PRICE_PRO_MONTHLY || '').trim();
  },
  get stripePriceBusiness(): string {
    return (process.env.STRIPE_PRICE_BUSINESS_MONTHLY || '').trim();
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
  get contactRecipientEmail(): string {
    return (process.env.CONTACT_RECIPIENT_EMAIL || 'aghasultan232@gmail.com').trim();
  },
  get adminEmail(): string {
    return (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  },
};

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

export const DEFAULT_PLANS: Record<'free' | 'pro' | 'business', PlanDefinition> = {
  free: {
    id: 'free',
    name: 'Free',
    priceMonthly: 0,
    monthlyAuditLimit: 3,
    maxCrawlPages: 5,
    competitorAnalysis: false,
    aiRecommendationsLimit: 0,
    pdfExport: false,
    oneClickOptimization: false,
    priorityProcessing: false,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceMonthly: 49,
    monthlyAuditLimit: 30,
    maxCrawlPages: 15,
    competitorAnalysis: true,
    aiRecommendationsLimit: 25,
    pdfExport: true,
    oneClickOptimization: true,
    priorityProcessing: false,
  },
  business: {
    id: 'business',
    name: 'Business',
    priceMonthly: 149,
    monthlyAuditLimit: 150,
    maxCrawlPages: 30,
    competitorAnalysis: true,
    aiRecommendationsLimit: 100,
    pdfExport: true,
    oneClickOptimization: true,
    priorityProcessing: true,
  },
};

export function getPublicConfigStatus() {
  return {
    mongodbConfigured: Boolean(env.mongodbUri),
    geminiConfigured: Boolean(env.geminiApiKey),
    googleOAuthConfigured: Boolean(env.googleClientId && env.googleClientSecret),
    appleOAuthConfigured: Boolean(
      env.appleClientId && env.appleTeamId && env.appleKeyId && env.applePrivateKey
    ),
    stripeConfigured: Boolean(env.stripeSecretKey),
    stripeWebhookConfigured: Boolean(env.stripeWebhookSecret),
    smtpConfigured: Boolean(env.smtpHost && env.smtpUser && env.smtpPass),
    pagespeedKeyConfigured: Boolean(env.pagespeedApiKey),
    serperConfigured: Boolean(env.serperApiKey),
  };
}

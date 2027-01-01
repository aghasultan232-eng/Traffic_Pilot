import crypto from 'crypto';

// Ephemeral fallback ONLY if no secret env var is set; warns on startup so operators
// know to configure TRIAL_SECRET for consistent HMAC hashes across restarts.
const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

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
    const raw = (process.env.MONGODB_URI || '').trim();
    if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      return raw.slice(1, -1).trim();
    }
    return raw;
  },
  get trialSecret(): string {
    return (
      (process.env.TRIAL_SECRET || '').trim() ||
      (process.env.JWT_SECRET || '').trim() ||
      (process.env.SESSION_SECRET || '').trim() ||
      EPHEMERAL_SECRET
    );
  },
  get trialSecretConfigured(): boolean {
    return Boolean(
      (process.env.TRIAL_SECRET || '').trim() ||
        (process.env.JWT_SECRET || '').trim() ||
        (process.env.SESSION_SECRET || '').trim()
    );
  },
  get geminiApiKey(): string {
    return (process.env.GEMINI_API_KEY || '').trim();
  },
  get pagespeedApiKey(): string {
    return (process.env.PAGESPEED_API_KEY || '').trim();
  },
  get serperApiKey(): string {
    return (process.env.SERPER_API_KEY || '').trim();
  },
  get agencyAccessKey(): string {
    return (process.env.AGENCY_ACCESS_KEY || '').trim();
  },
  get adminAccessKey(): string {
    return (process.env.ADMIN_ACCESS_KEY || '').trim();
  },
  get brandName(): string {
    return (process.env.BRAND_NAME || '').trim().slice(0, 60) || 'Traffic Pilot';
  },
  get brandTagline(): string {
    return (
      (process.env.BRAND_TAGLINE || '').trim().slice(0, 120) ||
      'Website SEO Audit & Competitor Intelligence'
    );
  },
  get ctaLabel(): string {
    return (process.env.CTA_LABEL || '').trim().slice(0, 40) || 'Get Full Access';
  },
  get ctaUrl(): string {
    const raw = (process.env.CTA_URL || '').trim();
    if (!raw) return '';
    if (/^(https?:\/\/|mailto:)/i.test(raw)) return raw;
    return '';
  },
  get contactEmail(): string {
    const raw = (process.env.CONTACT_EMAIL || '').trim();
    return raw.includes('@') ? raw.slice(0, 120) : '';
  },
  get agencyWebsite(): string {
    const raw = (process.env.AGENCY_WEBSITE || '').trim();
    if (!raw) return '';
    if (/^https?:\/\//i.test(raw)) return raw;
    return '';
  },
  get maxCrawlPages(): number {
    const raw = Number(process.env.MAX_CRAWL_PAGES);
    if (Number.isFinite(raw) && raw >= 1) {
      return Math.min(25, Math.floor(raw));
    }
    return 5;
  },
  get maxRecommendations(): number {
    return 6;
  },
};

export function getPublicConfigStatus() {
  return {
    mongodbConfigured: Boolean(env.mongodbUri),
    trialSecretConfigured: env.trialSecretConfigured,
    geminiConfigured: Boolean(env.geminiApiKey),
    pagespeedKeyConfigured: Boolean(env.pagespeedApiKey),
    serperConfigured: Boolean(env.serperApiKey),
    agencyAccessEnabled: Boolean(env.agencyAccessKey),
    adminEnvKeyConfigured: Boolean(env.adminAccessKey),
  };
}

export function getDefaultBrandingConfig() {
  return {
    brandName: env.brandName,
    brandTagline: env.brandTagline,
    logoDataUrl: '',
    primaryColor: '#2563EB',
    ctaLabel: env.ctaLabel,
    ctaUrl: env.ctaUrl,
    contactEmail: env.contactEmail,
    agencyWebsite: env.agencyWebsite,
    agencyAccessEnabled: Boolean(env.agencyAccessKey),
    maxCrawlPages: env.maxCrawlPages,
  };
}

export function getPublicBrandingConfig() {
  return getDefaultBrandingConfig();
}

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
  get maxCrawlPages(): number {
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
  };
}

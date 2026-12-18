export type ErrorContext =
  | 'auth'
  | 'audit'
  | 'website'
  | 'billing'
  | 'integrations'
  | 'contact'
  | 'general';

const TECHNICAL_PATTERNS = [
  /econnrefused/i,
  /econnreset/i,
  /enotfound/i,
  /eai_again/i,
  /etimedout/i,
  /epipe/i,
  /ehostunreach/i,
  /enetunreach/i,
  /und_err_/i,
  /fetch failed/i,
  /networkerror/i,
  /network request failed/i,
  /aborted|aborterror|the operation was aborted/i,
  /mongoservererror|mongonetworkerror|mongoselection|replicasetnoprimary|mongodb_uri/i,
  /whitelist|0\.0\.0\.0\/0|cloud run/i,
  /syntaxerror|unexpected token|json\.parse|is not valid json/i,
  /typeerror|referenceerror|rangeerror|cannot read properties|undefined is not/i,
  /socket hang up|ssl|tls|certificate|unable to verify the first certificate/i,
  /sk_(test|live)_|pk_(test|live)_|cus_[a-z0-9]+|price_[a-z0-9]+|prod_[a-z0-9]+|cs_[a-z0-9_]+/i,
  /stripe_secret_key|google_client_id|google_client_secret|apple_client_id|smtp_|pagespeed_api_key/i,
  /api returned http \d+/i,
  /status code \d+/i,
  /\bat\s+[a-z0-9_./\\-]+\s*\(/i,
];

function looksTechnical(msg: string): boolean {
  return TECHNICAL_PATTERNS.some((rx) => rx.test(msg));
}

/**
 * Converts low-level/developer error strings into clear, plain-English messages for end users.
 */
export function toUserFriendlyError(
  err: unknown,
  fallback: string,
  context: ErrorContext = 'general'
): string {
  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';
  const msg = raw.trim();
  const lower = msg.toLowerCase();

  if (!msg) return fallback;

  // DNS / domain unreachable
  if (
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('could not resolve dns') ||
    lower.includes('no dns records')
  ) {
    return "We couldn't find that website online. Please double-check the spelling and make sure the site is live.";
  }

  // Timeouts
  if (
    lower.includes('aborted') ||
    lower.includes('aborterror') ||
    lower.includes('etimedout') ||
    lower.includes('timeout') ||
    lower.includes('timed out')
  ) {
    if (context === 'audit' || context === 'website') {
      return 'That website took too long to respond. Please check that the site loads normally in your browser and try again.';
    }
    return 'The request took too long to complete. Please try again in a moment.';
  }

  // SSL / certificate / connection refused
  if (
    lower.includes('certificate') ||
    lower.includes('ssl') ||
    lower.includes('tls') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('ehostunreach') ||
    lower.includes('fetch failed')
  ) {
    if (context === 'audit' || context === 'website') {
      return "We couldn't connect to that website. Please verify that the site is online and accessible publicly.";
    }
    return 'We had trouble connecting right now. Please try again in a moment.';
  }

  // Database errors
  if (
    lower.includes('mongo') ||
    lower.includes('whitelist') ||
    lower.includes('0.0.0.0/0') ||
    lower.includes('could not connect to any servers')
  ) {
    return "Our service is temporarily unavailable while reconnecting to data storage. Please try again in a moment.";
  }

  // Billing / Stripe specific translation
  if (context === 'billing') {
    if (lower.includes('card was declined') || lower.includes('card_declined')) {
      return 'Your card was declined. Please check your card details or try a different payment method.';
    }
    if (lower.includes('insufficient funds')) {
      return 'Your card has insufficient funds. Please try another payment method.';
    }
    if (lower.includes('expired card') || lower.includes('expired_card')) {
      return 'Your card has expired. Please update your payment method and try again.';
    }
    if (
      lower.includes('api key') ||
      lower.includes('no such customer') ||
      lower.includes('no such price') ||
      lower.includes('no such checkout') ||
      lower.includes('customer portal') ||
      looksTechnical(msg)
    ) {
      return "We couldn't open checkout or billing right now. Please try again in a moment or contact support.";
    }
  }

  // Google integrations
  if (context === 'integrations') {
    if (lower.includes('403') || lower.includes('permission') || lower.includes('forbidden')) {
      return 'Google did not grant access to this account data. Please reconnect and allow the requested read-only permissions.';
    }
    if (lower.includes('401') || lower.includes('expired') || lower.includes('token')) {
      return 'Your Google connection has expired. Please disconnect and reconnect it in Integrations.';
    }
    if (looksTechnical(msg)) {
      return 'We could not load your Google data right now. Please try refreshing or reconnecting your account.';
    }
  }

  // If the message contains any developer jargon, replace with safe fallback
  if (looksTechnical(msg)) {
    return fallback;
  }

  return msg;
}

export type ErrorContext =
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
  /syntaxerror|unexpected token|json\.parse|is not valid json/i,
  /typeerror|referenceerror|rangeerror|cannot read properties|undefined is not/i,
  /socket hang up|ssl|tls|certificate|unable to verify the first certificate/i,
  /google_client_id|google_client_secret|smtp_|pagespeed_api_key|gemini_api_key|jwt_secret|admin_email/i,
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

  if (
    lower.includes('enotfound') ||
    lower.includes('eai_again') ||
    lower.includes('could not resolve dns') ||
    lower.includes('no dns records')
  ) {
    return "We couldn't find that website online. Please double-check the spelling and make sure the site is live.";
  }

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

  if (context === 'billing' && looksTechnical(msg)) {
    return 'We could not process your membership request right now. Please try again in a moment.';
  }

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

  if (looksTechnical(msg)) {
    return fallback;
  }

  return msg;
}

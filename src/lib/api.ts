let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
}

const TECHNICAL_CLIENT_PATTERNS = [
  /request failed with status \d+/i,
  /^<!doctype|<html/i,
  /cannot (get|post|put|patch|delete) \//i,
  /syntaxerror|unexpected token|json\.parse|is not valid json/i,
  /econnrefused|econnreset|enotfound|etimedout|eai_again|epipe/i,
  /failed to fetch|networkerror|load failed|fetch failed/i,
  /mongoservererror|mongonetworkerror|mongodb_uri|0\.0\.0\.0\/0|cloud run|whitelist/i,
  /stripe_secret_key|google_client_id|apple_client_id|smtp_/i,
  /typeerror|referenceerror|cannot read properties|undefined is not/i,
  /csrf validation failed/i,
];

export function humanizeErrorMessage(raw: string | null | undefined, status?: number): string {
  const msg = (raw || '').trim();
  if (!msg) {
    return status === 401
      ? 'Please log in to continue.'
      : status === 403
      ? 'You do not have permission to perform this action.'
      : status === 404
      ? 'We could not find what you requested.'
      : status === 429
      ? 'Too many attempts right now. Please wait a moment and try again.'
      : 'Something went wrong. Please try again in a moment.';
  }

  const lower = msg.toLowerCase();

  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'Unable to reach our servers right now. Please check your internet connection and try again.';
  }

  if (lower.includes('enotfound') || lower.includes('eai_again')) {
    return "We couldn't find that website online. Please double-check the address and try again.";
  }

  if (lower.includes('etimedout') || lower.includes('aborterror') || lower.includes('the operation was aborted')) {
    return 'The request took too long to respond. Please try again in a moment.';
  }

  if (lower.includes('csrf validation')) {
    return 'Your security session expired. Please refresh the page and try again.';
  }

  if (TECHNICAL_CLIENT_PATTERNS.some((rx) => rx.test(msg))) {
    if (status === 401) return 'Your session has expired. Please log in again.';
    if (status === 403) return 'You do not have permission to perform this action.';
    if (status === 404) return 'We could not find what you requested.';
    if (status === 429) return 'Too many requests. Please wait a moment and try again.';
    if (status && status >= 500) {
      return 'Our servers are temporarily busy. Please try again in a moment.';
    }
    return 'Something went wrong while completing your request. Please try again.';
  }

  return msg;
}

export function getErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (err instanceof ApiError) {
    return humanizeErrorMessage(err.message, err.status);
  }
  if (err instanceof Error) {
    return humanizeErrorMessage(err.message);
  }
  return fallback;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  missingConfig?: string[];

  constructor(message: string, status: number, code?: string, missingConfig?: string[]) {
    super(message);
    this.status = status;
    this.code = code;
    this.missingConfig = missingConfig;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'TrafficPilot');
  if (inMemoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryBearerToken}`);
  }

  const method = (options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' || method === 'HEAD' ? 3 : 1;

  let res: Response | null = null;
  let lastFetchErr: unknown = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      res = await fetch(path, {
        ...options,
        headers,
        credentials: 'include',
      });
      break;
    } catch (err) {
      lastFetchErr = err;
      if (options.signal?.aborted || attempt >= maxAttempts) {
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 350 * attempt));
    }
  }

  if (!res) {
    throw new ApiError(
      lastFetchErr instanceof Error && lastFetchErr.name === 'AbortError'
        ? 'The request was cancelled.'
        : 'Unable to reach our servers right now. Please check your connection and try again.',
      0,
      'NETWORK_ERROR'
    );
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const rawError = typeof data.error === 'string' ? data.error : '';
    throw new ApiError(
      humanizeErrorMessage(rawError, res.status),
      res.status,
      typeof data.code === 'string' ? data.code : undefined,
      Array.isArray(data.missingConfig) ? (data.missingConfig as string[]) : undefined
    );
  }

  return data as T;
}

export function extractDomainFromInput(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (!host || !host.includes('.')) return null;
    const parts = host.split('.');
    if (parts.some((p) => p.length === 0) || parts[parts.length - 1].length < 2) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

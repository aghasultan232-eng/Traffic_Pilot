const TECHNICAL_CLIENT_PATTERNS = [
  /request failed with status \d+/i,
  /^<!doctype|<html/i,
  /cannot (get|post|put|patch|delete) \//i,
  /syntaxerror|unexpected token|json\.parse|is not valid json/i,
  /econnrefused|econnreset|enotfound|etimedout|eai_again|epipe/i,
  /failed to fetch|networkerror|load failed|fetch failed/i,
  /mongoservererror|mongonetworkerror|mongodb_uri/i,
  /typeerror|referenceerror|cannot read properties|undefined is not/i,
];

export function humanizeErrorMessage(raw: string | null | undefined, status?: number): string {
  const msg = (raw || '').trim();
  if (!msg) {
    return status === 429
      ? 'Too many requests right now. Please wait a moment and try again.'
      : status === 404
      ? 'Audit report not found.'
      : 'Something went wrong. Please try again in a moment.';
  }

  const lower = msg.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    return 'Unable to reach our server right now. Please check your connection and try again.';
  }
  if (lower.includes('enotfound') || lower.includes('eai_again')) {
    return "We couldn't find that website online. Please double-check the URL and try again.";
  }
  if (lower.includes('etimedout') || lower.includes('aborterror')) {
    return 'The request took too long to respond. Please try again in a moment.';
  }
  if (TECHNICAL_CLIENT_PATTERNS.some((rx) => rx.test(msg))) {
    return status && status >= 500
      ? 'Our auditing service is temporarily busy. Please try again in a moment.'
      : 'Unable to complete the request. Please check the URL and try again.';
  }
  return msg;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  data?: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export function getErrorMessage(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (err instanceof ApiError) return humanizeErrorMessage(err.message, err.status);
  if (err instanceof Error) return humanizeErrorMessage(err.message);
  return fallback;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  }).catch(() => null);

  if (!res) {
    throw new ApiError(
      'Unable to reach our server right now. Please check your connection and try again.',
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
      data
    );
  }

  return data as T;
}

export function normalizeUrlPreview(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host === 'localhost') return null;
    const parts = host.split('.');
    if (parts.some((p) => !p) || parts[parts.length - 1].length < 2) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

let inMemoryBearerToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryBearerToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryBearerToken;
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
        ? 'Request was cancelled.'
        : 'Unable to reach the server right now. Please try again in a moment.',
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
    throw new ApiError(
      String(data.error || `Request failed with status ${res.status}`),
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

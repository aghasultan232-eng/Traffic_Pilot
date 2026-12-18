import crypto from 'crypto';
import type { Request, Response } from 'express';
import { env } from '../config/env.ts';

const STATE_TTL_MS = 10 * 60 * 1000;
const MAX_PENDING_STATES = 1000;

export const OAUTH_STATE_COOKIE = 'tp_oauth_state_nonce';

export type OAuthPurpose = 'google_auth' | 'apple_auth' | 'google_integration';
export type OAuthMode = 'popup' | 'redirect';

export interface PendingOAuthState {
  nonceHash: string;
  expiresAt: number;
  mode: OAuthMode;
  purpose: OAuthPurpose;
  userId?: string;
  provider?: 'google_search_console' | 'google_analytics_4';
}

const globalStore = globalThis as typeof globalThis & {
  __tpPendingOAuthStates?: Map<string, PendingOAuthState>;
};

const pendingStates = (globalStore.__tpPendingOAuthStates ??= new Map<string, PendingOAuthState>());

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function isHttpsRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    env.appUrl.startsWith('https://')
  );
}

export function setOAuthStateNonceCookie(req: Request, res: Response, nonce: string): void {
  const isHttps = isHttpsRequest(req);
  // Avoid `Partitioned` so the cookie stays accessible across the iframe and OAuth popup callback
  res.cookie(OAUTH_STATE_COOKIE, nonce, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    maxAge: STATE_TTL_MS,
    path: '/api',
  });
}

export function clearOAuthStateNonceCookie(req: Request, res: Response): void {
  const isHttps = isHttpsRequest(req);
  res.clearCookie(OAUTH_STATE_COOKIE, {
    httpOnly: true,
    secure: isHttps,
    sameSite: isHttps ? 'none' : 'lax',
    path: '/api',
  });
}

export function createOAuthState(meta: Omit<PendingOAuthState, 'nonceHash' | 'expiresAt'>): {
  state: string;
  nonce: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    ...meta,
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce };
}

export function peekOAuthStateMode(incomingState: string | undefined): OAuthMode | null {
  if (!incomingState) return null;
  const entry = pendingStates.get(incomingState);
  return entry ? entry.mode : null;
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
  expectedPurpose: OAuthPurpose
): { valid: true; entry: PendingOAuthState } | { valid: false; reason: 'missing_state' | 'missing_cookie' | 'invalid_state' | 'expired'; mode: OAuthMode } {
  if (!incomingState) {
    return { valid: false, reason: 'missing_state', mode: 'popup' };
  }

  const entry = pendingStates.get(incomingState);
  if (!entry) {
    return { valid: false, reason: 'invalid_state', mode: 'popup' };
  }

  pendingStates.delete(incomingState); // Single-use

  if (entry.purpose !== expectedPurpose) {
    return { valid: false, reason: 'invalid_state', mode: entry.mode };
  }

  if (entry.expiresAt <= Date.now()) {
    return { valid: false, reason: 'expired', mode: entry.mode };
  }

  if (!cookieNonce) {
    return { valid: false, reason: 'missing_cookie', mode: entry.mode };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { valid: false, reason: 'invalid_state', mode: entry.mode };
  }

  return { valid: true, entry };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderOAuthCallbackHtml(options: {
  ok: boolean;
  eventType:
    | 'OAUTH_AUTH_SUCCESS'
    | 'OAUTH_AUTH_ERROR'
    | 'OAUTH_INTEGRATION_SUCCESS'
    | 'OAUTH_INTEGRATION_ERROR';
  title: string;
  message: string;
  error?: string;
  provider?: string;
  fallbackHref?: string;
}): string {
  const payload = options.ok
    ? {
        type: options.eventType,
        ...(options.provider ? { provider: options.provider } : {}),
      }
    : {
        type: options.eventType,
        error: options.error || options.message || 'Authentication failed.',
        ...(options.provider ? { provider: options.provider } : {}),
      };

  const safeJson = JSON.stringify(payload)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');

  const safeFallback =
    options.fallbackHref && options.fallbackHref.startsWith('/')
      ? options.fallbackHref
      : '/';

  const safeTitle = escapeHtml(options.title);
  const safeMessage = escapeHtml(options.message);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle} — Traffic Pilot</title>
    <style>
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        background: #f8fafc;
        color: #0f172a;
        display: flex;
        align-items: center;
        justify-content: center;
        min-height: 100vh;
        padding: 24px;
      }
      .card {
        max-width: 420px;
        width: 100%;
        background: #ffffff;
        border: 1px solid #e2e8f0;
        border-radius: 12px;
        padding: 24px;
        text-align: center;
        box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06);
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-bottom: 16px;
        font-weight: 700;
        font-size: 16px;
        color: #0f172a;
      }
      .brand svg {
        width: 26px;
        height: 26px;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 18px;
        font-weight: 700;
      }
      p {
        margin: 0 0 18px;
        font-size: 14px;
        line-height: 1.5;
        color: #475569;
      }
      .actions {
        display: flex;
        gap: 10px;
        justify-content: center;
        flex-wrap: wrap;
      }
      button, a {
        display: inline-block;
        padding: 10px 16px;
        border-radius: 8px;
        font-size: 13px;
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
        border: 1px solid #cbd5e1;
      }
      .primary {
        background: #2563eb;
        border-color: #2563eb;
        color: #ffffff;
      }
      .secondary {
        background: #ffffff;
        color: #1e293b;
      }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="brand">
        <svg viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <defs>
            <linearGradient id="tp-cb-bg" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stop-color="#2563EB" />
              <stop offset="100%" stop-color="#1E3A8A" />
            </linearGradient>
          </defs>
          <rect x="0.5" y="0.5" width="31" height="31" rx="8" fill="url(#tp-cb-bg)" />
          <rect x="6" y="22" width="2.8" height="4.5" rx="0.9" fill="#93C5FD" fill-opacity="0.85" />
          <rect x="10.2" y="19.2" width="2.8" height="7.3" rx="0.9" fill="#BFDBFE" fill-opacity="0.92" />
          <rect x="14.4" y="16.4" width="2.8" height="10.1" rx="0.9" fill="#FFFFFF" fill-opacity="0.95" />
          <path d="M12.5 11.2L26 5.8L20.6 19.3L16.8 15L12.5 11.2Z" fill="#FFFFFF" />
          <path d="M26 5.8L16.8 15L20.6 19.3L26 5.8Z" fill="#DBEAFE" />
        </svg>
        <span>Traffic Pilot</span>
      </div>
      <h1>${safeTitle}</h1>
      <p>${safeMessage}</p>
      <div class="actions">
        <button type="button" class="primary" onclick="window.close()">Close Window</button>
        <a class="secondary" href="${escapeHtml(safeFallback)}">Return to Traffic Pilot</a>
      </div>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        try {
          if (window.opener && !window.opener.closed) {
            window.opener.postMessage(msg, window.location.origin);
            window.close();
          }
        } catch (e) {
          // Opener may be inaccessible under strict browser policies; user can close manually.
        }
      })();
    </script>
  </body>
</html>`;
}

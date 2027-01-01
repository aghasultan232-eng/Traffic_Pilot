import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.ts';

export const VISITOR_COOKIE_NAME = 'tp_visitor';
const COOKIE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000; // 1 year

export interface VisitorIdentity {
  rawVisitorId: string;
  visitorIdHash: string;
  ipHash: string;
  fingerprintHash: string;
  hadValidCookie: boolean;
}

/**
 * Privacy-conscious HMAC-SHA256 hash keyed with server-side TRIAL_SECRET.
 * Raw IP addresses and raw visitor IDs are never stored in MongoDB.
 */
export function hmacHash(label: string, value: string): string {
  return crypto
    .createHmac('sha256', env.trialSecret)
    .update(`${label}:${value}`)
    .digest('hex');
}

function signVisitorId(id: string): string {
  const sig = hmacHash('visitor_cookie', id).slice(0, 32);
  return `${id}.${sig}`;
}

function verifyVisitorCookie(cookieVal: unknown): string | null {
  if (typeof cookieVal !== 'string' || !cookieVal.includes('.')) return null;
  const dotIdx = cookieVal.lastIndexOf('.');
  const id = cookieVal.slice(0, dotIdx);
  const sig = cookieVal.slice(dotIdx + 1);
  if (!id || !sig || id.length < 16 || id.length > 80) return null;
  const expected = hmacHash('visitor_cookie', id).slice(0, 32);
  try {
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expected, 'utf8');
    if (sigBuf.length !== expBuf.length) return null;
    if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
    return id;
  } catch {
    return null;
  }
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (proto.includes('https')) return true;
  return env.isProduction || env.appUrl.startsWith('https://');
}

export function setVisitorCookie(req: Request, res: Response, rawVisitorId: string): void {
  const secure = isSecureRequest(req);
  res.cookie(VISITOR_COOKIE_NAME, signVisitorId(rawVisitorId), {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE_MS,
  });
}

function extractClientIp(req: Request): string {
  const rawIp =
    (typeof req.ip === 'string' && req.ip) ||
    (typeof req.socket?.remoteAddress === 'string' && req.socket.remoteAddress) ||
    '';
  return rawIp.replace(/^::ffff:/i, '').trim() || 'unknown';
}

/**
 * Resolves anonymous visitor identity from signed HttpOnly cookie, HMAC-hashed IP,
 * and an optional non-sensitive browser signal hash (combined with IP hash so two
 * different devices on the same network do not falsely collide).
 */
export function resolveVisitorIdentity(req: Request, res: Response): VisitorIdentity {
  const verifiedCookieId = verifyVisitorCookie(req.cookies?.[VISITOR_COOKIE_NAME]);
  const hadValidCookie = Boolean(verifiedCookieId);
  const rawVisitorId = verifiedCookieId || crypto.randomBytes(24).toString('hex');

  if (!hadValidCookie) {
    setVisitorCookie(req, res, rawVisitorId);
  }

  const clientIp = extractClientIp(req);
  const ipHash = hmacHash('ip', clientIp);
  const visitorIdHash = hmacHash('visitor', rawVisitorId);

  const userAgent = String(req.headers['user-agent'] || '').slice(0, 300);
  const acceptLang = String(req.headers['accept-language'] || '').slice(0, 100);
  const bodySignal =
    typeof req.body?.clientSignal === 'string'
      ? req.body.clientSignal.slice(0, 128)
      : typeof req.headers['x-client-signal'] === 'string'
      ? req.headers['x-client-signal'].slice(0, 128)
      : '';

  // Require both a client signal and user-agent before generating a browser fingerprint hash
  // scoped to the hashed network IP so clearing cookies on the same browser is detected
  // without blocking distinct devices sharing the same Wi-Fi/NAT network.
  const fingerprintHash =
    bodySignal && userAgent
      ? hmacHash('fp', `${userAgent}|${acceptLang}|${bodySignal}|${ipHash}`)
      : '';

  return { rawVisitorId, visitorIdHash, ipHash, fingerprintHash, hadValidCookie };
}

/**
 * Per-browser lookup used for safely scoping audit report ownership.
 */
export function buildBrowserTrialQuery(identity: VisitorIdentity): Record<string, unknown> {
  const orClauses: Array<Record<string, string>> = [
    { visitorIdHash: identity.visitorIdHash },
  ];
  if (identity.fingerprintHash) {
    orClauses.push({ fingerprintHash: identity.fingerprintHash });
  }
  return { $or: orClauses };
}

/**
 * Permanent lifetime trial eligibility query: enforces ONE free trial per
 * visitor ID hash, browser fingerprint hash, OR HMAC-hashed IP address forever.
 */
export function buildLifetimeTrialQuery(identity: VisitorIdentity): Record<string, unknown> {
  const orClauses: Array<Record<string, string>> = [
    { visitorIdHash: identity.visitorIdHash },
    { ipHash: identity.ipHash },
  ];
  if (identity.fingerprintHash) {
    orClauses.push({ fingerprintHash: identity.fingerprintHash });
  }
  return { $or: orClauses };
}

// Same-origin CSRF guard for state-changing API requests
export function originProtection(req: Request, res: Response, next: NextFunction) {
  if (!req.path.startsWith('/api')) return next();
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return next();

  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return res.status(403).json({
          error: 'Request origin could not be verified. Please refresh the page and try again.',
        });
      }
    } catch {
      return res.status(403).json({
        error: 'Request origin could not be verified. Please refresh the page and try again.',
      });
    }
  }
  return next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * In-memory burst rate limiter keyed by HMAC-hashed IP (never retains raw IP in memory).
 */
export function rateLimit(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ipHash = hmacHash('ratelimit_ip', extractClientIp(req));
    const key = `${bucketName}:${ipHash}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || existing.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    existing.count += 1;
    if (existing.count > maxRequests) {
      return res.status(429).json({
        error: 'Too many requests right now. Please wait a minute and try again.',
        code: 'RATE_LIMITED',
      });
    }
    return next();
  };
}

// ==================== OPTIONAL AGENCY STAFF UNLIMITED MODE ====================
// Activated only when AGENCY_ACCESS_KEY is configured on the server.
export const AGENCY_COOKIE_NAME = 'tp_agency';
const AGENCY_COOKIE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function verifyAgencyAccessKey(candidate: unknown): boolean {
  const configured = env.agencyAccessKey;
  if (!configured || typeof candidate !== 'string') return false;
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const a = Buffer.from(hmacHash('agency_key', trimmed), 'hex');
  const b = Buffer.from(hmacHash('agency_key', configured), 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function signAgencyToken(): string {
  return hmacHash('agency_session', env.agencyAccessKey);
}

export function setAgencyCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  res.cookie(AGENCY_COOKIE_NAME, signAgencyToken(), {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
    maxAge: AGENCY_COOKIE_MAX_AGE_MS,
  });
}

export function clearAgencyCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  res.clearCookie(AGENCY_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  });
}

export function hasValidAgencySession(req: Request): boolean {
  if (!env.agencyAccessKey) return false;
  const raw = req.cookies?.[AGENCY_COOKIE_NAME];
  if (typeof raw !== 'string' || !raw) return false;
  const expected = signAgencyToken();
  try {
    const a = Buffer.from(raw, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

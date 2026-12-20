import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.ts';
import { connectMongoDB, isMongoConfigured, isMongoConnected } from '../config/db.ts';
import { UserModel, type UserDoc, type UserSubscriptionDoc } from '../models/index.ts';
import {
  ensureUserSubscription,
  isAdminEmail,
  isSubscriptionEffectivelyPremium,
} from '../services/access.ts';

export const AUTH_COOKIE_NAME = 'tp_auth_token';
export const AUTH_TOKEN_TTL_SEC = 7 * 24 * 60 * 60; // 7 days

interface AuthJwtPayload {
  sub: string;
  email: string;
  tv: number;
  iat?: number;
  exp?: number;
}

function isSecureRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

export function signAuthJwt(user: Pick<UserDoc, '_id' | 'email' | 'tokenVersion'>): string {
  return jwt.sign(
    {
      sub: String(user._id),
      email: user.email,
      tv: user.tokenVersion || 0,
    },
    env.jwtSecret,
    { expiresIn: AUTH_TOKEN_TTL_SEC }
  );
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const secure = isSecureRequest(req);
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    maxAge: AUTH_TOKEN_TTL_SEC * 1000,
    path: '/',
  });
}

export function clearAuthCookie(req: Request, res: Response): void {
  const secure = isSecureRequest(req);
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
  });
}

export interface AuthRequest extends Request {
  authUser?: UserDoc;
  authSub?: UserSubscriptionDoc;
  isAdmin?: boolean;
  isPremium?: boolean;
}

export function extractAuthToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export async function requireMongo(_req: Request, res: Response, next: NextFunction) {
  if (!isMongoConfigured()) {
    return res.status(503).json({
      error:
        'Database is not configured yet. Please set MONGODB_URI in your environment variables to enable accounts, audits, and admin features.',
      code: 'MONGODB_NOT_CONFIGURED',
    });
  }
  if (!isMongoConnected()) {
    const connected = await connectMongoDB();
    if (!connected) {
      return res.status(503).json({
        error:
          'Unable to connect to MongoDB right now. Please verify your MONGODB_URI environment variable and network access.',
        code: 'MONGODB_UNAVAILABLE',
      });
    }
  }
  return next();
}

export async function loadAuthContext(
  req: AuthRequest
): Promise<{ user: UserDoc; sub: UserSubscriptionDoc } | null> {
  const token = extractAuthToken(req);
  if (!token) return null;
  if (!isMongoConnected()) {
    const ok = await connectMongoDB();
    if (!ok) return null;
  }
  try {
    const decoded = jwt.verify(token, env.jwtSecret) as AuthJwtPayload;
    if (!decoded?.sub || typeof decoded.sub !== 'string') return null;

    const user = await UserModel.findById(decoded.sub);
    if (!user) return null;

    // Verify tokenVersion so logout / password reset / revoke invalidates older JWTs immediately
    if ((user.tokenVersion || 0) !== (decoded.tv || 0)) {
      return null;
    }

    const sub = await ensureUserSubscription(user._id);
    // Keep stored role synced with ADMIN_EMAIL strictly on the server
    const expectedRole = isAdminEmail(user.email) ? 'admin' : 'user';
    if (user.role !== expectedRole) {
      user.role = expectedRole;
      await user.save();
    }

    return { user, sub };
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  if (!isMongoConfigured() || !isMongoConnected()) {
    const connected = isMongoConfigured() ? await connectMongoDB() : false;
    if (!connected) {
      return res.status(503).json({
        error: !isMongoConfigured()
          ? 'Database is not configured yet. Please set MONGODB_URI in your environment variables.'
          : 'Unable to reach MongoDB right now. Please try again in a moment.',
        code: 'MONGODB_UNAVAILABLE',
      });
    }
  }

  const ctx = await loadAuthContext(req);
  if (!ctx) {
    return res.status(401).json({
      error: 'Please sign in to access your Traffic Pilot account.',
      code: 'AUTH_REQUIRED',
    });
  }

  if (ctx.user.accountStatus === 'suspended' || ctx.user.accountStatus === 'revoked') {
    clearAuthCookie(req, res);
    return res.status(403).json({
      error:
        ctx.user.accountStatus === 'revoked'
          ? 'Your account access has been revoked by the administrator. Please contact support via WhatsApp or Gmail.'
          : 'Your account is currently suspended. Please contact support via WhatsApp or Gmail.',
      code: 'ACCOUNT_DISABLED',
    });
  }

  req.authUser = ctx.user;
  req.authSub = ctx.sub;
  req.isAdmin = isAdminEmail(ctx.user.email);
  req.isPremium = isSubscriptionEffectivelyPremium(ctx.sub);
  return next();
}

export async function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (!env.adminEmail) {
      return res.status(503).json({
        error:
          'ADMIN_EMAIL is not configured in environment variables. Please set ADMIN_EMAIL to enable the Admin Dashboard.',
        code: 'ADMIN_EMAIL_NOT_CONFIGURED',
      });
    }
    if (!req.authUser || !isAdminEmail(req.authUser.email)) {
      return res.status(403).json({
        error: 'Administrator access required.',
        code: 'ADMIN_FORBIDDEN',
      });
    }
    req.isAdmin = true;
    return next();
  });
}

export function requirePremium(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.isPremium) {
    return res.status(403).json({
      error:
        'This feature requires Premium Access. Click "Get Full Access" and contact us via WhatsApp or Gmail to upgrade.',
      code: 'PREMIUM_REQUIRED',
    });
  }
  return next();
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  const origin = req.headers.origin;
  const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';
  const customHeader = req.headers['x-requested-with'];

  if (origin && host) {
    try {
      const parsedOrigin = new URL(origin);
      if (parsedOrigin.host !== host && customHeader !== 'TrafficPilot') {
        return res.status(403).json({
          error: 'Your security session expired. Please refresh the page and try again.',
        });
      }
    } catch {
      if (customHeader !== 'TrafficPilot') {
        return res.status(403).json({
          error: 'Your security session expired. Please refresh the page and try again.',
        });
      }
    }
  }

  return next();
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(prefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      'unknown';
    const key = `${prefix}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }

    if (bucket.count >= maxRequests) {
      const retryAfterSec = Math.ceil((bucket.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        error: `Too many requests. Please try again in ${retryAfterSec} seconds.`,
      });
    }

    bucket.count += 1;
    return next();
  };
}

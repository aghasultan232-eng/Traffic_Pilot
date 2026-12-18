import type { Request, Response, NextFunction } from 'express';
import { ensureDatabaseConnected, isDbConnected } from '../config/db.ts';
import { env } from '../config/env.ts';
import { SessionModel, UserModel } from '../models/index.ts';
import { hashToken } from '../utils/crypto.ts';

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    name: string;
    email: string;
    role: 'user' | 'admin';
    emailVerified: boolean;
    subscriptionPlan: 'free' | 'pro' | 'business';
    accountStatus: string;
    authProviders: string[];
  };
  sessionTokenHash?: string;
}

export async function requireDb(_req: Request, res: Response, next: NextFunction) {
  if (!isDbConnected()) {
    await ensureDatabaseConnected(false);
  }
  if (!isDbConnected()) {
    return res.status(503).json({
      error:
        'Our service is temporarily unavailable while reconnecting. Please try again in a moment.',
      missingConfig: env.mongodbUri ? [] : ['MONGODB_URI'],
    });
  }
  return next();
}

export async function authenticate(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!isDbConnected()) {
    await ensureDatabaseConnected(false);
  }
  if (!isDbConnected()) {
    return res.status(503).json({
      error:
        'Our service is temporarily unavailable while reconnecting. Please try again in a moment.',
      missingConfig: env.mongodbUri ? [] : ['MONGODB_URI'],
    });
  }

  let rawToken: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else if (req.cookies?.tp_session) {
    rawToken = String(req.cookies.tp_session);
  }

  if (!rawToken) {
    return res.status(401).json({ error: 'Authentication required. Please log in.' });
  }

  const tokenHash = hashToken(rawToken);
  const session = await SessionModel.findOne({
    tokenHash,
    expiresAt: { $gt: new Date() },
  }).lean();

  if (!session) {
    return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }

  const user = await UserModel.findById(session.userId).lean();
  if (!user || user.accountStatus !== 'active') {
    return res.status(401).json({ error: 'Account unavailable or suspended.' });
  }

  req.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role === 'admin' ? 'admin' : 'user',
    emailVerified: Boolean(user.emailVerified),
    subscriptionPlan: (user.subscriptionPlan as 'free' | 'pro' | 'business') || 'free',
    accountStatus: user.accountStatus,
    authProviders: Array.isArray(user.authProviders) ? user.authProviders : ['email'],
  };
  req.sessionTokenHash = tokenHash;
  return next();
}

export async function optionalAuthenticate(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
) {
  try {
    if (!isDbConnected()) {
      return next();
    }

    let rawToken: string | undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      rawToken = authHeader.slice(7).trim();
    } else if (req.cookies?.tp_session) {
      rawToken = String(req.cookies.tp_session);
    }

    if (!rawToken) return next();

    const tokenHash = hashToken(rawToken);
    const session = await SessionModel.findOne({
      tokenHash,
      expiresAt: { $gt: new Date() },
    }).lean();

    if (!session) return next();

    const user = await UserModel.findById(session.userId).lean();
    if (!user || user.accountStatus !== 'active') return next();

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role === 'admin' ? 'admin' : 'user',
      emailVerified: Boolean(user.emailVerified),
      subscriptionPlan: (user.subscriptionPlan as 'free' | 'pro' | 'business') || 'free',
      accountStatus: user.accountStatus,
      authProviders: Array.isArray(user.authProviders) ? user.authProviders : ['email'],
    };
    req.sessionTokenHash = tokenHash;
  } catch {
    // Non-fatal for optional auth
  }
  return next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
}

export function csrfProtection(req: Request, res: Response, next: NextFunction) {
  const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
  if (safeMethods.includes(req.method)) return next();

  // Stripe webhook uses raw signature verification; Apple OAuth form_post uses state + nonce cookie validation
  if (
    req.path === '/api/billing/webhook' ||
    req.path === '/api/auth/apple/callback' ||
    req.path === '/api/auth/apple/callback/'
  ) {
    return next();
  }

  // If using cookie authentication without Bearer token, verify Origin/Host or X-Requested-With
  const hasCookie = Boolean(req.cookies?.tp_session);
  const hasBearer = Boolean(req.headers.authorization?.startsWith('Bearer '));

  if (hasCookie && !hasBearer) {
    const customHeader = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host || '';

    let originHostMatches = false;
    if (origin && host) {
      try {
        const parsedOrigin = new URL(origin);
        originHostMatches = parsedOrigin.host === host;
      } catch {
        originHostMatches = false;
      }
    }

    if (!originHostMatches && customHeader !== 'TrafficPilot') {
      return res.status(403).json({
        error: 'Your security session expired. Please refresh the page and try again.',
      });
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

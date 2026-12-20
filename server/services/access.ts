import mongoose from 'mongoose';
import { env } from '../config/env.ts';
import {
  AuditHistoryModel,
  NotificationModel,
  UserSubscriptionModel,
  type UserDoc,
  type UserSubscriptionDoc,
} from '../models/index.ts';

export type SubscriptionStatus = 'free_trial' | 'payment_pending' | 'premium';

export function canonicalizeEmail(rawEmail: string): string {
  const normalized = rawEmail.trim().toLowerCase();
  const atIdx = normalized.indexOf('@');
  if (atIdx <= 0) return normalized;
  let local = normalized.slice(0, atIdx);
  let domain = normalized.slice(atIdx + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  if (domain === 'gmail.com') {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
    local = local.replace(/\./g, '');
  } else {
    const plusIdx = local.indexOf('+');
    if (plusIdx > 0) local = local.slice(0, plusIdx);
  }
  return `${local}@${domain}`;
}

export function isAdminEmail(email: string): boolean {
  if (!env.adminEmail || !email) return false;
  return email.trim().toLowerCase() === env.adminEmail.toLowerCase();
}

export function buildContactLinks(params?: {
  email?: string;
  fullName?: string;
  userId?: string;
  subscriptionStatus?: string;
}) {
  const userEmail = params?.email || '[YOUR EMAIL]';
  const whatsappDigits = env.whatsappNumber;
  const contactEmail = env.contactEmail;

  const whatsappText = `Hello, I am interested in purchasing full access to your AI SEO Audit tool. My registered email is: ${userEmail}. Please provide payment details.`;
  const gmailSubject = 'Request for Full Access - AI SEO Audit';
  const gmailBodyLines = [
    'Hello,',
    '',
    'I would like to purchase full access to the AI SEO Audit tool (Traffic Pilot).',
    '',
    `Registered Email: ${userEmail}`,
    ...(params?.fullName ? [`Full Name: ${params.fullName}`] : []),
    ...(params?.userId ? [`User ID: ${params.userId}`] : []),
    ...(params?.subscriptionStatus ? [`Account Status: ${params.subscriptionStatus}`] : []),
    '',
    'Please share the payment details so I can complete my purchase.',
    '',
    'Thank you.',
  ];
  const gmailBody = gmailBodyLines.join('\n');

  return {
    whatsappConfigured: Boolean(whatsappDigits),
    contactEmailConfigured: Boolean(contactEmail),
    whatsappUrl: whatsappDigits
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(whatsappText)}`
      : null,
    gmailUrl: contactEmail
      ? `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contactEmail)}&su=${encodeURIComponent(gmailSubject)}&body=${encodeURIComponent(gmailBody)}`
      : null,
    mailtoUrl: contactEmail
      ? `mailto:${encodeURIComponent(contactEmail)}?subject=${encodeURIComponent(gmailSubject)}&body=${encodeURIComponent(gmailBody)}`
      : null,
    whatsappNumber: whatsappDigits ? `+${whatsappDigits}` : '',
    contactEmail: contactEmail || '',
  };
}

export function isSubscriptionEffectivelyPremium(sub: Pick<UserSubscriptionDoc, 'status' | 'accessExpiresAt'>): boolean {
  if (sub.status !== 'premium') return false;
  if (sub.accessExpiresAt && new Date(sub.accessExpiresAt).getTime() <= Date.now()) {
    return false;
  }
  return true;
}

export async function ensureUserSubscription(
  userId: mongoose.Types.ObjectId | string
): Promise<UserSubscriptionDoc> {
  let sub = await UserSubscriptionModel.findOne({ userId });
  if (!sub) {
    sub = await UserSubscriptionModel.create({
      userId,
      status: 'free_trial',
      trialAuditLimit: env.freeTrialAuditLimit,
      premiumMonthlyLimit: 100,
      auditsUsed: 0,
    });
  }
  return sub;
}

export async function computeQuotaStatus(user: UserDoc, sub: UserSubscriptionDoc) {
  const effectivePremium = isSubscriptionEffectivelyPremium(sub);
  const expiredPremium =
    sub.status === 'premium' &&
    sub.accessExpiresAt &&
    new Date(sub.accessExpiresAt).getTime() <= Date.now();

  const [completedCount, inFlightCount, domains] = await Promise.all([
    AuditHistoryModel.countDocuments({ userId: user._id, auditStatus: 'completed' }),
    AuditHistoryModel.countDocuments({
      userId: user._id,
      auditStatus: { $in: ['queued', 'running'] },
    }),
    AuditHistoryModel.distinct('domain', { userId: user._id, auditStatus: 'completed' }),
  ]);

  const auditsUsed = Math.max(Number(sub.auditsUsed || 0), completedCount);
  const limit = effectivePremium
    ? Math.max(1, Number(sub.premiumMonthlyLimit || 100))
    : Math.max(1, Number(sub.trialAuditLimit || env.freeTrialAuditLimit));

  const auditsRemaining = Math.max(0, limit - auditsUsed);
  const accountBlocked = user.accountStatus !== 'active';
  const limitReached = accountBlocked || auditsUsed + inFlightCount >= limit;

  return {
    subscriptionStatus: (expiredPremium ? 'free_trial' : sub.status) as SubscriptionStatus,
    plan: effectivePremium ? ('premium' as const) : ('free_trial' as const),
    isPremium: effectivePremium,
    isExpiredPremium: Boolean(expiredPremium),
    accountStatus: user.accountStatus,
    auditsUsed,
    monthlyAuditLimit: limit,
    trialAuditLimit: sub.trialAuditLimit,
    auditsRemaining,
    auditedWebsitesCount: domains.length,
    auditedDomains: domains.slice(0, 20) as string[],
    inFlightAudits: inFlightCount,
    limitReached,
    freePlanConsumed: !effectivePremium && auditsUsed >= limit,
    accessExpiresAt: sub.accessExpiresAt ? new Date(sub.accessExpiresAt).toISOString() : null,
    paymentRequestedAt: sub.paymentRequestedAt
      ? new Date(sub.paymentRequestedAt).toISOString()
      : null,
  };
}

export function serializeUser(user: UserDoc, sub: UserSubscriptionDoc) {
  const effectiveRole = isAdminEmail(user.email) ? 'admin' : 'user';
  const effectivePremium = isSubscriptionEffectivelyPremium(sub);
  return {
    id: String(user._id),
    fullName: user.fullName,
    name: user.fullName,
    email: user.email,
    role: effectiveRole as 'user' | 'admin',
    accountStatus: user.accountStatus,
    subscriptionStatus: sub.status as SubscriptionStatus,
    subscriptionPlan: effectivePremium ? ('premium' as const) : ('free_trial' as const),
    isPremium: effectivePremium,
    createdAt: user.createdAt ? new Date(user.createdAt).toISOString() : undefined,
    lastLoginAt: user.lastLoginAt ? new Date(user.lastLoginAt).toISOString() : null,
  };
}

export async function addUserNotification(entry: {
  userId: mongoose.Types.ObjectId | string;
  action: string;
  category: 'website' | 'audit' | 'integration' | 'membership' | 'security' | 'admin';
  title: string;
  details?: string;
  severity?: 'info' | 'success' | 'warning' | 'error';
}) {
  try {
    await NotificationModel.create({
      userId: entry.userId,
      action: entry.action,
      category: entry.category,
      title: entry.title,
      details: entry.details || '',
      severity: entry.severity || 'info',
      read: false,
    });
  } catch (err) {
    console.warn('[Traffic Pilot] Failed to record notification:', err);
  }
}

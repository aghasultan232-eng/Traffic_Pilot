import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';

let transporter: Transporter | null = null;
let transporterKey = '';

function getTransporter(): Transporter | null {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  const isGmail = env.smtpHost.toLowerCase().includes('gmail');
  const smtpPass = isGmail ? env.smtpPass.replace(/\s+/g, '') : env.smtpPass;
  const key = `${env.smtpHost}:${env.smtpPort}:${env.smtpUser}:${smtpPass.length}`;
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      connectionTimeout: 12000,
      greetingTimeout: 12000,
      socketTimeout: 18000,
      auth: {
        user: env.smtpUser,
        pass: smtpPass,
      },
    });
    transporterKey = key;
  }
  return transporter;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function stripHeaderControls(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

export async function sendTransactionalEmail(params: {
  to: string;
  replyTo?: string | { name: string; address: string };
  subject: string;
  html: string;
  text: string;
}): Promise<{
  sent: boolean;
  reason?: string;
  messageId?: string;
  provider?: 'resend_api' | 'smtp';
  lastEvent?: string;
}> {
  const mailer = getTransporter();
  if (!mailer) {
    return { sent: false, reason: 'SMTP is not configured' };
  }
  const isResend = env.smtpHost.toLowerCase().includes('resend.com');
  const isGmail = env.smtpHost.toLowerCase().includes('gmail');
  const primaryFrom =
    isGmail &&
    env.smtpUser.includes('@') &&
    (env.emailFrom.includes('no-reply@trafficpilot.io') || env.emailFrom.includes('onboarding@resend.dev'))
      ? `Traffic Pilot <${env.smtpUser}>`
      : env.emailFrom;

  // When configured with Resend (smtp.resend.com + re_... key), use Resend's REST API
  // so sender validation, bounce/suppression feedback, and error reasons are immediate and exact.
  if (isResend && env.smtpPass.startsWith('re_')) {
    const fallbackFrom = 'Traffic Pilot <onboarding@resend.dev>';
    const sendViaResendApi = async (fromAddr: string) => {
      const replyToValue =
        typeof params.replyTo === 'string'
          ? params.replyTo
          : params.replyTo
          ? `${stripHeaderControls(params.replyTo.name)} <${params.replyTo.address}>`
          : undefined;

      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.smtpPass}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [params.to],
          ...(replyToValue ? { reply_to: replyToValue } : {}),
          subject: stripHeaderControls(params.subject),
          html: params.html,
          text: params.text,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };
      return { ok: resp.ok, status: resp.status, json };
    };

    try {
      let attempt = await sendViaResendApi(primaryFrom);
      if (
        !attempt.ok &&
        primaryFrom !== fallbackFrom &&
        /domain|sender|verify|not verified|from|validation/i.test(attempt.json?.message || '')
      ) {
        attempt = await sendViaResendApi(fallbackFrom);
      }

      if (!attempt.ok || !attempt.json?.id) {
        const reason = attempt.json?.message || `Resend API error (${attempt.status})`;
        console.error('[Traffic Pilot Email] Resend API rejected email:', reason);
        return { sent: false, reason, provider: 'resend_api' };
      }

      const emailId = attempt.json.id;
      let lastEvent: string | undefined;
      for (const delayMs of [1000, 1200]) {
        try {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          const statusResp = await fetch(
            `https://api.resend.com/emails/${encodeURIComponent(emailId)}`,
            {
              headers: { Authorization: `Bearer ${env.smtpPass}` },
              signal: AbortSignal.timeout(5000),
            }
          );
          if (statusResp.ok) {
            const detail = (await statusResp.json().catch(() => ({}))) as { last_event?: string };
            lastEvent = detail.last_event;
            if (
              lastEvent &&
              ['bounced', 'suppressed', 'failed', 'canceled'].includes(lastEvent)
            ) {
              console.error('[Traffic Pilot Email] Resend delivery failed event:', lastEvent);
              return {
                sent: false,
                reason: `Email could not be delivered (${lastEvent}).`,
                messageId: emailId,
                provider: 'resend_api',
                lastEvent,
              };
            }
            if (lastEvent === 'delivered') {
              break;
            }
          }
        } catch {
          // Non-fatal if status check times out
        }
      }

      return { sent: true, messageId: emailId, provider: 'resend_api', lastEvent };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Resend API request failed';
      console.error('[Traffic Pilot Email] Resend fetch error:', message);
      return { sent: false, reason: message, provider: 'resend_api' };
    }
  }

  try {
    const info = await mailer.sendMail({
      from: primaryFrom,
      to: params.to,
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
      subject: stripHeaderControls(params.subject),
      html: params.html,
      text: params.text,
    });
    if (Array.isArray(info?.rejected) && info.rejected.length > 0 && (!info.accepted || info.accepted.length === 0)) {
      return { sent: false, reason: 'Recipient address was rejected by the mail server.' };
    }
    return { sent: true, messageId: info?.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    const fallbackFrom = 'Traffic Pilot <onboarding@resend.dev>';
    if (
      isResend &&
      primaryFrom !== fallbackFrom &&
      /domain|sender|verify|not verified|from|unauthorized|forbidden|550|553/i.test(message)
    ) {
      try {
        const retryInfo = await mailer.sendMail({
          from: fallbackFrom,
          to: params.to,
          ...(params.replyTo ? { replyTo: params.replyTo } : {}),
          subject: stripHeaderControls(params.subject),
          html: params.html,
          text: params.text,
        });
        return { sent: true, messageId: retryInfo?.messageId };
      } catch (retryErr) {
        const retryMsg = retryErr instanceof Error ? retryErr.message : 'SMTP retry failed';
        console.error('[Traffic Pilot Email] Error sending email (fallback):', retryMsg);
        return { sent: false, reason: retryMsg };
      }
    }
    console.error('[Traffic Pilot Email] Error sending email:', message);
    return { sent: false, reason: message };
  }
}

export async function sendWelcomeEmail(to: string, name: string, verifyUrl: string) {
  return sendTransactionalEmail({
    to,
    subject: 'Welcome to Traffic Pilot — Verify your email',
    text: `Hi ${name},\n\nWelcome to Traffic Pilot! Your journey to smarter website growth starts here.\n\nPlease verify your email address: ${verifyUrl}`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;">Welcome to Traffic Pilot</h2>
      <p>Hi ${name},</p>
      <p>Welcome to Traffic Pilot! Your journey to smarter website growth starts here.</p>
      <p style="margin:24px 0;"><a href="${verifyUrl}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Verify Email Address</a></p>
      <p style="font-size:13px;color:#475569;">If the button doesn't work, copy this URL: ${verifyUrl}</p>
    </div>`,
  });
}

export async function sendPasswordResetEmail(to: string, name: string, resetUrl: string) {
  const safeName = escapeHtml(name || 'there');
  const safeUrl = escapeHtml(resetUrl);
  return sendTransactionalEmail({
    to,
    subject: 'Traffic Pilot — Reset your password',
    text: `Hi ${name || 'there'},\n\nWe received a request to reset your Traffic Pilot password. Use the link below to choose a new password (valid for 1 hour):\n\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#020617;color:#ffffff;padding:20px 24px;border-radius:10px 10px 0 0;">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#60a5fa;font-weight:700;">Traffic Pilot</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;">Reset Your Password</h2>
      </div>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 10px 10px;">
        <p style="margin:0 0 12px;">Hi ${safeName},</p>
        <p style="margin:0 0 20px;color:#334155;line-height:1.6;">We received a request to reset your Traffic Pilot password. Click the button below to choose a new password. This link expires in 1 hour.</p>
        <p style="margin:24px 0;"><a href="${safeUrl}" style="display:inline-block;background:#2563eb;color:#ffffff;padding:12px 22px;border-radius:8px;text-decoration:none;font-weight:600;">Reset Password</a></p>
        <p style="font-size:12px;color:#64748b;line-height:1.5;word-break:break-all;">If the button doesn&apos;t work, copy and paste this link into your browser:<br/><a href="${safeUrl}" style="color:#2563eb;">${safeUrl}</a></p>
        <p style="margin:16px 0 0;font-size:12px;color:#64748b;">If you did not request a password reset, you can safely ignore this email.</p>
      </div>
    </div>`,
  });
}

export async function sendAuditCompleteEmail(
  to: string,
  domain: string,
  overallScore: number,
  criticalCount: number
) {
  return sendTransactionalEmail({
    to,
    subject: `Traffic Pilot Audit Complete: ${domain} (${overallScore}/100)`,
    text: `Your website audit for ${domain} is complete.\nOverall Score: ${overallScore}/100\nCritical Issues Found: ${criticalCount}\nLog in to view your full report and recommendations.`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;">Website Audit Complete</h2>
      <p>Your audit for <strong>${domain}</strong> has finished.</p>
      <p><strong>Overall Score:</strong> ${overallScore}/100<br/><strong>Critical Issues:</strong> ${criticalCount}</p>
      <p><a href="${env.appUrl}/dashboard/audit" style="background:#2563eb;color:#ffffff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600;">View Full Audit Report</a></p>
    </div>`,
  });
}

export async function sendOptimizationAppliedEmail(
  to: string,
  domain: string,
  fieldChanged: string,
  targetUrl: string
) {
  return sendTransactionalEmail({
    to,
    subject: `Traffic Pilot: Optimization applied to ${domain}`,
    text: `An approved optimization (${fieldChanged}) was applied and verified on ${targetUrl}.`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;">Improvement Successfully Applied</h2>
      <p><strong>Domain:</strong> ${escapeHtml(domain)}<br/><strong>Change:</strong> ${escapeHtml(fieldChanged)}<br/><strong>Page:</strong> ${escapeHtml(targetUrl)}</p>
    </div>`,
  });
}

export async function sendContactInquiryEmail(params: {
  to: string;
  inquiryId: string;
  name: string;
  email: string;
  subject: string;
  purpose: string;
  company: string;
  websiteUrl: string;
  message: string;
  userId?: string | null;
  accountEmail?: string | null;
  submittedAt?: Date;
}) {
  const submittedDate = params.submittedAt || new Date();
  const submittedReadable = `${submittedDate.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  })} UTC (${submittedDate.toISOString()})`;

  const cleanName = stripHeaderControls(params.name);
  const cleanEmail = stripHeaderControls(params.email);
  const cleanSubject = stripHeaderControls(params.subject);

  const safeInquiryId = escapeHtml(params.inquiryId);
  const safeName = escapeHtml(cleanName);
  const safeEmail = escapeHtml(cleanEmail);
  const safeSubject = escapeHtml(cleanSubject);
  const safeCompany = escapeHtml(params.company || 'Not provided');
  const safeWebsite = escapeHtml(params.websiteUrl || '');
  const safePurpose = escapeHtml(params.purpose || 'Support Inquiry');
  const safeUserBadge = params.userId
    ? `Registered User · ID: ${escapeHtml(params.userId)}${
        params.accountEmail ? ` (${escapeHtml(params.accountEmail)})` : ''
      }`
    : 'Guest Visitor (Not signed in)';
  const safeMessage = escapeHtml(params.message).replace(/\r?\n/g, '<br/>');

  return sendTransactionalEmail({
    to: params.to,
    replyTo: { name: cleanName, address: cleanEmail },
    subject: `[Traffic Pilot Support] ${cleanSubject} — ${cleanName}`,
    text: [
      'New Support Inquiry — Traffic Pilot',
      '=======================================',
      `Inquiry ID:   ${params.inquiryId}`,
      `Subject:      ${cleanSubject}`,
      `Purpose:      ${params.purpose || 'Support Inquiry'}`,
      `Full Name:    ${cleanName}`,
      `Email:        ${cleanEmail}`,
      `User Account: ${
        params.userId
          ? `Registered User (ID: ${params.userId}${params.accountEmail ? `, Account: ${params.accountEmail}` : ''})`
          : 'Guest Visitor'
      }`,
      `Company:      ${params.company || 'Not provided'}`,
      `Website URL:  ${params.websiteUrl || 'Not provided'}`,
      `Submitted At: ${submittedReadable}`,
      '',
      'Original Message:',
      '---------------------------------------',
      params.message,
    ].join('\n'),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#020617;color:#ffffff;padding:22px 24px;border-radius:10px 10px 0 0;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#60a5fa;font-weight:700;">Traffic Pilot · Contact Support</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;line-height:1.3;">${safeSubject}</h2>
      </div>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 10px 10px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
          <tr>
            <td style="padding:8px 0;color:#64748b;width:140px;font-weight:600;">Inquiry ID</td>
            <td style="padding:8px 0;color:#0f172a;font-family:ui-monospace,SFMono-Regular,monospace;font-size:12px;">${safeInquiryId}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Full Name</td>
            <td style="padding:8px 0;color:#0f172a;font-weight:600;border-top:1px solid #f1f5f9;">${safeName}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Email Address</td>
            <td style="padding:8px 0;border-top:1px solid #f1f5f9;"><a href="mailto:${safeEmail}" style="color:#2563eb;text-decoration:none;font-weight:600;">${safeEmail}</a></td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Purpose</td>
            <td style="padding:8px 0;color:#0f172a;border-top:1px solid #f1f5f9;">${safePurpose}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">User Account</td>
            <td style="padding:8px 0;color:#0f172a;font-size:13px;border-top:1px solid #f1f5f9;">${safeUserBadge}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Company</td>
            <td style="padding:8px 0;color:#0f172a;border-top:1px solid #f1f5f9;">${safeCompany}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Website URL</td>
            <td style="padding:8px 0;border-top:1px solid #f1f5f9;">${
              safeWebsite
                ? `<a href="${safeWebsite}" style="color:#2563eb;text-decoration:none;">${safeWebsite}</a>`
                : '<span style="color:#64748b;">Not provided</span>'
            }</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Submitted At</td>
            <td style="padding:8px 0;color:#475569;font-size:12px;border-top:1px solid #f1f5f9;">${escapeHtml(submittedReadable)}</td>
          </tr>
        </table>
        <div style="padding:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#475569;margin-bottom:8px;">Customer Message</div>
          <div style="font-size:14px;line-height:1.65;color:#0f172a;">${safeMessage}</div>
        </div>
        <p style="margin:16px 0 0;font-size:12px;color:#64748b;">
          Reply directly to this email in Gmail to respond to <strong>${safeName}</strong> (${safeEmail}).
        </p>
      </div>
    </div>`,
  });
}

export async function sendUpgradeRequestEmail(params: {
  to: string;
  userId: string;
  name: string;
  email: string;
  auditsUsed: number;
  trialAuditLimit: number;
  requestedAt: Date;
}) {
  const safeName = escapeHtml(params.name || 'User');
  const safeEmail = escapeHtml(params.email);
  const safeDate = escapeHtml(params.requestedAt.toLocaleString('en-US'));
  const adminUrl = `${env.appUrl}/admin`;

  return sendTransactionalEmail({
    to: params.to,
    replyTo: { name: stripHeaderControls(params.name), address: stripHeaderControls(params.email) },
    subject: `[Traffic Pilot] Full Access Upgrade Request — ${stripHeaderControls(params.email)}`,
    text: [
      'New Full Access Upgrade Request — Traffic Pilot',
      '===============================================',
      `User Name:      ${params.name}`,
      `Email:          ${params.email}`,
      `User ID:        ${params.userId}`,
      `Audits Used:    ${params.auditsUsed} / ${params.trialAuditLimit}`,
      `Requested At:   ${params.requestedAt.toISOString()}`,
      '',
      `After verifying manual payment, open Admin Dashboard to activate: ${adminUrl}`,
    ].join('\n'),
    html: `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:580px;margin:0 auto;padding:24px;background:#f8fafc;color:#0f172a;">
      <div style="background:#1d4ed8;color:#ffffff;padding:20px 24px;border-radius:10px 10px 0 0;">
        <div style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;font-weight:700;opacity:0.9;">Traffic Pilot · Upgrade Request</div>
        <h2 style="margin:6px 0 0;font-size:20px;font-weight:700;">Payment Pending — Full Access Request</h2>
      </div>
      <div style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:24px;border-radius:0 0 10px 10px;">
        <table style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:20px;">
          <tr>
            <td style="padding:8px 0;color:#64748b;width:140px;font-weight:600;">User Name</td>
            <td style="padding:8px 0;font-weight:600;color:#0f172a;">${safeName}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Email</td>
            <td style="padding:8px 0;color:#2563eb;font-weight:600;border-top:1px solid #f1f5f9;">${safeEmail}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Audits Used</td>
            <td style="padding:8px 0;color:#0f172a;border-top:1px solid #f1f5f9;">${params.auditsUsed} / ${params.trialAuditLimit}</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#64748b;font-weight:600;border-top:1px solid #f1f5f9;">Requested At</td>
            <td style="padding:8px 0;color:#475569;font-size:12px;border-top:1px solid #f1f5f9;">${safeDate}</td>
          </tr>
        </table>
        <p style="margin:0 0 18px;font-size:13px;color:#334155;">Once you verify manual payment via WhatsApp or Gmail, open the Admin Dashboard to activate Full Access.</p>
        <p style="margin:0;"><a href="${escapeHtml(adminUrl)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px;">Open Admin Dashboard</a></p>
      </div>
    </div>`,
  });
}



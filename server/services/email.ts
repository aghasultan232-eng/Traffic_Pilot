import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env.ts';

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtpHost,
      port: env.smtpPort,
      secure: env.smtpPort === 465,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
      auth: {
        user: env.smtpUser,
        pass: env.smtpPass,
      },
    });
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
}): Promise<{ sent: boolean; reason?: string; messageId?: string }> {
  const mailer = getTransporter();
  if (!mailer) {
    return { sent: false, reason: 'SMTP is not configured' };
  }
  try {
    const info = await mailer.sendMail({
      from: env.emailFrom,
      to: params.to,
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
      subject: stripHeaderControls(params.subject),
      html: params.html,
      text: params.text,
    });
    return { sent: true, messageId: info?.messageId };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP delivery failed';
    const isResend = env.smtpHost.toLowerCase().includes('resend.com');
    const fallbackFrom = 'Traffic Pilot <onboarding@resend.dev>';
    if (
      isResend &&
      env.emailFrom !== fallbackFrom &&
      /domain|sender|verify|not verified|from/i.test(message)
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
  return sendTransactionalEmail({
    to,
    subject: 'Traffic Pilot — Reset your password',
    text: `Hi ${name},\n\nReset your Traffic Pilot password using this link (valid for 1 hour): ${resetUrl}`,
    html: `<div style="font-family:sans-serif;max-width:560px;margin:0 auto;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 12px;">Reset Your Password</h2>
      <p>Hi ${name},</p>
      <p>We received a request to reset your Traffic Pilot password. This link expires in 1 hour.</p>
      <p style="margin:24px 0;"><a href="${resetUrl}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:600;">Reset Password</a></p>
      <p style="font-size:13px;color:#475569;">If you did not request this, you can safely ignore this email.</p>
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

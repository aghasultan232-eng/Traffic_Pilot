import React, { useState } from 'react';
import { Mail, MessageCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface ContactButtonsProps {
  layout?: 'row' | 'stack';
  compact?: boolean;
  onContactLogged?: () => void;
  className?: string;
}

export function ContactButtons({
  layout = 'row',
  compact = false,
  onContactLogged,
  className = '',
}: ContactButtonsProps) {
  const { user, contact } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);

  const logChannel = (channel: 'whatsapp' | 'gmail') => {
    if (!user) return;
    void apiFetch('/api/membership/log-contact', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    })
      .then(() => {
        onContactLogged?.();
      })
      .catch(() => null);
  };

  const whatsappReady = Boolean(contact?.whatsappConfigured && contact?.whatsappUrl);
  const gmailReady = Boolean(contact?.contactEmailConfigured && (contact?.gmailUrl || contact?.mailtoUrl));

  const sizeClass = compact ? 'px-3.5 py-2 text-xs' : 'px-4 py-2.5 text-sm';

  return (
    <div className={className}>
      <div
        className={`flex ${
          layout === 'stack' ? 'flex-col' : 'flex-col sm:flex-row flex-wrap'
        } gap-2.5`}
      >
        {whatsappReady ? (
          <a
            href={contact!.whatsappUrl!}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              logChannel('whatsapp');
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-2 ${sizeClass} rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-colors whitespace-nowrap`}
          >
            <MessageCircle className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span>Contact via WhatsApp</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            title="WHATSAPP_NUMBER is not configured yet"
            className={`inline-flex items-center justify-center gap-2 ${sizeClass} rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold cursor-not-allowed whitespace-nowrap`}
          >
            <MessageCircle className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span>Contact via WhatsApp</span>
          </button>
        )}

        {gmailReady ? (
          <a
            href={contact!.gmailUrl || contact!.mailtoUrl!}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              logChannel('gmail');
              setNotice(null);
            }}
            className={`inline-flex items-center justify-center gap-2 ${sizeClass} rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-colors whitespace-nowrap`}
          >
            <Mail className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span>Contact via Gmail</span>
          </a>
        ) : (
          <button
            type="button"
            disabled
            title="CONTACT_EMAIL is not configured yet"
            className={`inline-flex items-center justify-center gap-2 ${sizeClass} rounded-lg bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 font-semibold cursor-not-allowed whitespace-nowrap`}
          >
            <Mail className={compact ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
            <span>Contact via Gmail</span>
          </button>
        )}
      </div>

      {gmailReady && contact?.mailtoUrl && !compact && (
        <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
          On mobile or prefer your default mail app?{' '}
          <a
            href={contact.mailtoUrl}
            onClick={() => logChannel('gmail')}
            className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
          >
            Open in email app
          </a>
          {contact.contactEmail ? ` (${contact.contactEmail})` : ''}
        </p>
      )}

      {(!whatsappReady || !gmailReady) && (
        <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-400">
          {!whatsappReady && !gmailReady
            ? 'Direct WhatsApp and Gmail contact buttons will activate once WHATSAPP_NUMBER and CONTACT_EMAIL are configured by the administrator.'
            : !whatsappReady
            ? 'WhatsApp contact button is disabled until WHATSAPP_NUMBER is configured by the administrator.'
            : 'Gmail contact button is disabled until CONTACT_EMAIL is configured by the administrator.'}
        </p>
      )}

      {notice && <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">{notice}</p>}
    </div>
  );
}

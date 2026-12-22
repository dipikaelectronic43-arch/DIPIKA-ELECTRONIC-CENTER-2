import React, { useState } from 'react';
import { ExternalLink, Link2, MessageCircle, Phone } from 'lucide-react';
import { buildWhatsAppUrl, formatWhatsAppDigits, resolveWhatsAppConfig } from '../../lib/contacts';
import { WhatsAppLinkConfig } from '../../types/business';
import { Modal } from './Modal';

interface WhatsAppActionButtonProps {
  name: string;
  phone?: string;
  message: string;
  whatsappConfig?: WhatsAppLinkConfig;
  businessName: string;
  onOpenWhatsApp?: () => void;
  onAddPhone?: () => void;
  label?: string;
  className?: string;
}

export const WhatsAppActionButton: React.FC<WhatsAppActionButtonProps> = ({
  name,
  phone = '',
  message,
  whatsappConfig,
  businessName,
  onOpenWhatsApp,
  onAddPhone,
  label = 'WhatsApp',
  className = '',
}) => {
  const [open, setOpen] = useState(false);
  const waCfg = resolveWhatsAppConfig(whatsappConfig, businessName);
  const isLinked = !!whatsappConfig?.enabled && !!whatsappConfig?.linkedPhone;
  const waUrl = buildWhatsAppUrl(phone, message, waCfg);
  const cleanPhone = formatWhatsAppDigits(phone, waCfg.defaultCountryCode);

  const baseClass =
    className ||
    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap shrink-0';

  // If personal WhatsApp is linked and party has a valid number, open chat in one tap
  if (isLinked && waUrl) {
    return (
      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={`Contact ${name} on WhatsApp (+${cleanPhone})`}
        aria-label={`Contact ${name} on WhatsApp`}
        className={`${baseClass} bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600`}
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={
          waUrl
            ? `WhatsApp ${name} (or link your personal WhatsApp)`
            : `Link WhatsApp or add phone number for ${name}`
        }
        aria-label={`WhatsApp options for ${name}`}
        className={`${baseClass} ${
          waUrl
            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white hover:border-emerald-600'
            : 'bg-slate-50 dark:bg-slate-800/70 text-emerald-700 dark:text-emerald-400 border-emerald-200/80 dark:border-emerald-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
        }`}
      >
        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`WhatsApp — ${name}`}
        subtitle={
          cleanPhone
            ? `Contact number: +${cleanPhone}`
            : 'Add a phone number or link your personal WhatsApp to message directly'
        }
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-3 text-xs">
          <div
            className={`p-3 rounded-xl border ${
              isLinked
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300'
            }`}
          >
            {isLinked ? (
              <p>
                Your personal WhatsApp is linked to{' '}
                <strong className="font-mono">
                  +{formatWhatsAppDigits(whatsappConfig!.linkedPhone, waCfg.defaultCountryCode)}
                </strong>
                .
              </p>
            ) : (
              <p>
                Your personal WhatsApp is not linked yet. Link it once to send bills, reminders, and statements with your preferred WhatsApp app/web and message templates.
              </p>
            )}
          </div>

          {waUrl ? (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold hover:bg-emerald-700 transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              Contact {name} on WhatsApp
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 space-y-2">
              <p>No phone number saved for <strong>{name}</strong> yet.</p>
              {onAddPhone && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onAddPhone();
                  }}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-700 text-white font-semibold hover:bg-blue-800"
                >
                  <Phone className="w-3.5 h-3.5" />
                  Add Phone Number
                </button>
              )}
            </div>
          )}

          {onOpenWhatsApp && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenWhatsApp();
              }}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              <Link2 className="w-4 h-4" />
              {isLinked ? 'Manage Linked WhatsApp' : 'Link My Personal WhatsApp'}
            </button>
          )}
        </div>
      </Modal>
    </>
  );
};

interface WhatsAppHeaderLinkProps {
  whatsappConfig?: WhatsAppLinkConfig;
  onClick?: () => void;
}

export const WhatsAppHeaderLink: React.FC<WhatsAppHeaderLinkProps> = ({
  whatsappConfig,
  onClick,
}) => {
  if (!onClick) return null;
  const isLinked = !!whatsappConfig?.enabled && !!whatsappConfig?.linkedPhone;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
        isLinked
          ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70'
          : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
      }`}
    >
      <MessageCircle className="w-3.5 h-3.5 shrink-0" />
      <span>{isLinked ? 'WhatsApp Linked' : 'Link WhatsApp'}</span>
    </button>
  );
};

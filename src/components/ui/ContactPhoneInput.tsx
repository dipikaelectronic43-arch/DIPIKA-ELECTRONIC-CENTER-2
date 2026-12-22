import React, { useMemo, useState } from 'react';
import { BookUser, MessageCircle, Search } from 'lucide-react';
import {
  buildWhatsAppUrl,
  isCapacitorContactsAvailable,
  loadAllNativePhoneContacts,
  normalizePhone,
  PickedContact,
  pickPhoneContactDirect,
} from '../../lib/contacts';
import { Party } from '../../types/business';
import { Modal } from './Modal';

export interface SelectedContactPayload {
  phone: string;
  name?: string;
  email?: string;
}

interface ContactPhoneInputProps {
  value: string;
  onChange: (phone: string) => void;
  onSelectContact?: (contact: SelectedContactPayload) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  parties?: Party[];
  ariaLabel?: string;
}

export const ContactPhoneInput: React.FC<ContactPhoneInputProps> = ({
  value,
  onChange,
  onSelectContact,
  placeholder = '98XXXXXXXX',
  className = '',
  inputClassName = 'h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm',
  parties = [],
  ariaLabel = 'Phone number',
}) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [numberChoices, setNumberChoices] = useState<PickedContact | null>(null);
  const [nativeContacts, setNativeContacts] = useState<PickedContact[]>([]);
  const [loadingNative, setLoadingNative] = useState(false);
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const isCompactInput = inputClassName.includes('h-9');
  const waUrl = buildWhatsAppUrl(value);

  const emitPick = (phone: string, name?: string, email?: string) => {
    const clean = normalizePhone(phone);
    onChange(clean);
    onSelectContact?.({ phone: clean, name, email });
    setPickerOpen(false);
    setNumberChoices(null);
    setSearch('');
  };

  const handleOpenPicker = async () => {
    setNotice(null);

    // If inside the compiled native Android/iOS APK, request full permission and load phone contacts directly
    if (isCapacitorContactsAvailable()) {
      setLoadingNative(true);
      try {
        const all = await loadAllNativePhoneContacts();
        if (all.status === 'ok') {
          setNativeContacts(all.contacts);
          setPickerOpen(true);
          return;
        }
        if (all.status === 'denied') {
          setNotice(
            'Contacts permission was denied. Please allow Contacts permission in your phone settings to pick numbers directly.'
          );
          setPickerOpen(true);
          return;
        }
      } finally {
        setLoadingNative(false);
      }
    }

    // Otherwise open the direct phone system picker (Android Chrome / Edge / installed Android PWA)
    const result = await pickPhoneContactDirect();
    if (result.status === 'cancelled') return;

    if (result.status === 'picked') {
      if (result.contact.phones.length === 0) {
        setNotice('Selected phone contact has no phone number saved.');
        setPickerOpen(true);
        return;
      }
      if (result.contact.phones.length === 1) {
        emitPick(result.contact.phones[0], result.contact.name, result.contact.email);
      } else {
        setNumberChoices(result.contact);
      }
      return;
    }

    if (result.status === 'denied') {
      setNotice('Contacts permission was denied. Enable Contacts permission in your phone settings.');
    } else if (result.status === 'restricted') {
      setNotice(result.message);
    } else {
      setNotice(
        'Direct access to your phone Contacts app is supported on Android Chrome or inside the installed Android/iOS app. This browser does not grant direct contacts access.'
      );
    }
    setPickerOpen(true);
  };

  const savedPartyContacts = useMemo<PickedContact[]>(() => {
    return parties
      .filter((p) => p.phone?.trim() || p.altPhone?.trim())
      .map((p) => ({
        name: p.name,
        phones: Array.from(
          new Set([p.phone, p.altPhone].filter(Boolean).map((n) => normalizePhone(n)))
        ).filter(Boolean),
        email: p.email || undefined,
      }));
  }, [parties]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const match = (c: PickedContact) =>
      !q ||
      c.name.toLowerCase().includes(q) ||
      c.phones.some((ph) => ph.toLowerCase().includes(q));
    return {
      native: nativeContacts.filter(match),
      saved: savedPartyContacts.filter(match),
    };
  }, [nativeContacts, savedPartyContacts, search]);

  return (
    <>
      <div className={`flex items-center gap-1.5 ${className}`}>
        <input
          type="tel"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`flex-1 min-w-0 ${inputClassName}`}
        />
        <button
          type="button"
          onClick={handleOpenPicker}
          disabled={loadingNative}
          title="Pick phone number directly from phone contacts"
          aria-label="Pick phone number from phone contacts"
          className={`${
            isCompactInput ? 'h-9 px-2.5 rounded-lg' : 'h-10 px-3 rounded-xl'
          } border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 hover:bg-blue-100 dark:hover:bg-blue-900/50 disabled:opacity-60 transition-colors shrink-0 inline-flex items-center justify-center gap-1.5 text-xs font-semibold whitespace-nowrap`}
        >
          <BookUser className="w-4 h-4 shrink-0" />
          <span>{loadingNative ? 'Opening…' : 'Contacts'}</span>
        </button>
        {waUrl && (
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Chat directly on WhatsApp"
            aria-label="Open WhatsApp chat"
            className={`${
              isCompactInput ? 'h-9 w-9 rounded-lg' : 'h-10 w-10 rounded-xl'
            } bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shrink-0 inline-flex items-center justify-center`}
          >
            <MessageCircle className="w-4 h-4" />
          </a>
        )}
      </div>

      {/* Multiple phone numbers for the chosen contact */}
      <Modal
        open={!!numberChoices}
        onClose={() => setNumberChoices(null)}
        title={numberChoices?.name || 'Choose Phone Number'}
        subtitle="Select which phone number to use"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-2">
          {numberChoices?.phones.map((ph) => (
            <button
              key={ph}
              type="button"
              onClick={() => emitPick(ph, numberChoices.name, numberChoices.email)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/40 text-left font-mono text-sm font-semibold tabular-nums"
            >
              {ph}
            </button>
          ))}
        </div>
      </Modal>

      {/* Direct Phone Contacts Modal (used in native app or when browser blocks direct contacts access) */}
      <Modal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Phone Contacts"
        subtitle={
          nativeContacts.length > 0
            ? `${nativeContacts.length} contact(s) loaded from your phone`
            : 'Choose a saved contact'
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-3">
          {notice && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {notice}
            </div>
          )}

          {(filtered.native.length > 0 || filtered.saved.length > 0 || search) && (
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                placeholder="Search contact name or number..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          )}

          <div className="max-h-80 overflow-y-auto space-y-3">
            {filtered.native.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  From Phone ({filtered.native.length})
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {filtered.native.map((c, idx) => (
                    <div key={`nat-${idx}`} className="px-3 py-2 bg-white dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {c.phones.map((ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() => emitPick(ph, c.name, c.email)}
                            className="px-2.5 py-1 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 text-[11px] font-mono tabular-nums hover:bg-blue-100 dark:hover:bg-blue-900/60"
                          >
                            {ph}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filtered.saved.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Saved Directory ({filtered.saved.length})
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  {filtered.saved.map((c, idx) => (
                    <div key={`sav-${idx}`} className="px-3 py-2 bg-white dark:bg-slate-900">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">{c.name}</p>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {c.phones.map((ph) => (
                          <button
                            key={ph}
                            type="button"
                            onClick={() => emitPick(ph, c.name, c.email)}
                            className="px-2.5 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-mono tabular-nums hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700"
                          >
                            {ph}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {filtered.native.length === 0 && filtered.saved.length === 0 && !notice && (
              <p className="py-6 text-center text-xs text-slate-500">No matching contacts found.</p>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
};

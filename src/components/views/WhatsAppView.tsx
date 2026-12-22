import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Link2,
  MessageCircle,
  RotateCcw,
  Save,
  Search,
  Send,
  Smartphone,
  Unlink,
} from 'lucide-react';
import { computePartyLedger } from '../../lib/accounting';
import {
  buildWhatsAppUrl,
  DEFAULT_WHATSAPP_TEMPLATES,
  formatWhatsAppDigits,
  formatWhatsAppTemplate,
  resolveWhatsAppConfig,
} from '../../lib/contacts';
import { saveSettings } from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import { formatNPR } from '../../lib/utils';
import { BusinessDataState, WhatsAppLaunchMode, WhatsAppTemplates } from '../../types/business';
import { ContactPhoneInput } from '../ui/ContactPhoneInput';

interface WhatsAppViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
}

const COUNTRY_CODES = [
  { code: '977', label: 'Nepal (+977)' },
  { code: '91', label: 'India (+91)' },
  { code: '86', label: 'China (+86)' },
  { code: '971', label: 'UAE (+971)' },
  { code: '66', label: 'Thailand (+66)' },
  { code: '1', label: 'USA/Canada (+1)' },
  { code: '44', label: 'UK (+44)' },
];

const LAUNCH_MODES: { value: WhatsAppLaunchMode; label: string; desc: string }[] = [
  { value: 'auto', label: 'Auto (wa.me)', desc: 'Best for both mobile & desktop' },
  { value: 'app', label: 'Personal App', desc: 'Opens WhatsApp app directly on phone' },
  { value: 'web', label: 'WhatsApp Web', desc: 'Opens inside desktop WhatsApp Web' },
];

type QuickTab = 'all' | 'due_customers' | 'suppliers' | 'others';

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({ uid, data, now }) => {
  const businessName = data.settings?.businessName || 'Dipika Electronic Center';
  const initialCfg = useMemo(
    () => resolveWhatsAppConfig(data.settings?.whatsappConfig, businessName),
    [data.settings?.whatsappConfig, businessName]
  );

  const [linkedPhone, setLinkedPhone] = useState(initialCfg.linkedPhone || data.settings?.phone || '');
  const [displayName, setDisplayName] = useState(initialCfg.displayName || businessName);
  const [defaultCountryCode, setDefaultCountryCode] = useState(initialCfg.defaultCountryCode || '977');
  const [launchMode, setLaunchMode] = useState<WhatsAppLaunchMode>(initialCfg.launchMode || 'auto');
  const [signature, setSignature] = useState(initialCfg.signature);
  const [templates, setTemplates] = useState<WhatsAppTemplates>(initialCfg.templates);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Quick message composer
  const [customPhone, setCustomPhone] = useState('');
  const [customMessage, setCustomMessage] = useState('');

  // Directory quick-send list
  const [quickTab, setQuickTab] = useState<QuickTab>('due_customers');
  const [search, setSearch] = useState('');

  const isLinked = !!data.settings?.whatsappConfig?.enabled && !!data.settings?.whatsappConfig?.linkedPhone;
  const activeDraftConfig = useMemo(
    () => ({
      enabled: true,
      linkedPhone,
      displayName: displayName.trim() || businessName,
      defaultCountryCode,
      launchMode,
      signature,
      templates,
    }),
    [linkedPhone, displayName, businessName, defaultCountryCode, launchMode, signature, templates]
  );

  const cleanSelfDigits = formatWhatsAppDigits(linkedPhone, defaultCountryCode);
  const selfTestUrl = buildWhatsAppUrl(
    linkedPhone,
    `✅ Test from ${businessName} (${now.bsIso} BS)\nYour personal WhatsApp is linked for direct bills, reminders, and statements.\n${signature}`.trim(),
    activeDraftConfig
  );

  const showNotice = (type: 'ok' | 'err', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 5000);
  };

  const handleLinkAndSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!cleanSelfDigits) {
      showNotice('err', 'Enter a valid personal WhatsApp phone number (at least 7 digits).');
      return;
    }
    setSaving(true);
    try {
      await saveSettings(uid, {
        whatsappConfig: {
          enabled: true,
          linkedPhone: linkedPhone.trim(),
          displayName: displayName.trim() || businessName,
          defaultCountryCode,
          launchMode,
          signature: signature.trim(),
          verifiedAt: now.adIso,
          templates,
        },
      });
      showNotice(
        'ok',
        'Personal WhatsApp linked and synced across your devices. All WhatsApp buttons now use these preferences.'
      );
    } catch {
      showNotice('err', 'Could not save WhatsApp link settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleUnlink = async () => {
    setSaving(true);
    try {
      await saveSettings(uid, {
        whatsappConfig: {
          enabled: false,
          linkedPhone: linkedPhone.trim(),
          displayName: displayName.trim() || businessName,
          defaultCountryCode,
          launchMode,
          signature: signature.trim(),
          verifiedAt: '',
          templates,
        },
      });
      showNotice('ok', 'Personal WhatsApp unlinked. Buttons will fall back to default +977 links.');
    } catch {
      showNotice('err', 'Could not unlink WhatsApp right now.');
    } finally {
      setSaving(false);
    }
  };

  const partyRows = useMemo(() => {
    return data.parties
      .map((party) => {
        const phone = party.phone || party.altPhone || '';
        const ledger = computePartyLedger(party, data);
        return { party, phone, netBalance: ledger.netBalance };
      })
      .filter((r) => !!formatWhatsAppDigits(r.phone, defaultCountryCode))
      .filter((r) => {
        if (quickTab === 'due_customers') {
          return r.party.roles.includes('customer') && r.netBalance > 0;
        }
        if (quickTab === 'suppliers') {
          return (
            r.party.roles.includes('supplier') ||
            r.party.roles.includes('importer')
          );
        }
        if (quickTab === 'others') {
          return (
            !r.party.roles.includes('supplier') &&
            !r.party.roles.includes('importer') &&
            !(r.party.roles.includes('customer') && r.netBalance > 0)
          );
        }
        return true;
      })
      .filter((r) => {
        const q = search.trim().toLowerCase();
        if (!q) return true;
        return (
          r.party.name.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          r.party.roles.some((role) => role.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => Math.abs(b.netBalance) - Math.abs(a.netBalance));
  }, [data.parties, data.sales, data.imports, data.payments, data.returns, defaultCountryCode, quickTab, search]);

  const counts = useMemo(() => {
    let all = 0;
    let dueCustomers = 0;
    let suppliers = 0;
    for (const p of data.parties) {
      const phone = p.phone || p.altPhone || '';
      if (!formatWhatsAppDigits(phone, defaultCountryCode)) continue;
      all++;
      if (p.roles.includes('supplier') || p.roles.includes('importer')) suppliers++;
      const bal = computePartyLedger(p, data).netBalance;
      if (p.roles.includes('customer') && bal > 0) dueCustomers++;
    }
    return { all, dueCustomers, suppliers };
  }, [data.parties, data.sales, data.imports, data.payments, data.returns, defaultCountryCode]);

  const customSendUrl = buildWhatsAppUrl(
    customPhone,
    [customMessage.trim(), signature.trim()].filter(Boolean).join('\n'),
    activeDraftConfig
  );

  const templateFields: { key: keyof WhatsAppTemplates; title: string; vars: string }[] = [
    {
      key: 'saleInvoice',
      title: 'Sales Bill / Invoice',
      vars: '{business} {party} {label} {number} {date} {total} {paid} {due} {signature}',
    },
    {
      key: 'paymentReminder',
      title: 'Customer Payment Reminder',
      vars: '{business} {party} {due} {signature}',
    },
    {
      key: 'importBill',
      title: 'Import / Purchase Bill',
      vars: '{business} {party} {number} {date} {total} {due} {signature}',
    },
    {
      key: 'ledgerStatement',
      title: 'Party Account Balance',
      vars: '{business} {party} {balance} {signature}',
    },
  ];

  return (
    <div className="space-y-5 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <MessageCircle className="w-6 h-6 text-emerald-600" />
            WhatsApp Connect
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Link your personal WhatsApp number, preferred launcher, and message templates for one-tap sending.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <a
            href="https://web.whatsapp.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open WhatsApp Web
          </a>
          {isLinked && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Linked
            </span>
          )}
        </div>
      </div>

      {/* Honest Scope Info */}
      <div className="p-3.5 rounded-2xl bg-slate-100/80 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex items-start gap-2.5">
        <Smartphone className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <span>
          <strong>How personal linking works:</strong> WhatsApp does not provide a public background API for personal accounts, so your app links your personal WhatsApp number, country code, launcher (Mobile App / WhatsApp Web), and message templates across your devices. Tapping any WhatsApp button opens your own WhatsApp with the message ready to send. To link WhatsApp on a computer browser, tap <strong>Open WhatsApp Web</strong> and scan from <em>WhatsApp &gt; Linked Devices</em> on your phone.
        </span>
      </div>

      {notice && (
        <div
          className={`p-3.5 rounded-xl text-xs font-medium flex items-center gap-2 border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {notice.text}
        </div>
      )}

      {/* Personal WhatsApp Profile Form */}
      <form
        onSubmit={handleLinkAndSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <Link2 className="w-4 h-4 text-emerald-600" />
              Your Personal WhatsApp Account
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              {isLinked
                ? `Currently linked to +${formatWhatsAppDigits(
                    data.settings!.whatsappConfig!.linkedPhone,
                    data.settings!.whatsappConfig!.defaultCountryCode
                  )}${data.settings?.whatsappConfig?.verifiedAt ? ` · saved ${data.settings.whatsappConfig.verifiedAt}` : ''}`
                : 'Not linked yet — enter your personal WhatsApp number below and click Link & Save.'}
            </p>
          </div>
          {isLinked && (
            <button
              type="button"
              disabled={saving}
              onClick={handleUnlink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-60"
            >
              <Unlink className="w-3.5 h-3.5" />
              Unlink
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold block mb-1">
              Personal WhatsApp Number *
            </label>
            <ContactPhoneInput
              value={linkedPhone}
              onChange={setLinkedPhone}
              parties={data.parties}
              placeholder="98XXXXXXXX"
              ariaLabel="Your personal WhatsApp phone number"
              inputClassName="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">
              Sender / Business Label
            </label>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder={businessName}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">
              Default Country Code
            </label>
            <select
              value={defaultCountryCode}
              onChange={(e) => setDefaultCountryCode(e.target.value)}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              {COUNTRY_CODES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">
              Message Signature
            </label>
            <input
              value={signature}
              onChange={(e) => setSignature(e.target.value)}
              placeholder={`— ${businessName}`}
              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>
        </div>

        {/* Preferred Launch Mode */}
        <div>
          <label className="text-xs font-semibold block mb-1.5">
            Open WhatsApp Using
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {LAUNCH_MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setLaunchMode(m.value)}
                className={`p-3 rounded-xl border text-left transition-colors ${
                  launchMode === m.value
                    ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40'
                    : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <p
                  className={`text-xs font-bold ${
                    launchMode === m.value
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {m.label}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">{m.desc}</p>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          {selfTestUrl ? (
            <a
              href={selfTestUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
            >
              <Send className="w-3.5 h-3.5" />
              Test on My WhatsApp
            </a>
          ) : (
            <span className="text-[11px] text-slate-400">
              Enter your number to run a self-test message
            </span>
          )}

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : isLinked ? 'Save WhatsApp Settings' : 'Link Personal WhatsApp'}
          </button>
        </div>
      </form>

      {/* Quick Direct Message Composer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Send className="w-4 h-4 text-blue-600" />
          Send Quick Message
        </h2>
        <div className="grid grid-cols-1 gap-3">
          <ContactPhoneInput
            value={customPhone}
            onChange={setCustomPhone}
            parties={data.parties}
            placeholder="Pick contact or enter phone number"
            ariaLabel="Recipient WhatsApp number"
            inputClassName="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
          />
          <textarea
            rows={2}
            value={customMessage}
            onChange={(e) => setCustomMessage(e.target.value)}
            placeholder="Type your message here (signature will be appended automatically)..."
            className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs resize-none"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">
              Opens your personal WhatsApp ({LAUNCH_MODES.find((m) => m.value === launchMode)?.label})
            </span>
            {customSendUrl ? (
              <a
                href={customSendUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send via WhatsApp
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-200 dark:bg-slate-800 text-slate-400 text-xs font-semibold cursor-not-allowed"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Send via WhatsApp
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Quick Party Follow-Up Directory */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-sm font-bold">One-Tap Follow-Up Contacts</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search name or phone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-8 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'due_customers', label: `Due Customers (${counts.dueCustomers})` },
              { id: 'suppliers', label: `Suppliers / Importers (${counts.suppliers})` },
              { id: 'all', label: `All With Phone (${counts.all})` },
              { id: 'others', label: 'Settled / Others' },
            ] as { id: QuickTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setQuickTab(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                quickTab === t.id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden max-h-80 overflow-y-auto">
          {partyRows.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              No matching contacts with valid phone numbers.
            </p>
          ) : (
            partyRows.map(({ party, phone, netBalance }) => {
              const isDueCustomer = party.roles.includes('customer') && netBalance > 0;
              const msg = isDueCustomer
                ? formatWhatsAppTemplate(templates.paymentReminder, {
                    business: businessName,
                    party: party.name,
                    due: formatNPR(netBalance, true),
                    signature,
                  })
                : formatWhatsAppTemplate(templates.ledgerStatement, {
                    business: businessName,
                    party: party.name,
                    balance:
                      Math.abs(netBalance) < 0.01
                        ? 'Settled (NPR 0)'
                        : `${formatNPR(Math.abs(netBalance), true)} ${netBalance > 0 ? 'Receivable (Dr)' : 'Payable (Cr)'}`,
                    signature,
                  });
              const waUrl = buildWhatsAppUrl(phone, msg, activeDraftConfig);
              return (
                <div
                  key={party.id}
                  className="px-3.5 py-2.5 flex items-center justify-between gap-3 bg-white dark:bg-slate-900"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {party.name}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {phone} ·{' '}
                      <span className="font-sans capitalize">
                        {party.roles.join(', ')}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-[11px] font-bold font-mono tabular-nums hidden sm:inline ${
                        netBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : netBalance < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {Math.abs(netBalance) < 0.01
                        ? 'Settled'
                        : `${formatNPR(Math.abs(netBalance))} ${netBalance > 0 ? 'Dr' : 'Cr'}`}
                    </span>
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        {isDueCustomer ? 'Remind' : 'Chat'}
                      </a>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Custom Message Templates */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Default WhatsApp Message Templates</h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Customize what gets pre-filled when tapping WhatsApp buttons on bills, parties, and reminders.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setTemplates({ ...DEFAULT_WHATSAPP_TEMPLATES })}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3 h-3" />
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {templateFields.map((f) => (
            <div key={f.key} className="space-y-1">
              <label className="text-xs font-semibold block">{f.title}</label>
              <textarea
                rows={4}
                value={templates[f.key]}
                onChange={(e) =>
                  setTemplates((prev) => ({ ...prev, [f.key]: e.target.value }))
                }
                className="w-full p-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs leading-relaxed"
              />
              <p className="text-[10px] text-slate-400 font-mono">{f.vars}</p>
            </div>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={() => handleLinkAndSave()}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving…' : 'Save Templates & Settings'}
          </button>
        </div>
      </div>
    </div>
  );
};

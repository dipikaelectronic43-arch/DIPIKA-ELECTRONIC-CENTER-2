import type { WhatsAppLinkConfig, WhatsAppTemplates } from '../types/business';

export interface PickedContact {
  name: string;
  phones: string[];
  email?: string;
}

interface NativeContactResult {
  name?: string[];
  tel?: string[];
  email?: string[];
}

interface ContactsManager {
  select: (
    properties: Array<'name' | 'tel' | 'email'>,
    options?: { multiple?: boolean }
  ) => Promise<NativeContactResult[]>;
}

interface CapacitorContactEntry {
  name?: { display?: string; given?: string; family?: string };
  phones?: Array<{ number?: string }>;
  emails?: Array<{ address?: string }>;
}

interface CapacitorContactsPlugin {
  requestPermissions: () => Promise<{ contacts: string }>;
  pickContact: (options: {
    projection: { name: boolean; phones: boolean; emails: boolean };
  }) => Promise<{ contact: CapacitorContactEntry }>;
  getContacts: (options: {
    projection: { name: boolean; phones: boolean; emails: boolean };
  }) => Promise<{ contacts: CapacitorContactEntry[] }>;
}

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  Plugins?: { Contacts?: CapacitorContactsPlugin };
}

/** Keep digits and leading '+' while trimming spaces/dashes/parentheses */
export function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus && digits ? `+${digits}` : digits;
}

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplates = {
  saleInvoice:
    'Hello {party}, here is your {label} {number} from {business}.\nDate: {date}\nTotal: {total}\nPaid: {paid}\nDue: {due}\n{signature}',
  paymentReminder:
    'Hello {party}, a gentle reminder from {business} regarding your pending balance of {due}.\nThank you for your business!\n{signature}',
  importBill:
    'Hello {party}, regarding Import Bill {number} with {business}.\nDate: {date}\nTotal: {total}\nDue: {due}\n{signature}',
  ledgerStatement:
    'Hello {party}, your current account balance with {business} is {balance}.\n{signature}',
};

export function resolveWhatsAppConfig(
  cfg?: Partial<WhatsAppLinkConfig> | null,
  businessName = 'Dipika Electronic Center'
): WhatsAppLinkConfig {
  return {
    enabled: !!cfg?.enabled && !!cfg?.linkedPhone?.trim(),
    linkedPhone: cfg?.linkedPhone || '',
    displayName: cfg?.displayName || businessName,
    defaultCountryCode: (cfg?.defaultCountryCode || '977').replace(/\D/g, '') || '977',
    launchMode: cfg?.launchMode === 'app' || cfg?.launchMode === 'web' ? cfg.launchMode : 'auto',
    signature: cfg?.signature !== undefined ? cfg.signature : `— ${businessName}`,
    verifiedAt: cfg?.verifiedAt || '',
    templates: {
      saleInvoice: cfg?.templates?.saleInvoice || DEFAULT_WHATSAPP_TEMPLATES.saleInvoice,
      paymentReminder: cfg?.templates?.paymentReminder || DEFAULT_WHATSAPP_TEMPLATES.paymentReminder,
      importBill: cfg?.templates?.importBill || DEFAULT_WHATSAPP_TEMPLATES.importBill,
      ledgerStatement: cfg?.templates?.ledgerStatement || DEFAULT_WHATSAPP_TEMPLATES.ledgerStatement,
    },
  };
}

export function formatWhatsAppTemplate(
  template: string,
  vars: Record<string, string>
): string {
  let out = template;
  for (const [k, v] of Object.entries(vars)) {
    out = out.replaceAll(`{${k}}`, v);
  }
  return out
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line, idx, arr) => !(line === '' && (idx === arr.length - 1 || arr[idx - 1] === '')))
    .join('\n')
    .trim();
}

export function formatWhatsAppDigits(rawPhone: string, defaultCountryCode = '977'): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  const cc = defaultCountryCode.replace(/\D/g, '') || '977';
  if (digits.length === 10 && !digits.startsWith(cc)) {
    return `${cc}${digits}`;
  }
  return digits;
}

let activeWhatsAppConfig: Partial<WhatsAppLinkConfig> | null = null;

export function setActiveWhatsAppConfig(cfg?: Partial<WhatsAppLinkConfig> | null): void {
  activeWhatsAppConfig = cfg || null;
}

export function getActiveWhatsAppConfig(): Partial<WhatsAppLinkConfig> | null {
  return activeWhatsAppConfig;
}

/**
 * Build a direct WhatsApp chat URL honoring the user's linked personal WhatsApp preferences
 * (default country code and preferred launcher: wa.me universal, personal app scheme, or WhatsApp Web).
 */
export function buildWhatsAppUrl(
  rawPhone: string,
  text?: string,
  config?: Partial<WhatsAppLinkConfig> | null
): string | null {
  const effective = config ?? activeWhatsAppConfig;
  const cc = effective?.defaultCountryCode || '977';
  const waPhone = formatWhatsAppDigits(rawPhone, cc);
  if (!waPhone) return null;

  const mode = effective?.launchMode || 'auto';
  const encodedText = text ? encodeURIComponent(text) : '';

  if (mode === 'web') {
    return `https://web.whatsapp.com/send?phone=${waPhone}${encodedText ? `&text=${encodedText}` : ''}`;
  }
  if (mode === 'app') {
    return `whatsapp://send?phone=${waPhone}${encodedText ? `&text=${encodedText}` : ''}`;
  }
  return `https://wa.me/${waPhone}${encodedText ? `?text=${encodedText}` : ''}`;
}

function getCapacitorContacts(): CapacitorContactsPlugin | null {
  if (typeof window === 'undefined') return null;
  const cap = (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor;
  if (cap?.isNativePlatform?.() && cap.Plugins?.Contacts) {
    return cap.Plugins.Contacts;
  }
  return null;
}

function mapCapacitorContact(entry: CapacitorContactEntry): PickedContact {
  const display =
    entry.name?.display ||
    [entry.name?.given, entry.name?.family].filter(Boolean).join(' ') ||
    '';
  const phones = Array.from(
    new Set((entry.phones || []).map((p) => normalizePhone(p.number || '')).filter(Boolean))
  );
  const email = entry.emails?.find((e) => e.address)?.address?.trim() || undefined;
  return {
    name: display.trim() || phones[0] || '',
    phones,
    email,
  };
}

export function isCapacitorContactsAvailable(): boolean {
  return getCapacitorContacts() !== null;
}

export function isWebContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { contacts?: ContactsManager };
  return typeof nav.contacts?.select === 'function';
}

export type DirectContactStatus =
  | { status: 'picked'; contact: PickedContact }
  | { status: 'cancelled' }
  | { status: 'denied' }
  | { status: 'unsupported' }
  | { status: 'restricted'; message: string };

/**
 * Directly pick a contact from the phone using:
 * 1) Native Capacitor Contacts plugin (inside the compiled Android/iOS APK)
 * 2) Web Contact Picker API (Android Chrome / Edge / installed Android PWA)
 */
export async function pickPhoneContactDirect(): Promise<DirectContactStatus> {
  const capPlugin = getCapacitorContacts();
  if (capPlugin) {
    try {
      const perm = await capPlugin.requestPermissions();
      if (perm.contacts !== 'granted') {
        return { status: 'denied' };
      }
      const res = await capPlugin.pickContact({
        projection: { name: true, phones: true, emails: true },
      });
      if (!res?.contact) return { status: 'cancelled' };
      return { status: 'picked', contact: mapCapacitorContact(res.contact) };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) return { status: 'cancelled' };
      return { status: 'restricted', message: msg || 'Unable to open phone contacts.' };
    }
  }

  if (isWebContactPickerSupported()) {
    try {
      const nav = navigator as Navigator & { contacts?: ContactsManager };
      const results = await nav.contacts!.select(['name', 'tel', 'email'], { multiple: false });
      if (!results || results.length === 0) return { status: 'cancelled' };
      const item = results[0];
      const phones = Array.from(
        new Set((item.tel || []).map(normalizePhone).filter(Boolean))
      );
      return {
        status: 'picked',
        contact: {
          name: (item.name?.[0] || '').trim(),
          phones,
          email: (item.email?.[0] || '').trim() || undefined,
        },
      };
    } catch (err) {
      const errName = (err as { name?: string })?.name;
      if (errName === 'AbortError') return { status: 'cancelled' };
      return {
        status: 'restricted',
        message: 'Direct phone contacts access was blocked by this browser window.',
      };
    }
  }

  return { status: 'unsupported' };
}

/**
 * Fetch the full native phone contact book inside the compiled Android/iOS APK.
 */
export async function loadAllNativePhoneContacts(): Promise<{
  status: 'ok' | 'denied' | 'unsupported';
  contacts: PickedContact[];
}> {
  const capPlugin = getCapacitorContacts();
  if (!capPlugin) return { status: 'unsupported', contacts: [] };
  const perm = await capPlugin.requestPermissions();
  if (perm.contacts !== 'granted') {
    return { status: 'denied', contacts: [] };
  }
  const res = await capPlugin.getContacts({
    projection: { name: true, phones: true, emails: true },
  });
  const mapped = (res?.contacts || [])
    .map(mapCapacitorContact)
    .filter((c) => c.phones.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { status: 'ok', contacts: mapped };
}

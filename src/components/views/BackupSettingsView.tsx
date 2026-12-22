import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  MessageCircle,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import { restoreFullBackup, saveSettings } from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import {
  compressImageToDataUrl,
  decryptBackupJson,
  downloadBlob,
  encryptBackupJson,
  PAYMENT_METHODS,
  sha256Hex,
} from '../../lib/utils';
import { AppRoute, BusinessDataState, TaxMode, ThemeMode } from '../../types/business';
import { PWAInstallButton } from '../ui/AuthScreen';
import { ContactPhoneInput } from '../ui/ContactPhoneInput';

export const BackupView: React.FC<{ uid: string; data: BusinessDataState; now: NepalNow }> = ({
  uid,
  data,
  now,
}) => {
  const [password, setPassword] = useState('');
  const [restorePass, setRestorePass] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const counts = {
    parties: data.parties.length,
    products: data.products.length,
    imports: data.imports.length,
    sales: data.sales.length,
    payments: data.payments.length,
    attachments: data.attachments.length,
    incomes: data.incomes.length,
    expenses: data.expenses.length,
  };

  const handleDownloadBackup = async () => {
    setBusy(true);
    setStatus(null);
    try {
      const payload = {
        app: 'Dipika Electronic Center — My Business Manager',
        version: 1,
        exportedAtAd: now.adIso,
        exportedAtBs: now.bsIso,
        data: {
          settings: data.settings,
          parties: data.parties,
          products: data.products,
          attachments: data.attachments,
          imports: data.imports,
          sales: data.sales,
          payments: data.payments,
          accounts: data.accounts,
          transfers: data.transfers,
          incomes: data.incomes,
          expenses: data.expenses,
          returns: data.returns,
          stockAdjustments: data.stockAdjustments,
        },
      };
      const rawJson = JSON.stringify(payload);
      const checksum = await sha256Hex(rawJson);
      const wrapped = JSON.stringify({ checksum, payload });
      const finalStr = password.trim() ? await encryptBackupJson(wrapped, password.trim()) : wrapped;
      const ext = password.trim() ? 'enc.json' : 'json';
      downloadBlob(
        new Blob([finalStr], { type: 'application/json' }),
        `DipikaBiz_Backup_${now.adIso}.${ext}`
      );
      setStatus(
        password.trim()
          ? `Encrypted backup downloaded (AES-256-GCM + SHA-256 verified).`
          : `Backup file downloaded with SHA-256 integrity checksum.`
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setStatus(null);
    try {
      const text = await file.text();
      const decrypted = await decryptBackupJson(text, restorePass.trim());
      const parsed = JSON.parse(decrypted);
      const payloadStr = JSON.stringify(parsed.payload);
      const check = await sha256Hex(payloadStr);
      if (parsed.checksum && check !== parsed.checksum) {
        setStatus('Backup integrity check failed (checksum mismatch). Restoration aborted.');
        return;
      }
      const d = parsed.payload?.data;
      if (!d) {
        setStatus('Invalid backup file format.');
        return;
      }
      const summaryMsg = `Restore backup from ${parsed.payload.exportedAtBs || ''} BS (${parsed.payload.exportedAtAd || ''})?\n\nContains: ${d.parties?.length || 0} parties, ${d.products?.length || 0} products, ${d.sales?.length || 0} sales, ${d.imports?.length || 0} imports, ${d.attachments?.length || 0} attachments.\n\nExisting IDs matching this backup will be updated.`;
      if (!window.confirm(summaryMsg)) return;
      const restored = await restoreFullBackup(uid, d);
      setStatus(`Successfully restored ${restored} records to your cloud database.`);
    } catch {
      setStatus('Could not decrypt or parse backup file. Check your password and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Backup & Restore
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          All business records sync automatically in real time to your private cloud database. Download encrypted recovery files anytime.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {Object.entries(counts).map(([k, v]) => (
          <div key={k} className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-slate-500 capitalize">{k}</p>
            <p className="text-lg font-bold font-mono tabular-nums mt-0.5">{v}</p>
          </div>
        ))}
      </div>

      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Download className="w-4 h-4 text-blue-600" />
          Download Backup Snapshot
        </h2>
        <p className="text-xs text-slate-500">
          Optional AES-256-GCM encryption password. Keep this password safe — it is never stored on any server.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            placeholder="Optional encryption password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="flex-1 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
          />
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadBackup}
            className="h-10 px-5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
          >
            {busy ? 'Preparing...' : 'Download Backup File'}
          </button>
        </div>
      </div>

      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <Upload className="w-4 h-4 text-emerald-600" />
          Restore from Backup File
        </h2>
        <p className="text-xs text-slate-500">
          Every backup is verified with a SHA-256 checksum and previewed with confirmation before restoring.
        </p>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="password"
            placeholder="Backup password (if encrypted)"
            value={restorePass}
            onChange={(e) => setRestorePass(e.target.value)}
            className="flex-1 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
          />
          <label className="h-10 px-5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center justify-center cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            Choose Backup File
            <input type="file" accept=".json,application/json" className="hidden" onChange={(e) => handleRestoreFile(e.target.files?.[0])} />
          </label>
        </div>
      </div>

      {status && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 text-xs text-blue-800 dark:text-blue-200 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {status}
        </div>
      )}
    </div>
  );
};

interface SettingsViewProps {
  uid: string;
  data: BusinessDataState;
  theme: ThemeMode;
  onToggleTheme: (next: ThemeMode) => void;
  onNavigate?: (route: AppRoute) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  uid,
  data,
  theme,
  onToggleTheme,
  onNavigate,
}) => {
  const s = data.settings;
  const [businessName, setBusinessName] = useState(s?.businessName || 'Dipika Electronic Center');
  const [address, setAddress] = useState(s?.address || '');
  const [phone, setPhone] = useState(s?.phone || '');
  const [email, setEmail] = useState(s?.email || '');
  const [panNumber, setPanNumber] = useState(s?.panNumber || '');
  const [vatNumber, setVatNumber] = useState(s?.vatNumber || '');
  const [invoicePrefix, setInvoicePrefix] = useState(s?.invoicePrefix || 'DEC');
  const [taxMode, setTaxMode] = useState<TaxMode>(s?.taxMode || 'pan');
  const [defaultTaxRate, setDefaultTaxRate] = useState(String(s?.defaultTaxRate ?? 13));
  const [defaultPaymentMethod, setDefaultPaymentMethod] = useState(s?.defaultPaymentMethod || 'Cash');
  const [allowNegativeStock, setAllowNegativeStock] = useState(!!s?.allowNegativeStock);
  const [logoDataUrl, setLogoDataUrl] = useState(s?.logoDataUrl || '');
  const [newPin, setNewPin] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const updates: Parameters<typeof saveSettings>[1] = {
      businessName: businessName.trim() || 'Dipika Electronic Center',
      address: address.trim(),
      phone: phone.trim(),
      email: email.trim(),
      panNumber: panNumber.trim(),
      vatNumber: vatNumber.trim(),
      invoicePrefix: invoicePrefix.trim().toUpperCase() || 'DEC',
      taxMode,
      defaultTaxRate: Number(defaultTaxRate) || 13,
      defaultPaymentMethod,
      allowNegativeStock,
      logoDataUrl,
      theme,
    };
    if (newPin.trim().length >= 4) {
      updates.pinHash = await sha256Hex(newPin.trim());
    }
    await saveSettings(uid, updates);
    setNewPin('');
    setSavedMsg('Settings saved. Existing historical invoices keep their original snapshots.');
    setTimeout(() => setSavedMsg(''), 4000);
  };

  const handleLogoUpload = async (file: File | undefined) => {
    if (!file) return;
    const url = await compressImageToDataUrl(file, 320, 0.8);
    setLogoDataUrl(url);
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Business Settings & Security
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Updating business info affects new invoices only and never alters historical saved bills.
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center overflow-hidden shrink-0">
            {logoDataUrl ? (
              <img src={logoDataUrl} alt="Logo" className="w-full h-full object-contain" />
            ) : (
              <span className="text-xs text-slate-400">Logo</span>
            )}
          </div>
          <div className="space-y-1">
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
              Upload Business Logo
              <input type="file" accept="image/*" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0])} />
            </label>
            {logoDataUrl && (
              <button type="button" onClick={() => setLogoDataUrl('')} className="block text-[11px] text-rose-500">Remove logo</button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold block mb-1">Business Name</label>
            <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
          </div>
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold block mb-1">Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Phone Number</label>
            <ContactPhoneInput
              value={phone}
              onChange={setPhone}
              parties={data.parties}
              placeholder="98XXXXXXXX"
              inputClassName="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm"
            />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Email</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">PAN Number</label>
            <input value={panNumber} onChange={(e) => setPanNumber(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">VAT Reg. Number (if registered)</label>
            <input value={vatNumber} onChange={(e) => setVatNumber(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Invoice Prefix</label>
            <input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm font-mono" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Default Invoice Template</label>
            <select value={taxMode} onChange={(e) => setTaxMode(e.target.value as TaxMode)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              <option value="pan">PAN Invoice (Not VAT)</option>
              <option value="vat">VAT Tax Invoice</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Default VAT Rate (%)</label>
            <input type="number" step="0.1" value={defaultTaxRate} onChange={(e) => setDefaultTaxRate(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm tabular-nums" />
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Default Payment Method</label>
            <select value={defaultPaymentMethod} onChange={(e) => setDefaultPaymentMethod(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs font-medium cursor-pointer">
          <input type="checkbox" checked={allowNegativeStock} onChange={(e) => setAllowNegativeStock(e.target.checked)} className="rounded" />
          Allow selling products below zero stock
        </label>

        {/* Theme & PIN */}
        <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="text-xs font-semibold block mb-1">Appearance Theme</label>
            <div className="flex gap-2">
              <button type="button" onClick={() => onToggleTheme('light')} className={`flex-1 h-10 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${theme === 'light' ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-300 dark:border-slate-700'}`}>
                <Sun className="w-4 h-4" /> Light
              </button>
              <button type="button" onClick={() => onToggleTheme('dark')} className={`flex-1 h-10 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 ${theme === 'dark' ? 'bg-blue-700 border-blue-700 text-white' : 'border-slate-300 dark:border-slate-700'}`}>
                <Moon className="w-4 h-4" /> Dark
              </button>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold mb-1 flex items-center gap-1">
              <Lock className="w-3.5 h-3.5" /> Set / Change App PIN (4–6 digits)
            </label>
            <div className="flex gap-2">
              <input type="password" inputMode="numeric" maxLength={6} placeholder={s?.pinHash ? 'PIN active — type to change' : 'Optional lock PIN'} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))} className="flex-1 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs font-mono" />
              {s?.pinHash && (
                <button type="button" onClick={() => saveSettings(uid, { pinHash: '' })} className="px-3 rounded-xl border border-rose-300 text-rose-600 text-xs font-semibold">
                  Clear
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedMsg ? <span className="text-xs text-emerald-600 font-semibold">{savedMsg}</span> : <span />}
          <button type="submit" className="px-6 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800">
            Save Settings
          </button>
        </div>
      </form>

      {/* Personal WhatsApp Link Card */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-emerald-600" />
            Personal WhatsApp Link
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {data.settings?.whatsappConfig?.enabled && data.settings.whatsappConfig.linkedPhone
              ? `Linked to ${data.settings.whatsappConfig.linkedPhone} (${data.settings.whatsappConfig.launchMode.toUpperCase()} mode).`
              : 'Not linked yet. Connect your personal WhatsApp number, launcher, and message templates.'}
          </p>
        </div>
        {onNavigate && (
          <button
            type="button"
            onClick={() => onNavigate('whatsapp')}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0"
          >
            {data.settings?.whatsappConfig?.enabled ? 'Manage WhatsApp' : 'Link WhatsApp'}
          </button>
        )}
      </div>

      {/* Mobile Install & Android APK Info */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold flex items-center gap-2">
            <Smartphone className="w-4 h-4 text-blue-600" />
            Install on Android & iPhone
          </h2>
          <PWAInstallButton compact />
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
          Install this app directly to your Android or iPhone Home Screen with offline support. For a standalone native Android Debug APK (<code>com.mybusiness.manager</code>), this repository includes a ready-to-run GitHub Actions workflow at <code>.github/workflows/build-android-apk.yml</code> that compiles <code>app-debug.apk</code> using Capacitor and Gradle.
        </p>
      </div>

      {/* Audit Log Trail */}
      <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <h2 className="text-sm font-bold flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          Immutable Accounting Audit Trail
        </h2>
        <div className="max-h-56 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {data.auditLogs.length === 0 ? (
            <p className="py-4 text-slate-500">No audit entries yet.</p>
          ) : (
            data.auditLogs.slice(0, 30).map((log) => (
              <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                <span>{log.summary}</span>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">{log.dateBs} BS</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

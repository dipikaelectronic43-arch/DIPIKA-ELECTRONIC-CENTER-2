import React, { useDeferredValue, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  MessageCircle,
  Pencil,
  Plus,
  Receipt,
  Search,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { computePartyLedger, PartyLedgerEntry } from '../../lib/accounting';
import {
  deleteImportBill,
  deleteParty,
  deletePayment,
  deleteReturn,
  deleteSalesInvoice,
  recordLinkedPayment,
  upsertParty,
} from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import { buildPartyStatementPdf } from '../../lib/pdfGenerator';
import { exportToExcel, formatNPR, normalizeText, PAYMENT_METHODS } from '../../lib/utils';
import { BusinessDataState, Party, PartyRole, SalesInvoice } from '../../types/business';
import { formatWhatsAppTemplate, resolveWhatsAppConfig } from '../../lib/contacts';
import { ContactPhoneInput } from '../ui/ContactPhoneInput';
import { DualDatePicker } from '../ui/DualDatePicker';
import { matchesTokens } from '../ui/GlobalSearch';
import { Modal } from '../ui/Modal';
import { SalesBillModal } from '../ui/SalesBillModal';
import { WhatsAppActionButton, WhatsAppHeaderLink } from '../ui/WhatsAppActionButton';

interface PartiesViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  initialMode?: 'all' | 'customer' | 'supplier';
  initialSearch?: string;
  searchNonce?: number;
  onOpenWhatsApp?: () => void;
  onPreviewInvoice?: (inv: SalesInvoice) => void;
}

const ALL_ROLES: { id: PartyRole; label: string }[] = [
  { id: 'customer', label: 'Customer' },
  { id: 'supplier', label: 'Seller / Supplier' },
  { id: 'importer', label: 'Importer' },
  { id: 'exporter', label: 'Exporter' },
  { id: 'other', label: 'Other' },
];

export const PartiesView: React.FC<PartiesViewProps> = ({
  uid,
  data,
  now,
  initialMode = 'all',
  initialSearch,
  searchNonce,
  onOpenWhatsApp,
  onPreviewInvoice,
}) => {
  const [roleFilter, setRoleFilter] = useState<'all' | 'customer' | 'supplier' | 'importer' | 'exporter'>(
    initialMode
  );
  const [search, setSearch] = useState(initialSearch || '');
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (searchNonce !== undefined && initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [searchNonce, initialSearch]);
  const [statusFilter, setStatusFilter] = useState<'all' | 'pending' | 'settled'>('all');
  const [selectedPartyId, setSelectedPartyId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Party | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Party | null>(null);
  const [ledgerDeleteTarget, setLedgerDeleteTarget] = useState<PartyLedgerEntry | null>(null);
  const [payParty, setPayParty] = useState<Party | null>(null);
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [saleCustomer, setSaleCustomer] = useState<Party | null>(null);
  const [savedNotice, setSavedNotice] = useState('');

  const selectedParty = useMemo(
    () => (selectedPartyId ? data.parties.find((p) => p.id === selectedPartyId) || null : null),
    [selectedPartyId, data.parties]
  );

  const openSaleForParty = (party: Party | null) => {
    setSaleCustomer(party);
    setSaleModalOpen(true);
  };

  useEffect(() => {
    if (!savedNotice) return;
    const t = setTimeout(() => setSavedNotice(''), 5000);
    return () => clearTimeout(t);
  }, [savedNotice]);

  // Party Form State
  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [altPhone, setAltPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [roles, setRoles] = useState<PartyRole[]>(initialMode === 'supplier' ? ['supplier'] : ['customer']);
  const [openingBalance, setOpeningBalance] = useState('0');
  const [openingType, setOpeningType] = useState<'receivable' | 'payable'>('receivable');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState('');

  // Quick Payment State
  const [payDir, setPayDir] = useState<'in' | 'out'>('in');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payAccountId, setPayAccountId] = useState('cash_main');
  const [payDateAd, setPayDateAd] = useState(now.adIso);
  const [payDateBs, setPayDateBs] = useState(now.bsIso);
  const [payNotes, setPayNotes] = useState('');

  const partyStats = useMemo(() => {
    return data.parties.map((p) => {
      const led = computePartyLedger(p, data);
      return { party: p, ...led };
    });
  }, [data]);

  const filtered = useMemo(() => {
    const q = normalizeText(deferredSearch);
    return partyStats.filter((item) => {
      const p = item.party;
      if (roleFilter === 'customer' && !p.roles.includes('customer')) return false;
      if (roleFilter === 'supplier' && !p.roles.includes('supplier') && !p.roles.includes('importer')) return false;
      if (roleFilter === 'importer' && !p.roles.includes('importer')) return false;
      if (roleFilter === 'exporter' && !p.roles.includes('exporter')) return false;
      if (statusFilter === 'pending' && Math.abs(item.netBalance) < 0.01) return false;
      if (statusFilter === 'settled' && Math.abs(item.netBalance) >= 0.01) return false;
      if (q) {
        const hay = `${p.name} ${p.contactPerson || ''} ${p.phone} ${p.altPhone || ''} ${p.panNumber} ${p.email} ${p.address} ${p.roles.join(' ')}`;
        if (!matchesTokens(hay, q)) return false;
      }
      return true;
    });
  }, [partyStats, roleFilter, statusFilter, deferredSearch]);

  const isCustomerMode = roleFilter === 'customer';
  const isSupplierMode = roleFilter === 'supplier';
  const isImporterMode = roleFilter === 'importer';
  const isBuySideMode = isSupplierMode || isImporterMode;

  const summary = useMemo(() => {
    const totalCount = filtered.length;
    const totalSales = filtered.reduce((s, i) => s + i.totalSales, 0);
    const totalReceived = filtered.reduce((s, i) => s + i.totalReceived, 0);
    const totalReceivables = filtered.reduce((s, i) => s + i.receivableBalance, 0);
    const totalPurchases = filtered.reduce((s, i) => s + i.totalPurchases, 0);
    const totalPaid = filtered.reduce((s, i) => s + i.totalPaid, 0);
    const totalPayables = filtered.reduce((s, i) => s + i.payableBalance, 0);
    const pendingCount = filtered.filter((i) => Math.abs(i.netBalance) > 0.01).length;
    return {
      totalCount,
      totalSales,
      totalReceived,
      totalReceivables,
      totalPurchases,
      totalPaid,
      totalPayables,
      pendingCount,
      settledCount: totalCount - pendingCount,
    };
  }, [filtered]);

  const chartData = useMemo(() => {
    return filtered
      .map((item) => ({
        name: item.party.name.slice(0, 14),
        amount: isBuySideMode ? item.totalPurchases : item.totalSales || item.totalPurchases,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [filtered, isBuySideMode]);

  const openAdd = (defaultRole: PartyRole = 'customer') => {
    setEditing(null);
    setName('');
    setContactPerson('');
    setPhone('');
    setAltPhone('');
    setEmail('');
    setAddress('');
    setPanNumber('');
    setRoles([defaultRole]);
    setOpeningBalance('0');
    setOpeningType(defaultRole === 'supplier' || defaultRole === 'importer' ? 'payable' : 'receivable');
    setNotes('');
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (p: Party) => {
    setEditing(p);
    setName(p.name);
    setContactPerson(p.contactPerson || '');
    setPhone(p.phone || '');
    setAltPhone(p.altPhone || '');
    setEmail(p.email || '');
    setAddress(p.address || '');
    setPanNumber(p.panNumber || '');
    setRoles(p.roles.length ? p.roles : ['customer']);
    setOpeningBalance(String(p.openingBalance || 0));
    setOpeningType(p.openingType || 'receivable');
    setNotes(p.notes || '');
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setFormError('Party name is required.');
      return;
    }
    if (roles.length === 0) {
      setFormError('Select at least one party type.');
      return;
    }
    // Duplicate prevention
    const dup = data.parties.find((p) => {
      if (editing && p.id === editing.id) return false;
      const sameName = normalizeText(p.name) === normalizeText(cleanName);
      const samePhone = phone.trim() && p.phone.trim() && p.phone.trim() === phone.trim();
      const samePan = panNumber.trim() && p.panNumber.trim() && p.panNumber.trim() === panNumber.trim();
      return sameName || samePhone || samePan;
    });
    if (dup) {
      setFormError(`Duplicate detected: "${dup.name}" already uses this name, phone, or PAN.`);
      return;
    }

    await upsertParty(
      uid,
      {
        name: cleanName,
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        altPhone: altPhone.trim(),
        email: email.trim(),
        address: address.trim(),
        panNumber: panNumber.trim(),
        roles,
        openingBalance: Math.max(0, Number(openingBalance) || 0),
        openingType,
        notes: notes.trim(),
      },
      editing?.id
    );
    setShowForm(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteParty(uid, deleteTarget.id, deleteTarget.name, data);
    if (selectedPartyId === deleteTarget.id) setSelectedPartyId(null);
    setDeleteTarget(null);
  };

  const handleConfirmLedgerEntryDelete = async () => {
    if (!ledgerDeleteTarget) return;
    const entry = ledgerDeleteTarget;
    if (entry.type === 'sale') {
      const saleId = entry.id.replace(/^sale-/, '');
      const sale = data.sales.find((s) => s.id === saleId);
      if (sale) {
        await deleteSalesInvoice(uid, sale, data.products, data.payments, data.returns, data.attachments);
      }
    } else if (entry.type === 'import') {
      const impId = entry.id.replace(/^import-/, '');
      const imp = data.imports.find((i) => i.id === impId);
      if (imp) {
        await deleteImportBill(uid, imp, data.products, data.payments, data.returns, data.attachments);
      }
    } else if (entry.type === 'payment_in' || entry.type === 'payment_out') {
      const payId = entry.id.replace(/^pay-/, '');
      const pay = data.payments.find((p) => p.id === payId);
      if (pay) {
        await deletePayment(uid, pay, data.sales, data.imports, data.attachments);
      }
    } else if (entry.type === 'sales_return' || entry.type === 'purchase_return') {
      const retId = entry.id.replace(/^ret-/, '');
      const ret = data.returns.find((r) => r.id === retId);
      if (ret) {
        await deleteReturn(uid, ret, data.products);
      }
    }
    setLedgerDeleteTarget(null);
  };

  const handleQuickPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payParty) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    await recordLinkedPayment(uid, {
      direction: payDir,
      partyId: payParty.id,
      partyName: payParty.name,
      refType: 'other',
      refId: '',
      refNumber: payDir === 'in' ? 'RCT' : 'PMT',
      accountId: payAccountId || data.accounts[0]?.id || 'cash_main',
      method: payMethod,
      amount: amt,
      dateAd: payDateAd,
      dateBs: payDateBs,
      notes: payNotes.trim(),
    });
    setPayParty(null);
    setPayAmount('');
    setPayNotes('');
  };

  const activeLedger = selectedParty ? computePartyLedger(selectedParty, data) : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isCustomerMode
              ? 'Customer Dashboard'
              : isSupplierMode
              ? 'Seller / Supplier Dashboard'
              : isImporterMode
              ? 'Importer Directory'
              : 'Customers, Sellers & Importers'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Add, edit, or delete customers, sellers (suppliers), and importers in one centralized ledger directory.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <WhatsAppHeaderLink
            whatsappConfig={data.settings?.whatsappConfig}
            onClick={onOpenWhatsApp}
          />
          {(isCustomerMode || roleFilter === 'exporter' || roleFilter === 'all') && (
            <button
              type="button"
              onClick={() => openSaleForParty(null)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 transition-colors"
            >
              <Receipt className="w-3.5 h-3.5" />
              New Sales Bill
            </button>
          )}
          {roleFilter === 'all' ? (
            <>
              <button
                type="button"
                onClick={() => openAdd('customer')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Customer
              </button>
              <button
                type="button"
                onClick={() => openAdd('supplier')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90 transition-opacity"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Seller
              </button>
              <button
                type="button"
                onClick={() => openAdd('importer')}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-blue-700 text-blue-700 dark:border-blue-400 dark:text-blue-400 text-xs font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Importer
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() =>
                openAdd(isSupplierMode ? 'supplier' : isImporterMode ? 'importer' : roleFilter === 'exporter' ? 'exporter' : 'customer')
              }
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Add {isCustomerMode ? 'Customer' : isSupplierMode ? 'Seller' : isImporterMode ? 'Importer' : 'Exporter'}
            </button>
          )}
        </div>
      </div>

      {savedNotice && (
        <div className="px-4 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs font-medium text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-2">
          <span>{savedNotice}</span>
          <button
            type="button"
            onClick={() => setSavedNotice('')}
            className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Role Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto no-scrollbar">
          {(
            [
              ['all', 'All Parties'],
              ['customer', 'Customers'],
              ['supplier', 'Sellers / Suppliers'],
              ['importer', 'Importers'],
              ['exporter', 'Exporters'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setRoleFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                roleFilter === id
                  ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search name, phone, PAN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-9 pr-3 w-52 sm:w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500/40"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'pending' | 'settled')}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All Status</option>
            <option value="pending">Pending Due</option>
            <option value="settled">Fully Settled</option>
          </select>
        </div>
      </div>

      {/* Independent Customer / Seller / Importer KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500">
            Total {isCustomerMode ? 'Customers' : isSupplierMode ? 'Sellers' : isImporterMode ? 'Importers' : 'Parties'}
          </p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums">{summary.totalCount}</p>
        </div>
        {isBuySideMode ? (
          <>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Total Purchases</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums">{formatNPR(summary.totalPurchases)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Amount Paid</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatNPR(summary.totalPaid)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Outstanding Payables (Cr)</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">{formatNPR(summary.totalPayables)} Cr</p>
            </div>
          </>
        ) : (
          <>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Total Sales</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-blue-700 dark:text-blue-400">{formatNPR(summary.totalSales)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Amount Received</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatNPR(summary.totalReceived)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <p className="text-[11px] text-slate-500">Outstanding Receivables (Dr)</p>
              <p className="mt-1 text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">{formatNPR(summary.totalReceivables)} Dr</p>
            </div>
          </>
        )}
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] text-slate-500">Pending / Settled</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums">
            {summary.pendingCount} / {summary.settledCount}
          </p>
        </div>
      </div>

      {/* Party-wise Chart */}
      {chartData.some((d) => d.amount > 0) && (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
            {isBuySideMode ? `${isImporterMode ? 'Importer' : 'Seller / Supplier'}-Wise Purchases` : 'Customer-Wise Sales'}
          </h2>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 5, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip formatter={(v) => formatNPR(Number(v || 0))} />
                <Bar dataKey="amount" fill="#1D4ED8" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Party List Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No parties found. Add your first customer or supplier to track ledgers and invoices.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => {
              const p = item.party;
              return (
                <div
                  key={p.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedPartyId(p.id)}
                    className="min-w-0 text-left flex-1"
                  >
                    <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{p.name}</p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {p.roles.map((r) => (r === 'supplier' ? 'Seller/Supplier' : r.charAt(0).toUpperCase() + r.slice(1))).join(', ')}
                      {p.phone ? ` · ${p.phone}` : ''}
                      {p.panNumber ? ` · PAN ${p.panNumber}` : ''}
                    </p>
                  </button>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="text-right">
                      <p className={`text-sm font-bold font-mono tabular-nums ${
                        item.netBalance > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : item.netBalance < 0
                          ? 'text-rose-700 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {item.netBalance === 0
                          ? 'Settled'
                          : `${formatNPR(Math.abs(item.netBalance))} ${item.netBalance > 0 ? 'Dr' : 'Cr'}`}
                      </p>
                      <p className={`text-[11px] font-medium ${
                        item.netBalance > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : item.netBalance < 0
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500'
                      }`}>
                        {item.netBalance > 0 ? 'To receive (Dr)' : item.netBalance < 0 ? 'To pay (Cr)' : 'Balanced'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {(() => {
                        const bizName = data.settings?.businessName || 'Dipika Electronic Center';
                        const waCfg = resolveWhatsAppConfig(data.settings?.whatsappConfig, bizName);
                        const isDueCust = p.roles.includes('customer') && item.netBalance > 0;
                        const text = isDueCust
                          ? formatWhatsAppTemplate(waCfg.templates.paymentReminder, {
                              business: bizName,
                              party: p.name,
                              due: formatNPR(item.netBalance, true),
                              signature: waCfg.signature,
                            })
                          : formatWhatsAppTemplate(waCfg.templates.ledgerStatement, {
                              business: bizName,
                              party: p.name,
                              balance:
                                Math.abs(item.netBalance) < 0.01
                                  ? 'Settled (NPR 0)'
                                  : `${formatNPR(Math.abs(item.netBalance), true)} ${item.netBalance > 0 ? 'Receivable (Dr)' : 'Payable (Cr)'}`,
                              signature: waCfg.signature,
                            });
                        return (
                          <WhatsAppActionButton
                            name={p.name}
                            phone={p.phone || p.altPhone || ''}
                            message={text}
                            whatsappConfig={data.settings?.whatsappConfig}
                            businessName={bizName}
                            onOpenWhatsApp={onOpenWhatsApp}
                            onAddPhone={() => openEdit(p)}
                          />
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => openSaleForParty(p)}
                        title={`Create Sales Bill for ${p.name}`}
                        aria-label={`Create sales bill for ${p.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Receipt className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Sales Bill</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPayParty(p);
                          setPayDir(item.netBalance >= 0 ? 'in' : 'out');
                          setPayAmount(Math.abs(item.netBalance) > 0 ? String(Math.abs(item.netBalance)) : '');
                          setPayAccountId(data.accounts[0]?.id || 'cash_main');
                        }}
                        title="Record Payment"
                        className="p-2 rounded-lg text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                      >
                        <Wallet className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        title="Edit"
                        aria-label={`Edit ${p.name}`}
                        className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-700"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        title="Delete"
                        aria-label={`Delete ${p.name}`}
                        className="p-2 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Individual Party Ledger Modal */}
      <Modal
        open={!!selectedParty && !!activeLedger}
        onClose={() => setSelectedPartyId(null)}
        title={selectedParty ? `${selectedParty.name} — Account Ledger` : ''}
        subtitle={
          selectedParty
            ? `${selectedParty.phone || 'No phone'} · ${selectedParty.address || 'No address'} · PAN: ${selectedParty.panNumber || '-'}`
            : ''
        }
        maxWidthClass="max-w-4xl"
        footer={
          selectedParty && activeLedger ? (
            <div className="flex flex-wrap gap-2 justify-between">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    buildPartyStatementPdf(
                      data.settings?.businessName || 'Dipika Electronic Center',
                      selectedParty,
                      activeLedger.entries,
                      `Net Balance: ${formatNPR(Math.abs(activeLedger.netBalance))} ${activeLedger.netBalance >= 0 ? 'Receivable (Dr)' : 'Payable (Cr)'}`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF Statement
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportToExcel(
                      activeLedger.entries.map((e) => ({
                        'Date (AD)': e.dateAd === '0000-01-01' ? 'Opening' : e.dateAd,
                        'Date (BS)': e.dateBs,
                        'Ref No.': e.refNumber,
                        Particulars: e.particulars,
                        Debit: e.debit,
                        Credit: e.credit,
                        'Running Balance': e.runningBalance,
                      })),
                      'Ledger',
                      `Statement_${selectedParty.name.replace(/\s+/g, '_')}.xlsx`
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Excel
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => openSaleForParty(selectedParty)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  New Sales Bill
                </button>
                {(() => {
                  const bizName = data.settings?.businessName || 'Dipika Electronic Center';
                  const waCfg = resolveWhatsAppConfig(data.settings?.whatsappConfig, bizName);
                  const text = formatWhatsAppTemplate(waCfg.templates.ledgerStatement, {
                    business: bizName,
                    party: selectedParty.name,
                    balance: `${formatNPR(Math.abs(activeLedger.netBalance), true)} ${activeLedger.netBalance >= 0 ? 'Receivable (Dr)' : 'Payable (Cr)'}`,
                    signature: waCfg.signature,
                  });
                  return (
                    <WhatsAppActionButton
                      name={selectedParty.name}
                      phone={selectedParty.phone || selectedParty.altPhone || ''}
                      message={text}
                      whatsappConfig={data.settings?.whatsappConfig}
                      businessName={bizName}
                      onOpenWhatsApp={() => {
                        setSelectedPartyId(null);
                        onOpenWhatsApp?.();
                      }}
                      onAddPhone={() => {
                        const p = selectedParty;
                        setSelectedPartyId(null);
                        openEdit(p);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0"
                    />
                  );
                })()}
                <button
                  type="button"
                  onClick={() => {
                    const p = selectedParty;
                    setSelectedPartyId(null);
                    openEdit(p);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(selectedParty)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedPartyId(null)}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300"
                >
                  Close
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {activeLedger && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Total Sales</p>
                <p className="font-bold font-mono tabular-nums mt-0.5">{formatNPR(activeLedger.totalSales)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Total Purchases</p>
                <p className="font-bold font-mono tabular-nums mt-0.5">{formatNPR(activeLedger.totalPurchases)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Customer-Wise Profit</p>
                <p className="font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {formatNPR(activeLedger.customerProfit)}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Current Balance</p>
                <p className={`font-bold font-mono tabular-nums mt-0.5 ${
                  activeLedger.netBalance > 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : activeLedger.netBalance < 0
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}>
                  {Math.abs(activeLedger.netBalance) < 0.01
                    ? 'Settled'
                    : `${formatNPR(Math.abs(activeLedger.netBalance))} ${activeLedger.netBalance > 0 ? 'Dr' : 'Cr'}`}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
                  <tr className="text-left">
                    <th className="py-2.5 px-3">Date (AD / BS)</th>
                    <th className="py-2.5 px-3">Ref</th>
                    <th className="py-2.5 px-3">Particulars</th>
                    <th className="py-2.5 px-3 text-right">Debit</th>
                    <th className="py-2.5 px-3 text-right">Credit</th>
                    <th className="py-2.5 px-3 text-right">Running Bal.</th>
                    <th className="py-2.5 px-3 text-center w-12">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {activeLedger.entries.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No transactions recorded for this party yet.
                      </td>
                    </tr>
                  ) : (
                    activeLedger.entries.map((e) => (
                      <tr key={e.id}>
                        <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                          <div>{e.dateAd === '0000-01-01' ? 'Opening' : e.dateAd}</div>
                          <div className="text-[10px] text-slate-500">{e.dateBs}</div>
                        </td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap">{e.refNumber}</td>
                        <td className="py-2 px-3">{e.particulars}</td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${e.debit > 0 ? 'font-semibold text-emerald-700 dark:text-emerald-400' : 'text-slate-400'}`}>
                          {e.debit > 0 ? `${formatNPR(e.debit)} Dr` : '-'}
                        </td>
                        <td className={`py-2 px-3 text-right font-mono tabular-nums whitespace-nowrap ${e.credit > 0 ? 'font-semibold text-rose-700 dark:text-rose-400' : 'text-slate-400'}`}>
                          {e.credit > 0 ? `${formatNPR(e.credit)} Cr` : '-'}
                        </td>
                        <td className={`py-2 px-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          e.runningBalance > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : e.runningBalance < 0
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          {Math.abs(e.runningBalance) < 0.01
                            ? 'Settled'
                            : `${formatNPR(Math.abs(e.runningBalance))} ${e.runningBalance > 0 ? 'Dr' : 'Cr'}`}
                        </td>
                        <td className="py-2 px-2 text-center">
                          {e.type !== 'opening' ? (
                            <button
                              type="button"
                              onClick={() => setLedgerDeleteTarget(e)}
                              title="Delete from All Ledgers"
                              aria-label={`Delete ${e.refNumber}`}
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Party Modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? 'Edit Party' : 'Add New Party'}
        subtitle="Duplicate names, phone numbers, and PAN numbers are automatically prevented"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold">Party Roles</label>
            <div className="flex flex-wrap gap-2">
              {ALL_ROLES.map((r) => {
                const active = roles.includes(r.id);
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() =>
                      setRoles((prev) =>
                        prev.includes(r.id) ? prev.filter((x) => x !== r.id) : [...prev, r.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      active
                        ? 'bg-blue-700 border-blue-700 text-white'
                        : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {r.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Party / Business Name *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Contact Person</label>
              <input value={contactPerson} onChange={(e) => setContactPerson(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Phone Number</label>
              <ContactPhoneInput
                value={phone}
                onChange={setPhone}
                parties={data.parties}
                placeholder="98XXXXXXXX"
                onSelectContact={(c) => {
                  if (!name.trim() && c.name) setName(c.name);
                  if (!email.trim() && c.email) setEmail(c.email);
                }}
              />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Alternative Phone</label>
              <ContactPhoneInput
                value={altPhone}
                onChange={setAltPhone}
                parties={data.parties}
                placeholder="Optional alternative number"
                ariaLabel="Alternative phone number"
              />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Email Address</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">PAN Number</label>
              <input value={panNumber} onChange={(e) => setPanNumber(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold block mb-1">Address</label>
              <input value={address} onChange={(e) => setAddress(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Opening Balance (NPR)</label>
              <input type="number" min="0" step="0.01" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Opening Balance Type</label>
              <select value={openingType} onChange={(e) => setOpeningType(e.target.value as 'receivable' | 'payable')} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm">
                <option value="receivable">Receivable (They owe us)</option>
                <option value="payable">Payable (We owe them)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold block mb-1">Notes</label>
              <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Cancel
            </button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800">
              {editing ? 'Update Party' : 'Save Party'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Record Payment Modal */}
      <Modal
        open={!!payParty}
        onClose={() => setPayParty(null)}
        title={`Record Payment — ${payParty?.name || ''}`}
        subtitle="Automatically updates party ledger and cash/bank balance"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleQuickPay} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setPayDir('in')} className={`py-2 rounded-xl text-xs font-semibold border ${payDir === 'in' ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 dark:border-slate-700'}`}>
              Payment Received
            </button>
            <button type="button" onClick={() => setPayDir('out')} className={`py-2 rounded-xl text-xs font-semibold border ${payDir === 'out' ? 'bg-rose-600 border-rose-600 text-white' : 'border-slate-300 dark:border-slate-700'}`}>
              Payment Made
            </button>
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Amount (NPR) *</label>
            <input type="number" required min="0.01" step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
          </div>
          <DualDatePicker dateAd={payDateAd} dateBs={payDateBs} onChange={(a, b) => { setPayDateAd(a); setPayDateBs(b); }} />
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-semibold block mb-1">Method</label>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="w-full h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Account</label>
              <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className="w-full h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold block mb-1">Notes</label>
            <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          </div>
          <button type="submit" className="w-full h-10 rounded-xl bg-blue-700 text-white text-sm font-semibold hover:bg-blue-800">
            Save Payment
          </button>
        </form>
      </Modal>

      {/* Delete Party Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Party"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete <strong>{deleteTarget?.name}</strong> (
            {deleteTarget?.roles
              .map((r) => (r === 'supplier' ? 'Seller/Supplier' : r.charAt(0).toUpperCase() + r.slice(1)))
              .join(', ')}
            )? This will completely remove this party and <strong>all</strong> of their linked sales invoices, import bills, payments, returns, and bill attachments from every ledger (Dashboard, Cash &amp; Bank, Reports &amp; Inventory stock).
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Delete From All Ledgers
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Individual Ledger Entry Confirmation Modal */}
      <Modal
        open={!!ledgerDeleteTarget}
        onClose={() => setLedgerDeleteTarget(null)}
        title="Delete Entry From All Ledgers"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete <strong>{ledgerDeleteTarget?.particulars}</strong> ({ledgerDeleteTarget?.refNumber})?
            It will be removed completely from the Party Ledger, Sales/Imports, Cash &amp; Bank, Dashboard, and Financial Reports, with stock and bill balances automatically updated.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLedgerDeleteTarget(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmLedgerEntryDelete}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Delete Completely
            </button>
          </div>
        </div>
      </Modal>

      {/* Direct Customer Sales Bill Entry Modal */}
      <SalesBillModal
        open={saleModalOpen}
        uid={uid}
        data={data}
        now={now}
        initialCustomer={saleCustomer}
        defaultSaleType={roleFilter === 'exporter' ? 'export' : 'sale'}
        onClose={() => {
          setSaleModalOpen(false);
          setSaleCustomer(null);
        }}
        onSaved={(inv, meta) => {
          if (meta.partyCreated) {
            setSavedNotice(
              `Sales bill ${inv.invoiceNumber} saved and "${meta.partyName}" was saved for future sales & purchases.`
            );
          } else if (meta.partyUpdated) {
            setSavedNotice(
              `Sales bill ${inv.invoiceNumber} saved and "${meta.partyName}" contact details were updated.`
            );
          } else {
            setSavedNotice(`Sales bill ${inv.invoiceNumber} saved to ${meta.partyName}'s ledger.`);
          }
          onPreviewInvoice?.(inv);
        }}
      />
    </div>
  );
};

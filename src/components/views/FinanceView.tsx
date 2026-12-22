import React, { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Building2,
  FileSpreadsheet,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import { computeAccountBalances } from '../../lib/accounting';
import {
  deleteExpense,
  deleteIncome,
  recordTransfer,
  saveSettings,
  upsertAccount,
  upsertExpense,
  upsertIncome,
} from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  exportToExcel,
  formatNPR,
  PAYMENT_METHODS,
} from '../../lib/utils';
import { BusinessDataState } from '../../types/business';
import { DualDatePicker } from '../ui/DualDatePicker';
import { Modal } from '../ui/Modal';

interface IncomeExpenseProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  mode: 'income' | 'expenses';
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
}

export const IncomeExpenseView: React.FC<IncomeExpenseProps> = ({
  uid,
  data,
  now,
  mode,
  autoOpenNew,
  onAutoOpenHandled,
}) => {
  const isIncome = mode === 'income';
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [showForm, setShowForm] = useState(!!autoOpenNew);
  const [newCustomCat, setNewCustomCat] = useState('');

  React.useEffect(() => {
    if (autoOpenNew) {
      setShowForm(true);
      onAutoOpenHandled?.();
    }
  }, [autoOpenNew, onAutoOpenHandled]);

  const categories = useMemo(() => {
    const base = isIncome ? DEFAULT_INCOME_CATEGORIES : DEFAULT_EXPENSE_CATEGORIES;
    const custom = isIncome
      ? data.settings?.customIncomeCategories || []
      : data.settings?.customExpenseCategories || [];
    return Array.from(new Set([...base, ...custom]));
  }, [isIncome, data.settings]);

  const [category, setCategory] = useState(categories[0]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [partyName, setPartyName] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [dateAd, setDateAd] = useState(now.adIso);
  const [dateBs, setDateBs] = useState(now.bsIso);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id || 'cash_main');
  const [notes, setNotes] = useState('');

  const list = isIncome ? data.incomes : data.expenses;
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...list]
      .sort((a, b) => b.dateAd.localeCompare(a.dateAd))
      .filter((e) => {
        if (catFilter !== 'all' && e.category !== catFilter) return false;
        if (q && !`${e.description} ${e.category} ${e.partyName}`.toLowerCase().includes(q)) return false;
        return true;
      });
  }, [list, search, catFilter]);

  const total = filtered.reduce((s, e) => s + e.amount, 0);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount);
    if (!amt || amt <= 0 || !description.trim()) return;
    if (isIncome) {
      await upsertIncome(uid, {
        category,
        description: description.trim(),
        amount: amt,
        partyName: partyName.trim(),
        dateAd,
        dateBs,
        paymentMethod,
        accountId: accountId || data.accounts[0]?.id || 'cash_main',
        notes: notes.trim(),
      });
    } else {
      await upsertExpense(uid, {
        category,
        description: description.trim(),
        amount: amt,
        partyName: partyName.trim(),
        billNumber: billNumber.trim(),
        dateAd,
        dateBs,
        paymentMethod,
        accountId: accountId || data.accounts[0]?.id || 'cash_main',
        notes: notes.trim(),
      });
    }
    setShowForm(false);
    setDescription('');
    setAmount('');
    setPartyName('');
    setBillNumber('');
    setNotes('');
  };

  const handleAddCategory = async () => {
    const c = newCustomCat.trim();
    if (!c) return;
    if (isIncome) {
      const next = Array.from(new Set([...(data.settings?.customIncomeCategories || []), c]));
      await saveSettings(uid, { customIncomeCategories: next });
    } else {
      const next = Array.from(new Set([...(data.settings?.customExpenseCategories || []), c]));
      await saveSettings(uid, { customExpenseCategories: next });
    }
    setCategory(c);
    setNewCustomCat('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {isIncome ? 'Income Management' : 'Expense Management'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {isIncome
              ? 'Customer invoice payments are tracked separately so revenue is never double-counted.'
              : 'Import freight/customs already capitalized into stock are excluded from operating expenses.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              exportToExcel(
                filtered.map((r) => ({
                  Category: r.category,
                  Description: r.description,
                  Amount: r.amount,
                  Party: r.partyName,
                  'Date (AD)': r.dateAd,
                  'Date (BS)': r.dateBs,
                  Method: r.paymentMethod,
                })),
                isIncome ? 'Income' : 'Expenses',
                isIncome ? 'Income_Report.xlsx' : 'Expense_Report.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export
          </button>
          <button
            type="button"
            onClick={() => {
              setCategory(categories[0]);
              setAccountId(data.accounts[0]?.id || 'cash_main');
              setShowForm(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" />
            Add {isIncome ? 'Income' : 'Expense'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <input
            type="search"
            placeholder="Search description, party..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          />
          <select value={catFilter} onChange={(e) => setCatFilter(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
            <option value="all">All Categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <p className={`text-sm font-bold font-mono tabular-nums ${isIncome ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
          Total: {formatNPR(total, true)}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">No {isIncome ? 'income' : 'expense'} entries recorded yet.</div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((item) => (
              <div key={item.id} className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">{item.description}</p>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {item.category} · {item.dateBs} BS ({item.dateAd})
                    {item.partyName ? ` · ${item.partyName}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className={`text-sm font-bold font-mono tabular-nums ${isIncome ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400'}`}>
                    {isIncome ? '+' : '-'}{formatNPR(item.amount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Delete "${item.description}"?`)) {
                        if (isIncome) deleteIncome(uid, item.id);
                        else deleteExpense(uid, item.id);
                      }
                    }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Modal open={showForm} onClose={() => setShowForm(false)} title={isIncome ? 'Add Operating Income' : 'Add Operating Expense'} maxWidthClass="max-w-lg">
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="text-xs font-semibold block mb-1">Category</label>
            <div className="flex gap-2">
              <select value={category} onChange={(e) => setCategory(e.target.value)} className="flex-1 h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={newCustomCat} onChange={(e) => setNewCustomCat(e.target.value)} placeholder="+ New" className="w-24 h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
              <button type="button" onClick={handleAddCategory} className="px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">Add</button>
            </div>
          </div>
          <input required placeholder="Description *" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          <div className="grid grid-cols-2 gap-2.5">
            <input type="number" required min="0.01" step="0.01" placeholder="Amount (NPR) *" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            <input placeholder="Party Name (optional)" value={partyName} onChange={(e) => setPartyName(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          </div>
          {!isIncome && (
            <input placeholder="Bill / Receipt Number (optional)" value={billNumber} onChange={(e) => setBillNumber(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono" />
          )}
          <DualDatePicker dateAd={dateAd} dateBs={dateBs} onChange={(a, b) => { setDateAd(a); setDateBs(b); }} />
          <div className="grid grid-cols-2 gap-2">
            <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <input placeholder="Notes..." value={notes} onChange={(e) => setNotes(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          <button type="submit" className="w-full h-10 rounded-xl bg-blue-700 text-white text-sm font-semibold">
            Save {isIncome ? 'Income' : 'Expense'}
          </button>
        </form>
      </Modal>
    </div>
  );
};

export const CashBankView: React.FC<{ uid: string; data: BusinessDataState; now: NepalNow }> = ({
  uid,
  data,
  now,
}) => {
  const balances = useMemo(() => computeAccountBalances(data), [data]);
  const totalCash = balances.filter((a) => a.type === 'cash').reduce((s, a) => s + a.currentBalance, 0);
  const totalBank = balances.filter((a) => a.type === 'bank').reduce((s, a) => s + a.currentBalance, 0);

  const [showAdd, setShowAdd] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);

  const [name, setName] = useState('');
  const [type, setType] = useState<'cash' | 'bank'>('bank');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [openingBalance, setOpeningBalance] = useState('0');

  const [fromId, setFromId] = useState(data.accounts[0]?.id || 'cash_main');
  const [toId, setToId] = useState(data.accounts[1]?.id || '');
  const [trAmount, setTrAmount] = useState('');
  const [trDateAd, setTrDateAd] = useState(now.adIso);
  const [trDateBs, setTrDateBs] = useState(now.bsIso);
  const [trNotes, setTrNotes] = useState('');

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await upsertAccount(uid, {
      name: name.trim(),
      type,
      bankName: bankName.trim(),
      accountNumber: accountNumber.trim(),
      openingBalance: Number(openingBalance) || 0,
      notes: '',
    });
    setShowAdd(false);
    setName('');
    setBankName('');
    setAccountNumber('');
    setOpeningBalance('0');
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(trAmount);
    if (!amt || amt <= 0 || !fromId || !toId || fromId === toId) return;
    await recordTransfer(uid, {
      fromAccountId: fromId,
      toAccountId: toId,
      amount: amt,
      dateAd: trDateAd,
      dateBs: trDateBs,
      notes: trNotes.trim(),
    });
    setShowTransfer(false);
    setTrAmount('');
    setTrNotes('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Cash & Bank Accounts</h1>
          <p className="text-xs text-slate-500 mt-0.5">Internal transfers between your accounts are never treated as income or expenses.</p>
        </div>
        <div className="flex gap-2">
          {data.accounts.length >= 2 && (
            <button type="button" onClick={() => setShowTransfer(true)} className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Transfer Funds
            </button>
          )}
          <button type="button" onClick={() => setShowAdd(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800">
            <Plus className="w-4 h-4" />
            Add Account
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Total Cash Balance</p>
          <p className="text-xl font-bold font-mono tabular-nums mt-1">{formatNPR(totalCash, true)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <p className="text-xs text-slate-500">Total Bank Balance</p>
          <p className="text-xl font-bold font-mono tabular-nums mt-1">{formatNPR(totalBank, true)}</p>
        </div>
        <div className="p-4 rounded-2xl bg-blue-700 text-white">
          <p className="text-xs text-blue-100">Combined Liquid Funds</p>
          <p className="text-xl font-bold font-mono tabular-nums mt-1">{formatNPR(totalCash + totalBank, true)}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {balances.map((acc) => (
          <div key={acc.id} className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                {acc.type === 'cash' ? <Wallet className="w-5 h-5 text-emerald-600" /> : <Building2 className="w-5 h-5 text-blue-600" />}
              </div>
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{acc.name}</p>
                <p className="text-xs text-slate-500">{acc.type === 'bank' ? `${acc.bankName || 'Bank'} ${acc.accountNumber ? `· ${acc.accountNumber}` : ''}` : 'Cash in hand'}</p>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  In: {formatNPR(acc.inflows)} · Out: {formatNPR(acc.outflows)}
                </p>
              </div>
            </div>
            <p className="text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white shrink-0">
              {formatNPR(acc.currentBalance, true)}
            </p>
          </div>
        ))}
      </div>

      {data.transfers.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
          <h2 className="text-sm font-bold">Internal Transfer History</h2>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {data.transfers.map((tr) => {
              const fromName = data.accounts.find((a) => a.id === tr.fromAccountId)?.name || tr.fromAccountId;
              const toName = data.accounts.find((a) => a.id === tr.toAccountId)?.name || tr.toAccountId;
              return (
                <div key={tr.id} className="py-2 flex items-center justify-between gap-2">
                  <span>{fromName} → {toName} <span className="text-slate-400">({tr.dateBs} BS)</span></span>
                  <span className="font-mono font-bold tabular-nums">{formatNPR(tr.amount)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Modal open={showAdd} onClose={() => setShowAdd(false)} title="Add Cash or Bank Account" maxWidthClass="max-w-md">
        <form onSubmit={handleAddAccount} className="space-y-3">
          <select value={type} onChange={(e) => setType(e.target.value as 'cash' | 'bank')} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
            <option value="bank">Bank Account</option>
            <option value="cash">Cash Account</option>
          </select>
          <input required placeholder="Account Display Name *" value={name} onChange={(e) => setName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
          {type === 'bank' && (
            <>
              <input placeholder="Bank Name (e.g. Nabil Bank)" value={bankName} onChange={(e) => setBankName(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              <input placeholder="Account Number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
            </>
          )}
          <input type="number" step="0.01" placeholder="Opening Balance (NPR)" value={openingBalance} onChange={(e) => setOpeningBalance(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
          <button type="submit" className="w-full h-10 rounded-xl bg-blue-700 text-white text-sm font-semibold">Save Account</button>
        </form>
      </Modal>

      <Modal open={showTransfer} onClose={() => setShowTransfer(false)} title="Internal Account Transfer" maxWidthClass="max-w-md">
        <form onSubmit={handleTransfer} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-semibold block mb-1">From</label>
              <select value={fromId} onChange={(e) => setFromId(e.target.value)} className="w-full h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">To</label>
              <select value={toId} onChange={(e) => setToId(e.target.value)} className="w-full h-10 px-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>
          <input type="number" required min="0.01" step="0.01" placeholder="Amount (NPR)" value={trAmount} onChange={(e) => setTrAmount(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
          <DualDatePicker dateAd={trDateAd} dateBs={trDateBs} onChange={(a, b) => { setTrDateAd(a); setTrDateBs(b); }} />
          <input placeholder="Notes (e.g. Cash deposit to bank)" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          <button type="submit" className="w-full h-10 rounded-xl bg-blue-700 text-white text-sm font-semibold">Record Transfer</button>
        </form>
      </Modal>
    </div>
  );
};

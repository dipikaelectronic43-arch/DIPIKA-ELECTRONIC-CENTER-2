import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  AlertCircle,
  Calendar,
  Eye,
  EyeOff,
  HardDriveDownload,
  Package,
  Plus,
  Receipt,
  SlidersHorizontal,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeFinancialSummary,
  computeMonthlySeries,
  DateFilter,
  DateRangePreset,
} from '../../lib/accounting';
import { saveSettings } from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import { formatNPR } from '../../lib/utils';
import { AppRoute, BusinessDataState, SalesInvoice } from '../../types/business';
import { Modal } from '../ui/Modal';

interface DashboardViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  onNavigate: (route: AppRoute) => void;
  onOpenQuickAdd: (action: string) => void;
  onPreviewInvoice: (inv: SalesInvoice) => void;
}

const KPI_DEFS = [
  { id: 'totalImports', label: 'Total Imports' },
  { id: 'totalSales', label: 'Total Sales' },
  { id: 'totalPurchases', label: 'Net Purchases' },
  { id: 'totalIncome', label: 'Total Income' },
  { id: 'operatingExpenses', label: 'Operating Expenses' },
  { id: 'grossProfit', label: 'Gross Profit' },
  { id: 'netProfit', label: 'Net Profit' },
  { id: 'totalLoss', label: 'Total Loss' },
  { id: 'totalReceivables', label: 'Total Receivables' },
  { id: 'totalPayables', label: 'Total Payables' },
  { id: 'cashBalance', label: 'Cash Balance' },
  { id: 'bankBalance', label: 'Bank Balance' },
  { id: 'totalStockValue', label: 'Total Stock Value' },
  { id: 'totalCustomers', label: 'Total Customers' },
  { id: 'totalSuppliers', label: 'Total Suppliers' },
] as const;

export const DashboardView: React.FC<DashboardViewProps> = ({
  uid,
  data,
  now,
  onNavigate,
  onOpenQuickAdd,
  onPreviewInvoice,
}) => {
  const [preset, setPreset] = useState<DateRangePreset>('month');
  const [fromAd, setFromAd] = useState(now.adIso.slice(0, 8) + '01');
  const [toAd, setToAd] = useState(now.adIso);
  const [showCustomize, setShowCustomize] = useState(false);

  const filter: DateFilter = useMemo(
    () => ({ preset, fromAd: preset === 'custom' ? fromAd : undefined, toAd: preset === 'custom' ? toAd : undefined }),
    [preset, fromAd, toAd]
  );

  const summary = useMemo(() => computeFinancialSummary(data, filter), [data, filter]);
  const monthly = useMemo(() => computeMonthlySeries(data, now.adIso.slice(0, 4)), [data, now.adIso]);

  const hidden = data.settings?.hiddenDashboardCards || [];

  const toggleCard = async (cardId: string) => {
    const next = hidden.includes(cardId)
      ? hidden.filter((x) => x !== cardId)
      : [...hidden, cardId];
    await saveSettings(uid, { hiddenDashboardCards: next });
  };

  const kpiValueMap: Record<string, { value: string; tone?: string; route?: AppRoute }> = {
    totalImports: { value: formatNPR(summary.totalImports), route: 'imports' },
    totalSales: { value: formatNPR(summary.totalSales), tone: 'text-blue-700 dark:text-blue-400', route: 'sales' },
    totalPurchases: { value: formatNPR(summary.totalPurchases), route: 'imports' },
    totalIncome: { value: formatNPR(summary.totalIncome), tone: 'text-emerald-700 dark:text-emerald-400', route: 'income' },
    operatingExpenses: { value: formatNPR(summary.operatingExpenses), tone: 'text-rose-700 dark:text-rose-400', route: 'expenses' },
    grossProfit: {
      value: formatNPR(summary.grossProfit),
      tone: summary.grossProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-700 dark:text-rose-400',
      route: 'reports',
    },
    netProfit: { value: formatNPR(summary.netProfit), tone: 'text-emerald-700 dark:text-emerald-400', route: 'reports' },
    totalLoss: { value: formatNPR(summary.totalLoss), tone: summary.totalLoss > 0 ? 'text-rose-700 dark:text-rose-400' : undefined, route: 'reports' },
    totalReceivables: { value: `${formatNPR(summary.totalReceivables)} Dr`, tone: 'text-emerald-700 dark:text-emerald-400', route: 'customers' },
    totalPayables: { value: `${formatNPR(summary.totalPayables)} Cr`, tone: 'text-rose-700 dark:text-rose-400', route: 'suppliers' },
    cashBalance: { value: formatNPR(summary.cashBalance), route: 'cash_bank' },
    bankBalance: { value: formatNPR(summary.bankBalance), route: 'cash_bank' },
    totalStockValue: { value: formatNPR(summary.totalStockValue), route: 'inventory' },
    totalCustomers: { value: String(summary.totalCustomers), route: 'customers' },
    totalSuppliers: { value: String(summary.totalSuppliers), route: 'suppliers' },
  };

  const recentSales = useMemo(
    () => [...data.sales].sort((a, b) => b.dateAd.localeCompare(a.dateAd)).slice(0, 5),
    [data.sales]
  );
  const recentImports = useMemo(
    () => [...data.imports].sort((a, b) => b.dateAd.localeCompare(a.dateAd)).slice(0, 5),
    [data.imports]
  );

  const hasAnyTransactions =
    data.sales.length > 0 || data.imports.length > 0 || data.incomes.length > 0 || data.expenses.length > 0;

  return (
    <div className="space-y-6">
      {/* Header Row with AD/BS Date & Date Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Business Dashboard
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
            <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span className="font-semibold text-slate-800 dark:text-slate-200">{now.bsDisplay}</span>
            <span aria-hidden="true">·</span>
            <span>{now.adDisplay}</span>
            <span aria-hidden="true">·</span>
            <span>{now.weekday}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{now.timeStr}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80 overflow-x-auto no-scrollbar max-w-full">
            {(
              [
                ['today', 'Today'],
                ['week', 'Week'],
                ['month', 'Month'],
                ['year', 'Year'],
                ['all', 'All Time'],
                ['custom', 'Custom'],
              ] as [DateRangePreset, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  preset === key
                    ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setShowCustomize(true)}
            className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Customize
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">From</span>
            <input
              type="date"
              value={fromAd}
              onChange={(e) => setFromAd(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs tabular-nums"
            />
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">To</span>
            <input
              type="date"
              value={toAd}
              onChange={(e) => setToAd(e.target.value)}
              className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs tabular-nums"
            />
          </div>
        </div>
      )}

      {/* Alerts Bar (only renders when real alerts exist) */}
      {(summary.overdueReceivables.length > 0 ||
        summary.overduePayables.length > 0 ||
        summary.outOfStockProducts.length > 0 ||
        summary.lowStockProducts.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {summary.overdueReceivables.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="flex items-center gap-3 p-3.5 rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-left hover:bg-amber-50 transition-colors"
            >
              <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                  {summary.overdueReceivables.length} overdue customer bill(s)
                </p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 tabular-nums">
                  Tap to review receivables
                </p>
              </div>
            </button>
          )}
          {summary.overduePayables.length > 0 && (
            <button
              type="button"
              onClick={() => onNavigate('imports')}
              className="flex items-center gap-3 p-3.5 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 text-left hover:bg-rose-50 transition-colors"
            >
              <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-rose-900 dark:text-rose-200">
                  {summary.overduePayables.length} overdue supplier bill(s)
                </p>
                <p className="text-[11px] text-rose-700 dark:text-rose-300">Tap to record payment</p>
              </div>
            </button>
          )}
          {(summary.lowStockProducts.length > 0 || summary.outOfStockProducts.length > 0) && (
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="flex items-center gap-3 p-3.5 rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 text-left hover:bg-blue-50 transition-colors"
            >
              <Package className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-blue-900 dark:text-blue-200">
                  {summary.outOfStockProducts.length} out of stock · {summary.lowStockProducts.length} low stock
                </p>
                <p className="text-[11px] text-blue-700 dark:text-blue-300">Tap to inspect inventory</p>
              </div>
            </button>
          )}
        </div>
      )}

      {/* 15 Financial Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {KPI_DEFS.filter((k) => !hidden.includes(k.id)).map((def) => {
          const item = kpiValueMap[def.id];
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => item.route && onNavigate(item.route)}
              className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-left hover:border-blue-300 dark:hover:border-blue-700 transition-colors min-w-0"
            >
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                {def.label}
              </p>
              <p
                className={`mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums truncate ${
                  item.tone || 'text-slate-900 dark:text-white'
                }`}
              >
                {item.value}
              </p>
            </button>
          );
        })}
      </div>

      {/* Empty State Prompt when Brand New */}
      {!hasAnyTransactions && (
        <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 text-center">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center mb-3">
            <Receipt className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Your books are clean and ready
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            No sample data has been added. Start recording real imports, products, customers, and sales bills—all totals, ledgers, and charts update automatically.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenQuickAdd('import')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold hover:opacity-90"
            >
              <Plus className="w-3.5 h-3.5" />
              Record First Import
            </button>
            <button
              type="button"
              onClick={() => onOpenQuickAdd('sale')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Create First Sales Bill
            </button>
            <button
              type="button"
              onClick={() => onOpenQuickAdd('product')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Product
            </button>
          </div>
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Monthly Imports vs Sales
              </h2>
              <p className="text-xs text-slate-500">{now.adIso.slice(0, 4)} AD · NPR</p>
            </div>
            <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthly} margin={{ top: 5, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip
                  formatter={(v) => formatNPR(Number(v || 0))}
                  contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="imports" name="Imports" fill="#64748B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="sales" name="Sales" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Income, Expenses & Net Profit
              </h2>
              <p className="text-xs text-slate-500">{now.adIso.slice(0, 4)} AD · NPR</p>
            </div>
            <TrendingDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={monthly} margin={{ top: 5, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip
                  formatter={(v) => formatNPR(Number(v || 0))}
                  contentStyle={{ borderRadius: 12, borderColor: '#e2e8f0', fontSize: 12 }}
                />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="income" name="Income" stroke="#1D4ED8" fill="#1D4ED8" fillOpacity={0.12} />
                <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#DC2626" fill="#DC2626" fillOpacity={0.08} />
                <Area type="monotone" dataKey="netProfit" name="Net Profit" stroke="#059669" fill="#059669" fillOpacity={0.12} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Sales & Imports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowDownLeft className="w-4 h-4 text-emerald-600" />
              Recent Sales Invoices
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('sales')}
              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
            >
              View all
            </button>
          </div>
          {recentSales.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No sales invoices recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentSales.map((inv) => (
                <button
                  key={inv.id}
                  type="button"
                  onClick={() => onPreviewInvoice(inv)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 rounded-lg px-1.5 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {inv.customerName}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {inv.invoiceNumber} · {inv.dateBs} BS
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatNPR(inv.grandTotal)}
                    </p>
                    <p className={`text-[11px] font-medium ${
                      inv.status === 'paid' ? 'text-emerald-600' : inv.status === 'partial' ? 'text-amber-600' : 'text-rose-600'
                    }`}>
                      {inv.status === 'paid' ? 'Paid' : `Due ${formatNPR(inv.dueAmount)}`}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowUpRight className="w-4 h-4 text-rose-600" />
              Recent Import Bills
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('imports')}
              className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
            >
              View all
            </button>
          </div>
          {recentImports.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">No import bills recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {recentImports.map((imp) => (
                <div key={imp.id} className="py-2.5 flex items-center justify-between gap-3 px-1.5">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {imp.supplierName}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono truncate">
                      {imp.billNumber} · {imp.dateBs} BS
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {formatNPR(imp.totalCost)}
                    </p>
                    <p className={`text-[11px] font-medium ${
                      imp.status === 'paid' ? 'text-emerald-600' : imp.status === 'partial' ? 'text-amber-600' : 'text-rose-600'
                    }`}>
                      {imp.status === 'paid' ? 'Paid' : `Due ${formatNPR(imp.dueAmount)}`}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Backup & Cloud Sync Quick Card */}
      <div className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
            <HardDriveDownload className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-900 dark:text-white">
              Cloud sync active · Encrypted file backup available
            </p>
            <p className="text-[11px] text-slate-500">
              All records sync across signed-in devices. Download encrypted recovery files anytime.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('backup')}
          className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          Backup & Restore
        </button>
      </div>

      {/* Customize KPI Visibility Modal */}
      <Modal
        open={showCustomize}
        onClose={() => setShowCustomize(false)}
        title="Customize Dashboard Cards"
        subtitle="Choose which financial summary cards appear on your main dashboard"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-2">
          {KPI_DEFS.map((k) => {
            const visible = !hidden.includes(k.id);
            return (
              <button
                key={k.id}
                type="button"
                onClick={() => toggleCard(k.id)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <span className="text-sm font-medium text-slate-800 dark:text-slate-200">{k.label}</span>
                {visible ? (
                  <Eye className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                ) : (
                  <EyeOff className="w-4 h-4 text-slate-400" />
                )}
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
};

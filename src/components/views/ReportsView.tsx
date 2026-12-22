import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import {
  computeAccountBalances,
  computeFinancialSummary,
  computePartyLedger,
  DateFilter,
  DateRangePreset,
  isDateInFilter,
} from '../../lib/accounting';
import { NepalNow } from '../../lib/nepaliCalendar';
import { exportReportPdf } from '../../lib/pdfGenerator';
import { exportToCsv, exportToExcel, formatNPR } from '../../lib/utils';
import { BusinessDataState } from '../../types/business';

type ReportId =
  | 'pnl'
  | 'imports'
  | 'sales'
  | 'invoices'
  | 'customers'
  | 'suppliers'
  | 'receivables'
  | 'payables'
  | 'income'
  | 'expenses'
  | 'inventory'
  | 'product_profit'
  | 'cash_bank'
  | 'payments'
  | 'bills';

const REPORTS: { id: ReportId; label: string }[] = [
  { id: 'pnl', label: 'Profit & Loss Report' },
  { id: 'imports', label: 'Import Report' },
  { id: 'sales', label: 'Sales Report' },
  { id: 'invoices', label: 'Customer Invoice Register' },
  { id: 'customers', label: 'Customer Report' },
  { id: 'suppliers', label: 'Supplier Report' },
  { id: 'receivables', label: 'Receivables Report' },
  { id: 'payables', label: 'Payables Report' },
  { id: 'income', label: 'Income Report' },
  { id: 'expenses', label: 'Expense Report' },
  { id: 'inventory', label: 'Inventory Report' },
  { id: 'product_profit', label: 'Product-Wise Profit' },
  { id: 'cash_bank', label: 'Cash & Bank Report' },
  { id: 'payments', label: 'Payment History Report' },
  { id: 'bills', label: 'Bill Register (Vault)' },
];

export const ReportsView: React.FC<{ data: BusinessDataState; now: NepalNow }> = ({ data, now }) => {
  const [reportId, setReportId] = useState<ReportId>('pnl');
  const [preset, setPreset] = useState<DateRangePreset>('all');
  const [fromAd, setFromAd] = useState(now.adIso.slice(0, 8) + '01');
  const [toAd, setToAd] = useState(now.adIso);

  const filter: DateFilter = useMemo(
    () => ({ preset, fromAd: preset === 'custom' ? fromAd : undefined, toAd: preset === 'custom' ? toAd : undefined }),
    [preset, fromAd, toAd]
  );

  const table = useMemo<{ title: string; columns: string[]; rows: (string | number)[][] }>(() => {
    const fin = computeFinancialSummary(data, filter);
    switch (reportId) {
      case 'pnl':
        return {
          title: 'Profit and Loss Statement',
          columns: ['Line Item', 'Amount (NPR)'],
          rows: [
            ['Gross Sales (incl. VAT)', fin.totalSales],
            ['Less: VAT Collected', fin.totalVatCollected],
            ['Net Sales Revenue', fin.netSales],
            ['Less: Cost of Goods Sold (Weighted Avg)', fin.totalCogs],
            ['Gross Profit', fin.grossProfit],
            ['Add: Other Operating Income', fin.otherIncome],
            ['Less: Operating Expenses', fin.operatingExpenses],
            ['Net Profit', fin.netProfit],
            ['Net Loss', fin.totalLoss],
          ],
        };
      case 'imports':
        return {
          title: 'Import Report',
          columns: ['Bill No.', 'Supplier', 'Date (AD)', 'Date (BS)', 'Total Cost', 'Paid', 'Due'],
          rows: data.imports
            .filter((i) => isDateInFilter(i.dateAd, filter))
            .map((i) => [i.billNumber, i.supplierName, i.dateAd, i.dateBs, i.totalCost, i.paidAmount, i.dueAmount]),
        };
      case 'sales':
      case 'invoices':
        return {
          title: reportId === 'sales' ? 'Sales Report' : 'Customer Invoice Register',
          columns: ['Invoice No.', 'Customer', 'Type', 'Date (AD)', 'Date (BS)', 'Total', 'Paid', 'Due'],
          rows: data.sales
            .filter((s) => isDateInFilter(s.dateAd, filter))
            .map((s) => [s.invoiceNumber, s.customerName, s.taxMode.toUpperCase(), s.dateAd, s.dateBs, s.grandTotal, s.paidAmount, s.dueAmount]),
        };
      case 'customers':
      case 'receivables':
        return {
          title: reportId === 'customers' ? 'Customer Report' : 'Receivables Report',
          columns: ['Customer', 'Phone', 'Total Sales', 'Received', 'Receivable Balance', 'Profit'],
          rows: data.parties
            .filter((p) => p.roles.includes('customer'))
            .map((p) => {
              const l = computePartyLedger(p, data);
              return [p.name, p.phone, l.totalSales, l.totalReceived, l.receivableBalance, l.customerProfit];
            })
            .filter((r) => reportId !== 'receivables' || Number(r[4]) > 0),
        };
      case 'suppliers':
      case 'payables':
        return {
          title: reportId === 'suppliers' ? 'Supplier Report' : 'Payables Report',
          columns: ['Supplier', 'Phone', 'Total Purchases', 'Paid', 'Payable Balance'],
          rows: data.parties
            .filter((p) => p.roles.includes('supplier') || p.roles.includes('importer'))
            .map((p) => {
              const l = computePartyLedger(p, data);
              return [p.name, p.phone, l.totalPurchases, l.totalPaid, l.payableBalance];
            })
            .filter((r) => reportId !== 'payables' || Number(r[4]) > 0),
        };
      case 'income':
        return {
          title: 'Operating Income Report',
          columns: ['Category', 'Description', 'Party', 'Date (AD)', 'Date (BS)', 'Amount'],
          rows: data.incomes
            .filter((i) => isDateInFilter(i.dateAd, filter))
            .map((i) => [i.category, i.description, i.partyName, i.dateAd, i.dateBs, i.amount]),
        };
      case 'expenses':
        return {
          title: 'Operating Expense Report',
          columns: ['Category', 'Description', 'Party', 'Date (AD)', 'Date (BS)', 'Amount'],
          rows: data.expenses
            .filter((e) => isDateInFilter(e.dateAd, filter))
            .map((e) => [e.category, e.description, e.partyName, e.dateAd, e.dateBs, e.amount]),
        };
      case 'inventory':
        return {
          title: 'Inventory Valuation Report (WAC)',
          columns: ['SKU', 'Product', 'Qty', 'Unit', 'Avg Cost', 'Selling', 'Stock Value'],
          rows: data.products.map((p) => [
            p.sku,
            p.name,
            p.quantity,
            p.unit,
            p.avgCostPrice,
            p.sellingPrice,
            Math.max(0, p.quantity) * (p.avgCostPrice || p.purchasePrice),
          ]),
        };
      case 'product_profit': {
        const map = new Map<string, { name: string; qty: number; rev: number; cost: number }>();
        data.sales
          .filter((s) => isDateInFilter(s.dateAd, filter))
          .forEach((s) =>
            s.items.forEach((it) => {
              const cur = map.get(it.productId) || { name: it.productName, qty: 0, rev: 0, cost: 0 };
              cur.qty += it.quantity;
              cur.rev += it.lineTotal;
              cur.cost += it.quantity * (it.costAtSale || 0);
              map.set(it.productId, cur);
            })
          );
        return {
          title: 'Product-Wise Profit Report',
          columns: ['Product', 'Qty Sold', 'Revenue', 'COGS', 'Gross Profit'],
          rows: Array.from(map.values()).map((v) => [v.name, v.qty, v.rev, v.cost, v.rev - v.cost]),
        };
      }
      case 'cash_bank':
        return {
          title: 'Cash & Bank Report',
          columns: ['Account', 'Type', 'Opening', 'Inflows', 'Outflows', 'Current Balance'],
          rows: computeAccountBalances(data).map((a) => [
            a.name,
            a.type.toUpperCase(),
            a.openingBalance,
            a.inflows,
            a.outflows,
            a.currentBalance,
          ]),
        };
      case 'payments':
        return {
          title: 'Payment History Report',
          columns: ['Direction', 'Party', 'Ref', 'Method', 'Date (AD)', 'Date (BS)', 'Amount'],
          rows: data.payments
            .filter((p) => isDateInFilter(p.dateAd, filter))
            .map((p) => [p.direction === 'in' ? 'Received' : 'Paid', p.partyName, p.refNumber, p.method, p.dateAd, p.dateBs, p.amount]),
        };
      case 'bills':
        return {
          title: 'Document & Bill Register',
          columns: ['Type', 'Label', 'File', 'Date (AD)', 'Date (BS)', 'Amount'],
          rows: data.attachments
            .filter((a) => isDateInFilter(a.dateAd, filter))
            .map((a) => [a.kind, a.refLabel, a.fileName, a.dateAd, a.dateBs, a.amount]),
        };
    }
  }, [data, filter, reportId]);

  const toObjects = () =>
    table.rows.map((r) => {
      const obj: Record<string, string | number> = {};
      table.columns.forEach((c, i) => (obj[c] = r[i]));
      return obj;
    });

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">Reports & Export</h1>
          <p className="text-xs text-slate-500 mt-0.5">Live financial statements calculated directly from recorded transactions.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              exportReportPdf(
                data.settings?.businessName || 'Dipika Electronic Center',
                table.title,
                `Generated ${now.bsDisplay} (${now.adDisplay}) · Filter: ${preset.toUpperCase()}`,
                table.columns,
                table.rows.map((r) =>
                  r.map((v, ci) => {
                    if (typeof v !== 'number') return v;
                    const col = table.columns[ci];
                    if (col.includes('Qty')) return v;
                    if (col.includes('Receivable')) return `${formatNPR(v, true)} Dr`;
                    if (col.includes('Payable')) return `${formatNPR(v, true)} Cr`;
                    return formatNPR(v, true);
                  })
                )
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          <button
            type="button"
            onClick={() => exportToExcel(toObjects(), table.title, `${table.title.replace(/\s+/g, '_')}.xlsx`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => exportToCsv(toObjects(), `${table.title.replace(/\s+/g, '_')}.csv`)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            CSV
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select value={reportId} onChange={(e) => setReportId(e.target.value as ReportId)} className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold">
          {REPORTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <select value={preset} onChange={(e) => setPreset(e.target.value as DateRangePreset)} className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs">
          <option value="all">All Time</option>
          <option value="today">Today</option>
          <option value="week">This Week</option>
          <option value="month">This Month</option>
          <option value="year">This Year</option>
          <option value="custom">Custom Range</option>
        </select>
        {preset === 'custom' && (
          <>
            <input type="date" value={fromAd} onChange={(e) => setFromAd(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            <input type="date" value={toAd} onChange={(e) => setToAd(e.target.value)} className="h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
          </>
        )}
      </div>

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-400">
            <tr>
              {table.columns.map((c) => (
                <th key={c} className="py-3 px-4 text-left font-bold whitespace-nowrap">{c}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={table.columns.length} className="py-10 text-center text-slate-500">
                  No records match this report filter.
                </td>
              </tr>
            ) : (
              table.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((val, ci) => {
                    const col = table.columns[ci];
                    const isRecv = typeof val === 'number' && col.includes('Receivable');
                    const isPay = typeof val === 'number' && col.includes('Payable');
                    const colorClass = isRecv
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : isPay
                      ? 'text-rose-700 dark:text-rose-400'
                      : '';
                    return (
                      <td
                        key={ci}
                        className={`py-2.5 px-4 whitespace-nowrap ${
                          typeof val === 'number' ? `font-mono tabular-nums font-semibold ${colorClass}` : ''
                        }`}
                      >
                        {typeof val === 'number' && !col.includes('Qty')
                          ? `${formatNPR(val, true)}${isRecv ? ' Dr' : isPay ? ' Cr' : ''}`
                          : val}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

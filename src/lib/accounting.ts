import {
  Account,
  BusinessDataState,
  ImportBill,
  Party,
  ReturnRecord,
  SalesInvoice,
} from '../types/business';
import { getNepalNow } from './nepaliCalendar';

export type DateRangePreset = 'all' | 'today' | 'week' | 'month' | 'year' | 'custom';

export interface DateFilter {
  preset: DateRangePreset;
  fromAd?: string;
  toAd?: string;
}

export function isDateInFilter(dateAd: string, filter: DateFilter): boolean {
  if (filter.preset === 'all') return true;
  const today = getNepalNow().adIso;
  if (filter.preset === 'today') return dateAd === today;
  if (filter.preset === 'week') {
    const dt = new Date(`${today}T00:00:00Z`);
    const day = dt.getUTCDay();
    const start = new Date(dt.getTime() - day * 86_400_000);
    const startIso = start.toISOString().slice(0, 10);
    return dateAd >= startIso && dateAd <= today;
  }
  if (filter.preset === 'month') {
    return dateAd.slice(0, 7) === today.slice(0, 7);
  }
  if (filter.preset === 'year') {
    return dateAd.slice(0, 4) === today.slice(0, 4);
  }
  if (filter.preset === 'custom') {
    if (filter.fromAd && dateAd < filter.fromAd) return false;
    if (filter.toAd && dateAd > filter.toAd) return false;
    return true;
  }
  return true;
}

export interface ComputedAccountBalance extends Account {
  inflows: number;
  outflows: number;
  currentBalance: number;
}

export function computeAccountBalances(data: BusinessDataState): ComputedAccountBalance[] {
  return data.accounts.map((acc) => {
    let inflows = 0;
    let outflows = 0;
    for (const p of data.payments) {
      if (p.accountId === acc.id) {
        if (p.direction === 'in') inflows += p.amount;
        else outflows += p.amount;
      }
    }
    for (const inc of data.incomes) {
      if (inc.accountId === acc.id) inflows += inc.amount;
    }
    for (const exp of data.expenses) {
      if (exp.accountId === acc.id) outflows += exp.amount;
    }
    for (const tr of data.transfers) {
      if (tr.toAccountId === acc.id) inflows += tr.amount;
      if (tr.fromAccountId === acc.id) outflows += tr.amount;
    }
    return {
      ...acc,
      inflows,
      outflows,
      currentBalance: acc.openingBalance + inflows - outflows,
    };
  });
}

export interface PartyLedgerEntry {
  id: string;
  dateAd: string;
  dateBs: string;
  refNumber: string;
  type: 'opening' | 'sale' | 'import' | 'payment_in' | 'payment_out' | 'sales_return' | 'purchase_return';
  particulars: string;
  debit: number; // increases receivable (customer owes us) or reduces payable
  credit: number; // increases payable (we owe supplier) or reduces receivable
  billDue?: number;
  runningBalance: number; // positive = receivable from party, negative = payable to party
}

export function computePartyLedger(party: Party, data: BusinessDataState): {
  entries: PartyLedgerEntry[];
  totalSales: number;
  totalReceived: number;
  totalPurchases: number;
  totalPaid: number;
  receivableBalance: number;
  payableBalance: number;
  netBalance: number;
  customerProfit: number;
} {
  const raw: Omit<PartyLedgerEntry, 'runningBalance'>[] = [];

  if (party.openingBalance > 0) {
    raw.push({
      id: `opening-${party.id}`,
      dateAd: '0000-01-01',
      dateBs: 'Opening',
      refNumber: 'OPENING',
      type: 'opening',
      particulars: party.openingType === 'receivable' ? 'Opening Receivable Balance' : 'Opening Payable Balance',
      debit: party.openingType === 'receivable' ? party.openingBalance : 0,
      credit: party.openingType === 'payable' ? party.openingBalance : 0,
    });
  }

  let totalSales = 0;
  let customerProfit = 0;
  for (const s of data.sales) {
    if (s.customerId !== party.id) continue;
    totalSales += s.grandTotal;
    const netLineRev = s.subtotal - s.discount;
    const cogs = s.items.reduce((sum, it) => sum + it.quantity * it.costAtSale, 0);
    customerProfit += netLineRev - cogs;
    raw.push({
      id: `sale-${s.id}`,
      dateAd: s.dateAd,
      dateBs: s.dateBs,
      refNumber: s.invoiceNumber,
      type: 'sale',
      particulars: `Sales Invoice (${s.items.length} item${s.items.length === 1 ? '' : 's'})`,
      debit: s.grandTotal,
      credit: 0,
      billDue: s.dueAmount,
    });
  }

  let totalPurchases = 0;
  for (const imp of data.imports) {
    if (imp.supplierId !== party.id) continue;
    totalPurchases += imp.totalCost;
    raw.push({
      id: `import-${imp.id}`,
      dateAd: imp.dateAd,
      dateBs: imp.dateBs,
      refNumber: imp.billNumber,
      type: 'import',
      particulars: `Import / Purchase Bill (${imp.items.length} item${imp.items.length === 1 ? '' : 's'})`,
      debit: 0,
      credit: imp.totalCost,
      billDue: imp.dueAmount,
    });
  }

  let totalReceived = 0;
  let totalPaid = 0;
  for (const p of data.payments) {
    if (p.partyId !== party.id) continue;
    if (p.direction === 'in') {
      totalReceived += p.amount;
      raw.push({
        id: `pay-${p.id}`,
        dateAd: p.dateAd,
        dateBs: p.dateBs,
        refNumber: p.refNumber || 'RECEIPT',
        type: 'payment_in',
        particulars: `Payment Received (${p.method})`,
        debit: 0,
        credit: p.amount,
      });
    } else {
      totalPaid += p.amount;
      raw.push({
        id: `pay-${p.id}`,
        dateAd: p.dateAd,
        dateBs: p.dateBs,
        refNumber: p.refNumber || 'PAYMENT',
        type: 'payment_out',
        particulars: `Payment Made (${p.method})`,
        debit: p.amount,
        credit: 0,
      });
    }
  }

  for (const ret of data.returns) {
    if (ret.partyId !== party.id) continue;
    if (ret.kind === 'sales_return') {
      raw.push({
        id: `ret-${ret.id}`,
        dateAd: ret.dateAd,
        dateBs: ret.dateBs,
        refNumber: ret.refNumber || 'S-RET',
        type: 'sales_return',
        particulars: `Sales Return — ${ret.reason}`,
        debit: 0,
        credit: ret.totalAmount,
      });
    } else {
      raw.push({
        id: `ret-${ret.id}`,
        dateAd: ret.dateAd,
        dateBs: ret.dateBs,
        refNumber: ret.refNumber || 'P-RET',
        type: 'purchase_return',
        particulars: `Purchase Return — ${ret.reason}`,
        debit: ret.totalAmount,
        credit: 0,
      });
    }
  }

  raw.sort((a, b) => a.dateAd.localeCompare(b.dateAd) || a.id.localeCompare(b.id));
  let running = 0;
  const entries: PartyLedgerEntry[] = raw.map((row) => {
    running += row.debit - row.credit;
    return { ...row, runningBalance: running };
  });

  return {
    entries,
    totalSales,
    totalReceived,
    totalPurchases,
    totalPaid,
    receivableBalance: running > 0 ? running : 0,
    payableBalance: running < 0 ? Math.abs(running) : 0,
    netBalance: running,
    customerProfit,
  };
}

export interface FinancialSummary {
  totalImports: number;
  totalSales: number; // gross invoiced
  netSales: number; // excluding VAT & returns
  totalVatCollected: number;
  totalPurchases: number;
  totalCogs: number;
  otherIncome: number;
  totalIncome: number; // netSales + otherIncome
  operatingExpenses: number;
  grossProfit: number;
  netProfit: number;
  totalLoss: number;
  totalReceivables: number;
  totalPayables: number;
  cashBalance: number;
  bankBalance: number;
  totalStockValue: number;
  totalCustomers: number;
  totalSuppliers: number;
  overdueReceivables: SalesInvoice[];
  upcomingReceivables: SalesInvoice[];
  overduePayables: ImportBill[];
  upcomingPayables: ImportBill[];
  lowStockProducts: BusinessDataState['products'];
  outOfStockProducts: BusinessDataState['products'];
}

export function computeFinancialSummary(
  data: BusinessDataState,
  filter: DateFilter = { preset: 'all' }
): FinancialSummary {
  const today = getNepalNow().adIso;
  const in7Days = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);

  const filteredImports = data.imports.filter((i) => isDateInFilter(i.dateAd, filter));
  const filteredSales = data.sales.filter((s) => isDateInFilter(s.dateAd, filter));
  const filteredIncomes = data.incomes.filter((i) => isDateInFilter(i.dateAd, filter));
  const filteredExpenses = data.expenses.filter((e) => isDateInFilter(e.dateAd, filter));
  const filteredReturns = data.returns.filter((r) => isDateInFilter(r.dateAd, filter));

  const totalImports = filteredImports.reduce((sum, i) => sum + i.totalCost, 0);
  const totalSales = filteredSales.reduce((sum, s) => sum + s.grandTotal, 0);
  const totalVatCollected = filteredSales.reduce((sum, s) => sum + (s.taxAmount || 0), 0);
  const salesReturnsAmount = filteredReturns
    .filter((r) => r.kind === 'sales_return')
    .reduce((sum, r) => sum + r.totalAmount, 0);
  const purchaseReturnsAmount = filteredReturns
    .filter((r) => r.kind === 'purchase_return')
    .reduce((sum, r) => sum + r.totalAmount, 0);

  const netSales = Math.max(0, totalSales - totalVatCollected - salesReturnsAmount);
  const totalPurchases = Math.max(0, totalImports - purchaseReturnsAmount);

  // COGS computed from stored costAtSale snapshots, minus returned item costs
  const productCostMap = new Map(data.products.map((p) => [p.id, p.avgCostPrice]));
  const salesCogs = filteredSales.reduce(
    (sum, s) => sum + s.items.reduce((ls, it) => ls + it.quantity * (it.costAtSale || 0), 0),
    0
  );
  const returnedCogs = filteredReturns
    .filter((r: ReturnRecord) => r.kind === 'sales_return')
    .reduce(
      (sum, r) =>
        sum + r.items.reduce((ls, it) => ls + it.quantity * (productCostMap.get(it.productId) || 0), 0),
      0
    );
  const totalCogs = Math.max(0, salesCogs - returnedCogs);

  const otherIncome = filteredIncomes.reduce((sum, inc) => sum + inc.amount, 0);
  const operatingExpenses = filteredExpenses.reduce((sum, exp) => sum + exp.amount, 0);

  const grossProfit = netSales - totalCogs;
  const netProfitRaw = grossProfit + otherIncome - operatingExpenses;

  // Balance sheet items (always live totals across all time)
  let totalReceivables = 0;
  let totalPayables = 0;
  for (const p of data.parties) {
    const led = computePartyLedger(p, data);
    totalReceivables += led.receivableBalance;
    totalPayables += led.payableBalance;
  }

  const accBalances = computeAccountBalances(data);
  const cashBalance = accBalances.filter((a) => a.type === 'cash').reduce((s, a) => s + a.currentBalance, 0);
  const bankBalance = accBalances.filter((a) => a.type === 'bank').reduce((s, a) => s + a.currentBalance, 0);
  const totalStockValue = data.products.reduce(
    (s, p) => s + Math.max(0, p.quantity) * (p.avgCostPrice || p.purchasePrice || 0),
    0
  );

  const totalCustomers = data.parties.filter((p) => p.roles.includes('customer')).length;
  const totalSuppliers = data.parties.filter((p) => p.roles.includes('supplier') || p.roles.includes('importer')).length;

  const overdueReceivables = data.sales.filter((s) => s.dueAmount > 0 && s.dueDateAd && s.dueDateAd < today);
  const upcomingReceivables = data.sales.filter(
    (s) => s.dueAmount > 0 && s.dueDateAd && s.dueDateAd >= today && s.dueDateAd <= in7Days
  );
  const overduePayables = data.imports.filter((i) => i.dueAmount > 0 && i.dueDateAd && i.dueDateAd < today);
  const upcomingPayables = data.imports.filter(
    (i) => i.dueAmount > 0 && i.dueDateAd && i.dueDateAd >= today && i.dueDateAd <= in7Days
  );

  const outOfStockProducts = data.products.filter((p) => p.quantity <= 0);
  const lowStockProducts = data.products.filter((p) => p.quantity > 0 && p.quantity <= p.minStockLevel);

  return {
    totalImports,
    totalSales,
    netSales,
    totalVatCollected,
    totalPurchases,
    totalCogs,
    otherIncome,
    totalIncome: netSales + otherIncome,
    operatingExpenses,
    grossProfit,
    netProfit: netProfitRaw >= 0 ? netProfitRaw : 0,
    totalLoss: netProfitRaw < 0 ? Math.abs(netProfitRaw) : 0,
    totalReceivables,
    totalPayables,
    cashBalance,
    bankBalance,
    totalStockValue,
    totalCustomers,
    totalSuppliers,
    overdueReceivables,
    upcomingReceivables,
    overduePayables,
    upcomingPayables,
    lowStockProducts,
    outOfStockProducts,
  };
}

export function calculateNewWeightedAverage(
  existingQty: number,
  existingAvgCost: number,
  addedQty: number,
  landedUnitCost: number
): number {
  const safeOldQty = Math.max(0, existingQty);
  const totalQty = safeOldQty + addedQty;
  if (totalQty <= 0) return landedUnitCost;
  return (safeOldQty * existingAvgCost + addedQty * landedUnitCost) / totalQty;
}

export function computeMonthlySeries(data: BusinessDataState, yearPrefix?: string) {
  const year = yearPrefix || getNepalNow().adIso.slice(0, 4);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return months.map((label, idx) => {
    const key = `${year}-${String(idx + 1).padStart(2, '0')}`;
    const imports = data.imports.filter((i) => i.dateAd.startsWith(key)).reduce((s, i) => s + i.totalCost, 0);
    const sales = data.sales.filter((i) => i.dateAd.startsWith(key)).reduce((s, i) => s + i.grandTotal, 0);
    const vat = data.sales.filter((i) => i.dateAd.startsWith(key)).reduce((s, i) => s + (i.taxAmount || 0), 0);
    const cogs = data.sales
      .filter((i) => i.dateAd.startsWith(key))
      .reduce((s, i) => s + i.items.reduce((ls, it) => ls + it.quantity * (it.costAtSale || 0), 0), 0);
    const income = data.incomes.filter((i) => i.dateAd.startsWith(key)).reduce((s, i) => s + i.amount, 0);
    const expenses = data.expenses.filter((i) => i.dateAd.startsWith(key)).reduce((s, i) => s + i.amount, 0);
    const netProfit = sales - vat - cogs + income - expenses;
    return { month: label, key, imports, sales, income: sales - vat + income, expenses, netProfit };
  });
}

// Convert NPR amount into words using Nepali numbering (Crore, Lakh, Thousand)
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${TENS[t]}${o ? ' ' + ONES[o] : ''}`;
}

export function amountInWordsNPR(amount: number): string {
  const safe = Math.max(0, amount);
  const rupees = Math.floor(safe);
  const paisa = Math.round((safe - rupees) * 100);
  if (rupees === 0 && paisa === 0) return 'Zero Rupees Only';

  const parts: string[] = [];
  const crore = Math.floor(rupees / 10_000_000);
  const rem1 = rupees % 10_000_000;
  const lakh = Math.floor(rem1 / 100_000);
  const rem2 = rem1 % 100_000;
  const thousand = Math.floor(rem2 / 1_000);
  const rem3 = rem2 % 1_000;
  const hundred = Math.floor(rem3 / 100);
  const tensOnes = rem3 % 100;

  if (crore > 0) parts.push(`${crore < 100 ? twoDigits(crore) : crore.toString()} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (hundred > 0) parts.push(`${ONES[hundred]} Hundred`);
  if (tensOnes > 0) parts.push(twoDigits(tensOnes));

  let result = `${parts.join(' ')} Rupee${rupees === 1 ? '' : 's'}`;
  if (paisa > 0) {
    result += ` and ${twoDigits(paisa)} Paisa`;
  }
  return `${result} Only`;
}

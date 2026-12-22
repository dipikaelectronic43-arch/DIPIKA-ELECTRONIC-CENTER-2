import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownLeft,
  Package,
  Receipt,
  Search,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { computePartyLedger } from '../../lib/accounting';
import { formatNPR } from '../../lib/utils';
import {
  AppRoute,
  BusinessDataState,
  ImportBill,
  Party,
  Product,
  SalesInvoice,
} from '../../types/business';

export type SearchTab = 'all' | 'customers' | 'sellers' | 'inventory' | 'bills';

export function matchesTokens(haystack: string, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const hay = haystack.toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every((t) => hay.includes(t));
}

function rankScore(primary: string, haystack: string, rawQuery: string): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 0;
  const p = primary.toLowerCase();
  if (p === q) return 100;
  if (p.startsWith(q)) return 80;
  if (p.includes(q)) return 60;
  if (haystack.toLowerCase().includes(q)) return 40;
  return 20;
}

const HighlightText: React.FC<{ text: string; query: string }> = ({ text, query }) => {
  const q = query.trim();
  if (!q || !text) return <>{text}</>;
  const firstToken = q.split(/\s+/).filter(Boolean)[0];
  if (!firstToken) return <>{text}</>;
  const escaped = firstToken.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parts = text.split(new RegExp(`(${escaped})`, 'ig'));
  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === firstToken.toLowerCase() ? (
          <mark
            key={i}
            className="bg-amber-200/80 dark:bg-amber-500/30 text-inherit rounded px-0.5"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
};

interface GlobalSearchProps {
  data: BusinessDataState;
  onNavigateWithSearch: (route: AppRoute, query: string) => void;
  onPreviewInvoice: (inv: SalesInvoice) => void;
}

type FlatResult =
  | { kind: 'customer'; party: Party; balance: number }
  | { kind: 'seller'; party: Party; balance: number }
  | { kind: 'product'; product: Product }
  | { kind: 'sale'; invoice: SalesInvoice }
  | { kind: 'import'; bill: ImportBill };

export const GlobalSearch: React.FC<GlobalSearchProps> = ({
  data,
  onNavigateWithSearch,
  onPreviewInvoice,
}) => {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tab, setTab] = useState<SearchTab>('all');
  const [activeIndex, setActiveIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  const attachmentMap = useMemo(
    () => new Map(data.attachments.map((a) => [a.id, a.dataUrl])),
    [data.attachments]
  );

  // Compute party balances once per data update (fast & smooth during keystrokes)
  const partyBalances = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of data.parties) {
      map.set(p.id, computePartyLedger(p, data).netBalance);
    }
    return map;
  }, [data]);

  const results = useMemo(() => {
    const q = deferredQuery.trim();
    const hasQ = q.length > 0;

    const customers: Array<{ party: Party; balance: number; score: number }> = [];
    const sellers: Array<{ party: Party; balance: number; score: number }> = [];

    for (const p of data.parties) {
      const roleStr = p.roles.join(' ');
      const hay = `${p.name} ${p.contactPerson || ''} ${p.phone || ''} ${p.altPhone || ''} ${p.panNumber || ''} ${p.address || ''} ${roleStr}`;
      if (hasQ && !matchesTokens(hay, q)) continue;
      const balance = partyBalances.get(p.id) || 0;
      const score = hasQ ? rankScore(p.name, hay, q) : Math.abs(balance) > 0 ? 50 : 10;

      if (p.roles.includes('customer') || p.roles.includes('exporter')) {
        customers.push({ party: p, balance, score });
      }
      if (p.roles.includes('supplier') || p.roles.includes('importer')) {
        sellers.push({ party: p, balance, score });
      }
    }

    customers.sort((a, b) => b.score - a.score || a.party.name.localeCompare(b.party.name));
    sellers.sort((a, b) => b.score - a.score || a.party.name.localeCompare(b.party.name));

    const products = data.products
      .map((prod) => {
        const hay = `${prod.name} ${prod.modelNumber || ''} ${prod.sku || ''} ${prod.brand || ''} ${prod.category || ''} ${prod.description || ''} ${prod.quantity} ${prod.unit || ''}`;
        if (hasQ && !matchesTokens(hay, q)) return null;
        return {
          product: prod,
          score: hasQ ? rankScore(`${prod.name} ${prod.modelNumber || ''}`, hay, q) : prod.quantity > 0 ? 40 : 20,
        };
      })
      .filter((x): x is { product: Product; score: number } => !!x)
      .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name));

    const sales = data.sales
      .map((inv) => {
        const hay = `${inv.invoiceNumber} ${inv.saleType === 'export' ? 'export' : 'sale'} ${inv.customerName} ${inv.customerPhone || ''} ${inv.dateBs} ${inv.dateAd} ${inv.items.map((i) => `${i.productName} ${i.modelNumber || ''}`).join(' ')}`;
        if (hasQ && !matchesTokens(hay, q)) return null;
        return {
          invoice: inv,
          score: hasQ ? rankScore(`${inv.invoiceNumber} ${inv.customerName}`, hay, q) : 0,
        };
      })
      .filter((x): x is { invoice: SalesInvoice; score: number } => !!x)
      .sort((a, b) => b.score - a.score || b.invoice.dateAd.localeCompare(a.invoice.dateAd));

    const imports = data.imports
      .map((bill) => {
        const hay = `${bill.billNumber} ${bill.supplierName} ${bill.dateBs} ${bill.dateAd} ${bill.items.map((i) => `${i.productName} ${i.modelNumber || ''}`).join(' ')}`;
        if (hasQ && !matchesTokens(hay, q)) return null;
        return {
          bill,
          score: hasQ ? rankScore(`${bill.billNumber} ${bill.supplierName}`, hay, q) : 0,
        };
      })
      .filter((x): x is { bill: ImportBill; score: number } => !!x)
      .sort((a, b) => b.score - a.score || b.bill.dateAd.localeCompare(a.bill.dateAd));

    const limitPerGroup = hasQ ? (tab === 'all' ? 6 : 25) : 4;

    return {
      totalCustomers: customers.length,
      totalSellers: sellers.length,
      totalProducts: products.length,
      totalBills: sales.length + imports.length,
      customers: customers.slice(0, limitPerGroup),
      sellers: sellers.slice(0, limitPerGroup),
      products: products.slice(0, limitPerGroup),
      sales: sales.slice(0, hasQ ? (tab === 'all' ? 4 : 15) : 3),
      imports: imports.slice(0, hasQ ? (tab === 'all' ? 4 : 15) : 3),
    };
  }, [data.parties, data.products, data.sales, data.imports, deferredQuery, partyBalances, tab]);

  const flatResults = useMemo<FlatResult[]>(() => {
    const list: FlatResult[] = [];
    if (tab === 'all' || tab === 'customers') {
      for (const c of results.customers) list.push({ kind: 'customer', party: c.party, balance: c.balance });
    }
    if (tab === 'all' || tab === 'sellers') {
      for (const s of results.sellers) list.push({ kind: 'seller', party: s.party, balance: s.balance });
    }
    if (tab === 'all' || tab === 'inventory') {
      for (const p of results.products) list.push({ kind: 'product', product: p.product });
    }
    if (tab === 'all' || tab === 'bills') {
      for (const s of results.sales) list.push({ kind: 'sale', invoice: s.invoice });
      for (const imp of results.imports) list.push({ kind: 'import', bill: imp.bill });
    }
    return list;
  }, [results, tab]);

  useEffect(() => {
    setActiveIndex(0);
  }, [deferredQuery, tab, open, mobileOpen]);

  // Global keyboard shortcut: Ctrl/Cmd + K
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.innerWidth < 768) {
          setMobileOpen(true);
          setTimeout(() => mobileInputRef.current?.focus(), 40);
        } else {
          setOpen(true);
          desktopInputRef.current?.focus();
        }
      } else if (e.key === 'Escape') {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close desktop dropdown when clicking outside
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

  const closeAll = () => {
    setOpen(false);
    setMobileOpen(false);
  };

  const handleSelect = (item: FlatResult) => {
    closeAll();
    if (item.kind === 'customer') {
      onNavigateWithSearch('customers', item.party.name);
    } else if (item.kind === 'seller') {
      onNavigateWithSearch('suppliers', item.party.name);
    } else if (item.kind === 'product') {
      onNavigateWithSearch('inventory', item.product.modelNumber || item.product.name);
    } else if (item.kind === 'sale') {
      onPreviewInvoice(item.invoice);
    } else if (item.kind === 'import') {
      onNavigateWithSearch('imports', item.bill.billNumber);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(flatResults.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && flatResults[activeIndex]) {
      e.preventDefault();
      handleSelect(flatResults[activeIndex]);
    }
  };

  const renderBalanceBadge = (bal: number) => {
    if (Math.abs(bal) < 0.01) {
      return <span className="text-[11px] font-medium text-slate-400">Settled</span>;
    }
    return (
      <span
        className={`text-[11px] font-bold font-mono tabular-nums whitespace-nowrap ${
          bal > 0
            ? 'text-emerald-700 dark:text-emerald-400'
            : 'text-rose-700 dark:text-rose-400'
        }`}
      >
        {formatNPR(Math.abs(bal))} {bal > 0 ? 'Dr' : 'Cr'}
      </span>
    );
  };

  const renderResultsPanel = () => {
    const showCustomers = (tab === 'all' || tab === 'customers') && results.customers.length > 0;
    const showSellers = (tab === 'all' || tab === 'sellers') && results.sellers.length > 0;
    const showProducts = (tab === 'all' || tab === 'inventory') && results.products.length > 0;
    const showSales = (tab === 'all' || tab === 'bills') && results.sales.length > 0;
    const showImports = (tab === 'all' || tab === 'bills') && results.imports.length > 0;
    const hasAny = showCustomers || showSellers || showProducts || showSales || showImports;

    let runningIdx = -1;

    return (
      <div className="flex flex-col max-h-[70vh] sm:max-h-[460px]">
        {/* Category Filter Tabs */}
        <div className="flex items-center gap-1 px-3 py-2 border-b border-slate-100 dark:border-slate-800 overflow-x-auto no-scrollbar shrink-0">
          {(
            [
              ['all', `All (${results.totalCustomers + results.totalSellers + results.totalProducts + results.totalBills})`],
              ['customers', `Customers (${results.totalCustomers})`],
              ['sellers', `Sellers (${results.totalSellers})`],
              ['inventory', `Inventory (${results.totalProducts})`],
              ['bills', `Bills (${results.totalBills})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setTab(id)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold whitespace-nowrap transition-colors ${
                tab === id
                  ? 'bg-blue-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Scrollable Results List */}
        <div className="overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {!hasAny ? (
            <div className="px-4 py-10 text-center text-xs text-slate-500">
              No matching customers, sellers, products, or bills found for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            <>
              {showCustomers && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <UserCheck className="w-3 h-3 text-emerald-600" />
                    Customers &amp; Exporters
                  </p>
                  {results.customers.map(({ party, balance }) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={`c-${party.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect({ kind: 'customer', party, balance })}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              <HighlightText text={party.name} query={deferredQuery} />
                            </span>
                            {party.roles.includes('exporter') && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold shrink-0">
                                EXPORTER
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            Customer{party.phone ? ` · ${party.phone}` : ''}{party.address ? ` · ${party.address}` : ''}
                          </p>
                        </div>
                        {renderBalanceBadge(balance)}
                      </button>
                    );
                  })}
                </div>
              )}

              {showSellers && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Truck className="w-3 h-3 text-blue-600" />
                    Sellers, Suppliers &amp; Importers
                  </p>
                  {results.sellers.map(({ party, balance }) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={`s-${party.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect({ kind: 'seller', party, balance })}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              <HighlightText text={party.name} query={deferredQuery} />
                            </span>
                            {party.roles.includes('importer') && (
                              <span className="px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 text-[9px] font-bold shrink-0">
                                IMPORTER
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            Seller / Supplier{party.phone ? ` · ${party.phone}` : ''}{party.address ? ` · ${party.address}` : ''}
                          </p>
                        </div>
                        {renderBalanceBadge(balance)}
                      </button>
                    );
                  })}
                </div>
              )}

              {showProducts && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Package className="w-3 h-3 text-indigo-600" />
                    Products &amp; Inventory Stock
                  </p>
                  {results.products.map(({ product }) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === activeIndex;
                    const thumb =
                      attachmentMap.get(product.mainImageId) ||
                      attachmentMap.get(product.imageIds?.[0] || '') ||
                      '';
                    const isOut = product.quantity <= 0;
                    const isLow = !isOut && product.quantity <= product.minStockLevel;
                    return (
                      <button
                        key={`p-${product.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect({ kind: 'product', product })}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                            {thumb ? (
                              <img src={thumb} alt={product.name} className="w-full h-full object-cover" />
                            ) : (
                              <Package className="w-4 h-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              <HighlightText text={product.name} query={deferredQuery} />
                            </p>
                            <p className="text-[11px] text-slate-500 font-mono truncate">
                              {product.modelNumber ? `[${product.modelNumber}] ` : ''}
                              {product.sku}
                              {product.brand ? ` · ${product.brand}` : ''} · Sell {formatNPR(product.sellingPrice)}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-md text-[11px] font-bold font-mono tabular-nums ${
                              isOut
                                ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300'
                                : isLow
                                ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                                : 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300'
                            }`}
                          >
                            {product.quantity} {product.unit}
                          </span>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            {isOut ? 'Out of stock' : isLow ? 'Low stock' : 'In stock'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {(showSales || showImports) && (
                <div className="py-1.5">
                  <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                    <Receipt className="w-3 h-3 text-amber-600" />
                    Sales, Export &amp; Import Bills
                  </p>
                  {results.sales.map(({ invoice }) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={`sale-${invoice.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect({ kind: 'sale', invoice })}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              <HighlightText text={invoice.customerName} query={deferredQuery} />
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0">
                              {invoice.invoiceNumber}
                            </span>
                            {invoice.saleType === 'export' && (
                              <span className="px-1 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[9px] font-bold shrink-0">
                                EXPORT
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {invoice.dateBs} BS · {invoice.items.map((it) => it.productName).join(', ')}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                          {formatNPR(invoice.grandTotal)}
                        </span>
                      </button>
                    );
                  })}
                  {results.imports.map(({ bill }) => {
                    runningIdx += 1;
                    const idx = runningIdx;
                    const active = idx === activeIndex;
                    return (
                      <button
                        key={`imp-${bill.id}`}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => handleSelect({ kind: 'import', bill })}
                        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left transition-colors ${
                          active
                            ? 'bg-blue-50 dark:bg-blue-950/50'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <ArrowDownLeft className="w-3 h-3 text-blue-600 shrink-0" />
                            <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              <HighlightText text={bill.supplierName} query={deferredQuery} />
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0">
                              {bill.billNumber}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            Import · {bill.dateBs} BS · {bill.items.map((it) => it.productName).join(', ')}
                          </p>
                        </div>
                        <span className="text-[11px] font-bold font-mono tabular-nums text-slate-800 dark:text-slate-200 shrink-0">
                          {formatNPR(bill.totalCost)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop Inline Search Bar */}
      <div ref={containerRef} className="hidden md:block relative flex-1 max-w-md mx-2">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          ref={desktopInputRef}
          type="search"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleInputKeyDown}
          placeholder="Search customer, seller, product, stock..."
          aria-label="Global search"
          className="w-full h-9 pl-9 pr-14 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/40 transition-all"
        />
        {query ? (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              desktopInputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        ) : (
          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-mono text-slate-400 pointer-events-none hidden lg:inline">
            Ctrl K
          </span>
        )}

        {open && (
          <div className="absolute left-0 right-0 top-11 z-50 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
            {renderResultsPanel()}
          </div>
        )}
      </div>

      {/* Mobile Search Trigger Button */}
      <button
        type="button"
        onClick={() => {
          setMobileOpen(true);
          setTimeout(() => mobileInputRef.current?.focus(), 40);
        }}
        aria-label="Search customers, sellers, products and stock"
        className="md:hidden w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Mobile Full-Width Smooth Search Overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="md:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-start justify-center p-3 pt-safe"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full mt-1 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
          >
            <div className="flex items-center gap-2 px-3 py-2.5 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-blue-600 shrink-0" />
              <input
                ref={mobileInputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Customer, seller, product, stock..."
                className="flex-1 bg-transparent text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    mobileInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="p-1 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="px-2 py-1 rounded-lg text-xs font-semibold text-blue-700 dark:text-blue-400"
              >
                Close
              </button>
            </div>
            {renderResultsPanel()}
          </div>
        </div>
      )}
    </>
  );
};

import React, { useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  ImagePlus,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  addAttachment,
  deleteAttachment,
  deletePayment,
  deleteSalesInvoice,
  recordLinkedPayment,
  recordReturn,
  upsertProduct,
} from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import {
  compressImageToDataUrl,
  exportToExcel,
  formatNPR,
  PAYMENT_METHODS,
  readFileAsDataUrl,
} from '../../lib/utils';
import {
  BusinessDataState,
  PaymentRecord,
  Product,
  SalesInvoice,
} from '../../types/business';
import { formatWhatsAppTemplate, resolveWhatsAppConfig } from '../../lib/contacts';
import { DualDatePicker } from '../ui/DualDatePicker';
import { matchesTokens } from '../ui/GlobalSearch';
import { Modal } from '../ui/Modal';
import { SalesBillModal } from '../ui/SalesBillModal';
import { WhatsAppActionButton, WhatsAppHeaderLink } from '../ui/WhatsAppActionButton';

interface SalesViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
  initialSearch?: string;
  searchNonce?: number;
  onPreviewInvoice: (inv: SalesInvoice) => void;
  onOpenWhatsApp?: () => void;
}

export const SalesView: React.FC<SalesViewProps> = ({
  uid,
  data,
  now,
  autoOpenNew,
  onAutoOpenHandled,
  initialSearch,
  searchNonce,
  onPreviewInvoice,
  onOpenWhatsApp,
}) => {
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [typeFilter, setTypeFilter] = useState<'all' | 'sale' | 'export'>('all');
  const [search, setSearch] = useState(initialSearch || '');
  const deferredSearch = React.useDeferredValue(search);

  React.useEffect(() => {
    if (searchNonce !== undefined && initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [searchNonce, initialSearch]);
  const [showNew, setShowNew] = useState(!!autoOpenNew);
  const [editingInvoice, setEditingInvoice] = useState<SalesInvoice | null>(null);
  const [defaultSaleType, setDefaultSaleType] = useState<'sale' | 'export'>('sale');
  const [viewImagesInv, setViewImagesInv] = useState<SalesInvoice | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [busyImageId, setBusyImageId] = useState('');
  const [payInv, setPayInv] = useState<SalesInvoice | null>(null);
  const [retInv, setRetInv] = useState<SalesInvoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesInvoice | null>(null);
  const [deletePayTarget, setDeletePayTarget] = useState<PaymentRecord | null>(null);

  // Partial payment state
  const [payAmt, setPayAmt] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payAccountId, setPayAccountId] = useState(data.accounts[0]?.id || 'cash_main');
  const [payDateAd, setPayDateAd] = useState(now.adIso);
  const [payDateBs, setPayDateBs] = useState(now.bsIso);

  // Return state
  const [retReason, setRetReason] = useState('Customer return');
  const [retQtyMap, setRetQtyMap] = useState<Record<string, string>>({});

  const attachmentMap = useMemo(
    () => new Map(data.attachments.map((a) => [a.id, a])),
    [data.attachments]
  );

  const productMap = useMemo(
    () => new Map(data.products.map((p) => [p.id, p])),
    [data.products]
  );

  const getProductImageUrl = (product?: Product | null): string => {
    if (!product) return '';
    return (
      attachmentMap.get(product.mainImageId)?.dataUrl ||
      attachmentMap.get(product.imageIds?.[0] || '')?.dataUrl ||
      ''
    );
  };

  const openNewModal = (defaultType: 'sale' | 'export' = 'sale') => {
    setEditingInvoice(null);
    setDefaultSaleType(defaultType);
    setShowNew(true);
  };

  const openEditInvoice = (inv: SalesInvoice) => {
    setEditingInvoice(inv);
    setDefaultSaleType(inv.saleType === 'export' ? 'export' : 'sale');
    setShowNew(true);
  };

  const handleUploadBillAttachment = async (inv: SalesInvoice, file: File | undefined) => {
    if (!file) return;
    setBusyImageId(`bill-${inv.id}`);
    try {
      const isImg = file.type.startsWith('image/');
      const dataUrl = isImg
        ? await compressImageToDataUrl(file, 960, 0.72)
        : await readFileAsDataUrl(file);
      if (dataUrl.length <= 740000) {
        await addAttachment(uid, {
          kind: 'sales_bill',
          refId: inv.id,
          refLabel: `${inv.invoiceNumber} · ${inv.customerName}`,
          fileName: file.name,
          mimeType: isImg ? 'image/jpeg' : file.type || 'application/pdf',
          dataUrl,
          dateAd: inv.dateAd,
          dateBs: inv.dateBs,
          amount: inv.grandTotal,
        });
      }
    } finally {
      setBusyImageId('');
    }
  };

  const handleReplaceOrAddProductImage = async (
    prod: Product,
    file: File | undefined,
    replaceAttId?: string
  ) => {
    if (!file) return;
    setBusyImageId(`prod-${prod.id}`);
    try {
      const dataUrl = await compressImageToDataUrl(file, 880, 0.72);
      const attId = await addAttachment(uid, {
        kind: 'product',
        refId: prod.id,
        refLabel: prod.name,
        fileName: file.name || 'product.jpg',
        mimeType: 'image/jpeg',
        dataUrl,
        dateAd: now.adIso,
        dateBs: now.bsIso,
        amount: prod.sellingPrice || 0,
      });
      const prevIds = prod.imageIds || [];
      const nextIds = replaceAttId
        ? prevIds.map((id) => (id === replaceAttId ? attId : id))
        : [...prevIds, attId];
      if (replaceAttId && !prevIds.includes(replaceAttId)) nextIds.push(attId);
      const nextMain =
        replaceAttId && prod.mainImageId === replaceAttId
          ? attId
          : prod.mainImageId || attId;
      const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prod;
      await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, prod.id);
      if (replaceAttId) await deleteAttachment(uid, replaceAttId);
    } finally {
      setBusyImageId('');
    }
  };

  const handleDeleteProductImage = async (prod: Product, attId: string) => {
    setBusyImageId(`del-${attId}`);
    try {
      const nextIds = (prod.imageIds || []).filter((id) => id !== attId);
      const nextMain = prod.mainImageId === attId ? nextIds[0] || '' : prod.mainImageId;
      const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prod;
      await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, prod.id);
      await deleteAttachment(uid, attId);
    } finally {
      setBusyImageId('');
    }
  };

  React.useEffect(() => {
    if (autoOpenNew) {
      openNewModal();
      onAutoOpenHandled?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpenNew]);

  const filteredSales = useMemo(() => {
    const q = deferredSearch.trim();
    return [...data.sales]
      .sort((a, b) => b.dateAd.localeCompare(a.dateAd))
      .filter((s) => {
        const effType = s.saleType === 'export' ? 'export' : 'sale';
        if (typeFilter !== 'all' && effType !== typeFilter) return false;
        if (!q) return true;
        const hay = `${s.invoiceNumber} ${effType} ${s.customerName} ${s.customerPhone} ${s.dateAd} ${s.dateBs} ${s.grandTotal} ${s.items.map((it) => `${it.productName} ${it.modelNumber || ''} ${it.sku || ''}`).join(' ')}`;
        return matchesTokens(hay, q);
      });
  }, [data.sales, deferredSearch, typeFilter]);

  const customerPayments = useMemo(
    () => [...data.payments].filter((p) => p.direction === 'in').sort((a, b) => b.dateAd.localeCompare(a.dateAd)),
    [data.payments]
  );

  const handlePartialPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payInv) return;
    const amt = Number(payAmt);
    if (!amt || amt <= 0) return;
    await recordLinkedPayment(
      uid,
      {
        direction: 'in',
        partyId: payInv.customerId,
        partyName: payInv.customerName,
        refType: 'sale',
        refId: payInv.id,
        refNumber: payInv.invoiceNumber,
        accountId: payAccountId || data.accounts[0]?.id || 'cash_main',
        method: payMethod,
        amount: amt,
        dateAd: payDateAd,
        dateBs: payDateBs,
        notes: `Payment for Invoice ${payInv.invoiceNumber}`,
      },
      payInv
    );
    setPayInv(null);
    setPayAmt('');
  };

  const handleSalesReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!retInv) return;
    const retItems = retInv.items
      .map((it) => {
        const q = Number(retQtyMap[it.productId] || 0);
        return {
          productId: it.productId,
          productName: it.productName,
          quantity: q,
          rate: it.rate,
          lineTotal: q * it.rate,
        };
      })
      .filter((it) => it.quantity > 0);
    if (retItems.length === 0) return;
    const totalAmount = retItems.reduce((s, it) => s + it.lineTotal, 0);
    await recordReturn(
      uid,
      {
        kind: 'sales_return',
        refId: retInv.id,
        refNumber: retInv.invoiceNumber,
        partyId: retInv.customerId,
        partyName: retInv.customerName,
        items: retItems,
        totalAmount,
        dateAd: now.adIso,
        dateBs: now.bsIso,
        reason: retReason.trim() || 'Sales return',
      },
      data.products
    );
    setRetInv(null);
    setRetQtyMap({});
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Sales &amp; Export Bills
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Create, edit &amp; manage domestic sales and export invoices with images, PDFs, WhatsApp/Email sharing, and payments.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <WhatsAppHeaderLink
            whatsappConfig={data.settings?.whatsappConfig}
            onClick={onOpenWhatsApp}
          />
          <button
            type="button"
            onClick={() =>
              exportToExcel(
                filteredSales.map((s) => ({
                  'Invoice No.': s.invoiceNumber,
                  Category: s.saleType === 'export' ? 'EXPORT' : 'SALE',
                  Customer: s.customerName,
                  Phone: s.customerPhone,
                  'Date (AD)': s.dateAd,
                  'Date (BS)': s.dateBs,
                  Type: s.taxMode.toUpperCase(),
                  Subtotal: s.subtotal,
                  VAT: s.taxAmount,
                  'Grand Total': s.grandTotal,
                  Paid: s.paidAmount,
                  Due: s.dueAmount,
                  Status: s.status,
                })),
                'Sales',
                'Sales_Export_Register.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export Excel
          </button>
          <button
            type="button"
            onClick={() => openNewModal('export')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            New Export Bill
          </button>
          <button
            type="button"
            onClick={() => openNewModal('sale')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" />
            Create Sales Bill
          </button>
        </div>
      </div>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-slate-200/70 dark:bg-slate-800/80">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'invoices' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Invoice History ({data.sales.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
              tab === 'payments' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Customer Payments ({customerPayments.length})
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tab === 'invoices' && (
            <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-[11px] font-semibold">
              {(['all', 'sale', 'export'] as const).map((tf) => {
                const count =
                  tf === 'all'
                    ? data.sales.length
                    : tf === 'export'
                      ? data.sales.filter((s) => s.saleType === 'export').length
                      : data.sales.filter((s) => s.saleType !== 'export').length;
                return (
                  <button
                    key={tf}
                    type="button"
                    onClick={() => setTypeFilter(tf)}
                    className={`px-2.5 py-1 rounded-lg capitalize ${
                      typeFilter === tf
                        ? 'bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-400 shadow-sm'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tf === 'all' ? 'All' : tf === 'sale' ? 'Sales' : 'Exports'} ({count})
                  </button>
                );
              })}
            </div>
          )}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search invoice #, customer, model..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-9 pr-3 w-52 sm:w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
        </div>
      </div>

      {tab === 'invoices' ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {filteredSales.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No sales bills created yet. Click &ldquo;Create Sales Bill&rdquo; to generate a professional PDF invoice.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredSales.map((inv) => {
                const billAtts = data.attachments.filter(
                  (a) => a.kind === 'sales_bill' && a.refId === inv.id
                );
                const firstThumb =
                  billAtts.find((a) => a.mimeType.startsWith('image/'))?.dataUrl ||
                  inv.items
                    .map((it) => getProductImageUrl(productMap.get(it.productId)))
                    .find(Boolean);
                const totalImgs =
                  billAtts.length +
                  inv.items.reduce(
                    (s, it) => s + (productMap.get(it.productId)?.imageIds?.length || 0),
                    0
                  );
                const isExport = inv.saleType === 'export';
                return (
                <div key={inv.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-800/30 transition-colors">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => setViewImagesInv(inv)}
                      title="View & Edit Bill / Product Images"
                      className="relative w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0 hover:ring-2 hover:ring-blue-500 transition-all"
                    >
                      {firstThumb ? (
                        <img src={firstThumb} alt={inv.invoiceNumber} className="w-full h-full object-cover" />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                      {totalImgs > 0 && (
                        <span className="absolute bottom-0 right-0 px-1 text-[9px] font-bold bg-slate-900/75 text-white rounded-tl">
                          {totalImgs}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onPreviewInvoice(inv)}
                      className="min-w-0 text-left flex-1"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{inv.customerName}</p>
                        {isExport && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold tracking-wide shrink-0">
                            EXPORT
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                        {inv.invoiceNumber} · {inv.taxMode.toUpperCase()} · {inv.dateBs} BS · {inv.items.map((it) => `${it.modelNumber || it.productName} (-${it.quantity})`).join(', ')}
                      </p>
                    </button>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <div className="text-right">
                      <p className="text-sm font-bold font-mono tabular-nums">{formatNPR(inv.grandTotal, true)}</p>
                      <p className={`text-[11px] font-semibold ${
                        inv.status === 'paid' ? 'text-emerald-600' : inv.status === 'partial' ? 'text-amber-600' : 'text-rose-600'
                      }`}>
                        {inv.status === 'paid' ? 'Paid' : `Due ${formatNPR(inv.dueAmount)}`}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      {(() => {
                        const bizName =
                          inv.businessSnapshot?.businessName ||
                          data.settings?.businessName ||
                          'Dipika Electronic Center';
                        const waCfg = resolveWhatsAppConfig(data.settings?.whatsappConfig, bizName);
                        const msg = formatWhatsAppTemplate(waCfg.templates.saleInvoice, {
                          business: bizName,
                          party: inv.customerName,
                          label: isExport ? 'Export Invoice' : inv.taxMode === 'vat' ? 'VAT Tax Invoice' : 'Sales Bill',
                          number: inv.invoiceNumber,
                          date: `${inv.dateBs} BS (${inv.dateAd} AD)`,
                          total: formatNPR(inv.grandTotal, true),
                          paid: formatNPR(inv.paidAmount, true),
                          due: formatNPR(inv.dueAmount, true),
                          signature: waCfg.signature,
                        });
                        return (
                          <WhatsAppActionButton
                            name={inv.customerName}
                            phone={inv.customerPhone}
                            message={msg}
                            whatsappConfig={data.settings?.whatsappConfig}
                            businessName={bizName}
                            onOpenWhatsApp={onOpenWhatsApp}
                          />
                        );
                      })()}
                      <button
                        type="button"
                        onClick={() => setViewImagesInv(inv)}
                        title="View / Edit Images"
                        aria-label={`View images for ${inv.invoiceNumber}`}
                        className="p-2 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditInvoice(inv)}
                        title="Edit Price, Rate, Items & Images"
                        aria-label={`Edit invoice ${inv.invoiceNumber}`}
                        className="p-2 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onPreviewInvoice(inv)}
                        title="View / Download / Share PDF"
                        className="p-2 rounded-lg text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                      >
                        <Share2 className="w-4 h-4" />
                      </button>
                      {inv.dueAmount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setPayInv(inv);
                            setPayAmt(String(inv.dueAmount));
                            setPayAccountId(data.accounts[0]?.id || 'cash_main');
                          }}
                          title="Record Payment"
                          className="p-2 rounded-lg text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                        >
                          <Wallet className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRetInv(inv);
                          setRetQtyMap({});
                        }}
                        title="Sales Return"
                        className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(inv)}
                        title="Delete Invoice & Restore Stock"
                        className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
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
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {customerPayments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No customer payments received yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {customerPayments.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{p.partyName}</p>
                    <p className="text-xs text-slate-500 font-mono">{p.refNumber} · {p.method} · {p.dateBs} BS</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <p className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      +{formatNPR(p.amount, true)}
                    </p>
                    <button
                      type="button"
                      onClick={() => setDeletePayTarget(p)}
                      title="Delete Payment from All Ledgers"
                      aria-label={`Delete payment ${p.refNumber}`}
                      className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Sales & Export Bill Modal */}
      <SalesBillModal
        open={showNew}
        uid={uid}
        data={data}
        now={now}
        editingInvoice={editingInvoice}
        defaultSaleType={defaultSaleType}
        onClose={() => {
          setShowNew(false);
          setEditingInvoice(null);
        }}
        onSaved={(inv, meta) => {
          if (!meta.wasEditing) {
            onPreviewInvoice(inv);
          }
        }}
      />

      {/* Partial Payment Modal */}
      <Modal open={!!payInv} onClose={() => setPayInv(null)} title={`Receive Payment — ${payInv?.invoiceNumber || ''}`} maxWidthClass="max-w-md">
        <form onSubmit={handlePartialPay} className="space-y-3">
          <div>
            <label className="text-xs font-semibold block mb-1">Amount Received (NPR)</label>
            <input type="number" required min="0.01" max={payInv?.dueAmount} step="0.01" value={payAmt} onChange={(e) => setPayAmt(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
          </div>
          <DualDatePicker dateAd={payDateAd} dateBs={payDateBs} onChange={(a, b) => { setPayDateAd(a); setPayDateBs(b); }} />
          <div className="grid grid-cols-2 gap-2">
            <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)} className="h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={payAccountId} onChange={(e) => setPayAccountId(e.target.value)} className="h-10 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
              {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <button type="submit" className="w-full h-10 rounded-xl bg-emerald-600 text-white text-sm font-semibold">Record Payment Received</button>
        </form>
      </Modal>

      {/* Sales Return Modal */}
      <Modal open={!!retInv} onClose={() => setRetInv(null)} title={`Sales Return — ${retInv?.invoiceNumber || ''}`} maxWidthClass="max-w-lg">
        <form onSubmit={handleSalesReturn} className="space-y-3">
          {retInv?.items.map((it) => (
            <div key={it.productId} className="flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold">
                  {it.modelNumber ? `[${it.modelNumber}] ` : ''}{it.productName}
                </p>
                <p className="text-slate-500">Sold: {it.quantity} {it.unit}</p>
              </div>
              <input
                type="number"
                min="0"
                max={it.quantity}
                step="any"
                placeholder="Return Qty"
                value={retQtyMap[it.productId] || ''}
                onChange={(e) => setRetQtyMap((prev) => ({ ...prev, [it.productId]: e.target.value }))}
                className="w-24 h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
              />
            </div>
          ))}
          <input value={retReason} onChange={(e) => setRetReason(e.target.value)} placeholder="Reason for return" className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          <button type="submit" className="w-full h-10 rounded-xl bg-rose-600 text-white text-sm font-semibold">Process Sales Return</button>
        </form>
      </Modal>

      {/* Delete Sales Invoice Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Sales Invoice"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete invoice <strong>{deleteTarget?.invoiceNumber}</strong> for <strong>{deleteTarget?.customerName}</strong>?
            This will completely remove the invoice, its linked payments, sales returns, and bill attachments from every ledger (Customer, Cash &amp; Bank, Dashboard &amp; Reports) and restore inventory stock.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget) return;
                await deleteSalesInvoice(
                  uid,
                  deleteTarget,
                  data.products,
                  data.payments,
                  data.returns,
                  data.attachments
                );
                setDeleteTarget(null);
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Delete From All Ledgers
            </button>
          </div>
        </div>
      </Modal>

      {/* Delete Customer Payment Confirmation Modal */}
      <Modal
        open={!!deletePayTarget}
        onClose={() => setDeletePayTarget(null)}
        title="Delete Payment Receipt"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete payment of <strong>{deletePayTarget ? formatNPR(deletePayTarget.amount, true) : ''}</strong> from <strong>{deletePayTarget?.partyName}</strong> ({deletePayTarget?.refNumber})?
            It will be removed from the Customer Ledger, Cash &amp; Bank, Dashboard, and linked invoice balance will be recalculated.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeletePayTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deletePayTarget) return;
                await deletePayment(uid, deletePayTarget, data.sales, data.imports, data.attachments);
                setDeletePayTarget(null);
              }}
              className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold hover:bg-rose-700"
            >
              Delete Payment
            </button>
          </div>
        </div>
      </Modal>
      {/* View & Edit Sales / Export Bill & Product Images Modal */}
      {(() => {
        const liveInv = viewImagesInv
          ? data.sales.find((s) => s.id === viewImagesInv.id) || viewImagesInv
          : null;
        const billAtts = liveInv
          ? data.attachments.filter((a) => a.kind === 'sales_bill' && a.refId === liveInv.id)
          : [];
        return (
          <Modal
            open={!!liveInv}
            onClose={() => setViewImagesInv(null)}
            title={`Images & Docs — ${liveInv?.invoiceNumber || ''}`}
            subtitle={liveInv ? `${liveInv.customerName} · Click any image to view full screen, or add/replace/remove photos` : ''}
            maxWidthClass="max-w-2xl"
          >
            {liveInv && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <span>
                      Total: <strong className="font-mono">{formatNPR(liveInv.grandTotal, true)}</strong> · {liveInv.items.length} item(s)
                    </span>
                    {liveInv.saleType === 'export' && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold">
                        EXPORT
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setViewImagesInv(null);
                      openEditInvoice(liveInv);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Prices / Rates / Items
                  </button>
                </div>

                {/* Attached Bill / Export Document Images */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Bill / Export Document Attachments ({billAtts.length})
                    </h3>
                    <div className="flex gap-1.5">
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-blue-400 text-[11px] font-semibold text-blue-700 dark:text-blue-400 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/40">
                        <Camera className="w-3.5 h-3.5" />
                        Camera
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="hidden"
                          onChange={(e) => handleUploadBillAttachment(liveInv, e.target.files?.[0])}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold cursor-pointer hover:bg-blue-800">
                        <Upload className="w-3.5 h-3.5" />
                        {busyImageId === `bill-${liveInv.id}` ? 'Uploading...' : 'Add File'}
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => handleUploadBillAttachment(liveInv, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                  {billAtts.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">No bill or export document attached yet.</p>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      {billAtts.map((att) => {
                        const isImg = att.mimeType.startsWith('image/');
                        return (
                          <div key={att.id} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-950">
                            {isImg ? (
                              <img
                                src={att.dataUrl}
                                alt={att.fileName}
                                onClick={() => setZoomImage(att.dataUrl)}
                                className="w-full h-32 object-cover cursor-zoom-in"
                              />
                            ) : (
                              <a
                                href={att.dataUrl}
                                download={att.fileName}
                                className="h-32 flex flex-col items-center justify-center gap-1 text-blue-700 dark:text-blue-400 text-xs font-semibold"
                              >
                                <ExternalLink className="w-6 h-6" />
                                Download PDF
                              </a>
                            )}
                            <div className="p-2 flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-slate-600 dark:text-slate-300">{att.fileName}</span>
                              <button
                                type="button"
                                onClick={() => deleteAttachment(uid, att.id)}
                                className="text-rose-600 hover:underline shrink-0 font-semibold"
                              >
                                Delete
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Product Photos */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Product Photos on This Bill
                  </h3>
                  <div className="space-y-2.5">
                    {liveInv.items.map((it, i) => {
                      const prod = productMap.get(it.productId);
                      const prodAtts = prod
                        ? (prod.imageIds || [])
                            .map((id) => attachmentMap.get(id))
                            .filter((x): x is NonNullable<typeof x> => !!x)
                        : [];
                      return (
                        <div
                          key={`${it.productId}-${i}`}
                          className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                {it.modelNumber ? `[${it.modelNumber}] ` : ''}{it.productName}
                              </p>
                              <p className="text-[11px] font-mono text-slate-500">
                                Qty {it.quantity} {it.unit} · Rate {formatNPR(it.rate)} · Total {formatNPR(it.lineTotal)}
                              </p>
                            </div>
                            {prod && (
                              <div className="flex gap-1.5">
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold cursor-pointer">
                                  <Camera className="w-3.5 h-3.5 text-blue-600" />
                                  Camera
                                  <input
                                    type="file"
                                    accept="image/*"
                                    capture="environment"
                                    className="hidden"
                                    onChange={(e) => handleReplaceOrAddProductImage(prod, e.target.files?.[0])}
                                  />
                                </label>
                                <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer hover:bg-emerald-700">
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  {busyImageId === `prod-${prod.id}` ? 'Saving...' : 'Add Photo'}
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={(e) => handleReplaceOrAddProductImage(prod, e.target.files?.[0])}
                                  />
                                </label>
                              </div>
                            )}
                          </div>
                          {prodAtts.length === 0 ? (
                            <p className="text-[11px] text-slate-500 italic">No photo uploaded for this product yet.</p>
                          ) : (
                            <div className="flex flex-wrap gap-2.5">
                              {prodAtts.map((att) => (
                                <div key={att.id} className="w-24 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden bg-white dark:bg-slate-900">
                                  <img
                                    src={att.dataUrl}
                                    alt={it.productName}
                                    onClick={() => setZoomImage(att.dataUrl)}
                                    className="w-full h-20 object-cover cursor-zoom-in"
                                  />
                                  <div className="flex divide-x divide-slate-200 dark:divide-slate-700 text-[10px] font-semibold">
                                    {prod && (
                                      <label className="flex-1 py-1 text-center text-blue-700 dark:text-blue-400 cursor-pointer hover:bg-blue-50 dark:hover:bg-blue-950/40">
                                        Replace
                                        <input
                                          type="file"
                                          accept="image/*"
                                          className="hidden"
                                          onChange={(e) => handleReplaceOrAddProductImage(prod, e.target.files?.[0], att.id)}
                                        />
                                      </label>
                                    )}
                                    {prod && (
                                      <button
                                        type="button"
                                        disabled={busyImageId === `del-${att.id}`}
                                        onClick={() => handleDeleteProductImage(prod, att.id)}
                                        className="flex-1 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                      >
                                        Del
                                      </button>
                                    )}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </Modal>
        );
      })()}

      {/* Full-Screen Image Zoom Lightbox */}
      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setZoomImage(null)}
            aria-label="Close image viewer"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={zoomImage}
            alt="Full view"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[88vh] rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};

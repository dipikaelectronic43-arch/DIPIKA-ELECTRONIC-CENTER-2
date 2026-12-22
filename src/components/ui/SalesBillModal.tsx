import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  FileText,
  ImagePlus,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  addAttachment,
  deleteAttachment,
  recordSalesInvoice,
  syncPartyForTransaction,
  updateSalesInvoice,
  upsertProduct,
} from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import {
  compressImageToDataUrl,
  formatNPR,
  generateNextInvoiceNumber,
  normalizeText,
  PAYMENT_METHODS,
  readFileAsDataUrl,
} from '../../lib/utils';
import {
  BusinessDataState,
  Party,
  Product,
  SaleLineItem,
  SalesInvoice,
  TaxMode,
} from '../../types/business';
import { ContactPhoneInput } from './ContactPhoneInput';
import { DualDatePicker } from './DualDatePicker';
import { Modal } from './Modal';

export interface SalesBillSavedMeta {
  wasEditing: boolean;
  partyCreated: boolean;
  partyUpdated: boolean;
  partyName: string;
}

interface DraftSaleRow {
  productId: string;
  quantity: string;
  rate: string;
  discount: string;
  imageFile?: File | null;
  imagePreview?: string;
  removeExistingImage?: boolean;
}

interface SalesBillModalProps {
  open: boolean;
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  editingInvoice?: SalesInvoice | null;
  initialCustomer?: Party | null;
  defaultSaleType?: 'sale' | 'export';
  onClose: () => void;
  onSaved?: (invoice: SalesInvoice, meta: SalesBillSavedMeta) => void;
}

export const SalesBillModal: React.FC<SalesBillModalProps> = ({
  open,
  uid,
  data,
  now,
  editingInvoice = null,
  initialCustomer = null,
  defaultSaleType = 'sale',
  onClose,
  onSaved,
}) => {
  const settings = data.settings;

  const [customerId, setCustomerId] = useState('');
  const [newCustomerName, setNewCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerPan, setCustomerPan] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [saleType, setSaleType] = useState<'sale' | 'export'>(defaultSaleType);
  const [taxMode, setTaxMode] = useState<TaxMode>(settings?.taxMode || 'pan');
  const [taxRate, setTaxRate] = useState(String(settings?.defaultTaxRate ?? 13));
  const [dateAd, setDateAd] = useState(now.adIso);
  const [dateBs, setDateBs] = useState(now.bsIso);
  const [dueDateAd, setDueDateAd] = useState('');
  const [items, setItems] = useState<DraftSaleRow[]>([
    { productId: '', quantity: '1', rate: '', discount: '0' },
  ]);
  const [billDiscount, setBillDiscount] = useState('0');
  const [additionalCharges, setAdditionalCharges] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState(settings?.defaultPaymentMethod || 'Cash');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id || 'cash_main');
  const [notes, setNotes] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [removedBillAttIds, setRemovedBillAttIds] = useState<string[]>([]);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const attachmentMap = useMemo(
    () => new Map(data.attachments.map((a) => [a.id, a])),
    [data.attachments]
  );

  const customerParties = useMemo(
    () =>
      data.parties.filter(
        (p) => p.roles.includes('customer') || p.roles.includes('exporter')
      ),
    [data.parties]
  );

  const otherParties = useMemo(
    () =>
      data.parties.filter(
        (p) => !p.roles.includes('customer') && !p.roles.includes('exporter')
      ),
    [data.parties]
  );

  const getProductImageUrl = (product?: Product | null): string => {
    if (!product) return '';
    return (
      attachmentMap.get(product.mainImageId)?.dataUrl ||
      attachmentMap.get(product.imageIds?.[0] || '')?.dataUrl ||
      ''
    );
  };

  // Detect duplicate match when typing a new customer so the user can reuse the saved record in one click
  const matchedExistingParty = useMemo(() => {
    if (customerId) return null;
    const normName = normalizeText(newCustomerName);
    const cleanPhone = customerPhone.trim();
    const cleanPan = customerPan.trim().toLowerCase();
    if (!normName && !cleanPhone && !cleanPan) return null;
    return (
      data.parties.find((p) => {
        if (normName && normName.length >= 2 && normalizeText(p.name) === normName) return true;
        if (cleanPhone && cleanPhone.length >= 7 && p.phone?.trim() === cleanPhone) return true;
        if (cleanPan && cleanPan.length >= 4 && p.panNumber?.trim().toLowerCase() === cleanPan) return true;
        return false;
      }) || null
    );
  }, [customerId, newCustomerName, customerPhone, customerPan, data.parties]);

  // Initialize form whenever modal opens
  useEffect(() => {
    if (!open) return;

    if (editingInvoice) {
      setCustomerId(editingInvoice.customerId || '');
      setNewCustomerName(editingInvoice.customerId ? '' : editingInvoice.customerName || '');
      setCustomerPhone(editingInvoice.customerPhone || '');
      setCustomerEmail(editingInvoice.customerEmail || '');
      setCustomerAddress(editingInvoice.customerAddress || '');
      setCustomerPan(editingInvoice.customerPan || '');
      setInvoiceNumber(editingInvoice.invoiceNumber);
      setSaleType(editingInvoice.saleType === 'export' ? 'export' : 'sale');
      setTaxMode(editingInvoice.taxMode || 'pan');
      setTaxRate(String(editingInvoice.taxRate ?? (settings?.defaultTaxRate ?? 13)));
      setDateAd(editingInvoice.dateAd || now.adIso);
      setDateBs(editingInvoice.dateBs || now.bsIso);
      setDueDateAd(editingInvoice.dueDateAd || '');
      setItems(
        editingInvoice.items.length > 0
          ? editingInvoice.items.map((it) => ({
              productId: it.productId,
              quantity: String(it.quantity),
              rate: String(it.rate),
              discount: String(it.discount || 0),
            }))
          : [{ productId: '', quantity: '1', rate: '', discount: '0' }]
      );
      setBillDiscount(String(editingInvoice.discount || 0));
      setAdditionalCharges(String(editingInvoice.additionalCharges || 0));
      setPaidAmount(String(editingInvoice.paidAmount || 0));
      setPaymentMethod(editingInvoice.paymentMethod || settings?.defaultPaymentMethod || 'Cash');
      setAccountId(editingInvoice.accountId || data.accounts[0]?.id || 'cash_main');
      setNotes(editingInvoice.notes || '');
      setBillFile(null);
      setRemovedBillAttIds([]);
      setError('');
      return;
    }

    const nextNum = generateNextInvoiceNumber(
      settings?.invoicePrefix || 'DEC',
      data.sales.map((s) => s.invoiceNumber)
    );
    setInvoiceNumber(nextNum);
    setSaleType(
      initialCustomer?.roles.includes('exporter') && !initialCustomer?.roles.includes('customer')
        ? 'export'
        : defaultSaleType
    );
    setTaxMode(settings?.taxMode || 'pan');
    setTaxRate(String(settings?.defaultTaxRate ?? 13));
    setDateAd(now.adIso);
    setDateBs(now.bsIso);
    setDueDateAd('');
    setItems([{ productId: '', quantity: '1', rate: '', discount: '0' }]);
    setBillDiscount('0');
    setAdditionalCharges('0');
    setPaidAmount('0');
    setPaymentMethod(settings?.defaultPaymentMethod || 'Cash');
    setAccountId(data.accounts[0]?.id || 'cash_main');
    setNotes('');
    setBillFile(null);
    setRemovedBillAttIds([]);
    setError('');

    if (initialCustomer) {
      setCustomerId(initialCustomer.id);
      setNewCustomerName('');
      setCustomerPhone(initialCustomer.phone || '');
      setCustomerEmail(initialCustomer.email || '');
      setCustomerAddress(initialCustomer.address || '');
      setCustomerPan(initialCustomer.panNumber || '');
    } else {
      setCustomerId('');
      setNewCustomerName('');
      setCustomerPhone('');
      setCustomerEmail('');
      setCustomerAddress('');
      setCustomerPan('');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingInvoice?.id, initialCustomer?.id, defaultSaleType]);

  const handleSelectCustomer = (cid: string) => {
    setCustomerId(cid);
    const c = data.parties.find((x) => x.id === cid);
    if (c) {
      setNewCustomerName('');
      setCustomerPhone(c.phone || '');
      setCustomerEmail(c.email || '');
      setCustomerAddress(c.address || '');
      setCustomerPan(c.panNumber || '');
    } else {
      setCustomerPhone('');
      setCustomerEmail('');
      setCustomerAddress('');
      setCustomerPan('');
    }
  };

  const handlePickProduct = (idx: number, pid: string) => {
    const prod = data.products.find((p) => p.id === pid);
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx ? { ...row, productId: pid, rate: prod ? String(prod.sellingPrice) : row.rate } : row
      )
    );
  };

  const handleRowImageSelect = async (idx: number, file: File | undefined) => {
    if (!file) return;
    const preview = await compressImageToDataUrl(file, 360, 0.72);
    setItems((prev) =>
      prev.map((r, i) =>
        i === idx ? { ...r, imageFile: file, imagePreview: preview, removeExistingImage: false } : r
      )
    );
  };

  const subtotal = items.reduce(
    (s, it) =>
      s + Math.max(0, (Number(it.quantity) || 0) * (Number(it.rate) || 0) - (Number(it.discount) || 0)),
    0
  );
  const discNum = Number(billDiscount) || 0;
  const addNum = Number(additionalCharges) || 0;
  const taxable = Math.max(0, subtotal - discNum + addNum);
  const vatAmount = taxMode === 'vat' ? (taxable * (Number(taxRate) || 0)) / 100 : 0;
  const grandTotal = taxable + vatAmount;
  const duePreview = Math.max(0, grandTotal - (Number(paidAmount) || 0));

  const selectedParty = customerId ? data.parties.find((p) => p.id === customerId) : null;

  const handleSaveInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const invNo = invoiceNumber.trim();
    if (!invNo) {
      setError('Invoice number is required.');
      return;
    }
    if (
      data.sales.some(
        (s) => s.id !== editingInvoice?.id && s.invoiceNumber.toLowerCase() === invNo.toLowerCase()
      )
    ) {
      setError(`Invoice number "${invNo}" already exists. Use a unique number.`);
      return;
    }
    if (!customerId && !newCustomerName.trim()) {
      setError('Select an existing customer or enter a new customer name.');
      return;
    }
    const validRows = items.filter((it) => it.productId && Number(it.quantity) > 0);
    if (validRows.length === 0) {
      setError('Add at least one product to generate a bill.');
      return;
    }

    if (!settings?.allowNegativeStock) {
      const requestedByProd = new Map<string, number>();
      for (const row of validRows) {
        requestedByProd.set(
          row.productId,
          (requestedByProd.get(row.productId) || 0) + Number(row.quantity)
        );
      }
      for (const [pid, reqQty] of requestedByProd.entries()) {
        const prod = data.products.find((p) => p.id === pid);
        if (!prod) continue;
        const prevQty = editingInvoice
          ? editingInvoice.items
              .filter((it) => it.productId === pid)
              .reduce((s, it) => s + it.quantity, 0)
          : 0;
        const available = prod.quantity + prevQty;
        if (available < reqQty) {
          const label = prod.modelNumber ? `${prod.name} (${prod.modelNumber})` : prod.name;
          setError(
            `Insufficient stock for "${label}". Available: ${available} ${prod.unit}, requested: ${reqQty}.`
          );
          return;
        }
      }
    }

    setSaving(true);
    try {
      // Automatically save new customer details or update existing party record for future sales & purchases
      const syncedParty = await syncPartyForTransaction(
        uid,
        data.parties,
        customerId,
        {
          name: selectedParty?.name || newCustomerName.trim(),
          phone: customerPhone.trim(),
          email: customerEmail.trim(),
          address: customerAddress.trim(),
          panNumber: customerPan.trim(),
        },
        saleType === 'export' ? ['customer', 'exporter'] : ['customer'],
        'receivable'
      );

      // Upload, replace, or remove any product images modified inside the invoice rows
      for (const row of validRows) {
        const prod = data.products.find((p) => p.id === row.productId);
        if (!prod) continue;
        if (row.imageFile) {
          const dataUrl = await compressImageToDataUrl(row.imageFile, 880, 0.72);
          const attId = await addAttachment(uid, {
            kind: 'product',
            refId: prod.id,
            refLabel: prod.name,
            fileName: row.imageFile.name || 'product.jpg',
            mimeType: 'image/jpeg',
            dataUrl,
            dateAd,
            dateBs,
            amount: Number(row.rate) || prod.sellingPrice || 0,
          });
          const oldMainId = prod.mainImageId;
          const shouldReplaceMain = !!row.removeExistingImage && !!oldMainId;
          const prevIds = prod.imageIds || [];
          const nextIds = shouldReplaceMain
            ? prevIds.map((id) => (id === oldMainId ? attId : id))
            : [...prevIds, attId];
          if (!nextIds.includes(attId)) nextIds.push(attId);
          const nextMain = shouldReplaceMain || !oldMainId ? attId : oldMainId;
          const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prod;
          await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, prod.id);
          if (shouldReplaceMain) await deleteAttachment(uid, oldMainId);
        } else if (
          row.removeExistingImage &&
          (prod.mainImageId || (prod.imageIds || []).length > 0)
        ) {
          const removeId = prod.mainImageId || prod.imageIds[0];
          const nextIds = (prod.imageIds || []).filter((id) => id !== removeId);
          const nextMain = nextIds[0] || '';
          const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prod;
          await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, prod.id);
          if (removeId) await deleteAttachment(uid, removeId);
        }
      }

      const saleItems: SaleLineItem[] = validRows.map((row) => {
        const prod = data.products.find((p) => p.id === row.productId)!;
        const qty = Number(row.quantity);
        const rate = Number(row.rate) || 0;
        const disc = Number(row.discount) || 0;
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          modelNumber: prod.modelNumber || '',
          description: prod.description || '',
          quantity: qty,
          unit: prod.unit,
          rate,
          discount: disc,
          costAtSale: prod.avgCostPrice || prod.purchasePrice || 0,
          lineTotal: Math.max(0, qty * rate - disc),
        };
      });

      const paid = Math.min(grandTotal, Math.max(0, Number(paidAmount) || 0));
      const due = Math.max(0, grandTotal - paid);
      const status: 'paid' | 'partial' | 'unpaid' =
        due <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

      const bizSnap = editingInvoice?.businessSnapshot || {
        businessName: settings?.businessName || 'Dipika Electronic Center',
        address: settings?.address || '',
        phone: settings?.phone || '',
        email: settings?.email || '',
        panNumber: settings?.panNumber || '',
        vatNumber: settings?.vatNumber || '',
        logoDataUrl: settings?.logoDataUrl || '',
      };

      const invoicePayload: Omit<SalesInvoice, 'id' | 'ownerId'> = {
        invoiceNumber: invNo,
        saleType,
        customerId: syncedParty.id,
        customerName: syncedParty.name,
        customerPhone: syncedParty.phone,
        customerEmail: syncedParty.email,
        customerAddress: syncedParty.address,
        customerPan: syncedParty.panNumber,
        businessSnapshot: bizSnap,
        dateAd,
        dateBs,
        dueDateAd,
        taxMode,
        items: saleItems,
        subtotal: Number(subtotal.toFixed(2)),
        discount: discNum,
        additionalCharges: addNum,
        taxRate: taxMode === 'vat' ? Number(taxRate) || 0 : 0,
        taxAmount: Number(vatAmount.toFixed(2)),
        grandTotal: Number(grandTotal.toFixed(2)),
        paidAmount: Number(paid.toFixed(2)),
        dueAmount: Number(due.toFixed(2)),
        paymentMethod,
        accountId: accountId || data.accounts[0]?.id || 'cash_main',
        status,
        notes: notes.trim() || settings?.invoiceFooterNote || '',
        revisionCount: editingInvoice ? (editingInvoice.revisionCount || 0) + 1 : 0,
      };

      let targetId: string;
      const wasEditing = !!editingInvoice;
      if (editingInvoice) {
        await updateSalesInvoice(uid, editingInvoice, invoicePayload, data.products);
        targetId = editingInvoice.id;
        for (const attId of removedBillAttIds) {
          await deleteAttachment(uid, attId);
        }
      } else {
        targetId = await recordSalesInvoice(uid, invoicePayload, data.products);
      }

      if (billFile) {
        const isImg = billFile.type.startsWith('image/');
        const dataUrl = isImg
          ? await compressImageToDataUrl(billFile, 960, 0.72)
          : await readFileAsDataUrl(billFile);
        if (dataUrl.length <= 740000) {
          await addAttachment(uid, {
            kind: 'sales_bill',
            refId: targetId,
            refLabel: `${invNo} · ${syncedParty.name}`,
            fileName: billFile.name,
            mimeType: isImg ? 'image/jpeg' : billFile.type || 'application/pdf',
            dataUrl,
            dateAd,
            dateBs,
            amount: grandTotal,
          });
        }
      }

      const savedInvoice: SalesInvoice = { id: targetId, ownerId: uid, ...invoicePayload };
      onClose();
      onSaved?.(savedInvoice, {
        wasEditing,
        partyCreated: syncedParty.created,
        partyUpdated: syncedParty.updated,
        partyName: syncedParty.name,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={
          editingInvoice
            ? `Edit ${saleType === 'export' ? 'Export' : 'Sales'} Bill — ${editingInvoice.invoiceNumber}`
            : saleType === 'export'
              ? 'Create Export Invoice'
              : selectedParty
                ? `Create Sales Bill — ${selectedParty.name}`
                : 'Create Customer Sales Bill'
        }
        subtitle={
          editingInvoice
            ? 'Edit prices, rates, quantities, bill type, or view/replace/remove product & bill images. Stock & customer details update automatically.'
            : 'Updates stock, customer ledger, COGS, saves customer details for future sales & purchases, and generates a PDF invoice'
        }
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSaveInvoice} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          {/* Invoice Number, Sale/Export Type & Tax Template */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Invoice Number *</label>
              <input
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono font-semibold"
              />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Bill Type</label>
              <select
                value={saleType}
                onChange={(e) => setSaleType(e.target.value as 'sale' | 'export')}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-semibold"
              >
                <option value="sale">Domestic Sale</option>
                <option value="export">Export Sale</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Template (Nepal Tax)</label>
              <select
                value={taxMode}
                onChange={(e) => setTaxMode(e.target.value as TaxMode)}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              >
                <option value="pan">PAN Sales Bill (No VAT)</option>
                <option value="vat">VAT Tax Invoice (13%)</option>
              </select>
            </div>
            {taxMode === 'vat' && (
              <div>
                <label className="text-xs font-semibold block mb-1">VAT Rate (%)</label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums"
                />
              </div>
            )}
          </div>

          {/* Customer Selection & Auto-Saved Contact Details */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="text-xs font-semibold block mb-1">Select Saved Customer / Party</label>
                <select
                  value={customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                >
                  <option value="">— Or add new customer —</option>
                  {customerParties.length > 0 && (
                    <optgroup label="Customers & Exporters">
                      {customerParties.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.phone ? `(${c.phone})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {otherParties.length > 0 && (
                    <optgroup label="Other Saved Parties (Suppliers / Importers)">
                      {otherParties.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} {p.phone ? `(${p.phone})` : ''}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
              {!customerId && (
                <div>
                  <label className="text-xs font-semibold block mb-1">New Customer Name *</label>
                  <input
                    value={newCustomerName}
                    onChange={(e) => setNewCustomerName(e.target.value)}
                    placeholder="Customer full name"
                    className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
              )}
              <ContactPhoneInput
                value={customerPhone}
                onChange={setCustomerPhone}
                parties={data.parties}
                placeholder="Phone Number (for WhatsApp / SMS)"
                inputClassName="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                onSelectContact={(c) => {
                  if (!customerId && !newCustomerName.trim() && c.name) setNewCustomerName(c.name);
                  if (!customerEmail.trim() && c.email) setCustomerEmail(c.email);
                }}
              />
              <input
                type="email"
                placeholder="Email Address"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                placeholder="Address"
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <input
                placeholder="Customer PAN (optional)"
                value={customerPan}
                onChange={(e) => setCustomerPan(e.target.value)}
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
              />
            </div>

            {matchedExistingParty && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-[11px] text-amber-800 dark:text-amber-200">
                <span>
                  Matches saved record <strong>{matchedExistingParty.name}</strong>
                  {matchedExistingParty.phone ? ` (${matchedExistingParty.phone})` : ''}. Will link automatically on save.
                </span>
                <button
                  type="button"
                  onClick={() => handleSelectCustomer(matchedExistingParty.id)}
                  className="font-semibold underline text-amber-900 dark:text-amber-100 shrink-0"
                >
                  Use saved record
                </button>
              </div>
            )}

            <p className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400">
              <UserCheck className="w-3.5 h-3.5 shrink-0" />
              <span>
                {selectedParty
                  ? 'Any updated phone, email, address or PAN will be saved back to this customer for future sales & purchases.'
                  : 'New customer details are automatically saved to your Customers directory for future sales & purchases.'}
              </span>
            </p>
          </div>

          <DualDatePicker
            label="Invoice Date (AD / BS)"
            dateAd={dateAd}
            dateBs={dateBs}
            onChange={(a, b) => {
              setDateAd(a);
              setDateBs(b);
            }}
          />

          {/* Products Table */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold">Products (by Model)</label>
              <button
                type="button"
                onClick={() =>
                  setItems((prev) => [...prev, { productId: '', quantity: '1', rate: '', discount: '0' }])
                }
                className="text-xs font-semibold text-blue-700 dark:text-blue-400 hover:underline"
              >
                + Add Item
              </button>
            </div>
            {items.map((row, idx) => {
              const picked = data.products.find((p) => p.id === row.productId);
              const existingImg = getProductImageUrl(picked);
              const prevQtyOnOldInv =
                editingInvoice && row.productId
                  ? editingInvoice.items
                      .filter((it) => it.productId === row.productId)
                      .reduce((s, it) => s + it.quantity, 0)
                  : 0;
              const totalDeductedForModel = items
                .filter((it) => it.productId && it.productId === row.productId)
                .reduce((s, it) => s + (Number(it.quantity) || 0), 0);
              const baseStock = picked ? picked.quantity + prevQtyOnOldInv : 0;
              const remaining = picked ? baseStock - totalDeductedForModel : 0;
              const isOver = picked && !settings?.allowNegativeStock && remaining < 0;
              return (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/30 space-y-2"
                >
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={row.productId}
                      onChange={(e) => handlePickProduct(idx, e.target.value)}
                      className="col-span-5 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                    >
                      <option value="">Select product / model...</option>
                      {data.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.modelNumber ? `[${p.modelNumber}] ` : ''}
                          {p.name} (Stock: {p.quantity} {p.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="Qty"
                      value={row.quantity}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                        )
                      }
                      className="col-span-2 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Rate"
                      value={row.rate}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r))
                        )
                      }
                      className="col-span-2 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Disc"
                      value={row.discount}
                      onChange={(e) =>
                        setItems((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, discount: e.target.value } : r))
                        )
                      }
                      className="col-span-2 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={items.length <= 1}
                      className="col-span-1 flex justify-center text-rose-500 disabled:opacity-30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  {picked && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {(row.imagePreview || (!row.removeExistingImage && existingImg)) && (
                          <div className="relative w-11 h-11 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white shrink-0">
                            <img
                              src={row.imagePreview || existingImg}
                              alt={picked.name}
                              onClick={() => setZoomImage(row.imagePreview || existingImg)}
                              title="Click to view full image"
                              className="w-full h-full object-cover cursor-zoom-in"
                            />
                            {row.imagePreview ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, imageFile: null, imagePreview: '' } : r
                                    )
                                  )
                                }
                                className="absolute top-0 right-0 bg-black/70 text-white p-0.5"
                                aria-label="Remove selected image"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  setItems((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, removeExistingImage: true } : r
                                    )
                                  )
                                }
                                className="absolute top-0 right-0 bg-rose-600/90 text-white p-0.5"
                                title="Remove existing image on save"
                                aria-label="Remove existing image"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        )}
                        {row.removeExistingImage && existingImg && !row.imagePreview && (
                          <button
                            type="button"
                            onClick={() =>
                              setItems((prev) =>
                                prev.map((r, i) =>
                                  i === idx ? { ...r, removeExistingImage: false } : r
                                )
                              )
                            }
                            className="text-[11px] font-semibold text-rose-600 underline"
                          >
                            Will remove (Undo)
                          </button>
                        )}
                        <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold cursor-pointer hover:border-blue-500">
                          <Camera className="w-3.5 h-3.5 text-blue-600" />
                          Camera
                          <input
                            type="file"
                            accept="image/*"
                            capture="environment"
                            className="hidden"
                            onChange={(e) => handleRowImageSelect(idx, e.target.files?.[0])}
                          />
                        </label>
                        <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold cursor-pointer hover:border-blue-500">
                          <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                          {row.imagePreview || (!row.removeExistingImage && existingImg)
                            ? 'Replace Image'
                            : 'Add Image'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => handleRowImageSelect(idx, e.target.files?.[0])}
                          />
                        </label>
                      </div>
                      <p
                        className={`text-[10px] font-mono tabular-nums ${
                          isOver ? 'text-rose-600 font-semibold' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {picked.modelNumber ? `Model ${picked.modelNumber}: ` : ''}Stock{' '}
                        {picked.quantity} → {remaining} {picked.unit} (-{totalDeductedForModel})
                        {isOver ? ' · Insufficient stock!' : ''}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Totals & Payment */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Bill Discount</label>
              <input
                type="number"
                min="0"
                value={billDiscount}
                onChange={(e) => setBillDiscount(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Extra Charges</label>
              <input
                type="number"
                min="0"
                value={additionalCharges}
                onChange={(e) => setAdditionalCharges(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Paid Now (NPR)</label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Due Date (AD)</label>
              <input
                type="date"
                value={dueDateAd}
                onChange={(e) => setDueDateAd(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              {PAYMENT_METHODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <input
              placeholder="Remarks on invoice..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          {editingInvoice &&
            (() => {
              const existingBillAtts = data.attachments.filter(
                (a) => a.kind === 'sales_bill' && a.refId === editingInvoice.id
              );
              if (existingBillAtts.length === 0) return null;
              return (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Existing Bill / Export Document Attachment(s)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {existingBillAtts.map((att) => {
                      const marked = removedBillAttIds.includes(att.id);
                      const isImg = att.mimeType.startsWith('image/');
                      return (
                        <div
                          key={att.id}
                          className={`flex items-center gap-2 p-1.5 rounded-lg border text-[11px] ${
                            marked
                              ? 'border-rose-300 bg-rose-50 dark:bg-rose-950/30 opacity-60'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          }`}
                        >
                          {isImg ? (
                            <img
                              src={att.dataUrl}
                              alt={att.fileName}
                              onClick={() => setZoomImage(att.dataUrl)}
                              className="w-9 h-9 rounded object-cover cursor-zoom-in border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <a
                              href={att.dataUrl}
                              download={att.fileName}
                              className="inline-flex items-center gap-1 px-2 py-1 text-blue-700 dark:text-blue-400 font-semibold"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              PDF
                            </a>
                          )}
                          <span className="max-w-[140px] truncate">{att.fileName}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setRemovedBillAttIds((prev) =>
                                prev.includes(att.id)
                                  ? prev.filter((x) => x !== att.id)
                                  : [...prev, att.id]
                              )
                            }
                            className="text-rose-600 font-semibold px-1"
                          >
                            {marked ? 'Undo' : 'Remove'}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

          <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
            <Upload className="w-4 h-4 text-blue-600" />
            <span className="truncate">
              {billFile
                ? billFile.name
                : editingInvoice
                  ? 'Add / Replace Bill or Export Document (Image / PDF)'
                  : 'Attach Bill / Export Document Photo or PDF (optional)'}
            </span>
            <input
              type="file"
              accept="image/*,application/pdf"
              className="hidden"
              onChange={(e) => setBillFile(e.target.files?.[0] || null)}
            />
          </label>

          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span>
              Subtotal: <strong>{formatNPR(subtotal, true)}</strong>
              {taxMode === 'vat' ? ` · VAT: ${formatNPR(vatAmount, true)}` : ''}
            </span>
            <span className="text-sm font-bold text-blue-800 dark:text-blue-300">
              Grand Total: {formatNPR(grandTotal, true)} · Due: {formatNPR(duePreview, true)}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              {saving ? 'Saving...' : editingInvoice ? 'Update Bill / Invoice' : 'Save & Preview PDF Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {zoomImage && (
        <div
          onClick={() => setZoomImage(null)}
          className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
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
    </>
  );
};

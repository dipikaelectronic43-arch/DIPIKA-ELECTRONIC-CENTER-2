import React, { useMemo, useState } from 'react';
import {
  Camera,
  ExternalLink,
  Eye,
  FileSpreadsheet,
  ImagePlus,
  MessageCircle,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import {
  addAttachment,
  deleteAttachment,
  deleteImportBill,
  deletePayment,
  recordImportBill,
  recordLinkedPayment,
  recordReturn,
  syncPartyForTransaction,
  updateImportBill,
  upsertParty,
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
import { BusinessDataState, ImportBill, ImportLineItem, PaymentRecord, Product } from '../../types/business';
import { formatWhatsAppTemplate, resolveWhatsAppConfig } from '../../lib/contacts';
import { ContactPhoneInput } from '../ui/ContactPhoneInput';
import { DualDatePicker } from '../ui/DualDatePicker';
import { matchesTokens } from '../ui/GlobalSearch';
import { Modal } from '../ui/Modal';
import { WhatsAppActionButton, WhatsAppHeaderLink } from '../ui/WhatsAppActionButton';

interface ImportsViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  autoOpenNew?: boolean;
  onAutoOpenHandled?: () => void;
  initialSearch?: string;
  searchNonce?: number;
  onOpenWhatsApp?: () => void;
}

export const ImportsView: React.FC<ImportsViewProps> = ({
  uid,
  data,
  now,
  autoOpenNew,
  onAutoOpenHandled,
  initialSearch,
  searchNonce,
  onOpenWhatsApp,
}) => {
  const [tab, setTab] = useState<'bills' | 'payments'>('bills');
  const [search, setSearch] = useState(initialSearch || '');
  const deferredSearch = React.useDeferredValue(search);

  React.useEffect(() => {
    if (searchNonce !== undefined && initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [searchNonce, initialSearch]);
  const [showNew, setShowNew] = useState(!!autoOpenNew);
  const [editingBill, setEditingBill] = useState<ImportBill | null>(null);
  const [viewImagesBill, setViewImagesBill] = useState<ImportBill | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [removedBillAttIds, setRemovedBillAttIds] = useState<string[]>([]);
  const [busyImageId, setBusyImageId] = useState('');
  const [payBill, setPayBill] = useState<ImportBill | null>(null);
  const [returnBill, setReturnBill] = useState<ImportBill | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ImportBill | null>(null);
  const [deletePayTarget, setDeletePayTarget] = useState<PaymentRecord | null>(null);
  const [showQuickModel, setShowQuickModel] = useState(false);
  const [qmName, setQmName] = useState('');
  const [qmModel, setQmModel] = useState('');
  const [qmBrand, setQmBrand] = useState('');
  const [qmPurchase, setQmPurchase] = useState('');
  const [qmSelling, setQmSelling] = useState('0');
  const [qmUnit, setQmUnit] = useState('Pcs');
  const [qmImageFile, setQmImageFile] = useState<File | null>(null);
  const [qmImagePreview, setQmImagePreview] = useState('');

  React.useEffect(() => {
    if (autoOpenNew) {
      setShowNew(true);
      onAutoOpenHandled?.();
    }
  }, [autoOpenNew, onAutoOpenHandled]);

  // New Import Form
  interface DraftImportRow {
    mode: 'existing' | 'new';
    productId: string;
    newName: string;
    newModel: string;
    newBrand: string;
    newCategory: string;
    newUnit: string;
    newSellingPrice: string;
    quantity: string;
    rate: string;
    imageFile: File | null;
    imagePreview: string;
    removeExistingImage?: boolean;
  }

  const makeEmptyRow = (mode: 'existing' | 'new' = 'existing'): DraftImportRow => ({
    mode,
    productId: '',
    newName: '',
    newModel: '',
    newBrand: '',
    newCategory: '',
    newUnit: 'Pcs',
    newSellingPrice: '',
    quantity: '1',
    rate: '',
    imageFile: null,
    imagePreview: '',
  });

  const [supplierId, setSupplierId] = useState('');
  const [newSupplierName, setNewSupplierName] = useState('');
  const [newSupplierPhone, setNewSupplierPhone] = useState('');
  const [billNumber, setBillNumber] = useState('');
  const [dateAd, setDateAd] = useState(now.adIso);
  const [dateBs, setDateBs] = useState(now.bsIso);
  const [dueDateAd, setDueDateAd] = useState('');
  const [items, setItems] = useState<DraftImportRow[]>([makeEmptyRow('existing')]);
  const [discount, setDiscount] = useState('0');
  const [transportCharge, setTransportCharge] = useState('0');
  const [customsCharge, setCustomsCharge] = useState('0');
  const [shippingCharge, setShippingCharge] = useState('0');
  const [otherCharge, setOtherCharge] = useState('0');
  const [paidAmount, setPaidAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('Bank Transfer');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id || 'cash_main');
  const [notes, setNotes] = useState('');
  const [billFile, setBillFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Partial payment state
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payAccountId, setPayAccountId] = useState(data.accounts[0]?.id || 'cash_main');
  const [payDateAd, setPayDateAd] = useState(now.adIso);
  const [payDateBs, setPayDateBs] = useState(now.bsIso);

  // Return state
  const [retReason, setRetReason] = useState('Defective / Returned goods');
  const [retQtyMap, setRetQtyMap] = useState<Record<string, string>>({});

  const suppliers = useMemo(
    () => data.parties.filter((p) => p.roles.includes('supplier') || p.roles.includes('importer')),
    [data.parties]
  );

  const otherParties = useMemo(
    () => data.parties.filter((p) => !p.roles.includes('supplier') && !p.roles.includes('importer')),
    [data.parties]
  );

  const attachmentMap = useMemo(
    () => new Map(data.attachments.map((a) => [a.id, a])),
    [data.attachments]
  );

  const productMap = useMemo(
    () => new Map(data.products.map((p) => [p.id, p])),
    [data.products]
  );

  const supplierPayments = useMemo(
    () => [...data.payments].filter((p) => p.direction === 'out').sort((a, b) => b.dateAd.localeCompare(a.dateAd)),
    [data.payments]
  );

  const getProductImageUrl = (product?: Product | null): string => {
    if (!product) return '';
    return (
      attachmentMap.get(product.mainImageId)?.dataUrl ||
      attachmentMap.get(product.imageIds?.[0] || '')?.dataUrl ||
      ''
    );
  };

  const resetImportForm = () => {
    setEditingBill(null);
    setSupplierId('');
    setNewSupplierName('');
    setNewSupplierPhone('');
    setBillNumber('');
    setDateAd(now.adIso);
    setDateBs(now.bsIso);
    setDueDateAd('');
    setItems([makeEmptyRow('existing')]);
    setDiscount('0');
    setTransportCharge('0');
    setCustomsCharge('0');
    setShippingCharge('0');
    setOtherCharge('0');
    setPaidAmount('0');
    setPaymentMethod('Bank Transfer');
    setAccountId(data.accounts[0]?.id || 'cash_main');
    setNotes('');
    setBillFile(null);
    setRemovedBillAttIds([]);
    setShowQuickModel(false);
    setError('');
  };

  const openEditBill = (bill: ImportBill) => {
    setEditingBill(bill);
    setSupplierId(bill.supplierId || '');
    setNewSupplierName('');
    setNewSupplierPhone('');
    setBillNumber(bill.billNumber);
    setDateAd(bill.dateAd || now.adIso);
    setDateBs(bill.dateBs || now.bsIso);
    setDueDateAd(bill.dueDateAd || '');
    setItems(
      bill.items.length > 0
        ? bill.items.map((it) => ({
            ...makeEmptyRow('existing'),
            productId: it.productId,
            quantity: String(it.quantity),
            rate: String(it.rate),
          }))
        : [makeEmptyRow('existing')]
    );
    setDiscount(String(bill.discount || 0));
    setTransportCharge(String(bill.transportCharge || 0));
    setCustomsCharge(String(bill.customsCharge || 0));
    setShippingCharge(String(bill.shippingCharge || 0));
    setOtherCharge(String(bill.otherCharge || 0));
    setPaidAmount(String(bill.paidAmount || 0));
    setPaymentMethod(bill.paymentMethod || 'Bank Transfer');
    setAccountId(bill.accountId || data.accounts[0]?.id || 'cash_main');
    setNotes(bill.notes || '');
    setBillFile(null);
    setRemovedBillAttIds([]);
    setShowQuickModel(false);
    setError('');
    setShowNew(true);
  };

  const handleUploadBillAttachment = async (bill: ImportBill, file: File | undefined) => {
    if (!file) return;
    setBusyImageId(`bill-${bill.id}`);
    try {
      const isImg = file.type.startsWith('image/');
      const dataUrl = isImg
        ? await compressImageToDataUrl(file, 960, 0.72)
        : await readFileAsDataUrl(file);
      if (dataUrl.length <= 740000) {
        await addAttachment(uid, {
          kind: 'import_bill',
          refId: bill.id,
          refLabel: `${bill.billNumber} · ${bill.supplierName}`,
          fileName: file.name,
          mimeType: isImg ? 'image/jpeg' : file.type || 'application/pdf',
          dataUrl,
          dateAd: bill.dateAd,
          dateBs: bill.dateBs,
          amount: bill.totalCost,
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
        amount: prod.purchasePrice || 0,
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

  const filtered = useMemo(() => {
    const q = deferredSearch.trim();
    return [...data.imports]
      .sort((a, b) => b.dateAd.localeCompare(a.dateAd))
      .filter((b) => {
        if (!q) return true;
        const hay = `${b.billNumber} ${b.supplierName} ${b.dateAd} ${b.dateBs} ${b.items.map((i) => `${i.productName} ${i.modelNumber || ''} ${i.sku || ''}`).join(' ')}`;
        return matchesTokens(hay, q);
      });
  }, [data.imports, deferredSearch]);

  const subtotal = items.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.rate) || 0), 0);
  const landedExtras =
    (Number(transportCharge) || 0) +
    (Number(customsCharge) || 0) +
    (Number(shippingCharge) || 0) +
    (Number(otherCharge) || 0);
  const discNum = Number(discount) || 0;
  const totalCost = Math.max(0, subtotal - discNum + landedExtras);
  const duePreview = Math.max(0, totalCost - (Number(paidAmount) || 0));

  const handleAddRow = (mode: 'existing' | 'new' = 'existing') =>
    setItems((prev) => [...prev, makeEmptyRow(mode)]);

  const handleProductPick = (idx: number, pid: string) => {
    const prod = data.products.find((p) => p.id === pid);
    setItems((prev) =>
      prev.map((row, i) =>
        i === idx
          ? {
              ...row,
              productId: pid,
              rate: prod ? String(prod.purchasePrice) : row.rate,
            }
          : row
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

  const handleQmImageSelect = async (file: File | undefined) => {
    if (!file) return;
    const preview = await compressImageToDataUrl(file, 360, 0.72);
    setQmImageFile(file);
    setQmImagePreview(preview);
  };

  const handleQuickCreateModel = async () => {
    if (!qmName.trim()) {
      setError('Product name is required to create a model.');
      return;
    }
    const cleanModel = qmModel.trim();
    if (cleanModel) {
      const dup = data.products.find(
        (p) => (p.modelNumber || '').trim().toLowerCase() === cleanModel.toLowerCase()
      );
      if (dup) {
        setError(`Model "${cleanModel}" already exists (${dup.name}). Select it from the dropdown.`);
        return;
      }
    }
    const purchaseVal = Math.max(0, Number(qmPurchase) || 0);
    const newId = await upsertProduct(uid, {
      name: qmName.trim(),
      modelNumber: cleanModel,
      sku: `PRD-${String(data.products.length + 1).padStart(3, '0')}`,
      brand: qmBrand.trim(),
      category: '',
      description: '',
      unit: qmUnit.trim() || 'Pcs',
      purchasePrice: purchaseVal,
      avgCostPrice: purchaseVal,
      sellingPrice: Math.max(0, Number(qmSelling) || 0),
      quantity: 0,
      minStockLevel: 5,
      mainImageId: '',
      imageIds: [],
    });

    if (qmImageFile) {
      const dataUrl = await compressImageToDataUrl(qmImageFile, 880, 0.72);
      const attId = await addAttachment(uid, {
        kind: 'product',
        refId: newId,
        refLabel: qmName.trim(),
        fileName: qmImageFile.name || 'product.jpg',
        mimeType: 'image/jpeg',
        dataUrl,
        dateAd,
        dateBs,
        amount: purchaseVal,
      });
      await upsertProduct(
        uid,
        {
          name: qmName.trim(),
          modelNumber: cleanModel,
          sku: `PRD-${String(data.products.length + 1).padStart(3, '0')}`,
          brand: qmBrand.trim(),
          category: '',
          description: '',
          unit: qmUnit.trim() || 'Pcs',
          purchasePrice: purchaseVal,
          avgCostPrice: purchaseVal,
          sellingPrice: Math.max(0, Number(qmSelling) || 0),
          quantity: 0,
          minStockLevel: 5,
          mainImageId: attId,
          imageIds: [attId],
        },
        newId
      );
    }

    setItems((prev) => {
      const emptyIdx = prev.findIndex((r) => r.mode === 'existing' && !r.productId);
      if (emptyIdx >= 0) {
        return prev.map((r, i) =>
          i === emptyIdx
            ? { ...r, mode: 'existing', productId: newId, rate: purchaseVal > 0 ? String(purchaseVal) : r.rate }
            : r
        );
      }
      return [
        ...prev,
        {
          ...makeEmptyRow('existing'),
          productId: newId,
          rate: purchaseVal > 0 ? String(purchaseVal) : '',
        },
      ];
    });
    setQmName('');
    setQmModel('');
    setQmBrand('');
    setQmPurchase('');
    setQmSelling('0');
    setQmUnit('Pcs');
    setQmImageFile(null);
    setQmImagePreview('');
    setShowQuickModel(false);
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!billNumber.trim()) {
      setError('Supplier invoice / bill number is required.');
      return;
    }
    const cleanBillNo = billNumber.trim().toLowerCase();
    if (
      data.imports.some(
        (b) => b.id !== editingBill?.id && b.billNumber.trim().toLowerCase() === cleanBillNo
      )
    ) {
      setError(`Import bill number "${billNumber.trim()}" already exists.`);
      return;
    }
    if (!supplierId && !newSupplierName.trim()) {
      setError('Select an existing supplier or type a new supplier name.');
      return;
    }

    const activeRows = items.filter((it) =>
      it.mode === 'new'
        ? it.newName.trim().length > 0 && Number(it.quantity) > 0
        : !!it.productId && Number(it.quantity) > 0
    );
    if (activeRows.length === 0) {
      setError('Add at least one product (pick from inventory or use New Product) with quantity > 0.');
      return;
    }

    // Validate duplicate model numbers for brand-new inline products before creating any docs
    const seenNewModels = new Set<string>();
    for (const row of activeRows) {
      if (row.mode !== 'new') continue;
      const m = row.newModel.trim().toLowerCase();
      if (!m) continue;
      const existingDup = data.products.find((p) => (p.modelNumber || '').trim().toLowerCase() === m);
      if (existingDup) {
        setError(
          `Model "${row.newModel.trim()}" already exists in Inventory (${existingDup.name}). Switch that row to Existing.`
        );
        return;
      }
      if (seenNewModels.has(m)) {
        setError(`Duplicate new model "${row.newModel.trim()}" found in this bill.`);
        return;
      }
      seenNewModels.add(m);
    }

    setSaving(true);
    try {
      const selectedSup = supplierId ? data.parties.find((s) => s.id === supplierId) : undefined;
      const syncedParty = await syncPartyForTransaction(
        uid,
        data.parties,
        supplierId,
        {
          name: selectedSup?.name || newSupplierName.trim(),
          phone: newSupplierPhone.trim(),
        },
        ['supplier', 'importer'],
        'payable'
      );
      const finalSupplierId = syncedParty.id;
      const finalSupplierName = syncedParty.name;

      // Automatically create any brand-new products (with purchase price & image) in Inventory
      const createdProducts: Product[] = [];
      const resolvedRows: Array<{ row: DraftImportRow; product: Product }> = [];
      let nextSkuIndex = data.products.length + 1;

      for (const row of activeRows) {
        if (row.mode === 'existing') {
          const prod = data.products.find((p) => p.id === row.productId);
          if (!prod) continue;
          let activeProd = prod;

          // Handle replacing or removing existing product image during import/edit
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
              amount: Number(row.rate) || prod.purchasePrice || 0,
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
            activeProd = { ...prod, imageIds: nextIds, mainImageId: nextMain };
          } else if (row.removeExistingImage && (prod.mainImageId || (prod.imageIds || []).length > 0)) {
            const removeId = prod.mainImageId || prod.imageIds[0];
            const nextIds = (prod.imageIds || []).filter((id) => id !== removeId);
            const nextMain = nextIds[0] || '';
            const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = prod;
            await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, prod.id);
            if (removeId) await deleteAttachment(uid, removeId);
            activeProd = { ...prod, imageIds: nextIds, mainImageId: nextMain };
          }
          resolvedRows.push({ row, product: activeProd });
        } else {
          const purchaseRate = Math.max(0, Number(row.rate) || 0);
          const sku = `PRD-${String(nextSkuIndex++).padStart(3, '0')}`;
          const basePayload = {
            name: row.newName.trim(),
            sku,
            category: row.newCategory.trim(),
            brand: row.newBrand.trim(),
            modelNumber: row.newModel.trim(),
            description: '',
            unit: row.newUnit.trim() || 'Pcs',
            purchasePrice: purchaseRate,
            avgCostPrice: purchaseRate,
            sellingPrice: Math.max(0, Number(row.newSellingPrice) || 0),
            // Starts at 0 so recordImportBill adds the exact imported quantity without double counting
            quantity: 0,
            minStockLevel: 5,
            mainImageId: '',
            imageIds: [] as string[],
          };
          const newProdId = await upsertProduct(uid, basePayload);
          let finalMainId = '';
          let finalImgIds: string[] = [];

          if (row.imageFile) {
            const dataUrl = await compressImageToDataUrl(row.imageFile, 880, 0.72);
            const attId = await addAttachment(uid, {
              kind: 'product',
              refId: newProdId,
              refLabel: basePayload.name,
              fileName: row.imageFile.name || 'product.jpg',
              mimeType: 'image/jpeg',
              dataUrl,
              dateAd,
              dateBs,
              amount: purchaseRate,
            });
            finalMainId = attId;
            finalImgIds = [attId];
            await upsertProduct(
              uid,
              { ...basePayload, mainImageId: finalMainId, imageIds: finalImgIds },
              newProdId
            );
          }

          const createdProd: Product = {
            id: newProdId,
            ownerId: uid,
            ...basePayload,
            mainImageId: finalMainId,
            imageIds: finalImgIds,
          };
          createdProducts.push(createdProd);
          resolvedRows.push({ row, product: createdProd });
        }
      }

      // Allocate landed cost + discount proportionally by line subtotal
      const calcSubtotal = resolvedRows.reduce(
        (s, x) => s + (Number(x.row.quantity) || 0) * (Number(x.row.rate) || 0),
        0
      );
      const calcTotalCost = Math.max(0, calcSubtotal - discNum + landedExtras);

      const computedItems: ImportLineItem[] = resolvedRows.map(({ row, product: prod }) => {
        const qty = Number(row.quantity);
        const rate = Number(row.rate) || 0;
        const lineTotal = qty * rate;
        const share = calcSubtotal > 0 ? lineTotal / calcSubtotal : 1 / resolvedRows.length;
        const netAllocated = lineTotal + (landedExtras - discNum) * share;
        const landedUnitCost = qty > 0 ? Math.max(0, netAllocated / qty) : rate;
        return {
          productId: prod.id,
          productName: prod.name,
          sku: prod.sku,
          modelNumber: prod.modelNumber || '',
          description: prod.description || '',
          quantity: qty,
          unit: prod.unit,
          rate,
          lineTotal,
          landedUnitCost: Number(landedUnitCost.toFixed(2)),
        };
      });

      const paid = Math.min(calcTotalCost, Math.max(0, Number(paidAmount) || 0));
      const due = Math.max(0, calcTotalCost - paid);
      const status: 'paid' | 'partial' | 'unpaid' = due <= 0.01 ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

      // Merge any newly created products so recordImportBill/updateImportBill updates their stock & landed purchase cost
      const allProductsForBill = [...data.products, ...createdProducts];

      const billPayload = {
        billNumber: billNumber.trim(),
        supplierId: finalSupplierId,
        supplierName: finalSupplierName,
        dateAd,
        dateBs,
        dueDateAd,
        items: computedItems,
        subtotal: calcSubtotal,
        discount: discNum,
        transportCharge: Number(transportCharge) || 0,
        customsCharge: Number(customsCharge) || 0,
        shippingCharge: Number(shippingCharge) || 0,
        otherCharge: Number(otherCharge) || 0,
        totalCost: Number(calcTotalCost.toFixed(2)),
        paidAmount: Number(paid.toFixed(2)),
        dueAmount: Number(due.toFixed(2)),
        paymentMethod,
        accountId: accountId || data.accounts[0]?.id || 'cash_main',
        status,
        notes: notes.trim(),
      };

      let targetBillId: string;
      if (editingBill) {
        await updateImportBill(uid, editingBill, billPayload, allProductsForBill);
        targetBillId = editingBill.id;
        for (const attId of removedBillAttIds) {
          await deleteAttachment(uid, attId);
        }
      } else {
        targetBillId = await recordImportBill(uid, billPayload, allProductsForBill);
      }

      if (billFile) {
        const isImg = billFile.type.startsWith('image/');
        const dataUrl = isImg
          ? await compressImageToDataUrl(billFile, 960, 0.72)
          : await readFileAsDataUrl(billFile);
        if (dataUrl.length <= 740000) {
          await addAttachment(uid, {
            kind: 'import_bill',
            refId: targetBillId,
            refLabel: `${billNumber.trim()} · ${finalSupplierName}`,
            fileName: billFile.name,
            mimeType: isImg ? 'image/jpeg' : billFile.type || 'application/pdf',
            dataUrl,
            dateAd,
            dateBs,
            amount: calcTotalCost,
          });
        }
      }

      setShowNew(false);
      resetImportForm();
    } finally {
      setSaving(false);
    }
  };

  const handlePartialPay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    const amt = Number(payAmount);
    if (!amt || amt <= 0) return;
    await recordLinkedPayment(
      uid,
      {
        direction: 'out',
        partyId: payBill.supplierId,
        partyName: payBill.supplierName,
        refType: 'import',
        refId: payBill.id,
        refNumber: payBill.billNumber,
        accountId: payAccountId || data.accounts[0]?.id || 'cash_main',
        method: payMethod,
        amount: amt,
        dateAd: payDateAd,
        dateBs: payDateBs,
        notes: `Payment for Import ${payBill.billNumber}`,
      },
      undefined,
      payBill
    );
    setPayBill(null);
    setPayAmount('');
  };

  const handlePurchaseReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!returnBill) return;
    const retItems = returnBill.items
      .map((it) => {
        const q = Number(retQtyMap[it.productId] || 0);
        return {
          productId: it.productId,
          productName: it.productName,
          quantity: q,
          rate: it.landedUnitCost || it.rate,
          lineTotal: q * (it.landedUnitCost || it.rate),
        };
      })
      .filter((it) => it.quantity > 0);
    if (retItems.length === 0) return;
    const totalAmount = retItems.reduce((s, it) => s + it.lineTotal, 0);
    await recordReturn(
      uid,
      {
        kind: 'purchase_return',
        refId: returnBill.id,
        refNumber: returnBill.billNumber,
        partyId: returnBill.supplierId,
        partyName: returnBill.supplierName,
        items: retItems,
        totalAmount,
        dateAd: now.adIso,
        dateBs: now.bsIso,
        reason: retReason.trim() || 'Purchase return',
      },
      data.products
    );
    setReturnBill(null);
    setRetQtyMap({});
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Import & Purchase Bills
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Automatic landed-cost allocation updates inventory weighted average cost and supplier ledgers.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              exportToExcel(
                filtered.map((b) => ({
                  'Bill No.': b.billNumber,
                  Supplier: b.supplierName,
                  'Date (AD)': b.dateAd,
                  'Date (BS)': b.dateBs,
                  Subtotal: b.subtotal,
                  'Landed Extras': b.transportCharge + b.customsCharge + b.shippingCharge + b.otherCharge,
                  'Total Cost': b.totalCost,
                  Paid: b.paidAmount,
                  Due: b.dueAmount,
                  Status: b.status,
                })),
                'Imports',
                'Import_Report.xlsx'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export
          </button>
          <WhatsAppHeaderLink
            whatsappConfig={data.settings?.whatsappConfig}
            onClick={onOpenWhatsApp}
          />
          <button
            type="button"
            onClick={() => {
              resetImportForm();
              setShowNew(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
          >
            <Plus className="w-4 h-4" />
            New Import Bill
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`px-3.5 py-1.5 rounded-lg transition-colors ${
              tab === 'bills' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Import Bills ({data.imports.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`px-3.5 py-1.5 rounded-lg transition-colors ${
              tab === 'payments' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Payments ({supplierPayments.length})
          </button>
        </div>

        {tab === 'bills' && (
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search supplier, bill #, model, product..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
        )}
      </div>

      {tab === 'bills' ? (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No import bills yet. Click &ldquo;New Import Bill&rdquo; to record purchases with freight & customs landed costs.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtered.map((bill) => {
              const billAtts = data.attachments.filter(
                (a) => a.kind === 'import_bill' && a.refId === bill.id
              );
              const firstThumb =
                billAtts.find((a) => a.mimeType.startsWith('image/'))?.dataUrl ||
                bill.items
                  .map((it) => getProductImageUrl(productMap.get(it.productId)))
                  .find(Boolean);
              const totalImgs =
                billAtts.length +
                bill.items.reduce(
                  (s, it) => s + (productMap.get(it.productId)?.imageIds?.length || 0),
                  0
                );
              return (
                <div key={bill.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={() => setViewImagesBill(bill)}
                      title="View & Edit Bill / Product Images"
                      className="relative w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 overflow-hidden flex items-center justify-center shrink-0 hover:ring-2 hover:ring-blue-500 transition-all"
                    >
                      {firstThumb ? (
                        <img src={firstThumb} alt={bill.billNumber} className="w-full h-full object-cover" />
                      ) : (
                        <Package className="w-5 h-5 text-slate-400" />
                      )}
                      {totalImgs > 0 && (
                        <span className="absolute bottom-0 right-0 px-1 text-[9px] font-bold bg-slate-900/75 text-white rounded-tl">
                          {totalImgs}
                        </span>
                      )}
                    </button>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {bill.supplierName}
                      </p>
                      <p className="text-xs text-slate-500 font-mono mt-0.5 truncate">
                        {bill.billNumber} · {bill.dateBs} BS ({bill.dateAd}) · {bill.items.map((it) => `${it.modelNumber || it.productName} (+${it.quantity})`).join(', ')}
                      </p>
                    </div>
                  </div>
                <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                  <div className="text-right">
                    <p className="text-sm font-bold font-mono tabular-nums">{formatNPR(bill.totalCost)}</p>
                    <p className={`text-[11px] font-semibold ${
                      bill.status === 'paid' ? 'text-emerald-600' : bill.status === 'partial' ? 'text-amber-600' : 'text-rose-600'
                    }`}>
                      {bill.status === 'paid' ? 'Paid' : `Due ${formatNPR(bill.dueAmount)}`}
                    </p>
                  </div>
                  <div className="flex gap-1">
                    {(() => {
                      const sup = data.parties.find((p) => p.id === bill.supplierId);
                      const bizName = data.settings?.businessName || 'Dipika Electronic Center';
                      const waCfg = resolveWhatsAppConfig(data.settings?.whatsappConfig, bizName);
                      const msg = formatWhatsAppTemplate(waCfg.templates.importBill, {
                        business: bizName,
                        party: bill.supplierName,
                        number: bill.billNumber,
                        date: `${bill.dateBs} BS (${bill.dateAd} AD)`,
                        total: formatNPR(bill.totalCost, true),
                        due: formatNPR(bill.dueAmount, true),
                        signature: waCfg.signature,
                      });
                      return (
                        <WhatsAppActionButton
                          name={bill.supplierName}
                          phone={sup?.phone || sup?.altPhone || ''}
                          message={msg}
                          whatsappConfig={data.settings?.whatsappConfig}
                          businessName={bizName}
                          onOpenWhatsApp={onOpenWhatsApp}
                        />
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setViewImagesBill(bill)}
                      title="View / Edit Images"
                      aria-label={`View images for ${bill.billNumber}`}
                      className="p-2 rounded-lg text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditBill(bill)}
                      title="Edit Bill, Price, Rate & Images"
                      aria-label={`Edit import bill ${bill.billNumber}`}
                      className="p-2 rounded-lg text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    {bill.dueAmount > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPayBill(bill);
                          setPayAmount(String(bill.dueAmount));
                          setPayAccountId(data.accounts[0]?.id || 'cash_main');
                        }}
                        title="Record Payment"
                        className="p-2 rounded-lg text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/60"
                      >
                        <Wallet className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setReturnBill(bill);
                        setRetQtyMap({});
                      }}
                      title="Purchase Return"
                      className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(bill)}
                      title="Delete Bill & Reverse Stock"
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
          {supplierPayments.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">No supplier payments recorded yet.</div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {supplierPayments.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">{p.partyName}</p>
                    <p className="text-xs text-slate-500 font-mono">{p.refNumber} · {p.method} · {p.dateBs} BS</p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <p className="text-sm font-bold font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      -{formatNPR(p.amount, true)} Cr
                    </p>
                    <button
                      type="button"
                      onClick={() => setDeletePayTarget(p)}
                      title="Delete Supplier Payment from All Ledgers"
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

      {/* Create / Edit Import Bill Modal */}
      <Modal
        open={showNew}
        onClose={() => {
          setShowNew(false);
          resetImportForm();
        }}
        title={editingBill ? `Edit Import Bill — ${editingBill.billNumber}` : 'New Import / Purchase Bill'}
        subtitle={
          editingBill
            ? 'Edit rates, prices, quantities, landed costs, or view/replace/remove product & bill images. Stock updates automatically.'
            : 'Landed charges (transport, customs, shipping) are automatically allocated into inventory unit cost'
        }
        maxWidthClass="max-w-3xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Supplier / Saved Party *</label>
              <select
                value={supplierId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSupplierId(id);
                  const found = data.parties.find((p) => p.id === id);
                  if (found) setNewSupplierPhone(found.phone || '');
                }}
                className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              >
                <option value="">— Create new supplier below —</option>
                {suppliers.length > 0 && (
                  <optgroup label="Suppliers & Importers">
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.phone ? `(${s.phone})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
                {otherParties.length > 0 && (
                  <optgroup label="Saved Customers & Other Parties">
                    {otherParties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} {p.phone ? `(${p.phone})` : ''}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
            {!supplierId && (
              <>
                <div>
                  <label className="text-xs font-semibold block mb-1">New Supplier / Importer Name *</label>
                  <input value={newSupplierName} onChange={(e) => setNewSupplierName(e.target.value)} placeholder="e.g. Shenzhen Electronics Co." className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold block mb-1">Supplier Phone Number</label>
                  <ContactPhoneInput
                    value={newSupplierPhone}
                    onChange={setNewSupplierPhone}
                    parties={data.parties}
                    placeholder="98XXXXXXXX"
                    onSelectContact={(c) => {
                      if (!newSupplierName.trim() && c.name) setNewSupplierName(c.name);
                    }}
                  />
                </div>
              </>
            )}
            <div>
              <label className="text-xs font-semibold block mb-1">Supplier Bill / Invoice No. *</label>
              <input required value={billNumber} onChange={(e) => setBillNumber(e.target.value)} placeholder="IMP-2083-01" className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Payment Due Date (AD)</label>
              <input type="date" value={dueDateAd} onChange={(e) => setDueDateAd(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
          </div>

          <DualDatePicker label="Bill Date (AD / BS)" dateAd={dateAd} dateBs={dateBs} onChange={(a, b) => { setDateAd(a); setDateBs(b); }} />

          {/* Line Items */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="text-xs font-bold block">Products (Existing or Auto-Add New to Inventory)</label>
                <p className="text-[11px] text-slate-500">
                  New products added here are automatically created in Inventory with purchase price, quantity &amp; image.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleAddRow('new')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Product Row
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRow('existing')}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-400 text-xs font-semibold hover:bg-blue-100"
                >
                  + Existing Row
                </button>
                <button
                  type="button"
                  onClick={() => setShowQuickModel((v) => !v)}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:underline"
                >
                  {showQuickModel ? 'Close Quick Model' : 'Quick Model'}
                </button>
              </div>
            </div>

            {showQuickModel && (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2.5">
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                  Quick add new product model with purchase price &amp; image (starts at 0 qty — this bill adds the stock)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                  <input placeholder="Product name *" value={qmName} onChange={(e) => setQmName(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs col-span-2" />
                  <input placeholder="Model no." value={qmModel} onChange={(e) => setQmModel(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono" />
                  <input placeholder="Brand" value={qmBrand} onChange={(e) => setQmBrand(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                  <input placeholder="Unit (Pcs)" value={qmUnit} onChange={(e) => setQmUnit(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs" />
                  <input type="number" min="0" step="0.01" placeholder="Purchase Rs." value={qmPurchase} onChange={(e) => setQmPurchase(e.target.value)} className="h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input type="number" min="0" step="0.01" placeholder="Selling price (NPR)" value={qmSelling} onChange={(e) => setQmSelling(e.target.value)} className="w-36 h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
                    <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-dashed border-emerald-400 bg-white dark:bg-slate-900 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer">
                      <Camera className="w-3.5 h-3.5" />
                      Camera
                      <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => handleQmImageSelect(e.target.files?.[0])} />
                    </label>
                    <label className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                      <ImagePlus className="w-3.5 h-3.5" />
                      Image
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleQmImageSelect(e.target.files?.[0])} />
                    </label>
                    {qmImagePreview && (
                      <div className="relative w-8 h-8 rounded-lg overflow-hidden border border-emerald-300">
                        <img src={qmImagePreview} alt="Preview" className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => { setQmImageFile(null); setQmImagePreview(''); }}
                          className="absolute top-0 right-0 bg-black/70 text-white p-0.5"
                          aria-label="Remove image"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickCreateModel}
                    className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    Create &amp; Select Model
                  </button>
                </div>
              </div>
            )}

            {items.map((row, idx) => {
              const picked = row.mode === 'existing' ? data.products.find((p) => p.id === row.productId) : undefined;
              const existingImg = getProductImageUrl(picked);
              const totalAddedForModel =
                row.mode === 'existing' && row.productId
                  ? items
                      .filter((it) => it.mode === 'existing' && it.productId === row.productId)
                      .reduce((s, it) => s + (Number(it.quantity) || 0), 0)
                  : Number(row.quantity) || 0;
              const qtyNum = Number(row.quantity) || 0;
              const rateNum = Number(row.rate) || 0;
              const linePreview = qtyNum * rateNum;
              const sharePreview = subtotal > 0 ? linePreview / subtotal : 1 / Math.max(1, items.length);
              const landedUnitPreview =
                qtyNum > 0 ? Math.max(0, (linePreview + (landedExtras - discNum) * sharePreview) / qtyNum) : rateNum;

              return (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border space-y-2 ${
                    row.mode === 'new'
                      ? 'bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900'
                      : 'bg-slate-50/60 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, mode: 'existing' } : r))
                          )
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          row.mode === 'existing'
                            ? 'bg-blue-700 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, mode: 'new', productId: '' } : r))
                          )
                        }
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                          row.mode === 'new'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        + New Product (Auto-Add)
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                      disabled={items.length <= 1}
                      className="text-rose-500 disabled:opacity-30 p-1"
                      aria-label="Remove row"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {row.mode === 'existing' ? (
                    <div className="grid grid-cols-12 gap-2 items-center">
                      <select
                        value={row.productId}
                        onChange={(e) => handleProductPick(idx, e.target.value)}
                        className="col-span-12 sm:col-span-6 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      >
                        <option value="">Select product / model...</option>
                        {data.products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.modelNumber ? `[${p.modelNumber}] ` : ''}{p.name} (Stock: {p.quantity} {p.unit})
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
                        className="col-span-5 sm:col-span-2 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Purchase Price"
                        value={row.rate}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r))
                          )
                        }
                        className="col-span-7 sm:col-span-4 h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                      <input
                        placeholder="Product name *"
                        value={row.newName}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, newName: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs col-span-2"
                      />
                      <input
                        placeholder="Model no."
                        value={row.newModel}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, newModel: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                      />
                      <input
                        placeholder="Brand"
                        value={row.newBrand}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, newBrand: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                      <input
                        placeholder="Category"
                        value={row.newCategory}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, newCategory: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                      <input
                        placeholder="Unit (Pcs)"
                        value={row.newUnit}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, newUnit: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                      />
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder="Qty *"
                        value={row.quantity}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, quantity: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Purchase Price (Rs.) *"
                        value={row.rate}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, rate: e.target.value } : r))
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums col-span-2"
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Selling Price (Rs.)"
                        value={row.newSellingPrice}
                        onChange={(e) =>
                          setItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, newSellingPrice: e.target.value } : r
                            )
                          )
                        }
                        className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs tabular-nums col-span-2"
                      />
                    </div>
                  )}

                  {/* Image attachment strip + preview */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {(row.imagePreview || (!row.removeExistingImage && existingImg)) && (
                        <div className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700 bg-white shrink-0">
                          <img
                            src={row.imagePreview || existingImg}
                            alt={row.newName || picked?.name || 'Product'}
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
                              aria-label="Remove selected product image"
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
                              aria-label="Remove existing product image"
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
                          Image marked for removal (Undo)
                        </button>
                      )}
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:border-blue-500">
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
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-semibold text-slate-700 dark:text-slate-300 cursor-pointer hover:border-blue-500">
                        <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                        {row.imagePreview || (!row.removeExistingImage && existingImg) ? 'Replace Image' : 'Add Product Image'}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => handleRowImageSelect(idx, e.target.files?.[0])}
                        />
                      </label>
                    </div>

                    {row.mode === 'existing' && picked && (() => {
                      const prevQtyInOldBill = editingBill
                        ? editingBill.items
                            .filter((it) => it.productId === picked.id)
                            .reduce((s, it) => s + it.quantity, 0)
                        : 0;
                      const baseStock = picked.quantity - prevQtyInOldBill;
                      const nextStock = baseStock + totalAddedForModel;
                      return (
                        <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                          {picked.modelNumber ? `Model ${picked.modelNumber}: ` : ''}Stock {editingBill ? `${picked.quantity} → ${nextStock}` : `${picked.quantity} → ${picked.quantity + totalAddedForModel}`} {picked.unit} (+{totalAddedForModel}) · Unit Cost {formatNPR(landedUnitPreview)}
                        </p>
                      );
                    })()}
                    {row.mode === 'new' && row.newName.trim() && (
                      <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                        Auto-add to Inventory: +{qtyNum} {row.newUnit || 'Pcs'} · Landed Cost {formatNPR(landedUnitPreview)}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Landed Cost Fields */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Discount</label>
              <input type="number" min="0" value={discount} onChange={(e) => setDiscount(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Transport</label>
              <input type="number" min="0" value={transportCharge} onChange={(e) => setTransportCharge(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Customs</label>
              <input type="number" min="0" value={customsCharge} onChange={(e) => setCustomsCharge(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Shipping</label>
              <input type="number" min="0" value={shippingCharge} onChange={(e) => setShippingCharge(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-500 block mb-1">Other</label>
              <input type="number" min="0" value={otherCharge} onChange={(e) => setOtherCharge(e.target.value)} className="w-full h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums" />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Paid Now (NPR)</label>
              <input type="number" min="0" step="0.01" value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Method</label>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Account</label>
              <select value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs">
                {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
          </div>

          {editingBill && (() => {
            const existingBillAtts = data.attachments.filter(
              (a) => a.kind === 'import_bill' && a.refId === editingBill.id
            );
            if (existingBillAtts.length === 0) return null;
            return (
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Existing Original Bill Attachment(s)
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <label className="flex items-center gap-2 px-3 py-2.5 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-xs cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40">
              <Upload className="w-4 h-4 text-blue-600" />
              <span className="truncate">{billFile ? billFile.name : editingBill ? 'Add / Replace Original Bill (Image / PDF)' : 'Attach Original Bill (Image / PDF)'}</span>
              <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => setBillFile(e.target.files?.[0] || null)} />
            </label>
            <input placeholder="Notes / remarks..." value={notes} onChange={(e) => setNotes(e.target.value)} className="h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs" />
          </div>

          <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            <span>Subtotal: <strong>{formatNPR(subtotal)}</strong> · Landed Extras: <strong>{formatNPR(landedExtras)}</strong></span>
            <span className="text-sm font-bold text-blue-800 dark:text-blue-300">
              Total Import Cost: {formatNPR(totalCost)} · Due: {formatNPR(duePreview)}
            </span>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowNew(false);
                resetImportForm();
              }}
              className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-60">
              {saving ? 'Saving...' : editingBill ? 'Update Import Bill' : 'Save Import Bill'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Partial Payment Modal */}
      <Modal open={!!payBill} onClose={() => setPayBill(null)} title={`Pay Supplier Bill — ${payBill?.billNumber || ''}`} maxWidthClass="max-w-md">
        <form onSubmit={handlePartialPay} className="space-y-3">
          <div>
            <label className="text-xs font-semibold block mb-1">Amount to Pay (NPR)</label>
            <input type="number" required min="0.01" max={payBill?.dueAmount} step="0.01" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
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
          <button type="submit" className="w-full h-10 rounded-xl bg-blue-700 text-white text-sm font-semibold">Record Supplier Payment</button>
        </form>
      </Modal>

      {/* Purchase Return Modal */}
      <Modal open={!!returnBill} onClose={() => setReturnBill(null)} title={`Purchase Return — ${returnBill?.billNumber || ''}`} maxWidthClass="max-w-lg">
        <form onSubmit={handlePurchaseReturn} className="space-y-3">
          {returnBill?.items.map((it) => (
            <div key={it.productId} className="flex items-center justify-between gap-3 text-xs">
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {it.modelNumber ? `[${it.modelNumber}] ` : ''}{it.productName}
                </p>
                <p className="text-slate-500">Bought: {it.quantity} {it.unit}</p>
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
          <button type="submit" className="w-full h-10 rounded-xl bg-rose-600 text-white text-sm font-semibold">Process Purchase Return</button>
        </form>
      </Modal>

      {/* Delete Import Bill Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Import Bill"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete import bill <strong>{deleteTarget?.billNumber}</strong> from <strong>{deleteTarget?.supplierName}</strong>?
            This will completely remove the bill, its linked payments, purchase returns, and bill attachments from every ledger (Supplier, Cash &amp; Bank, Dashboard &amp; Reports) and reverse inventory stock.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setDeleteTarget(null)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!deleteTarget) return;
                await deleteImportBill(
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

      {/* Delete Supplier Payment Confirmation Modal */}
      <Modal
        open={!!deletePayTarget}
        onClose={() => setDeletePayTarget(null)}
        title="Delete Supplier Payment"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Delete payment of <strong>{deletePayTarget ? formatNPR(deletePayTarget.amount, true) : ''}</strong> to <strong>{deletePayTarget?.partyName}</strong> ({deletePayTarget?.refNumber})?
            It will be removed from the Supplier Ledger, Cash &amp; Bank, Dashboard, and linked bill balance will be recalculated.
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
      {/* View & Edit Import Bill & Product Images Modal */}
      {(() => {
        const liveBill = viewImagesBill
          ? data.imports.find((b) => b.id === viewImagesBill.id) || viewImagesBill
          : null;
        const billAtts = liveBill
          ? data.attachments.filter((a) => a.kind === 'import_bill' && a.refId === liveBill.id)
          : [];
        return (
          <Modal
            open={!!liveBill}
            onClose={() => setViewImagesBill(null)}
            title={`Images & Docs — ${liveBill?.billNumber || ''}`}
            subtitle={liveBill ? `${liveBill.supplierName} · Click any image to view full screen, or add/replace/remove photos` : ''}
            maxWidthClass="max-w-2xl"
          >
            {liveBill && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    Total: <strong className="font-mono">{formatNPR(liveBill.totalCost, true)}</strong> · {liveBill.items.length} item(s)
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setViewImagesBill(null);
                      openEditBill(liveBill);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Edit Prices / Rates / Items
                  </button>
                </div>

                {/* Original Bill Attachments */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Original Bill / Invoice Document ({billAtts.length})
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
                          onChange={(e) => handleUploadBillAttachment(liveBill, e.target.files?.[0])}
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 text-white text-[11px] font-semibold cursor-pointer hover:bg-blue-800">
                        <Upload className="w-3.5 h-3.5" />
                        {busyImageId === `bill-${liveBill.id}` ? 'Uploading...' : 'Add Bill File'}
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => handleUploadBillAttachment(liveBill, e.target.files?.[0])}
                        />
                      </label>
                    </div>
                  </div>
                  {billAtts.length === 0 ? (
                    <p className="text-xs text-slate-500 italic">No original bill image or PDF attached yet.</p>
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

                {/* Line Item Product Photos */}
                <div className="space-y-3">
                  <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Product Photos on This Bill
                  </h3>
                  <div className="space-y-2.5">
                    {liveBill.items.map((it, i) => {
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
                                Qty {it.quantity} {it.unit} · Rate {formatNPR(it.rate)} · Landed {formatNPR(it.landedUnitCost)}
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

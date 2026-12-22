import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Grid2x2,
  ImagePlus,
  List,
  Package,
  Pencil,
  Plus,
  Search,
  Sliders,
  Star,
  Trash2,
} from 'lucide-react';
import {
  addAttachment,
  deleteAttachment,
  deleteProduct,
  recordStockAdjustment,
  upsertProduct,
} from '../../lib/dataService';
import { NepalNow } from '../../lib/nepaliCalendar';
import { compressImageToDataUrl, formatNPR } from '../../lib/utils';
import { Attachment, BusinessDataState, Product } from '../../types/business';
import { matchesTokens } from '../ui/GlobalSearch';
import { Modal } from '../ui/Modal';

interface InventoryViewProps {
  uid: string;
  data: BusinessDataState;
  now: NepalNow;
  initialSearch?: string;
  searchNonce?: number;
}

export const InventoryView: React.FC<InventoryViewProps> = ({
  uid,
  data,
  now,
  initialSearch,
  searchNonce,
}) => {
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [search, setSearch] = useState(initialSearch || '');
  const deferredSearch = useDeferredValue(search);

  useEffect(() => {
    if (searchNonce !== undefined && initialSearch !== undefined) {
      setSearch(initialSearch);
    }
  }, [searchNonce, initialSearch]);
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [detail, setDetail] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [zoomImage, setZoomImage] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [description, setDescription] = useState('');
  const [unit, setUnit] = useState('Pcs');
  const [purchasePrice, setPurchasePrice] = useState('0');
  const [sellingPrice, setSellingPrice] = useState('0');
  const [quantity, setQuantity] = useState('0');
  const [minStockLevel, setMinStockLevel] = useState('5');
  const [uploading, setUploading] = useState(false);

  // Adjustment modal
  const [adjMode, setAdjMode] = useState<'add' | 'deduct'>('add');
  const [adjDelta, setAdjDelta] = useState('');
  const [adjReason, setAdjReason] = useState('');

  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  const attachmentMap = useMemo(() => {
    const map = new Map<string, Attachment>();
    data.attachments.forEach((a) => map.set(a.id, a));
    return map;
  }, [data.attachments]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim();
    return data.products.filter((p) => {
      if (stockFilter === 'low' && !(p.quantity > 0 && p.quantity <= p.minStockLevel)) return false;
      if (stockFilter === 'out' && p.quantity > 0) return false;
      if (q) {
        const stockLabel = p.quantity <= 0 ? 'out of stock' : p.quantity <= p.minStockLevel ? 'low stock' : 'in stock';
        const hay = `${p.name} ${p.sku} ${p.category} ${p.brand} ${p.modelNumber} ${p.description || ''} ${p.quantity} ${p.unit} ${stockLabel}`;
        if (!matchesTokens(hay, q)) return false;
      }
      return true;
    });
  }, [data.products, deferredSearch, stockFilter]);

  const totalStockValue = useMemo(
    () => data.products.reduce((s, p) => s + Math.max(0, p.quantity) * (p.avgCostPrice || p.purchasePrice || 0), 0),
    [data.products]
  );

  const openAdd = () => {
    setEditing(null);
    setName('');
    setSku(`PRD-${String(data.products.length + 1).padStart(3, '0')}`);
    setCategory('');
    setBrand('');
    setModelNumber('');
    setDescription('');
    setUnit('Pcs');
    setPurchasePrice('0');
    setSellingPrice('0');
    setQuantity('0');
    setMinStockLevel('5');
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setSku(p.sku);
    setCategory(p.category || '');
    setBrand(p.brand || '');
    setModelNumber(p.modelNumber || '');
    setDescription(p.description || '');
    setUnit(p.unit || 'Pcs');
    setPurchasePrice(String(p.purchasePrice));
    setSellingPrice(String(p.sellingPrice));
    setQuantity(String(p.quantity));
    setMinStockLevel(String(p.minStockLevel));
    setFormError('');
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Product name is required.');
      return;
    }
    const cleanModel = modelNumber.trim();
    if (cleanModel) {
      const dup = data.products.find(
        (p) =>
          p.id !== editing?.id &&
          (p.modelNumber || '').trim().toLowerCase() === cleanModel.toLowerCase()
      );
      if (dup) {
        setFormError(
          `Model "${cleanModel}" already exists for "${dup.name}". Use a unique model number or edit that product.`
        );
        return;
      }
    }
    const pPrice = Math.max(0, Number(purchasePrice) || 0);
    await upsertProduct(
      uid,
      {
        name: name.trim(),
        sku: sku.trim(),
        category: category.trim(),
        brand: brand.trim(),
        modelNumber: cleanModel,
        description: description.trim(),
        unit: unit.trim() || 'Pcs',
        purchasePrice: pPrice,
        avgCostPrice: editing ? editing.avgCostPrice : pPrice,
        sellingPrice: Math.max(0, Number(sellingPrice) || 0),
        quantity: Number(quantity) || 0,
        minStockLevel: Math.max(0, Number(minStockLevel) || 0),
        mainImageId: editing?.mainImageId || '',
        imageIds: editing?.imageIds || [],
      },
      editing?.id
    );
    setShowForm(false);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteProduct(uid, deleteTarget.id, deleteTarget.name);
    if (detail?.id === deleteTarget.id) setDetail(null);
    setDeleteTarget(null);
  };

  const handleUploadProductImage = async (product: Product, files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      const addedIds: string[] = [];
      for (const file of Array.from(files).slice(0, 4)) {
        const dataUrl = await compressImageToDataUrl(file, 880, 0.72);
        const attId = await addAttachment(uid, {
          kind: 'product',
          refId: product.id,
          refLabel: product.name,
          fileName: file.name || 'product.jpg',
          mimeType: 'image/jpeg',
          dataUrl,
          dateAd: now.adIso,
          dateBs: now.bsIso,
          amount: 0,
        });
        addedIds.push(attId);
      }
      const nextIds = [...(product.imageIds || []), ...addedIds];
      const nextMain = product.mainImageId || addedIds[0] || '';
      const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = product;
      await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, product.id);
      setDetail({ ...product, imageIds: nextIds, mainImageId: nextMain });
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveImage = async (product: Product, attId: string) => {
    if (!window.confirm('Remove this product image?')) return;
    await deleteAttachment(uid, attId);
    const nextIds = (product.imageIds || []).filter((id) => id !== attId);
    const nextMain = product.mainImageId === attId ? nextIds[0] || '' : product.mainImageId;
    const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = product;
    await upsertProduct(uid, { ...rest, imageIds: nextIds, mainImageId: nextMain }, product.id);
    setDetail({ ...product, imageIds: nextIds, mainImageId: nextMain });
  };

  const handleSetMainImage = async (product: Product, attId: string) => {
    const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = product;
    await upsertProduct(uid, { ...rest, mainImageId: attId }, product.id);
    setDetail({ ...product, mainImageId: attId });
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveDetail) return;
    const raw = Math.abs(Number(adjDelta));
    if (!raw || !adjReason.trim()) return;
    const delta = adjMode === 'add' ? raw : -raw;
    await recordStockAdjustment(
      uid,
      {
        productId: liveDetail.id,
        productName: liveDetail.name,
        delta,
        reason: adjReason.trim(),
        dateAd: now.adIso,
        dateBs: now.bsIso,
      },
      liveDetail
    );
    setDetail({ ...liveDetail, quantity: liveDetail.quantity + delta });
    setAdjDelta('');
    setAdjReason('');
  };

  const liveDetail = detail ? data.products.find((p) => p.id === detail.id) || detail : null;
  const detailProfit = useMemo(() => {
    if (!liveDetail) return { soldQty: 0, revenue: 0, profit: 0 };
    let soldQty = 0;
    let revenue = 0;
    let cost = 0;
    for (const s of data.sales) {
      for (const it of s.items) {
        if (it.productId === liveDetail.id) {
          soldQty += it.quantity;
          revenue += it.lineTotal;
          cost += it.quantity * (it.costAtSale || 0);
        }
      }
    }
    return { soldQty, revenue, profit: revenue - cost };
  }, [liveDetail, data.sales]);

  const modelMovements = useMemo(() => {
    if (!liveDetail) return [];
    const list: Array<{ id: string; dateAd: string; dateBs: string; label: string; delta: number; ref: string }> = [];
    for (const imp of data.imports) {
      const qty = imp.items
        .filter((it) => it.productId === liveDetail.id)
        .reduce((s, it) => s + it.quantity, 0);
      if (qty > 0) {
        list.push({
          id: `imp-${imp.id}`,
          dateAd: imp.dateAd,
          dateBs: imp.dateBs,
          label: `Import · ${imp.supplierName}`,
          delta: qty,
          ref: imp.billNumber,
        });
      }
    }
    for (const sale of data.sales) {
      const qty = sale.items
        .filter((it) => it.productId === liveDetail.id)
        .reduce((s, it) => s + it.quantity, 0);
      if (qty > 0) {
        list.push({
          id: `sale-${sale.id}`,
          dateAd: sale.dateAd,
          dateBs: sale.dateBs,
          label: `Sale · ${sale.customerName}`,
          delta: -qty,
          ref: sale.invoiceNumber,
        });
      }
    }
    for (const ret of data.returns) {
      const qty = ret.items
        .filter((it) => it.productId === liveDetail.id)
        .reduce((s, it) => s + it.quantity, 0);
      if (qty > 0) {
        list.push({
          id: `ret-${ret.id}`,
          dateAd: ret.dateAd,
          dateBs: ret.dateBs,
          label: ret.kind === 'sales_return' ? `Sales Return · ${ret.partyName}` : `Purchase Return · ${ret.partyName}`,
          delta: ret.kind === 'sales_return' ? qty : -qty,
          ref: ret.refNumber,
        });
      }
    }
    for (const adj of data.stockAdjustments) {
      if (adj.productId === liveDetail.id) {
        list.push({
          id: `adj-${adj.id}`,
          dateAd: adj.dateAd,
          dateBs: adj.dateBs,
          label: `Adjustment · ${adj.reason}`,
          delta: adj.delta,
          ref: 'ADJ',
        });
      }
    }
    return list.sort((a, b) => b.dateAd.localeCompare(a.dateAd)).slice(0, 12);
  }, [liveDetail, data.imports, data.sales, data.returns, data.stockAdjustments]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Product Inventory
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {data.products.length} products · Total stock value (WAC): <strong className="text-slate-900 dark:text-white">{formatNPR(totalStockValue)}</strong>
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 shrink-0"
        >
          <Plus className="w-4 h-4" />
          Add Product
        </button>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              placeholder="Search name, model, SKU, brand..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 pl-9 pr-3 w-52 sm:w-64 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
          </div>
          <select
            value={stockFilter}
            onChange={(e) => setStockFilter(e.target.value as 'all' | 'low' | 'out')}
            className="h-9 px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
          >
            <option value="all">All Stock</option>
            <option value="low">Low Stock</option>
            <option value="out">Out of Stock</option>
          </select>
        </div>
        <div className="inline-flex rounded-xl bg-slate-200/70 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => setViewMode('grid')}
            aria-label="Grid View"
            className={`p-1.5 rounded-lg ${viewMode === 'grid' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
          >
            <Grid2x2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            aria-label="List View"
            className={`p-1.5 rounded-lg ${viewMode === 'list' ? 'bg-white dark:bg-slate-900 text-blue-700 dark:text-blue-400 shadow-sm' : 'text-slate-600 dark:text-slate-400'}`}
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Product Grid or List */}
      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500">
          No products found. Add products to start tracking stock, photos, and weighted-average cost.
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {filtered.map((p) => {
            const img = attachmentMap.get(p.mainImageId)?.dataUrl || attachmentMap.get(p.imageIds?.[0] || '')?.dataUrl;
            const stockVal = Math.max(0, p.quantity) * (p.avgCostPrice || p.purchasePrice || 0);
            const isOut = p.quantity <= 0;
            const isLow = !isOut && p.quantity <= p.minStockLevel;
            return (
              <div
                key={p.id}
                onClick={() => setDetail(p)}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden text-left hover:border-blue-300 dark:hover:border-blue-700 transition-colors flex flex-col cursor-pointer"
              >
                <div className="aspect-[4/3] bg-slate-100 dark:bg-slate-800 flex items-center justify-center overflow-hidden relative">
                  {img ? (
                    <img src={img} alt={p.name} className="w-full h-full object-cover" />
                  ) : (
                    <Package className="w-10 h-10 text-slate-300 dark:text-slate-600" />
                  )}
                  <div className="absolute top-2 right-2 flex gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(p);
                      }}
                      title="Edit product"
                      aria-label={`Edit ${p.name}`}
                      className="p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 shadow-sm"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDeleteTarget(p);
                      }}
                      title="Delete product"
                      aria-label={`Delete ${p.name}`}
                      className="p-1.5 rounded-lg bg-white/90 dark:bg-slate-900/90 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/60 shadow-sm"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div className="p-3 space-y-1 flex-1 flex flex-col">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{p.name}</p>
                  <p className="text-[10px] font-mono text-slate-500 truncate">
                    {p.modelNumber ? `Model: ${p.modelNumber}` : p.sku || 'No Model/SKU'}
                  </p>
                  <div className="mt-auto pt-2 flex items-center justify-between text-[11px] tabular-nums">
                    <span className={isOut ? 'text-rose-600 font-bold' : isLow ? 'text-amber-600 font-semibold' : 'text-slate-600 dark:text-slate-300'}>
                      Qty: {p.quantity} {p.unit}
                    </span>
                    <span className="font-bold text-blue-700 dark:text-blue-400">{formatNPR(p.sellingPrice)}</span>
                  </div>
                  <p className="text-[10px] text-slate-500 tabular-nums">Value: {formatNPR(stockVal)}</p>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500">
              <tr className="text-left">
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3">Model</th>
                <th className="py-2.5 px-3">SKU</th>
                <th className="py-2.5 px-3 text-right">Stock</th>
                <th className="py-2.5 px-3 text-right">Avg Cost</th>
                <th className="py-2.5 px-3 text-right">Selling</th>
                <th className="py-2.5 px-3 text-right">Stock Value</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((p) => {
                const stockVal = Math.max(0, p.quantity) * (p.avgCostPrice || p.purchasePrice || 0);
                return (
                  <tr
                    key={p.id}
                    onClick={() => setDetail(p)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-white">{p.name}</td>
                    <td className="py-2.5 px-3 font-mono text-blue-700 dark:text-blue-400">{p.modelNumber || '—'}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">{p.sku || '—'}</td>
                    <td className={`py-2.5 px-3 text-right tabular-nums font-semibold ${p.quantity <= 0 ? 'text-rose-600' : p.quantity <= p.minStockLevel ? 'text-amber-600' : ''}`}>
                      {p.quantity} {p.unit}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNPR(p.avgCostPrice || p.purchasePrice)}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">{formatNPR(p.sellingPrice)}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">{formatNPR(stockVal)}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        title="Edit product"
                        className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        title="Delete product"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 ml-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Product Detail + Gallery + Stock Adjustment + Model Movement History Modal */}
      <Modal
        open={!!liveDetail}
        onClose={() => setDetail(null)}
        title={liveDetail?.name || ''}
        subtitle={
          liveDetail
            ? `${liveDetail.modelNumber ? `Model: ${liveDetail.modelNumber} · ` : ''}${liveDetail.sku || 'No SKU'} · ${liveDetail.brand || 'No brand'} · ${liveDetail.category || 'Uncategorized'}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {liveDetail && (
          <div className="space-y-5">
            {/* Image Gallery */}
            <div className="space-y-2">
              <div className="flex flex-wrap gap-2 items-center justify-between">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">Product Photos</p>
                <div className="flex gap-2">
                  <input
                    ref={cameraRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => handleUploadProductImage(liveDetail, e.target.files)}
                  />
                  <input
                    ref={galleryRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => handleUploadProductImage(liveDetail, e.target.files)}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => cameraRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-[11px] font-semibold"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    Camera
                  </button>
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => galleryRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    {uploading ? 'Uploading...' : 'Gallery'}
                  </button>
                </div>
              </div>

              {(liveDetail.imageIds || []).length === 0 ? (
                <div className="h-28 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center text-xs text-slate-500">
                  No product photos uploaded yet. Use Camera or Gallery above.
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {(liveDetail.imageIds || []).map((attId) => {
                    const att = attachmentMap.get(attId);
                    if (!att) return null;
                    const isMain = liveDetail.mainImageId === attId;
                    return (
                      <div key={attId} className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 group aspect-square bg-slate-100 dark:bg-slate-800">
                        <img
                          src={att.dataUrl}
                          alt={liveDetail.name}
                          onClick={() => setZoomImage(att.dataUrl)}
                          className="w-full h-full object-cover cursor-zoom-in"
                        />
                        <div className="absolute bottom-1 inset-x-1 flex justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => handleSetMainImage(liveDetail, attId)}
                            title="Set as main image"
                            className={`p-1 rounded-md text-white ${isMain ? 'bg-amber-500' : 'bg-black/60 hover:bg-black/80'}`}
                          >
                            <Star className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveImage(liveDetail, attId)}
                            title="Delete photo"
                            className="p-1 rounded-md bg-rose-600/90 text-white"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Key Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Available</p>
                <p className="font-bold font-mono tabular-nums mt-0.5">{liveDetail.quantity} {liveDetail.unit}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Weighted Avg Cost</p>
                <p className="font-bold font-mono tabular-nums mt-0.5">{formatNPR(liveDetail.avgCostPrice || liveDetail.purchasePrice)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Sold Qty</p>
                <p className="font-bold font-mono tabular-nums mt-0.5">{detailProfit.soldQty} {liveDetail.unit}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                <p className="text-slate-500">Product Profit</p>
                <p className="font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">{formatNPR(detailProfit.profit)}</p>
              </div>
            </div>

            {/* Add / Deduct Stock Adjustment */}
            <form onSubmit={handleAdjustStock} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-blue-600" />
                  Add / Deduct Stock
                </p>
                <div className="inline-flex p-0.5 rounded-lg bg-slate-200 dark:bg-slate-800 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setAdjMode('add')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${adjMode === 'add' ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                  >
                    + Add
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjMode('deduct')}
                    className={`px-2.5 py-1 rounded-md transition-colors ${adjMode === 'deduct' ? 'bg-rose-600 text-white' : 'text-slate-600 dark:text-slate-300'}`}
                  >
                    - Deduct
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="number"
                  min="0.01"
                  step="any"
                  placeholder={`Qty to ${adjMode}`}
                  value={adjDelta}
                  onChange={(e) => setAdjDelta(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                />
                <input
                  placeholder="Reason (new arrival, damage, count fix...)"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:col-span-2"
                />
              </div>
              <button
                type="submit"
                className={`px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold ${adjMode === 'add' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'}`}
              >
                {adjMode === 'add' ? 'Add Stock' : 'Deduct Stock'}
              </button>
            </form>

            {/* Stock Movement History (by Model) */}
            {modelMovements.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  Recent Stock Movement {liveDetail.modelNumber ? `(${liveDetail.modelNumber})` : ''}
                </p>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                  {modelMovements.map((m) => (
                    <div key={m.id} className="px-3 py-2 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{m.label}</p>
                        <p className="text-[10px] font-mono text-slate-500">{m.ref} · {m.dateBs} BS ({m.dateAd})</p>
                      </div>
                      <span className={`font-mono font-bold tabular-nums shrink-0 ${m.delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {m.delta >= 0 ? `+${m.delta}` : m.delta} {liveDetail.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeleteTarget(liveDetail)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-rose-600 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/40"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Product
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetail(null);
                  openEdit(liveDetail);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Details
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Zoom Image Lightbox */}
      {zoomImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setZoomImage(null)}
        >
          <img src={zoomImage} alt="Zoomed product" className="max-w-full max-h-full rounded-xl object-contain" />
        </div>
      )}

      {/* Add / Edit Product Modal */}
      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title={editing ? 'Edit Product' : 'Add New Product'}
        subtitle="Each model tracks stock automatically — imports add qty and sales deduct qty"
      >
        <form onSubmit={handleSave} className="space-y-3">
          {formError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold block mb-1">Product Name *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Samsung LED TV 43&quot;" className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Model Number</label>
              <input value={modelNumber} onChange={(e) => setModelNumber(e.target.value)} placeholder="e.g. UA43T5300" className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Brand</label>
              <input value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">SKU / Product Code</label>
              <input value={sku} onChange={(e) => setSku(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Category</label>
              <input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Electronics, Home..." className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Unit</label>
              <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Pcs, Box, Set, Kg" className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Purchase Price (NPR)</label>
              <input type="number" min="0" step="0.01" value={purchasePrice} onChange={(e) => setPurchasePrice(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Selling Price (NPR)</label>
              <input type="number" min="0" step="0.01" value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">{editing ? 'Current Stock Qty' : 'Opening Qty'}</label>
              <input type="number" step="any" value={quantity} onChange={(e) => setQuantity(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div>
              <label className="text-xs font-semibold block mb-1">Min Stock Alert</label>
              <input type="number" min="0" value={minStockLevel} onChange={(e) => setMinStockLevel(e.target.value)} className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm tabular-nums" />
            </div>
            <div className="sm:col-span-2">
              <label className="text-xs font-semibold block mb-1">Description</label>
              <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold">Cancel</button>
            <button type="submit" className="px-5 py-2 rounded-xl bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800">{editing ? 'Update Product' : 'Save Product'}</button>
          </div>
        </form>
      </Modal>

      {/* Delete Product Confirmation Modal */}
      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Product"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Remove <strong>{deleteTarget?.name}</strong>
            {deleteTarget?.modelNumber ? ` (Model: ${deleteTarget.modelNumber})` : ''} from inventory?
            Existing historical bills will keep their saved snapshots.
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
              Delete Product
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

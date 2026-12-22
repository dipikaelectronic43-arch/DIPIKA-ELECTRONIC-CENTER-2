import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Account,
  Attachment,
  BusinessDataState,
  BusinessSettings,
  ExpenseEntry,
  ImportBill,
  IncomeEntry,
  Party,
  PartyRole,
  PaymentRecord,
  Product,
  ReturnRecord,
  SalesInvoice,
  StockAdjustment,
  Transfer,
} from '../types/business';
import { calculateNewWeightedAverage } from './accounting';
import { db, handleFirestoreError, OperationType } from './firebase';
import { getFiscalYearBs, getNepalNow } from './nepaliCalendar';
import { makeId, normalizeText } from './utils';

function bizRef(uid: string) {
  return doc(db, 'businesses', uid);
}

function subCol(uid: string, name: string) {
  return collection(db, 'businesses', uid, name);
}

export function createDefaultSettings(uid: string, email = ''): BusinessSettings {
  const now = getNepalNow();
  return {
    id: uid,
    ownerId: uid,
    businessName: 'Dipika Electronic Center',
    logoDataUrl: '',
    address: 'Kathmandu, Nepal',
    phone: '',
    email,
    panNumber: '',
    vatNumber: '',
    currency: 'NPR',
    invoicePrefix: 'DEC',
    taxMode: 'pan',
    defaultTaxRate: 13,
    defaultPaymentMethod: 'Cash',
    financialYear: getFiscalYearBs(now.bs),
    dateDisplay: 'both',
    allowNegativeStock: false,
    theme: 'light',
    pinHash: '',
    invoiceFooterNote: 'Goods once sold will be exchanged under warranty terms only.',
    customIncomeCategories: [],
    customExpenseCategories: [],
    hiddenDashboardCards: [],
    notificationPrefs: {
      customerDue: true,
      supplierDue: true,
      lowStock: true,
      backupReminder: true,
    },
  };
}

export async function ensureBusinessInitialized(uid: string, email = ''): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    const existingBiz = await getDoc(bizRef(uid));
    if (!existingBiz.exists()) {
      const def = createDefaultSettings(uid, email);
      const { id: _ignore, ...payload } = def;
      await setDoc(bizRef(uid), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Create default Cash account only if it does not already exist
    const cashId = 'cash_main';
    const cashRef = doc(subCol(uid, 'accounts'), cashId);
    const existingCash = await getDoc(cashRef);
    if (!existingCash.exists()) {
      await setDoc(cashRef, {
        ownerId: uid,
        name: 'Main Cash Counter',
        type: 'cash',
        bankName: '',
        accountNumber: '',
        openingBalance: 0,
        notes: 'Default cash account',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveSettings(uid: string, updates: Partial<BusinessSettings>): Promise<void> {
  const path = `businesses/${uid}`;
  try {
    const { id: _id, createdAt: _c, updatedAt: _u, ...clean } = updates;
    await updateDoc(bizRef(uid), {
      ...clean,
      ownerId: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

async function addAudit(
  uid: string,
  action: string,
  entityType: string,
  entityId: string,
  summary: string
) {
  const now = getNepalNow();
  const logId = makeId('log');
  await setDoc(doc(subCol(uid, 'auditLogs'), logId), {
    ownerId: uid,
    action,
    entityType,
    entityId,
    summary: summary.slice(0, 400),
    dateAd: now.adIso,
    dateBs: now.bsIso,
    createdAt: serverTimestamp(),
  });
}

export async function upsertParty(uid: string, party: Omit<Party, 'id' | 'ownerId'>, existingId?: string): Promise<string> {
  const id = existingId || makeId('pty');
  const path = `businesses/${uid}/parties/${id}`;
  try {
    if (existingId) {
      await updateDoc(doc(subCol(uid, 'parties'), id), {
        ...party,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
      await addAudit(uid, 'update_party', 'party', id, `Updated party: ${party.name}`);
    } else {
      await setDoc(doc(subCol(uid, 'parties'), id), {
        ...party,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await addAudit(uid, 'create_party', 'party', id, `Added party: ${party.name}`);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export interface SyncPartyResult {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  panNumber: string;
  created: boolean;
  updated: boolean;
}

/**
 * Resolve an existing party (by ID, exact normalized name, phone, or PAN) or create a new one,
 * merging any newly provided contact details and roles so customer/supplier records stay
 * saved and up to date for future sales and purchases without duplicates.
 */
export async function syncPartyForTransaction(
  uid: string,
  parties: Party[],
  selectedId: string,
  details: {
    name: string;
    phone?: string;
    email?: string;
    address?: string;
    panNumber?: string;
  },
  requiredRoles: PartyRole[],
  defaultOpeningType: 'receivable' | 'payable'
): Promise<SyncPartyResult> {
  const cleanName = details.name.trim();
  const cleanPhone = (details.phone || '').trim();
  const cleanEmail = (details.email || '').trim();
  const cleanAddress = (details.address || '').trim();
  const cleanPan = (details.panNumber || '').trim();

  let existing: Party | undefined = selectedId
    ? parties.find((p) => p.id === selectedId)
    : undefined;

  if (!existing && (cleanName || cleanPhone || cleanPan)) {
    const normName = normalizeText(cleanName);
    existing = parties.find((p) => {
      if (normName && normalizeText(p.name) === normName) return true;
      if (cleanPhone && p.phone?.trim() === cleanPhone) return true;
      if (cleanPan && p.panNumber?.trim() && p.panNumber.trim().toLowerCase() === cleanPan.toLowerCase()) {
        return true;
      }
      return false;
    });
  }

  if (existing) {
    const mergedPhone = cleanPhone || existing.phone || '';
    const mergedEmail = cleanEmail || existing.email || '';
    const mergedAddress = cleanAddress || existing.address || '';
    const mergedPan = cleanPan || existing.panNumber || '';
    const mergedRoles = Array.from(new Set<PartyRole>([...(existing.roles || []), ...requiredRoles]));

    const hasDetailChanges =
      mergedPhone !== (existing.phone || '') ||
      mergedEmail !== (existing.email || '') ||
      mergedAddress !== (existing.address || '') ||
      mergedPan !== (existing.panNumber || '') ||
      mergedRoles.length !== (existing.roles || []).length;

    if (hasDetailChanges) {
      const { id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest } = existing;
      await upsertParty(
        uid,
        {
          ...rest,
          phone: mergedPhone,
          email: mergedEmail,
          address: mergedAddress,
          panNumber: mergedPan,
          roles: mergedRoles,
        },
        existing.id
      );
    }

    return {
      id: existing.id,
      name: existing.name,
      phone: mergedPhone,
      email: mergedEmail,
      address: mergedAddress,
      panNumber: mergedPan,
      created: false,
      updated: hasDetailChanges,
    };
  }

  const finalName = cleanName || 'Walk-in Customer';
  const newId = await upsertParty(uid, {
    name: finalName,
    contactPerson: '',
    phone: cleanPhone,
    altPhone: '',
    email: cleanEmail,
    address: cleanAddress,
    panNumber: cleanPan,
    roles: requiredRoles,
    openingBalance: 0,
    openingType: defaultOpeningType,
    notes: '',
  });

  return {
    id: newId,
    name: finalName,
    phone: cleanPhone,
    email: cleanEmail,
    address: cleanAddress,
    panNumber: cleanPan,
    created: true,
    updated: false,
  };
}

export async function deleteParty(
  uid: string,
  id: string,
  name: string,
  data?: BusinessDataState
): Promise<void> {
  const path = `businesses/${uid}/parties/${id}`;
  try {
    const ops: Array<{ type: 'delete' | 'update'; ref: ReturnType<typeof doc>; payload?: Record<string, unknown> }> = [];

    if (data) {
      const partySales = data.sales.filter((s) => s.customerId === id);
      const partyImports = data.imports.filter((imp) => imp.supplierId === id);
      const saleIds = new Set(partySales.map((s) => s.id));
      const importIds = new Set(partyImports.map((imp) => imp.id));
      const partyReturns = data.returns.filter(
        (r) => r.partyId === id || saleIds.has(r.refId) || importIds.has(r.refId)
      );
      const partyPayments = data.payments.filter(
        (p) => p.partyId === id || saleIds.has(p.refId) || importIds.has(p.refId)
      );
      const payIds = new Set(partyPayments.map((p) => p.id));
      const linkedAttachments = data.attachments.filter(
        (a) =>
          (a.kind === 'sales_bill' && saleIds.has(a.refId)) ||
          (a.kind === 'import_bill' && importIds.has(a.refId)) ||
          (a.kind === 'payment_receipt' && payIds.has(a.refId))
      );

      // Recompute product stock after reversing all deleted sales, imports, and returns
      const prodMap = new Map(data.products.map((p) => [p.id, { ...p }]));
      const touchedIds = new Set<string>();
      for (const s of partySales) {
        for (const it of s.items) {
          const prod = prodMap.get(it.productId);
          if (!prod) continue;
          prod.quantity += it.quantity;
          touchedIds.add(prod.id);
        }
      }
      for (const imp of partyImports) {
        for (const it of imp.items) {
          const prod = prodMap.get(it.productId);
          if (!prod) continue;
          prod.quantity -= it.quantity;
          touchedIds.add(prod.id);
        }
      }
      for (const ret of partyReturns) {
        for (const it of ret.items) {
          const prod = prodMap.get(it.productId);
          if (!prod) continue;
          // Reverse return stock delta (sales_return had added stock; purchase_return had deducted it)
          prod.quantity += ret.kind === 'sales_return' ? -it.quantity : it.quantity;
          touchedIds.add(prod.id);
        }
      }

      for (const pid of touchedIds) {
        const updated = prodMap.get(pid)!;
        ops.push({
          type: 'update',
          ref: doc(subCol(uid, 'products'), updated.id),
          payload: {
            quantity: updated.quantity,
            ownerId: uid,
            updatedAt: serverTimestamp(),
          },
        });
      }
      for (const s of partySales) ops.push({ type: 'delete', ref: doc(subCol(uid, 'sales'), s.id) });
      for (const imp of partyImports) ops.push({ type: 'delete', ref: doc(subCol(uid, 'imports'), imp.id) });
      for (const ret of partyReturns) ops.push({ type: 'delete', ref: doc(subCol(uid, 'returns'), ret.id) });
      for (const pay of partyPayments) ops.push({ type: 'delete', ref: doc(subCol(uid, 'payments'), pay.id) });
      for (const att of linkedAttachments) ops.push({ type: 'delete', ref: doc(subCol(uid, 'attachments'), att.id) });
    }

    ops.push({ type: 'delete', ref: doc(subCol(uid, 'parties'), id) });

    for (let i = 0; i < ops.length; i += 400) {
      const batch = writeBatch(db);
      for (const op of ops.slice(i, i + 400)) {
        if (op.type === 'delete') batch.delete(op.ref);
        else batch.update(op.ref, op.payload!);
      }
      await batch.commit();
    }

    await addAudit(
      uid,
      'delete_party',
      'party',
      id,
      data
        ? `Deleted party ${name} and all linked bills, payments, returns & ledger entries`
        : `Deleted party: ${name}`
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function upsertProduct(
  uid: string,
  product: Omit<Product, 'id' | 'ownerId'>,
  existingId?: string
): Promise<string> {
  const id = existingId || makeId('prd');
  const path = `businesses/${uid}/products/${id}`;
  try {
    if (existingId) {
      await updateDoc(doc(subCol(uid, 'products'), id), {
        ...product,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
      await addAudit(uid, 'update_product', 'product', id, `Updated product: ${product.name}`);
    } else {
      await setDoc(doc(subCol(uid, 'products'), id), {
        ...product,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await addAudit(uid, 'create_product', 'product', id, `Added product: ${product.name}`);
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteProduct(uid: string, id: string, name: string): Promise<void> {
  const path = `businesses/${uid}/products/${id}`;
  try {
    await deleteDoc(doc(subCol(uid, 'products'), id));
    await addAudit(uid, 'delete_product', 'product', id, `Deleted product: ${name}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function addAttachment(
  uid: string,
  att: Omit<Attachment, 'id' | 'ownerId'>
): Promise<string> {
  const id = makeId('att');
  const path = `businesses/${uid}/attachments/${id}`;
  try {
    await setDoc(doc(subCol(uid, 'attachments'), id), {
      ...att,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteAttachment(uid: string, id: string): Promise<void> {
  const path = `businesses/${uid}/attachments/${id}`;
  try {
    await deleteDoc(doc(subCol(uid, 'attachments'), id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Record an Import/Purchase Bill atomically:
 * - Saves ImportBill
 * - Updates inventory quantities + Weighted Average Cost (with allocated landed cost!)
 * - Creates linked Payment record if paidAmount > 0
 * - Appends audit log
 */
export async function recordImportBill(
  uid: string,
  bill: Omit<ImportBill, 'id' | 'ownerId'>,
  products: Product[]
): Promise<string> {
  const id = makeId('imp');
  const path = `businesses/${uid}/imports/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(subCol(uid, 'imports'), id), {
      ...bill,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Accumulate quantity & weighted average across multiple rows of the same product/model
    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of bill.items) {
      if (!item.productId) continue;
      const existing = prodMap.get(item.productId);
      if (!existing) continue;
      const newAvg = calculateNewWeightedAverage(
        existing.quantity,
        existing.avgCostPrice || existing.purchasePrice,
        item.quantity,
        item.landedUnitCost
      );
      existing.quantity += item.quantity;
      existing.purchasePrice = item.rate;
      existing.avgCostPrice = Number(newAvg.toFixed(2));
      touchedIds.add(existing.id);
    }
    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        purchasePrice: updated.purchasePrice,
        avgCostPrice: updated.avgCostPrice,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (bill.paidAmount > 0) {
      const payId = makeId('pay');
      batch.set(doc(subCol(uid, 'payments'), payId), {
        ownerId: uid,
        direction: 'out',
        partyId: bill.supplierId,
        partyName: bill.supplierName,
        refType: 'import',
        refId: id,
        refNumber: bill.billNumber,
        accountId: bill.accountId || 'cash_main',
        method: bill.paymentMethod || 'Cash',
        amount: bill.paidAmount,
        dateAd: bill.dateAd,
        dateBs: bill.dateBs,
        notes: `Initial payment for Import Bill ${bill.billNumber}`,
        createdAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'create_import',
      entityType: 'import',
      entityId: id,
      summary: `Import ${bill.billNumber} from ${bill.supplierName} — Rs. ${bill.totalCost.toFixed(2)}`,
      dateAd: bill.dateAd,
      dateBs: bill.dateBs,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

/**
 * Update an existing Import / Purchase Bill atomically:
 * - Updates ImportBill fields (keeping createdAt intact)
 * - Reverses old line-item quantities and applies new quantities per product/model
 * - Updates each touched product's purchasePrice & avgCostPrice (using the new landedUnitCost)
 * - Appends audit log
 */
export async function updateImportBill(
  uid: string,
  oldBill: ImportBill,
  updated: Omit<ImportBill, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  products: Product[]
): Promise<void> {
  const path = `businesses/${uid}/imports/${oldBill.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(subCol(uid, 'imports'), oldBill.id), {
      ...updated,
      ownerId: uid,
      updatedAt: serverTimestamp(),
    });

    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();

    // Reverse old bill quantities first
    for (const oldItem of oldBill.items) {
      if (!oldItem.productId) continue;
      const prod = prodMap.get(oldItem.productId);
      if (!prod) continue;
      prod.quantity -= oldItem.quantity;
      touchedIds.add(prod.id);
    }

    // Apply new bill quantities, purchasePrice, and updated avgCostPrice
    for (const newItem of updated.items) {
      if (!newItem.productId) continue;
      const prod = prodMap.get(newItem.productId);
      if (!prod) continue;
      const baseQty = Math.max(0, prod.quantity);
      const baseCost = prod.avgCostPrice || prod.purchasePrice || newItem.landedUnitCost;
      const nextAvg = calculateNewWeightedAverage(
        baseQty,
        baseCost,
        newItem.quantity,
        newItem.landedUnitCost
      );
      prod.quantity += newItem.quantity;
      prod.purchasePrice = newItem.rate;
      prod.avgCostPrice = Number(nextAvg.toFixed(2));
      touchedIds.add(prod.id);
    }

    for (const pid of touchedIds) {
      const p = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), p.id), {
        quantity: p.quantity,
        purchasePrice: p.purchasePrice,
        avgCostPrice: p.avgCostPrice,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'update_import',
      entityType: 'import',
      entityId: oldBill.id,
      summary: `Edited Import ${updated.billNumber} (${updated.supplierName}) — Rs. ${updated.totalCost.toFixed(2)}`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Delete an Import Bill atomically and cascade-remove every linked payment, purchase return,
 * and bill attachment so it disappears from all ledgers (Supplier, Cash/Bank, Dashboard, Reports),
 * while reversing inventory stock accurately.
 */
export async function deleteImportBill(
  uid: string,
  bill: ImportBill,
  products: Product[],
  payments: PaymentRecord[],
  returns: ReturnRecord[] = [],
  attachments: Attachment[] = []
): Promise<void> {
  const path = `businesses/${uid}/imports/${bill.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(subCol(uid, 'imports'), bill.id));

    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of bill.items) {
      if (!item.productId) continue;
      const existing = prodMap.get(item.productId);
      if (!existing) continue;
      existing.quantity -= item.quantity;
      touchedIds.add(existing.id);
    }

    const linkedReturns = returns.filter(
      (r) => r.kind === 'purchase_return' && r.refId === bill.id
    );
    for (const ret of linkedReturns) {
      for (const it of ret.items) {
        const existing = prodMap.get(it.productId);
        if (!existing) continue;
        // Purchase return had deducted stock, so deleting it restores that quantity before the bill deletion deducts the original import
        existing.quantity += it.quantity;
        touchedIds.add(existing.id);
      }
      batch.delete(doc(subCol(uid, 'returns'), ret.id));
    }

    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const linkedPayments = payments.filter((pay) => pay.refId === bill.id);
    const linkedPayIds = new Set(linkedPayments.map((p) => p.id));
    for (const pay of linkedPayments) {
      batch.delete(doc(subCol(uid, 'payments'), pay.id));
    }

    for (const att of attachments) {
      if (
        (att.kind === 'import_bill' && att.refId === bill.id) ||
        (att.kind === 'payment_receipt' && linkedPayIds.has(att.refId))
      ) {
        batch.delete(doc(subCol(uid, 'attachments'), att.id));
      }
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'delete_import',
      entityType: 'import',
      entityId: bill.id,
      summary: `Deleted Import ${bill.billNumber} (${bill.supplierName}), linked payments/returns & reversed stock`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Record a Sales Bill / Customer Invoice atomically:
 * - Saves SalesInvoice with immutable businessSnapshot & COGS costAtSale
 * - Reduces inventory quantities
 * - Creates linked Payment record if paidAmount > 0
 * - Appends audit log
 */
export async function recordSalesInvoice(
  uid: string,
  invoice: Omit<SalesInvoice, 'id' | 'ownerId'>,
  products: Product[]
): Promise<string> {
  const id = makeId('inv');
  const path = `businesses/${uid}/sales/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(subCol(uid, 'sales'), id), {
      ...invoice,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Accumulate quantity deductions across multiple rows of the same product/model
    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of invoice.items) {
      if (!item.productId) continue;
      const existing = prodMap.get(item.productId);
      if (!existing) continue;
      existing.quantity -= item.quantity;
      touchedIds.add(existing.id);
    }
    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (invoice.paidAmount > 0) {
      const payId = makeId('pay');
      batch.set(doc(subCol(uid, 'payments'), payId), {
        ownerId: uid,
        direction: 'in',
        partyId: invoice.customerId,
        partyName: invoice.customerName,
        refType: 'sale',
        refId: id,
        refNumber: invoice.invoiceNumber,
        accountId: invoice.accountId || 'cash_main',
        method: invoice.paymentMethod || 'Cash',
        amount: invoice.paidAmount,
        dateAd: invoice.dateAd,
        dateBs: invoice.dateBs,
        notes: `Initial payment for Invoice ${invoice.invoiceNumber}`,
        createdAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'create_sale',
      entityType: 'sale',
      entityId: id,
      summary: `Invoice ${invoice.invoiceNumber} to ${invoice.customerName} — Rs. ${invoice.grandTotal.toFixed(2)}`,
      dateAd: invoice.dateAd,
      dateBs: invoice.dateBs,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

/**
 * Update an existing Sales / Export Invoice atomically:
 * - Updates SalesInvoice fields & bumps revisionCount (keeping createdAt intact)
 * - Restores old invoice quantities and deducts new invoice quantities per product/model
 * - Appends audit log
 */
export async function updateSalesInvoice(
  uid: string,
  oldInvoice: SalesInvoice,
  updated: Omit<SalesInvoice, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>,
  products: Product[]
): Promise<void> {
  const path = `businesses/${uid}/sales/${oldInvoice.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(subCol(uid, 'sales'), oldInvoice.id), {
      ...updated,
      revisionCount: (oldInvoice.revisionCount || 0) + 1,
      ownerId: uid,
      updatedAt: serverTimestamp(),
    });

    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();

    // Restore old invoice quantities first
    for (const oldItem of oldInvoice.items) {
      if (!oldItem.productId) continue;
      const prod = prodMap.get(oldItem.productId);
      if (!prod) continue;
      prod.quantity += oldItem.quantity;
      touchedIds.add(prod.id);
    }

    // Deduct new invoice quantities
    for (const newItem of updated.items) {
      if (!newItem.productId) continue;
      const prod = prodMap.get(newItem.productId);
      if (!prod) continue;
      prod.quantity -= newItem.quantity;
      touchedIds.add(prod.id);
    }

    for (const pid of touchedIds) {
      const p = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), p.id), {
        quantity: p.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'update_sale',
      entityType: 'sale',
      entityId: oldInvoice.id,
      summary: `Edited ${updated.saleType === 'export' ? 'Export' : 'Invoice'} ${updated.invoiceNumber} (${updated.customerName}) — Rs. ${updated.grandTotal.toFixed(2)}`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

/**
 * Delete a Sales Invoice atomically and cascade-remove every linked payment, sales return,
 * and bill attachment so it disappears from all ledgers (Customer, Cash/Bank, Dashboard, Reports),
 * while restoring inventory stock accurately.
 */
export async function deleteSalesInvoice(
  uid: string,
  invoice: SalesInvoice,
  products: Product[],
  payments: PaymentRecord[],
  returns: ReturnRecord[] = [],
  attachments: Attachment[] = []
): Promise<void> {
  const path = `businesses/${uid}/sales/${invoice.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(subCol(uid, 'sales'), invoice.id));

    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of invoice.items) {
      if (!item.productId) continue;
      const existing = prodMap.get(item.productId);
      if (!existing) continue;
      existing.quantity += item.quantity;
      touchedIds.add(existing.id);
    }

    const linkedReturns = returns.filter(
      (r) => r.kind === 'sales_return' && r.refId === invoice.id
    );
    for (const ret of linkedReturns) {
      for (const it of ret.items) {
        const existing = prodMap.get(it.productId);
        if (!existing) continue;
        // Sales return had added stock back, so deleting it deducts that quantity before invoice deletion restores the original sale
        existing.quantity -= it.quantity;
        touchedIds.add(existing.id);
      }
      batch.delete(doc(subCol(uid, 'returns'), ret.id));
    }

    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const linkedPayments = payments.filter((pay) => pay.refId === invoice.id);
    const linkedPayIds = new Set(linkedPayments.map((p) => p.id));
    for (const pay of linkedPayments) {
      batch.delete(doc(subCol(uid, 'payments'), pay.id));
    }

    for (const att of attachments) {
      if (
        (att.kind === 'sales_bill' && att.refId === invoice.id) ||
        (att.kind === 'payment_receipt' && linkedPayIds.has(att.refId))
      ) {
        batch.delete(doc(subCol(uid, 'attachments'), att.id));
      }
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'delete_sale',
      entityType: 'sale',
      entityId: invoice.id,
      summary: `Deleted Invoice ${invoice.invoiceNumber} (${invoice.customerName}), linked payments/returns & restored stock`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Delete a single Payment record (received or paid) atomically and update its linked
 * Sales Invoice or Import Bill so every ledger (Party, Cash/Bank, Dashboard, Reports) stays in sync.
 */
export async function deletePayment(
  uid: string,
  payment: PaymentRecord,
  sales: SalesInvoice[],
  imports: ImportBill[],
  attachments: Attachment[] = []
): Promise<void> {
  const path = `businesses/${uid}/payments/${payment.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(subCol(uid, 'payments'), payment.id));

    const linkedSale = payment.refId ? sales.find((s) => s.id === payment.refId) : undefined;
    if (linkedSale) {
      const newPaid = Math.max(0, Number((linkedSale.paidAmount - payment.amount).toFixed(2)));
      const newDue = Math.max(0, Number((linkedSale.grandTotal - newPaid).toFixed(2)));
      const newStatus = newDue <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      batch.update(doc(subCol(uid, 'sales'), linkedSale.id), {
        paidAmount: newPaid,
        dueAmount: newDue,
        status: newStatus,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const linkedImport = payment.refId ? imports.find((i) => i.id === payment.refId) : undefined;
    if (linkedImport) {
      const newPaid = Math.max(0, Number((linkedImport.paidAmount - payment.amount).toFixed(2)));
      const newDue = Math.max(0, Number((linkedImport.totalCost - newPaid).toFixed(2)));
      const newStatus = newDue <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      batch.update(doc(subCol(uid, 'imports'), linkedImport.id), {
        paidAmount: newPaid,
        dueAmount: newDue,
        status: newStatus,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    for (const att of attachments) {
      if (att.kind === 'payment_receipt' && att.refId === payment.id) {
        batch.delete(doc(subCol(uid, 'attachments'), att.id));
      }
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'delete_payment',
      entityType: 'payment',
      entityId: payment.id,
      summary: `Deleted ${payment.direction === 'in' ? 'receipt' : 'payment'} Rs. ${payment.amount} (${payment.partyName}) & updated all ledgers`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

/**
 * Delete a Sales/Purchase Return record atomically and reverse its stock movement.
 */
export async function deleteReturn(
  uid: string,
  ret: ReturnRecord,
  products: Product[]
): Promise<void> {
  const path = `businesses/${uid}/returns/${ret.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(subCol(uid, 'returns'), ret.id));

    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of ret.items) {
      const p = prodMap.get(item.productId);
      if (!p) continue;
      // Sales return added stock -> reverse subtracts; purchase return subtracted stock -> reverse adds
      p.quantity += ret.kind === 'sales_return' ? -item.quantity : item.quantity;
      touchedIds.add(p.id);
    }
    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const now = getNepalNow();
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: 'delete_return',
      entityType: 'return',
      entityId: ret.id,
      summary: `Deleted ${ret.kind === 'sales_return' ? 'Sales Return' : 'Purchase Return'} (${ret.refNumber}) & reversed stock`,
      dateAd: now.adIso,
      dateBs: now.bsIso,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function recordLinkedPayment(
  uid: string,
  payment: Omit<PaymentRecord, 'id' | 'ownerId'>,
  linkedSale?: SalesInvoice,
  linkedImport?: ImportBill
): Promise<string> {
  const id = makeId('pay');
  const path = `businesses/${uid}/payments/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(subCol(uid, 'payments'), id), {
      ...payment,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });

    if (linkedSale) {
      const newPaid = linkedSale.paidAmount + payment.amount;
      const newDue = Math.max(0, linkedSale.grandTotal - newPaid);
      const newStatus = newDue <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      batch.update(doc(subCol(uid, 'sales'), linkedSale.id), {
        paidAmount: Number(newPaid.toFixed(2)),
        dueAmount: Number(newDue.toFixed(2)),
        status: newStatus,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    if (linkedImport) {
      const newPaid = linkedImport.paidAmount + payment.amount;
      const newDue = Math.max(0, linkedImport.totalCost - newPaid);
      const newStatus = newDue <= 0.01 ? 'paid' : newPaid > 0 ? 'partial' : 'unpaid';
      batch.update(doc(subCol(uid, 'imports'), linkedImport.id), {
        paidAmount: Number(newPaid.toFixed(2)),
        dueAmount: Number(newDue.toFixed(2)),
        status: newStatus,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }

    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: payment.direction === 'in' ? 'payment_in' : 'payment_out',
      entityType: 'payment',
      entityId: id,
      summary: `${payment.direction === 'in' ? 'Received' : 'Paid'} Rs. ${payment.amount} (${payment.partyName})`,
      dateAd: payment.dateAd,
      dateBs: payment.dateBs,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordReturn(
  uid: string,
  ret: Omit<ReturnRecord, 'id' | 'ownerId'>,
  products: Product[]
): Promise<string> {
  const id = makeId('ret');
  const path = `businesses/${uid}/returns/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(subCol(uid, 'returns'), id), {
      ...ret,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
    const prodMap = new Map(products.map((p) => [p.id, { ...p }]));
    const touchedIds = new Set<string>();
    for (const item of ret.items) {
      const p = prodMap.get(item.productId);
      if (!p) continue;
      const delta = ret.kind === 'sales_return' ? item.quantity : -item.quantity;
      p.quantity += delta;
      touchedIds.add(p.id);
    }
    for (const pid of touchedIds) {
      const updated = prodMap.get(pid)!;
      batch.update(doc(subCol(uid, 'products'), updated.id), {
        quantity: updated.quantity,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }
    const logId = makeId('log');
    batch.set(doc(subCol(uid, 'auditLogs'), logId), {
      ownerId: uid,
      action: ret.kind,
      entityType: 'return',
      entityId: id,
      summary: `${ret.kind === 'sales_return' ? 'Sales Return' : 'Purchase Return'} (${ret.refNumber}) — Rs. ${ret.totalAmount}`,
      dateAd: ret.dateAd,
      dateBs: ret.dateBs,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function recordStockAdjustment(
  uid: string,
  adj: Omit<StockAdjustment, 'id' | 'ownerId'>,
  product: Product
): Promise<void> {
  const id = makeId('adj');
  const path = `businesses/${uid}/stockAdjustments/${id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(subCol(uid, 'stockAdjustments'), id), {
      ...adj,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
    batch.update(doc(subCol(uid, 'products'), product.id), {
      quantity: product.quantity + adj.delta,
      ownerId: uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function upsertAccount(
  uid: string,
  acc: Omit<Account, 'id' | 'ownerId'>,
  existingId?: string
): Promise<void> {
  const id = existingId || makeId('acc');
  const path = `businesses/${uid}/accounts/${id}`;
  try {
    if (existingId) {
      await updateDoc(doc(subCol(uid, 'accounts'), id), { ...acc, ownerId: uid, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(subCol(uid, 'accounts'), id), {
        ...acc,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function recordTransfer(uid: string, tr: Omit<Transfer, 'id' | 'ownerId'>): Promise<void> {
  const id = makeId('trf');
  const path = `businesses/${uid}/transfers/${id}`;
  try {
    await setDoc(doc(subCol(uid, 'transfers'), id), {
      ...tr,
      ownerId: uid,
      createdAt: serverTimestamp(),
    });
    await addAudit(uid, 'transfer', 'transfer', id, `Internal account transfer of Rs. ${tr.amount}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function upsertIncome(
  uid: string,
  entry: Omit<IncomeEntry, 'id' | 'ownerId'>,
  existingId?: string
): Promise<void> {
  const id = existingId || makeId('inc');
  const path = `businesses/${uid}/incomes/${id}`;
  try {
    if (existingId) {
      await updateDoc(doc(subCol(uid, 'incomes'), id), { ...entry, ownerId: uid, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(subCol(uid, 'incomes'), id), {
        ...entry,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteIncome(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(subCol(uid, 'incomes'), id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${uid}/incomes/${id}`);
  }
}

export async function upsertExpense(
  uid: string,
  entry: Omit<ExpenseEntry, 'id' | 'ownerId'>,
  existingId?: string
): Promise<void> {
  const id = existingId || makeId('exp');
  const path = `businesses/${uid}/expenses/${id}`;
  try {
    if (existingId) {
      await updateDoc(doc(subCol(uid, 'expenses'), id), { ...entry, ownerId: uid, updatedAt: serverTimestamp() });
    } else {
      await setDoc(doc(subCol(uid, 'expenses'), id), {
        ...entry,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, path);
  }
}

export async function deleteExpense(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(subCol(uid, 'expenses'), id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `businesses/${uid}/expenses/${id}`);
  }
}

export async function restoreFullBackup(uid: string, backupData: Partial<BusinessDataState>): Promise<number> {
  const collections: (keyof BusinessDataState)[] = [
    'parties',
    'products',
    'attachments',
    'imports',
    'sales',
    'payments',
    'accounts',
    'transfers',
    'incomes',
    'expenses',
    'returns',
    'stockAdjustments',
  ];
  let restoredCount = 0;

  if (backupData.settings) {
    const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = backupData.settings;
    const existingBiz = await getDoc(bizRef(uid));
    if (existingBiz.exists()) {
      await updateDoc(bizRef(uid), {
        ...rest,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(bizRef(uid), {
        ...rest,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    restoredCount++;
  }

  // Write in chunks of <= 300 operations per Firestore batch
  const ops: Array<{ col: string; id: string; data: Record<string, unknown>; hasUpdated: boolean }> = [];
  for (const colKey of collections) {
    const list = backupData[colKey];
    if (!Array.isArray(list)) continue;
    for (const item of list as unknown as Record<string, unknown>[]) {
      const id = String(item.id || makeId('res'));
      const { id: _i, createdAt: _c, updatedAt: _u, ...clean } = item;
      const hasUpdated = ['parties', 'products', 'imports', 'sales', 'accounts', 'incomes', 'expenses'].includes(colKey);
      ops.push({ col: colKey, id, data: clean, hasUpdated });
    }
  }

  for (let i = 0; i < ops.length; i += 300) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + 300);
    for (const op of slice) {
      const ref = doc(subCol(uid, op.col), op.id);
      const existingSnap = await getDoc(ref);
      if (existingSnap.exists()) {
        if (!op.hasUpdated) {
          // Immutable collections (attachments, payments, transfers, returns, stockAdjustments) cannot be updated
          continue;
        }
        batch.update(ref, {
          ...op.data,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
      } else {
        const payload: Record<string, unknown> = {
          ...op.data,
          ownerId: uid,
          createdAt: serverTimestamp(),
        };
        if (op.hasUpdated) payload.updatedAt = serverTimestamp();
        batch.set(ref, payload);
      }
      restoredCount++;
    }
    await batch.commit();
  }

  await addAudit(uid, 'restore_backup', 'backup', makeId('rst'), `Restored ${restoredCount} records from backup file.`);
  return restoredCount;
}

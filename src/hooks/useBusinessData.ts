import { User } from 'firebase/auth';
import { collection, doc, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { createDefaultSettings, ensureBusinessInitialized } from '../lib/dataService';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  Account,
  Attachment,
  AuditLog,
  BusinessDataState,
  BusinessSettings,
  ExpenseEntry,
  ImportBill,
  IncomeEntry,
  Party,
  PaymentRecord,
  Product,
  ReturnRecord,
  SalesInvoice,
  StockAdjustment,
  Transfer,
} from '../types/business';

const EMPTY_DATA: BusinessDataState = {
  settings: null,
  parties: [],
  products: [],
  attachments: [],
  imports: [],
  sales: [],
  payments: [],
  accounts: [],
  transfers: [],
  incomes: [],
  expenses: [],
  returns: [],
  stockAdjustments: [],
  auditLogs: [],
};

export function useBusinessData(user: User | null) {
  const [data, setData] = useState<BusinessDataState>(EMPTY_DATA);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);

  const uid = user?.uid;

  useEffect(() => {
    if (!uid) {
      setData(EMPTY_DATA);
      setLoading(false);
      return;
    }

    setLoading(true);
    setSyncing(true);
    const unsubs: (() => void)[] = [];
    let initializedCheck = false;

    const handleListenerError = (
      error: unknown,
      op: OperationType,
      path: string
    ) => {
      const code = (error as { code?: string } | null)?.code;
      if (code === 'unavailable') {
        console.warn(`Firestore listener offline (${path}); using cached data and retrying.`);
        setLoading(false);
        setSyncing(false);
        return;
      }
      handleFirestoreError(error, op, path);
    };

    const bizDocRef = doc(db, 'businesses', uid);
    unsubs.push(
      onSnapshot(
        bizDocRef,
        async (snap) => {
          if (!snap.exists()) {
            // Only initialize after confirming with the server (not an empty local cache)
            if (snap.metadata.fromCache) {
              return;
            }
            if (!initializedCheck) {
              initializedCheck = true;
              try {
                await ensureBusinessInitialized(uid, user?.email || '');
                setData((prev) => ({
                  ...prev,
                  settings: prev.settings || createDefaultSettings(uid, user?.email || ''),
                }));
              } catch (err) {
                console.warn('Could not initialize business document yet:', err);
              }
            }
          } else {
            setData((prev) => ({
              ...prev,
              settings: { id: snap.id, ...(snap.data() as Omit<BusinessSettings, 'id'>) },
            }));
          }
          setLoading(false);
          setSyncing(false);
        },
        (error) => handleListenerError(error, OperationType.GET, `businesses/${uid}`)
      )
    );

    const watchCollection = <T,>(
      subName: string,
      key: keyof BusinessDataState,
      maxDocs = 500
    ) => {
      const path = `businesses/${uid}/${subName}`;
      const q = query(collection(db, path), where('ownerId', '==', uid), limit(maxDocs));
      unsubs.push(
        onSnapshot(
          q,
          (snap) => {
            const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) })) as T[];
            setData((prev) => ({ ...prev, [key]: rows }));
          },
          (error) => handleListenerError(error, OperationType.LIST, path)
        )
      );
    };

    watchCollection<Party>('parties', 'parties', 400);
    watchCollection<Product>('products', 'products', 400);
    watchCollection<Attachment>('attachments', 'attachments', 250);
    watchCollection<ImportBill>('imports', 'imports', 400);
    watchCollection<SalesInvoice>('sales', 'sales', 500);
    watchCollection<PaymentRecord>('payments', 'payments', 500);
    watchCollection<Account>('accounts', 'accounts', 50);
    watchCollection<Transfer>('transfers', 'transfers', 300);
    watchCollection<IncomeEntry>('incomes', 'incomes', 400);
    watchCollection<ExpenseEntry>('expenses', 'expenses', 400);
    watchCollection<ReturnRecord>('returns', 'returns', 300);
    watchCollection<StockAdjustment>('stockAdjustments', 'stockAdjustments', 300);
    watchCollection<AuditLog>('auditLogs', 'auditLogs', 200);

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [uid, user?.email]);

  return { data, loading, syncing };
}

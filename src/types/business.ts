export type PartyRole = 'customer' | 'supplier' | 'importer' | 'exporter' | 'other';
export type TaxMode = 'pan' | 'vat';
export type PaymentStatus = 'paid' | 'partial' | 'unpaid';
export type ThemeMode = 'light' | 'dark';

export interface BusinessSnapshot {
  businessName: string;
  address: string;
  phone: string;
  email: string;
  panNumber: string;
  vatNumber: string;
  logoDataUrl?: string;
}

export type WhatsAppLaunchMode = 'auto' | 'app' | 'web';

export interface WhatsAppTemplates {
  saleInvoice: string;
  paymentReminder: string;
  importBill: string;
  ledgerStatement: string;
}

export interface WhatsAppLinkConfig {
  enabled: boolean;
  linkedPhone: string;
  displayName: string;
  defaultCountryCode: string;
  launchMode: WhatsAppLaunchMode;
  signature: string;
  verifiedAt?: string;
  templates: WhatsAppTemplates;
}

export interface BusinessSettings {
  id: string;
  ownerId: string;
  businessName: string;
  logoDataUrl: string;
  address: string;
  phone: string;
  email: string;
  panNumber: string;
  vatNumber: string;
  currency: string;
  invoicePrefix: string;
  taxMode: TaxMode;
  defaultTaxRate: number;
  defaultPaymentMethod: string;
  financialYear: string;
  dateDisplay: 'both' | 'bs' | 'ad';
  allowNegativeStock: boolean;
  theme: ThemeMode;
  pinHash: string;
  invoiceFooterNote: string;
  customIncomeCategories: string[];
  customExpenseCategories: string[];
  hiddenDashboardCards: string[];
  notificationPrefs: {
    customerDue: boolean;
    supplierDue: boolean;
    lowStock: boolean;
    backupReminder: boolean;
  };
  whatsappConfig?: WhatsAppLinkConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Party {
  id: string;
  ownerId: string;
  name: string;
  contactPerson: string;
  phone: string;
  altPhone: string;
  email: string;
  address: string;
  panNumber: string;
  roles: PartyRole[];
  openingBalance: number;
  openingType: 'receivable' | 'payable';
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  sku: string;
  category: string;
  brand: string;
  modelNumber: string;
  description: string;
  unit: string;
  purchasePrice: number;
  avgCostPrice: number;
  sellingPrice: number;
  quantity: number;
  minStockLevel: number;
  mainImageId: string;
  imageIds: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AttachmentKind =
  | 'product'
  | 'import_bill'
  | 'sales_bill'
  | 'expense_receipt'
  | 'income_receipt'
  | 'payment_receipt'
  | 'other';

export interface Attachment {
  id: string;
  ownerId: string;
  kind: AttachmentKind;
  refId: string;
  refLabel: string;
  fileName: string;
  mimeType: string;
  dataUrl: string;
  dateAd: string;
  dateBs: string;
  amount: number;
  createdAt?: unknown;
}

export interface ImportLineItem {
  productId: string;
  productName: string;
  sku: string;
  modelNumber?: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  lineTotal: number;
  landedUnitCost: number;
}

export interface ImportBill {
  id: string;
  ownerId: string;
  billNumber: string;
  supplierId: string;
  supplierName: string;
  dateAd: string;
  dateBs: string;
  dueDateAd: string;
  items: ImportLineItem[];
  subtotal: number;
  discount: number;
  transportCharge: number;
  customsCharge: number;
  shippingCharge: number;
  otherCharge: number;
  totalCost: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: string;
  accountId: string;
  status: PaymentStatus;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SaleLineItem {
  productId: string;
  productName: string;
  sku: string;
  modelNumber?: string;
  description: string;
  quantity: number;
  unit: string;
  rate: number;
  discount: number;
  costAtSale: number;
  lineTotal: number;
}

export interface SalesInvoice {
  id: string;
  ownerId: string;
  invoiceNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  customerAddress: string;
  customerPan: string;
  businessSnapshot: BusinessSnapshot;
  dateAd: string;
  dateBs: string;
  dueDateAd: string;
  taxMode: TaxMode;
  saleType?: 'sale' | 'export';
  items: SaleLineItem[];
  subtotal: number;
  discount: number;
  additionalCharges: number;
  taxRate: number;
  taxAmount: number;
  grandTotal: number;
  paidAmount: number;
  dueAmount: number;
  paymentMethod: string;
  accountId: string;
  status: PaymentStatus;
  notes: string;
  revisionCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  direction: 'in' | 'out';
  partyId: string;
  partyName: string;
  refType: 'sale' | 'import' | 'opening' | 'other';
  refId: string;
  refNumber: string;
  accountId: string;
  method: string;
  amount: number;
  dateAd: string;
  dateBs: string;
  notes: string;
  createdAt?: unknown;
}

export interface Account {
  id: string;
  ownerId: string;
  name: string;
  type: 'cash' | 'bank';
  bankName: string;
  accountNumber: string;
  openingBalance: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Transfer {
  id: string;
  ownerId: string;
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  dateAd: string;
  dateBs: string;
  notes: string;
  createdAt?: unknown;
}

export interface IncomeEntry {
  id: string;
  ownerId: string;
  category: string;
  description: string;
  amount: number;
  partyName: string;
  dateAd: string;
  dateBs: string;
  paymentMethod: string;
  accountId: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseEntry {
  id: string;
  ownerId: string;
  category: string;
  description: string;
  amount: number;
  partyName: string;
  billNumber: string;
  dateAd: string;
  dateBs: string;
  paymentMethod: string;
  accountId: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReturnLineItem {
  productId: string;
  productName: string;
  quantity: number;
  rate: number;
  lineTotal: number;
}

export interface ReturnRecord {
  id: string;
  ownerId: string;
  kind: 'sales_return' | 'purchase_return';
  refId: string;
  refNumber: string;
  partyId: string;
  partyName: string;
  items: ReturnLineItem[];
  totalAmount: number;
  dateAd: string;
  dateBs: string;
  reason: string;
  createdAt?: unknown;
}

export interface StockAdjustment {
  id: string;
  ownerId: string;
  productId: string;
  productName: string;
  delta: number;
  reason: string;
  dateAd: string;
  dateBs: string;
  createdAt?: unknown;
}

export interface AuditLog {
  id: string;
  ownerId: string;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  dateAd: string;
  dateBs: string;
  createdAt?: unknown;
}

export interface BusinessDataState {
  settings: BusinessSettings | null;
  parties: Party[];
  products: Product[];
  attachments: Attachment[];
  imports: ImportBill[];
  sales: SalesInvoice[];
  payments: PaymentRecord[];
  accounts: Account[];
  transfers: Transfer[];
  incomes: IncomeEntry[];
  expenses: ExpenseEntry[];
  returns: ReturnRecord[];
  stockAdjustments: StockAdjustment[];
  auditLogs: AuditLog[];
}

export type AppRoute =
  | 'dashboard'
  | 'customers'
  | 'suppliers'
  | 'imports'
  | 'sales'
  | 'parties'
  | 'inventory'
  | 'income'
  | 'expenses'
  | 'cash_bank'
  | 'bills'
  | 'calendar'
  | 'reports'
  | 'whatsapp'
  | 'backup'
  | 'settings';

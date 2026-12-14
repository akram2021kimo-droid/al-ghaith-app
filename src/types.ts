export type SheetId =
  | 'home'
  | 'orders'
  | 'suppliers'
  | 'payments'
  | 'modifications'
  | 'returns'
  | 'cashbox'
  | 'reports';

export type OrderStatus =
  | 'قيد التنفيذ'
  | 'تم التنفيذ'
  | 'جاري التوصيل'
  | 'جاري الشحن'
  | 'تم التوصيل'
  | 'مكتمل'
  | 'ملغي'
  | 'مسترجع';

export const ORDER_STATUSES: OrderStatus[] = [
  'قيد التنفيذ',
  'تم التنفيذ',
  'جاري التوصيل',
  'جاري الشحن',
  'تم التوصيل',
  'مكتمل',
  'ملغي',
  'مسترجع',
];

export const PAYMENT_METHODS = [
  'نقدي من الصندوق',
  'تحويل بنكي',
  'شبكة / مدى',
  'شيك',
  'تابي',
  'تمارا',
  'أبل باي',
  'فيزا / ماستركارد',
  'الدفع عند الاستلام',
];

export interface ShippingCompany {
  id: string;
  name: string;
  defaultPrice: number;
  createdAt: string;
}

export interface OrderItem {
  id: string;
  orderNo: string;
  date: string;
  product: string;
  imageUrl?: string;
  price: number;
  quantity: number;
  shippingMethod: string;
  shippingPrice?: number;
  total: number;
  supplier: string;
  costPrice: number;
  status: OrderStatus;
  notes: string;
  collectedToCashbox: boolean;
  customerName?: string;
  customerPhone?: string;
  customerCity?: string;
  paymentMethod?: string;
  trackingNumber?: string;
  createdAt: number;
}

export interface SallaImportSummary {
  addedCount: number;
  updatedCount: number;
  ignoredCount: number;
  totalParsed: number;
}

export interface Supplier {
  id: string;
  name: string;
  phone?: string;
  notes?: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  voucherNo: string;
  date: string;
  orderNo: string;
  supplier: string;
  debit: number;
  discount: number;
  paymentMethod: string;
  notes: string;
  documentImage?: string;
  createdAt: number;
}

export interface OrderModification {
  id: string;
  orderNo: string;
  date: string;
  reason: string;
  shippingMethod: string;
  shippingPrice: number;
  supplierAmount: number;
  cashboxRemaining: number;
  supplierName: string;
  productName?: string;
  notes: string;
  createdAt: number;
}

export interface OrderReturn {
  id: string;
  orderNo: string;
  date: string;
  reason: string;
  shippingMethod: string;
  returnShippingPrice: number;
  supplierAmount: number;
  cashboxRemaining: number;
  supplierName: string;
  productName?: string;
  notes: string;
  createdAt: number;
}

export interface ManualCashboxEntry {
  id: string;
  date: string;
  type: 'in' | 'out';
  category: string;
  amount: number;
  reference: string;
  notes: string;
  createdAt: number;
}

export interface SupplierLedgerRow {
  id: string;
  orderNo: string;
  date: string;
  product: string;
  price: number;
  status: string;
  discount: number;
  credit: number;
  debit: number;
  total: number;
  sourceType: 'order' | 'payment' | 'modification' | 'return';
}

export interface ShippingCompanyLedgerRow {
  id: string;
  orderNo: string;
  date: string;
  source: 'الطلبات' | 'تعديل الطلبات' | 'المرتجعات';
  description: string;
  amount: number;
  total: number;
}

export interface CashboxLedgerRow {
  id: string;
  date: string;
  source: string;
  description: string;
  reference: string;
  cashIn: number;
  cashOut: number;
  balance: number;
  isManual: boolean;
  manualId?: string;
}

export interface AppState {
  orders: OrderItem[];
  suppliers: Supplier[];
  shippingCompanies: ShippingCompany[];
  payments: SupplierPayment[];
  modifications: OrderModification[];
  returns: OrderReturn[];
  manualCashbox: ManualCashboxEntry[];
  openingCashBalance: number;
}

export type CodeStatus = 'active' | 'used' | 'revoked';

export interface UserSubscription {
  uid: string;
  email: string;
  deviceId: string;
  activeCodeHash: string;
  status: 'active' | 'revoked';
  subscriberName: string;
  activatedAtMs: number;
  expiresAtMs: number;
  updatedAtMs: number;
}

export interface AdminCodeRow {
  codeHash: string;
  codePlain: string;
  subscriberName: string;
  durationDays: number;
  status: CodeStatus;
  assignedUid: string;
  assignedEmail: string;
  boundDeviceId: string;
  activatedAtMs: number | null;
  expiresAtMs: number | null;
  createdAtMs: number;
}

export interface UserSecurityConfig {
  ownerId: string;
  email: string;
  pinEnabled: boolean;
  pinHash: string;
  pinSalt: string;
  lastRecoveryTokenHash: string;
  updatedAtMs: number;
}

export interface UserBackupMeta {
  ownerId: string;
  email: string;
  autoSyncEnabled: boolean;
  ordersCount: number;
  suppliersCount: number;
  paymentsCount: number;
  updatedAtMs: number;
}

export interface AdminPinRecoveryInfo {
  uid: string;
  email: string;
  subscriberName: string;
  tokenPlain: string;
  tokenHash: string;
  status: 'active' | 'used' | 'revoked';
  expiresAtMs: number;
  createdAtMs: number;
}

export type OrderFieldKey =
  | 'productImage'
  | 'product'
  | 'price'
  | 'quantity'
  | 'shippingMethod'
  | 'total'
  | 'supplier'
  | 'costPrice'
  | 'status'
  | 'notes'
  | 'orderNo';

export type OrderFieldVisibility = Record<OrderFieldKey, boolean>;

export interface SupportMessageRecord {
  id: string;
  ownerId: string;
  senderEmail: string;
  senderName: string;
  recipientEmail: string;
  message: string;
  status: 'new' | 'read';
  createdAtMs: number;
}

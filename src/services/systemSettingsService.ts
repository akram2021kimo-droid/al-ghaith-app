import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { OrderFieldKey, OrderFieldVisibility } from '../types';

export interface OrderFieldToggleMeta {
  key: OrderFieldKey;
  label: string;
}

export const ORDER_FIELD_ITEMS: OrderFieldToggleMeta[] = [
  { key: 'productImage', label: 'صورة المنتج (اختياري)' },
  { key: 'product', label: 'المنتج' },
  { key: 'price', label: 'السعر' },
  { key: 'quantity', label: 'الكمية' },
  { key: 'shippingMethod', label: 'طريقة الشحن' },
  { key: 'total', label: 'الإجمالي' },
  { key: 'supplier', label: 'المورد' },
  { key: 'costPrice', label: 'سعر التكلفة' },
  { key: 'status', label: 'حالة الطلب' },
  { key: 'notes', label: 'الملاحظات' },
  { key: 'orderNo', label: 'رقم الطلب' },
];

export const DEFAULT_ORDER_FIELD_VISIBILITY: OrderFieldVisibility = {
  productImage: true,
  product: true,
  price: true,
  quantity: true,
  shippingMethod: true,
  total: true,
  supplier: true,
  costPrice: true,
  status: true,
  notes: true,
  orderNo: true,
};

const STORAGE_KEY_PREFIX = 'hesabat_salla_order_fields_v1_';
const PENDING_SYNC_PREFIX = 'hesabat_salla_order_fields_pending_v1_';

export function normalizeOrderFieldVisibility(
  raw?: Partial<Record<OrderFieldKey, unknown>> | null
): OrderFieldVisibility {
  return {
    productImage: typeof raw?.productImage === 'boolean' ? raw.productImage : true,
    product: typeof raw?.product === 'boolean' ? raw.product : true,
    price: typeof raw?.price === 'boolean' ? raw.price : true,
    quantity: typeof raw?.quantity === 'boolean' ? raw.quantity : true,
    shippingMethod: typeof raw?.shippingMethod === 'boolean' ? raw.shippingMethod : true,
    total: typeof raw?.total === 'boolean' ? raw.total : true,
    supplier: typeof raw?.supplier === 'boolean' ? raw.supplier : true,
    costPrice: typeof raw?.costPrice === 'boolean' ? raw.costPrice : true,
    status: typeof raw?.status === 'boolean' ? raw.status : true,
    notes: typeof raw?.notes === 'boolean' ? raw.notes : true,
    orderNo: typeof raw?.orderNo === 'boolean' ? raw.orderNo : true,
  };
}

export function readLocalOrderFieldVisibility(uid?: string | null): OrderFieldVisibility {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_ORDER_FIELD_VISIBILITY };
  }
  try {
    const key = uid ? `${STORAGE_KEY_PREFIX}${uid}` : `${STORAGE_KEY_PREFIX}default`;
    const raw = localStorage.getItem(key) || localStorage.getItem(`${STORAGE_KEY_PREFIX}default`);
    if (!raw) {
      return { ...DEFAULT_ORDER_FIELD_VISIBILITY };
    }
    const parsed = JSON.parse(raw) as Partial<Record<OrderFieldKey, unknown>>;
    return normalizeOrderFieldVisibility(parsed);
  } catch {
    return { ...DEFAULT_ORDER_FIELD_VISIBILITY };
  }
}

export function writeLocalOrderFieldVisibility(
  uid: string | null | undefined,
  visibility: OrderFieldVisibility
): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeOrderFieldVisibility(visibility);
    localStorage.setItem(`${STORAGE_KEY_PREFIX}default`, JSON.stringify(normalized));
    if (uid) {
      localStorage.setItem(`${STORAGE_KEY_PREFIX}${uid}`, JSON.stringify(normalized));
    }
  } catch {
    // Ignore localStorage quota errors
  }
}

function markPendingOrderFieldSync(uid: string, pending: boolean): void {
  try {
    if (pending) {
      localStorage.setItem(`${PENDING_SYNC_PREFIX}${uid}`, '1');
    } else {
      localStorage.removeItem(`${PENDING_SYNC_PREFIX}${uid}`);
    }
  } catch {
    // Ignore localStorage errors
  }
}

export function hasPendingOrderFieldSync(uid: string): boolean {
  try {
    return localStorage.getItem(`${PENDING_SYNC_PREFIX}${uid}`) === '1';
  } catch {
    return false;
  }
}

export async function syncOrderFieldVisibilityToCloud(
  uid: string,
  visibility: OrderFieldVisibility
): Promise<void> {
  const normalized = normalizeOrderFieldVisibility(visibility);
  const ref = doc(db, 'workspaces', uid, 'meta', 'orderColumns');
  try {
    await setDoc(ref, {
      ownerId: uid,
      ...normalized,
      updatedAt: serverTimestamp(),
    });
    markPendingOrderFieldSync(uid, false);
  } catch (err) {
    markPendingOrderFieldSync(uid, true);
    if (typeof navigator === 'undefined' || navigator.onLine) {
      handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}/meta/orderColumns`);
    }
  }
}

export async function fetchAndSyncOrderFieldVisibility(
  uid: string
): Promise<OrderFieldVisibility> {
  const local = readLocalOrderFieldVisibility(uid);
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
  if (!isOnline) {
    return local;
  }

  // If user modified settings while offline, push local changes to Firebase first
  if (hasPendingOrderFieldSync(uid)) {
    await syncOrderFieldVisibilityToCloud(uid, local).catch(() => {});
    return local;
  }

  const ref = doc(db, 'workspaces', uid, 'meta', 'orderColumns');
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return local;
    }
    const remote = normalizeOrderFieldVisibility(
      snap.data() as Partial<Record<OrderFieldKey, unknown>>
    );
    writeLocalOrderFieldVisibility(uid, remote);
    return remote;
  } catch {
    return local;
  }
}

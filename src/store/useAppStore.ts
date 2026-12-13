import { useState, useEffect, useCallback, useRef } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppState,
  OrderItem,
  Supplier,
  ShippingCompany,
  SupplierPayment,
  OrderModification,
  OrderReturn,
  ManualCashboxEntry,
  SupplierLedgerRow,
  ShippingCompanyLedgerRow,
  CashboxLedgerRow,
  OrderStatus,
  SallaImportSummary,
} from '../types';
import { getActiveCurrencyOption } from '../utils/currency';

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyState(): AppState {
  return {
    orders: [],
    suppliers: [],
    shippingCompanies: [],
    payments: [],
    modifications: [],
    returns: [],
    manualCashbox: [],
    openingCashBalance: 0,
  };
}

export function computeSupplierLedger(
  state: AppState,
  supplierName: string
): {
  rows: SupplierLedgerRow[];
  totalCredit: number;
  totalDebit: number;
  totalDiscount: number;
  remainingBalance: number;
} {
  if (!supplierName) {
    return { rows: [], totalCredit: 0, totalDebit: 0, totalDiscount: 0, remainingBalance: 0 };
  }

  const rawRows: (Omit<SupplierLedgerRow, 'total'> & { sortKey: number })[] = [];

  for (const item of state.orders) {
    if (item.supplier === supplierName) {
      const credit = Number(item.costPrice) * Number(item.quantity);
      rawRows.push({
        id: `ord-${item.id}`,
        orderNo: item.orderNo,
        date: item.date,
        product: item.quantity > 1 ? `${item.product} (×${item.quantity})` : item.product,
        price: Number(item.costPrice),
        status: item.status,
        discount: 0,
        credit,
        debit: 0,
        sourceType: 'order',
        sortKey: item.createdAt || 0,
      });
    }
  }

  for (const p of state.payments) {
    if (p.supplier === supplierName) {
      rawRows.push({
        id: `pay-${p.id}`,
        orderNo: p.orderNo ? `${p.orderNo} / ${p.voucherNo}` : p.voucherNo,
        date: p.date,
        product: `سداد (${p.paymentMethod})${p.notes ? ` - ${p.notes}` : ''}`,
        price: 0,
        status: 'سداد',
        discount: Number(p.discount) || 0,
        credit: 0,
        debit: Number(p.debit) || 0,
        sourceType: 'payment',
        sortKey: p.createdAt || 0,
      });
    }
  }

  for (const m of state.modifications) {
    if (m.supplierName === supplierName && Number(m.supplierAmount) !== 0) {
      rawRows.push({
        id: `mod-${m.id}`,
        orderNo: m.orderNo,
        date: m.date,
        product: `تعديل طلب: ${m.reason}`,
        price: Number(m.supplierAmount),
        status: 'تعديل طلب',
        discount: 0,
        credit: 0,
        debit: Number(m.supplierAmount),
        sourceType: 'modification',
        sortKey: m.createdAt || 0,
      });
    }
  }

  for (const r of state.returns) {
    if (r.supplierName === supplierName && Number(r.supplierAmount) !== 0) {
      rawRows.push({
        id: `ret-${r.id}`,
        orderNo: r.orderNo,
        date: r.date,
        product: `مرتجع: ${r.reason}`,
        price: Number(r.supplierAmount),
        status: 'مرتجع',
        discount: 0,
        credit: 0,
        debit: Number(r.supplierAmount),
        sourceType: 'return',
        sortKey: r.createdAt || 0,
      });
    }
  }

  rawRows.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.sortKey - b.sortKey;
  });

  let running = 0;
  let totalCredit = 0;
  let totalDebit = 0;
  let totalDiscount = 0;

  const rows: SupplierLedgerRow[] = rawRows.map(({ sortKey: _s, ...row }) => {
    totalCredit += row.credit;
    totalDebit += row.debit;
    totalDiscount += row.discount;
    running = running + row.credit - row.debit - row.discount;
    return {
      ...row,
      total: running,
    };
  });

  return {
    rows,
    totalCredit,
    totalDebit,
    totalDiscount,
    remainingBalance: running,
  };
}

export function computeShippingCompanyLedger(
  state: AppState,
  companyName: string
): {
  rows: ShippingCompanyLedgerRow[];
  ordersTotal: number;
  modificationsTotal: number;
  returnsTotal: number;
  grandTotal: number;
} {
  if (!companyName) {
    return {
      rows: [],
      ordersTotal: 0,
      modificationsTotal: 0,
      returnsTotal: 0,
      grandTotal: 0,
    };
  }

  const company = state.shippingCompanies.find((c) => c.name === companyName);
  const defaultPrice = company ? Number(company.defaultPrice) || 0 : 0;

  const rawRows: (Omit<ShippingCompanyLedgerRow, 'total'> & { sortKey: number })[] = [];

  const orderGroups = new Map<
    string,
    { date: string; amount: number; count: number; sortKey: number }
  >();
  for (const item of state.orders) {
    if (item.shippingMethod === companyName) {
      const itemShipPrice =
        typeof item.shippingPrice === 'number' ? item.shippingPrice : defaultPrice;
      const existing = orderGroups.get(item.orderNo);
      if (existing) {
        existing.count += 1;
        if (itemShipPrice > existing.amount) {
          existing.amount = itemShipPrice;
        }
      } else {
        orderGroups.set(item.orderNo, {
          date: item.date,
          amount: itemShipPrice,
          count: 1,
          sortKey: item.createdAt || 0,
        });
      }
    }
  }

  for (const [orderNo, grp] of orderGroups.entries()) {
    rawRows.push({
      id: `ship-ord-${orderNo}`,
      orderNo,
      date: grp.date,
      source: 'الطلبات',
      description: `شحن طلب #${orderNo} (${grp.count} بنود)`,
      amount: grp.amount,
      sortKey: grp.sortKey,
    });
  }

  for (const m of state.modifications) {
    const modShip = Number(m.shippingPrice) || 0;
    if (m.shippingMethod === companyName && modShip > 0) {
      rawRows.push({
        id: `ship-mod-${m.id}`,
        orderNo: m.orderNo,
        date: m.date,
        source: 'تعديل الطلبات',
        description: `تعديل طلب: ${m.reason}`,
        amount: modShip,
        sortKey: m.createdAt || 0,
      });
    }
  }

  for (const r of state.returns) {
    const retShip = Number(r.returnShippingPrice) || 0;
    if (r.shippingMethod === companyName && retShip > 0) {
      rawRows.push({
        id: `ship-ret-${r.id}`,
        orderNo: r.orderNo,
        date: r.date,
        source: 'المرتجعات',
        description: `مرتجع: ${r.reason}`,
        amount: retShip,
        sortKey: r.createdAt || 0,
      });
    }
  }

  rawRows.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.sortKey - b.sortKey;
  });

  let running = 0;
  let ordersTotal = 0;
  let modificationsTotal = 0;
  let returnsTotal = 0;

  const rows: ShippingCompanyLedgerRow[] = rawRows.map(({ sortKey: _s, ...row }) => {
    if (row.source === 'الطلبات') ordersTotal += row.amount;
    if (row.source === 'تعديل الطلبات') modificationsTotal += row.amount;
    if (row.source === 'المرتجعات') returnsTotal += row.amount;
    running += row.amount;
    return {
      ...row,
      total: running,
    };
  });

  return {
    rows,
    ordersTotal,
    modificationsTotal,
    returnsTotal,
    grandTotal: running,
  };
}

export function computeCashboxLedger(state: AppState): {
  rows: CashboxLedgerRow[];
  totalIn: number;
  totalOut: number;
  currentBalance: number;
} {
  interface RawCashRow {
    id: string;
    date: string;
    source: string;
    description: string;
    reference: string;
    cashIn: number;
    cashOut: number;
    isManual: boolean;
    manualId?: string;
    sortKey: number;
  }

  const rawRows: RawCashRow[] = [];

  const collectedByOrder = new Map<
    string,
    { date: string; total: number; createdAt: number; itemCount: number }
  >();
  for (const item of state.orders) {
    if (item.collectedToCashbox) {
      const existing = collectedByOrder.get(item.orderNo);
      if (existing) {
        existing.total += Number(item.total);
        existing.itemCount += 1;
      } else {
        collectedByOrder.set(item.orderNo, {
          date: item.date,
          total: Number(item.total),
          createdAt: item.createdAt || 0,
          itemCount: 1,
        });
      }
    }
  }

  for (const [orderNo, info] of collectedByOrder.entries()) {
    if (info.total > 0) {
      rawRows.push({
        id: `cash-ord-${orderNo}`,
        date: info.date,
        source: 'التحصيلات',
        description: `تحصيل طلب رقم ${orderNo} (${info.itemCount} بنود)`,
        reference: orderNo,
        cashIn: info.total,
        cashOut: 0,
        isManual: false,
        sortKey: info.createdAt,
      });
    }
  }

  for (const p of state.payments) {
    if (Number(p.debit) > 0) {
      rawRows.push({
        id: `cash-pay-${p.id}`,
        date: p.date,
        source: 'السداد',
        description: `سداد للمورد: ${p.supplier} (${p.paymentMethod})`,
        reference: p.voucherNo,
        cashIn: 0,
        cashOut: Number(p.debit),
        isManual: false,
        sortKey: p.createdAt || 0,
      });
    }
  }

  for (const m of state.modifications) {
    const rem = Number(m.cashboxRemaining) || 0;
    if (rem !== 0) {
      rawRows.push({
        id: `cash-mod-${m.id}`,
        date: m.date,
        source: 'تعديل الطلبات',
        description: `تعديل طلب #${m.orderNo}: ${m.reason} (${m.shippingMethod})`,
        reference: m.orderNo,
        cashIn: rem < 0 ? Math.abs(rem) : 0,
        cashOut: rem > 0 ? rem : 0,
        isManual: false,
        sortKey: m.createdAt || 0,
      });
    }
  }

  for (const r of state.returns) {
    const rem = Number(r.cashboxRemaining) || 0;
    if (rem !== 0) {
      rawRows.push({
        id: `cash-ret-${r.id}`,
        date: r.date,
        source: 'المرتجعات',
        description: `مرتجع طلب #${r.orderNo}: ${r.reason} (${r.shippingMethod})`,
        reference: r.orderNo,
        cashIn: rem < 0 ? Math.abs(rem) : 0,
        cashOut: rem > 0 ? rem : 0,
        isManual: false,
        sortKey: r.createdAt || 0,
      });
    }
  }

  for (const entry of state.manualCashbox) {
    rawRows.push({
      id: `cash-man-${entry.id}`,
      date: entry.date,
      source: entry.category || 'حركة يدوية',
      description: entry.notes || (entry.type === 'in' ? 'إيداع يدوي' : 'سحب يدوي'),
      reference: entry.reference || '-',
      cashIn: entry.type === 'in' ? Number(entry.amount) : 0,
      cashOut: entry.type === 'out' ? Number(entry.amount) : 0,
      isManual: true,
      manualId: entry.id,
      sortKey: entry.createdAt || 0,
    });
  }

  rawRows.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    return a.sortKey - b.sortKey;
  });

  let balance = Number(state.openingCashBalance) || 0;
  let totalIn = 0;
  let totalOut = 0;

  const rows: CashboxLedgerRow[] = rawRows.map(({ sortKey: _s, ...row }) => {
    totalIn += row.cashIn;
    totalOut += row.cashOut;
    balance = balance + row.cashIn - row.cashOut;
    return {
      ...row,
      balance,
    };
  });

  return {
    rows,
    totalIn,
    totalOut,
    currentBalance: balance,
  };
}

function serializeOrderItem(uid: string, item: OrderItem) {
  return {
    ownerId: uid,
    id: item.id,
    orderNo: item.orderNo.slice(0, 64),
    date: item.date.slice(0, 32),
    product: item.product.slice(0, 200),
    ...(item.imageUrl ? { imageUrl: item.imageUrl.slice(0, 450000) } : {}),
    price: Number(item.price) || 0,
    quantity: Math.max(1, Number(item.quantity) || 1),
    shippingMethod: (item.shippingMethod || '').slice(0, 120),
    ...(typeof item.shippingPrice === 'number'
      ? { shippingPrice: Math.max(0, Number(item.shippingPrice) || 0) }
      : {}),
    total: Math.max(0, Number(item.total) || 0),
    supplier: (item.supplier || '').slice(0, 120),
    costPrice: Math.max(0, Number(item.costPrice) || 0),
    status: (item.status || 'قيد التنفيذ').slice(0, 64),
    notes: (item.notes || '').slice(0, 500),
    collectedToCashbox: Boolean(item.collectedToCashbox),
    ...(item.customerName ? { customerName: item.customerName.slice(0, 150) } : {}),
    ...(item.customerPhone ? { customerPhone: item.customerPhone.slice(0, 50) } : {}),
    ...(item.customerCity ? { customerCity: item.customerCity.slice(0, 100) } : {}),
    ...(item.paymentMethod ? { paymentMethod: item.paymentMethod.slice(0, 100) } : {}),
    ...(item.trackingNumber ? { trackingNumber: item.trackingNumber.slice(0, 100) } : {}),
    createdAt: Number(item.createdAt) || Date.now(),
  };
}

function serializeSupplier(uid: string, s: Supplier) {
  return {
    ownerId: uid,
    id: s.id,
    name: s.name.slice(0, 120),
    ...(s.phone ? { phone: s.phone.slice(0, 40) } : {}),
    ...(s.notes ? { notes: s.notes.slice(0, 500) } : {}),
    createdAt: s.createdAt.slice(0, 32),
  };
}

const WORKSPACE_CACHE_PREFIX = 'alghaith_workspace_cache_v1_';

function readLocalWorkspaceSnapshot(uid: string): AppState | null {
  try {
    const raw = localStorage.getItem(`${WORKSPACE_CACHE_PREFIX}${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      suppliers: Array.isArray(parsed.suppliers) ? parsed.suppliers : [],
      shippingCompanies: Array.isArray(parsed.shippingCompanies) ? parsed.shippingCompanies : [],
      payments: Array.isArray(parsed.payments) ? parsed.payments : [],
      modifications: Array.isArray(parsed.modifications) ? parsed.modifications : [],
      returns: Array.isArray(parsed.returns) ? parsed.returns : [],
      manualCashbox: Array.isArray(parsed.manualCashbox) ? parsed.manualCashbox : [],
      openingCashBalance: Number(parsed.openingCashBalance) || 0,
    };
  } catch {
    return null;
  }
}

function writeLocalWorkspaceSnapshot(uid: string, nextState: AppState): void {
  try {
    localStorage.setItem(`${WORKSPACE_CACHE_PREFIX}${uid}`, JSON.stringify(nextState));
  } catch {
    // Ignore localStorage quota limits (e.g. large inline images)
  }
}

export function useAppStore(workspaceUid: string | null) {
  const [state, setState] = useState<AppState>(() => createEmptyState());
  const [loadingWorkspace, setLoadingWorkspace] = useState<boolean>(false);
  const stateRef = useRef<AppState>(state);
  stateRef.current = state;
  const loadedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (!workspaceUid || loadingWorkspace || loadedUidRef.current !== workspaceUid) return;
    writeLocalWorkspaceSnapshot(workspaceUid, state);
  }, [workspaceUid, loadingWorkspace, state]);

  useEffect(() => {
    let active = true;
    if (!workspaceUid) {
      loadedUidRef.current = null;
      setState(createEmptyState());
      setLoadingWorkspace(false);
      return;
    }

    const cachedSnapshot = readLocalWorkspaceSnapshot(workspaceUid);
    if (cachedSnapshot) {
      loadedUidRef.current = workspaceUid;
      setState(cachedSnapshot);
      setLoadingWorkspace(false);
    }

    async function loadWorkspace(uid: string) {
      if (!cachedSnapshot) {
        setLoadingWorkspace(true);
      }
      try {
        const q = (colName: string) =>
          query(
            collection(db, 'workspaces', uid, colName),
            where('ownerId', '==', uid),
            limit(500)
          );

        const [
          settingsSnap,
          ordersSnap,
          suppliersSnap,
          shippingSnap,
          paymentsSnap,
          modsSnap,
          returnsSnap,
          cashboxSnap,
        ] = await Promise.all([
          getDoc(doc(db, 'workspaces', uid, 'meta', 'settings')),
          getDocs(q('orders')),
          getDocs(q('suppliers')),
          getDocs(q('shippingCompanies')),
          getDocs(q('payments')),
          getDocs(q('modifications')),
          getDocs(q('returns')),
          getDocs(q('manualCashbox')),
        ]);

        if (!active) return;

        const orders: OrderItem[] = ordersSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            orderNo: String(x.orderNo || ''),
            date: String(x.date || ''),
            product: String(x.product || ''),
            imageUrl: typeof x.imageUrl === 'string' ? x.imageUrl : undefined,
            price: Number(x.price) || 0,
            quantity: Number(x.quantity) || 1,
            shippingMethod: String(x.shippingMethod || ''),
            shippingPrice: typeof x.shippingPrice === 'number' ? x.shippingPrice : undefined,
            total: Number(x.total) || 0,
            supplier: String(x.supplier || ''),
            costPrice: Number(x.costPrice) || 0,
            status: (x.status || 'قيد التنفيذ') as OrderStatus,
            notes: String(x.notes || ''),
            collectedToCashbox: Boolean(x.collectedToCashbox),
            customerName: typeof x.customerName === 'string' ? x.customerName : undefined,
            customerPhone: typeof x.customerPhone === 'string' ? x.customerPhone : undefined,
            customerCity: typeof x.customerCity === 'string' ? x.customerCity : undefined,
            paymentMethod: typeof x.paymentMethod === 'string' ? x.paymentMethod : undefined,
            trackingNumber: typeof x.trackingNumber === 'string' ? x.trackingNumber : undefined,
            createdAt: Number(x.createdAt) || 0,
          };
        });

        const suppliers: Supplier[] = suppliersSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            name: String(x.name || ''),
            phone: typeof x.phone === 'string' ? x.phone : '',
            notes: typeof x.notes === 'string' ? x.notes : '',
            createdAt: String(x.createdAt || ''),
          };
        });

        const shippingCompanies: ShippingCompany[] = shippingSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            name: String(x.name || ''),
            defaultPrice: Number(x.defaultPrice) || 0,
            createdAt: String(x.createdAt || ''),
          };
        });

        const payments: SupplierPayment[] = paymentsSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            voucherNo: String(x.voucherNo || ''),
            date: String(x.date || ''),
            orderNo: String(x.orderNo || ''),
            supplier: String(x.supplier || ''),
            debit: Number(x.debit) || 0,
            discount: Number(x.discount) || 0,
            paymentMethod: String(x.paymentMethod || ''),
            notes: String(x.notes || ''),
            documentImage: typeof x.documentImage === 'string' ? x.documentImage : undefined,
            createdAt: Number(x.createdAt) || 0,
          };
        });

        const modifications: OrderModification[] = modsSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            orderNo: String(x.orderNo || ''),
            date: String(x.date || ''),
            reason: String(x.reason || ''),
            shippingMethod: String(x.shippingMethod || ''),
            shippingPrice: Number(x.shippingPrice) || 0,
            supplierAmount: Number(x.supplierAmount) || 0,
            cashboxRemaining: Number(x.cashboxRemaining) || 0,
            supplierName: String(x.supplierName || ''),
            productName: typeof x.productName === 'string' && x.productName ? x.productName : undefined,
            notes: String(x.notes || ''),
            createdAt: Number(x.createdAt) || 0,
          };
        });

        const returns: OrderReturn[] = returnsSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            orderNo: String(x.orderNo || ''),
            date: String(x.date || ''),
            reason: String(x.reason || ''),
            shippingMethod: String(x.shippingMethod || ''),
            returnShippingPrice: Number(x.returnShippingPrice) || 0,
            supplierAmount: Number(x.supplierAmount) || 0,
            cashboxRemaining: Number(x.cashboxRemaining) || 0,
            supplierName: String(x.supplierName || ''),
            productName: typeof x.productName === 'string' && x.productName ? x.productName : undefined,
            notes: String(x.notes || ''),
            createdAt: Number(x.createdAt) || 0,
          };
        });

        const manualCashbox: ManualCashboxEntry[] = cashboxSnap.docs.map((d) => {
          const x = d.data();
          return {
            id: String(x.id || d.id),
            date: String(x.date || ''),
            type: x.type === 'out' ? 'out' : 'in',
            category: String(x.category || ''),
            amount: Number(x.amount) || 0,
            reference: String(x.reference || ''),
            notes: String(x.notes || ''),
            createdAt: Number(x.createdAt) || 0,
          };
        });

        const openingCashBalance = settingsSnap.exists()
          ? Number(settingsSnap.data().openingCashBalance) || 0
          : 0;

        const nextLoadedState: AppState = {
          orders,
          suppliers,
          shippingCompanies,
          payments,
          modifications,
          returns,
          manualCashbox,
          openingCashBalance,
        };

        const hasFirestoreData =
          orders.length > 0 ||
          suppliers.length > 0 ||
          shippingCompanies.length > 0 ||
          payments.length > 0 ||
          modifications.length > 0 ||
          returns.length > 0 ||
          manualCashbox.length > 0 ||
          openingCashBalance !== 0;

        const localFallback = !hasFirestoreData ? cachedSnapshot || readLocalWorkspaceSnapshot(uid) : null;

        loadedUidRef.current = uid;
        setState(localFallback || nextLoadedState);
      } catch (err) {
        if (!active) return;
        const localFallback = cachedSnapshot || readLocalWorkspaceSnapshot(uid);
        loadedUidRef.current = uid;
        if (localFallback) {
          setState(localFallback);
        } else if (typeof navigator === 'undefined' || navigator.onLine) {
          console.error('Failed to load workspace:', err);
        }
      } finally {
        if (active) setLoadingWorkspace(false);
      }
    }

    void loadWorkspace(workspaceUid);
    return () => {
      active = false;
    };
  }, [workspaceUid]);

  const saveOrderItems = useCallback(
    (orderNo: string, items: Omit<OrderItem, 'id' | 'createdAt'>[], replaceExistingOrder = true) => {
      if (!workspaceUid) return;
      const cleanOrderNo = orderNo.trim();
      const now = Date.now();
      const prev = stateRef.current;

      const addedSuppliers: Supplier[] = [];
      const nextSuppliers = [...prev.suppliers];
      items.forEach((it) => {
        const supName = it.supplier.trim();
        if (supName && !nextSuppliers.some((s) => s.name === supName)) {
          const sup: Supplier = {
            id: `sup-${now}-${Math.random().toString(36).slice(2, 6)}`,
            name: supName,
            createdAt: it.date,
          };
          nextSuppliers.push(sup);
          addedSuppliers.push(sup);
        }
      });

      const removedItems = replaceExistingOrder
        ? prev.orders.filter((o) => o.orderNo === cleanOrderNo)
        : [];
      const keptOrders = replaceExistingOrder
        ? prev.orders.filter((o) => o.orderNo !== cleanOrderNo)
        : prev.orders;

      const newItems: OrderItem[] = items.map((it, idx) => ({
        ...it,
        orderNo: it.orderNo.trim() || cleanOrderNo,
        supplier: it.supplier.trim(),
        id: `ord-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now + idx,
      }));

      setState({
        ...prev,
        suppliers: nextSuppliers,
        orders: [...keptOrders, ...newItems],
      });

      const batch = writeBatch(db);
      for (const oldItem of removedItems) {
        batch.delete(doc(db, 'workspaces', workspaceUid, 'orders', oldItem.id));
      }
      for (const newItem of newItems) {
        batch.set(
          doc(db, 'workspaces', workspaceUid, 'orders', newItem.id),
          serializeOrderItem(workspaceUid, newItem)
        );
      }
      for (const sup of addedSuppliers) {
        batch.set(
          doc(db, 'workspaces', workspaceUid, 'suppliers', sup.id),
          serializeSupplier(workspaceUid, sup)
        );
      }
      batch.commit().catch((err) => {
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceUid}/orders`);
      });
    },
    [workspaceUid]
  );

  const updateOrderStatusBulk = useCallback(
    (orderNo: string, status: OrderStatus) => {
      if (!workspaceUid) return;
      const prev = stateRef.current;
      const targets = prev.orders.filter((o) => o.orderNo === orderNo);
      setState((cur) => ({
        ...cur,
        orders: cur.orders.map((o) => (o.orderNo === orderNo ? { ...o, status } : o)),
      }));
      if (targets.length > 0) {
        const batch = writeBatch(db);
        for (const item of targets) {
          batch.update(doc(db, 'workspaces', workspaceUid, 'orders', item.id), {
            status: status.slice(0, 64),
          });
        }
        batch.commit().catch((err) => {
          handleFirestoreError(err, OperationType.UPDATE, `workspaces/${workspaceUid}/orders`);
        });
      }
    },
    [workspaceUid]
  );

  const toggleOrderCollected = useCallback(
    (orderNo: string, collected: boolean) => {
      if (!workspaceUid) return;
      const prev = stateRef.current;
      const targets = prev.orders.filter((o) => o.orderNo === orderNo);
      setState((cur) => ({
        ...cur,
        orders: cur.orders.map((o) =>
          o.orderNo === orderNo ? { ...o, collectedToCashbox: collected } : o
        ),
      }));
      if (targets.length > 0) {
        const batch = writeBatch(db);
        for (const item of targets) {
          batch.update(doc(db, 'workspaces', workspaceUid, 'orders', item.id), {
            collectedToCashbox: collected,
          });
        }
        batch.commit().catch((err) => {
          handleFirestoreError(err, OperationType.UPDATE, `workspaces/${workspaceUid}/orders`);
        });
      }
    },
    [workspaceUid]
  );

  const deleteOrderByNo = useCallback(
    (orderNo: string) => {
      if (!workspaceUid) return;
      const prev = stateRef.current;
      const targets = prev.orders.filter((o) => o.orderNo === orderNo);
      setState((cur) => ({
        ...cur,
        orders: cur.orders.filter((o) => o.orderNo !== orderNo),
      }));
      if (targets.length > 0) {
        const batch = writeBatch(db);
        for (const item of targets) {
          batch.delete(doc(db, 'workspaces', workspaceUid, 'orders', item.id));
        }
        batch.commit().catch((err) => {
          handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceUid}/orders`);
        });
      }
    },
    [workspaceUid]
  );

  const addSupplier = useCallback(
    (supplier: Omit<Supplier, 'id' | 'createdAt'>) => {
      if (!workspaceUid) return false;
      const trimmed = supplier.name.trim();
      if (!trimmed) return false;
      if (stateRef.current.suppliers.some((s) => s.name === trimmed)) {
        return false;
      }
      const newSup: Supplier = {
        id: `sup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        phone: supplier.phone?.trim() || '',
        notes: supplier.notes?.trim() || '',
        createdAt: getTodayISO(),
      };
      setState((cur) => ({
        ...cur,
        suppliers: [...cur.suppliers, newSup],
      }));
      setDoc(
        doc(db, 'workspaces', workspaceUid, 'suppliers', newSup.id),
        serializeSupplier(workspaceUid, newSup)
      ).catch((err) => {
        handleFirestoreError(err, OperationType.CREATE, `workspaces/${workspaceUid}/suppliers/${newSup.id}`);
      });
      return true;
    },
    [workspaceUid]
  );

  const deleteSupplier = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        suppliers: cur.suppliers.filter((s) => s.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'suppliers', id)).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${workspaceUid}/suppliers/${id}`
        );
      });
    },
    [workspaceUid]
  );

  const addShippingCompany = useCallback(
    (name: string, defaultPrice: number) => {
      if (!workspaceUid) return false;
      const trimmed = name.trim();
      if (!trimmed) return false;
      if (stateRef.current.shippingCompanies.some((c) => c.name === trimmed)) {
        return false;
      }
      const newCo: ShippingCompany = {
        id: `ship-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: trimmed,
        defaultPrice: Math.max(0, Number(defaultPrice) || 0),
        createdAt: getTodayISO(),
      };
      setState((cur) => ({
        ...cur,
        shippingCompanies: [...cur.shippingCompanies, newCo],
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'shippingCompanies', newCo.id), {
        ownerId: workspaceUid,
        id: newCo.id,
        name: newCo.name.slice(0, 120),
        defaultPrice: newCo.defaultPrice,
        createdAt: newCo.createdAt.slice(0, 32),
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${workspaceUid}/shippingCompanies/${newCo.id}`
        );
      });
      return true;
    },
    [workspaceUid]
  );

  const updateShippingCompany = useCallback(
    (id: string, name: string, defaultPrice: number) => {
      if (!workspaceUid) return;
      const trimmed = name.trim();
      if (!trimmed) return;
      const cleanPrice = Math.max(0, Number(defaultPrice) || 0);
      setState((cur) => ({
        ...cur,
        shippingCompanies: cur.shippingCompanies.map((c) =>
          c.id === id ? { ...c, name: trimmed, defaultPrice: cleanPrice } : c
        ),
      }));
      updateDoc(doc(db, 'workspaces', workspaceUid, 'shippingCompanies', id), {
        name: trimmed.slice(0, 120),
        defaultPrice: cleanPrice,
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.UPDATE,
          `workspaces/${workspaceUid}/shippingCompanies/${id}`
        );
      });
    },
    [workspaceUid]
  );

  const deleteShippingCompany = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        shippingCompanies: cur.shippingCompanies.filter((c) => c.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'shippingCompanies', id)).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${workspaceUid}/shippingCompanies/${id}`
        );
      });
    },
    [workspaceUid]
  );

  const addPayment = useCallback(
    (payment: Omit<SupplierPayment, 'id' | 'createdAt'>) => {
      if (!workspaceUid) return;
      const now = Date.now();
      const newPay: SupplierPayment = {
        ...payment,
        id: `pay-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
      };
      setState((cur) => ({
        ...cur,
        payments: [...cur.payments, newPay],
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'payments', newPay.id), {
        ownerId: workspaceUid,
        id: newPay.id,
        voucherNo: newPay.voucherNo.slice(0, 64),
        date: newPay.date.slice(0, 32),
        orderNo: (newPay.orderNo || '').slice(0, 64),
        supplier: newPay.supplier.slice(0, 120),
        debit: Math.max(0, Number(newPay.debit) || 0),
        discount: Math.max(0, Number(newPay.discount) || 0),
        paymentMethod: (newPay.paymentMethod || '').slice(0, 80),
        notes: (newPay.notes || '').slice(0, 500),
        ...(newPay.documentImage
          ? { documentImage: newPay.documentImage.slice(0, 450000) }
          : {}),
        createdAt: newPay.createdAt,
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${workspaceUid}/payments/${newPay.id}`
        );
      });
    },
    [workspaceUid]
  );

  const deletePayment = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        payments: cur.payments.filter((p) => p.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'payments', id)).catch((err) => {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceUid}/payments/${id}`);
      });
    },
    [workspaceUid]
  );

  const addModification = useCallback(
    (mod: Omit<OrderModification, 'id' | 'createdAt'>) => {
      if (!workspaceUid) return;
      const now = Date.now();
      const newMod: OrderModification = {
        ...mod,
        id: `mod-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
      };
      setState((cur) => ({
        ...cur,
        modifications: [...cur.modifications, newMod],
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'modifications', newMod.id), {
        ownerId: workspaceUid,
        id: newMod.id,
        orderNo: newMod.orderNo.slice(0, 64),
        date: newMod.date.slice(0, 32),
        reason: newMod.reason.slice(0, 240),
        shippingMethod: (newMod.shippingMethod || '-').slice(0, 120),
        shippingPrice: Math.max(0, Number(newMod.shippingPrice) || 0),
        supplierAmount: Math.max(0, Number(newMod.supplierAmount) || 0),
        cashboxRemaining: Number(newMod.cashboxRemaining) || 0,
        supplierName: (newMod.supplierName || '').slice(0, 120),
        productName: (newMod.productName || '').slice(0, 120),
        notes: (newMod.notes || '').slice(0, 500),
        createdAt: newMod.createdAt,
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${workspaceUid}/modifications/${newMod.id}`
        );
      });
    },
    [workspaceUid]
  );

  const deleteModification = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        modifications: cur.modifications.filter((m) => m.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'modifications', id)).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${workspaceUid}/modifications/${id}`
        );
      });
    },
    [workspaceUid]
  );

  const addReturn = useCallback(
    (ret: Omit<OrderReturn, 'id' | 'createdAt'>) => {
      if (!workspaceUid) return;
      const now = Date.now();
      const newRet: OrderReturn = {
        ...ret,
        id: `ret-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
      };
      setState((cur) => ({
        ...cur,
        returns: [...cur.returns, newRet],
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'returns', newRet.id), {
        ownerId: workspaceUid,
        id: newRet.id,
        orderNo: newRet.orderNo.slice(0, 64),
        date: newRet.date.slice(0, 32),
        reason: newRet.reason.slice(0, 240),
        shippingMethod: (newRet.shippingMethod || '-').slice(0, 120),
        returnShippingPrice: Math.max(0, Number(newRet.returnShippingPrice) || 0),
        supplierAmount: Math.max(0, Number(newRet.supplierAmount) || 0),
        cashboxRemaining: Number(newRet.cashboxRemaining) || 0,
        supplierName: (newRet.supplierName || '').slice(0, 120),
        productName: (newRet.productName || '').slice(0, 120),
        notes: (newRet.notes || '').slice(0, 500),
        createdAt: newRet.createdAt,
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${workspaceUid}/returns/${newRet.id}`
        );
      });
    },
    [workspaceUid]
  );

  const deleteReturn = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        returns: cur.returns.filter((r) => r.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'returns', id)).catch((err) => {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceUid}/returns/${id}`);
      });
    },
    [workspaceUid]
  );

  const setOpeningCashBalance = useCallback(
    (amount: number) => {
      if (!workspaceUid) return;
      const cleanAmount = Number.isFinite(amount) ? amount : 0;
      setState((cur) => ({
        ...cur,
        openingCashBalance: cleanAmount,
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'meta', 'settings'), {
        ownerId: workspaceUid,
        openingCashBalance: cleanAmount,
        updatedAt: serverTimestamp(),
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.WRITE,
          `workspaces/${workspaceUid}/meta/settings`
        );
      });
    },
    [workspaceUid]
  );

  const addManualCashboxEntry = useCallback(
    (entry: Omit<ManualCashboxEntry, 'id' | 'createdAt'>) => {
      if (!workspaceUid) return;
      const now = Date.now();
      const newEntry: ManualCashboxEntry = {
        ...entry,
        id: `mc-${now}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
      };
      setState((cur) => ({
        ...cur,
        manualCashbox: [...cur.manualCashbox, newEntry],
      }));
      setDoc(doc(db, 'workspaces', workspaceUid, 'manualCashbox', newEntry.id), {
        ownerId: workspaceUid,
        id: newEntry.id,
        date: newEntry.date.slice(0, 32),
        type: newEntry.type === 'out' ? 'out' : 'in',
        category: (newEntry.category || '').slice(0, 80),
        amount: Math.max(0.01, Number(newEntry.amount) || 0.01),
        reference: (newEntry.reference || '').slice(0, 120),
        notes: (newEntry.notes || '').slice(0, 500),
        createdAt: newEntry.createdAt,
      }).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `workspaces/${workspaceUid}/manualCashbox/${newEntry.id}`
        );
      });
    },
    [workspaceUid]
  );

  const deleteManualCashboxEntry = useCallback(
    (id: string) => {
      if (!workspaceUid) return;
      setState((cur) => ({
        ...cur,
        manualCashbox: cur.manualCashbox.filter((m) => m.id !== id),
      }));
      deleteDoc(doc(db, 'workspaces', workspaceUid, 'manualCashbox', id)).catch((err) => {
        handleFirestoreError(
          err,
          OperationType.DELETE,
          `workspaces/${workspaceUid}/manualCashbox/${id}`
        );
      });
    },
    [workspaceUid]
  );

  const clearAllData = useCallback(() => {
    if (!workspaceUid) return;
    const prev = stateRef.current;
    setState(createEmptyState());

    const deleteRefs = [
      ...prev.orders.map((x) => doc(db, 'workspaces', workspaceUid, 'orders', x.id)),
      ...prev.suppliers.map((x) => doc(db, 'workspaces', workspaceUid, 'suppliers', x.id)),
      ...prev.shippingCompanies.map((x) =>
        doc(db, 'workspaces', workspaceUid, 'shippingCompanies', x.id)
      ),
      ...prev.payments.map((x) => doc(db, 'workspaces', workspaceUid, 'payments', x.id)),
      ...prev.modifications.map((x) => doc(db, 'workspaces', workspaceUid, 'modifications', x.id)),
      ...prev.returns.map((x) => doc(db, 'workspaces', workspaceUid, 'returns', x.id)),
      ...prev.manualCashbox.map((x) => doc(db, 'workspaces', workspaceUid, 'manualCashbox', x.id)),
    ];

    (async () => {
      try {
        for (let i = 0; i < deleteRefs.length; i += 400) {
          const chunk = deleteRefs.slice(i, i + 400);
          const b = writeBatch(db);
          chunk.forEach((ref) => b.delete(ref));
          await b.commit();
        }
        await setDoc(doc(db, 'workspaces', workspaceUid, 'meta', 'settings'), {
          ownerId: workspaceUid,
          openingCashBalance: 0,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, `workspaces/${workspaceUid}`);
      }
    })();
  }, [workspaceUid]);

  const restoreWorkspaceState = useCallback(
    async (restored: AppState) => {
      if (!workspaceUid) return;
      const prev = stateRef.current;
      setState(restored);

      const deleteRefs = [
        ...prev.orders.map((x) => doc(db, 'workspaces', workspaceUid, 'orders', x.id)),
        ...prev.suppliers.map((x) => doc(db, 'workspaces', workspaceUid, 'suppliers', x.id)),
        ...prev.shippingCompanies.map((x) =>
          doc(db, 'workspaces', workspaceUid, 'shippingCompanies', x.id)
        ),
        ...prev.payments.map((x) => doc(db, 'workspaces', workspaceUid, 'payments', x.id)),
        ...prev.modifications.map((x) =>
          doc(db, 'workspaces', workspaceUid, 'modifications', x.id)
        ),
        ...prev.returns.map((x) => doc(db, 'workspaces', workspaceUid, 'returns', x.id)),
        ...prev.manualCashbox.map((x) =>
          doc(db, 'workspaces', workspaceUid, 'manualCashbox', x.id)
        ),
      ];

      type WriteOp = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
      const writeOps: WriteOp[] = [
        ...restored.orders.map((item) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'orders', item.id),
          data: serializeOrderItem(workspaceUid, item),
        })),
        ...restored.suppliers.map((sup) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'suppliers', sup.id),
          data: serializeSupplier(workspaceUid, sup),
        })),
        ...restored.shippingCompanies.map((co) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'shippingCompanies', co.id),
          data: {
            ownerId: workspaceUid,
            id: co.id,
            name: co.name.slice(0, 120),
            defaultPrice: Math.max(0, Number(co.defaultPrice) || 0),
            createdAt: (co.createdAt || getTodayISO()).slice(0, 32),
          },
        })),
        ...restored.payments.map((p) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'payments', p.id),
          data: {
            ownerId: workspaceUid,
            id: p.id,
            voucherNo: p.voucherNo.slice(0, 64),
            date: p.date.slice(0, 32),
            orderNo: (p.orderNo || '').slice(0, 64),
            supplier: p.supplier.slice(0, 120),
            debit: Math.max(0, Number(p.debit) || 0),
            discount: Math.max(0, Number(p.discount) || 0),
            paymentMethod: (p.paymentMethod || '').slice(0, 80),
            notes: (p.notes || '').slice(0, 500),
            ...(p.documentImage ? { documentImage: p.documentImage.slice(0, 450000) } : {}),
            createdAt: Number(p.createdAt) || Date.now(),
          },
        })),
        ...restored.modifications.map((m) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'modifications', m.id),
          data: {
            ownerId: workspaceUid,
            id: m.id,
            orderNo: m.orderNo.slice(0, 64),
            date: m.date.slice(0, 32),
            reason: m.reason.slice(0, 240),
            shippingMethod: (m.shippingMethod || '-').slice(0, 120),
            shippingPrice: Math.max(0, Number(m.shippingPrice) || 0),
            supplierAmount: Math.max(0, Number(m.supplierAmount) || 0),
            cashboxRemaining: Number(m.cashboxRemaining) || 0,
            supplierName: (m.supplierName || '').slice(0, 120),
            notes: (m.notes || '').slice(0, 500),
            createdAt: Number(m.createdAt) || Date.now(),
          },
        })),
        ...restored.returns.map((r) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'returns', r.id),
          data: {
            ownerId: workspaceUid,
            id: r.id,
            orderNo: r.orderNo.slice(0, 64),
            date: r.date.slice(0, 32),
            reason: r.reason.slice(0, 240),
            shippingMethod: (r.shippingMethod || '-').slice(0, 120),
            returnShippingPrice: Math.max(0, Number(r.returnShippingPrice) || 0),
            supplierAmount: Math.max(0, Number(r.supplierAmount) || 0),
            cashboxRemaining: Number(r.cashboxRemaining) || 0,
            supplierName: (r.supplierName || '').slice(0, 120),
            notes: (r.notes || '').slice(0, 500),
            createdAt: Number(r.createdAt) || Date.now(),
          },
        })),
        ...restored.manualCashbox.map((mc) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'manualCashbox', mc.id),
          data: {
            ownerId: workspaceUid,
            id: mc.id,
            date: mc.date.slice(0, 32),
            type: mc.type === 'out' ? 'out' : 'in',
            category: (mc.category || '').slice(0, 80),
            amount: Math.max(0.01, Number(mc.amount) || 0.01),
            reference: (mc.reference || '').slice(0, 120),
            notes: (mc.notes || '').slice(0, 500),
            createdAt: Number(mc.createdAt) || Date.now(),
          },
        })),
      ];

      try {
        for (let i = 0; i < deleteRefs.length; i += 400) {
          const chunk = deleteRefs.slice(i, i + 400);
          const b = writeBatch(db);
          chunk.forEach((ref) => b.delete(ref));
          await b.commit();
        }
        for (let i = 0; i < writeOps.length; i += 400) {
          const chunk = writeOps.slice(i, i + 400);
          const b = writeBatch(db);
          chunk.forEach((op) => b.set(op.ref, op.data));
          await b.commit();
        }
        await setDoc(doc(db, 'workspaces', workspaceUid, 'meta', 'settings'), {
          ownerId: workspaceUid,
          openingCashBalance: Number(restored.openingCashBalance) || 0,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceUid}`);
      }
    },
    [workspaceUid]
  );

  const batchImportSallaOrders = useCallback(
    async (
      importedOrders: Omit<OrderItem, 'id' | 'createdAt'>[]
    ): Promise<SallaImportSummary> => {
      if (!workspaceUid || importedOrders.length === 0) {
        return { addedCount: 0, updatedCount: 0, ignoredCount: 0, totalParsed: 0 };
      }

      const prev = stateRef.current;
      const now = Date.now();
      const existingByOrderNo = new Map<string, OrderItem[]>();
      for (const ord of prev.orders) {
        const list = existingByOrderNo.get(ord.orderNo) || [];
        list.push(ord);
        existingByOrderNo.set(ord.orderNo, list);
      }

      const importedByOrderNo = new Map<string, Omit<OrderItem, 'id' | 'createdAt'>[]>();
      for (const item of importedOrders) {
        const no = item.orderNo.trim();
        if (!no) continue;
        const list = importedByOrderNo.get(no) || [];
        list.push(item);
        importedByOrderNo.set(no, list);
      }

      let addedCount = 0;
      let updatedCount = 0;
      let ignoredCount = 0;

      const newOrderItemsToAdd: OrderItem[] = [];
      const updatedOrderItems: OrderItem[] = [];

      const nextShipping = [...prev.shippingCompanies];
      const nextSuppliers = [...prev.suppliers];
      const newShippingToAdd: ShippingCompany[] = [];
      const newSuppliersToAdd: Supplier[] = [];

      for (const [orderNo, items] of importedByOrderNo.entries()) {
        const existingItems = existingByOrderNo.get(orderNo);
        if (existingItems && existingItems.length > 0) {
          const latestImportItem = items[0];
          let changed = false;
          for (const ex of existingItems) {
            const statusChanged = Boolean(latestImportItem.status && ex.status !== latestImportItem.status);
            const trackingChanged = Boolean(
              latestImportItem.trackingNumber && ex.trackingNumber !== latestImportItem.trackingNumber
            );
            const notesChanged = Boolean(
              latestImportItem.notes && !ex.notes.includes(latestImportItem.notes)
            );
            const paymentChanged = Boolean(
              latestImportItem.paymentMethod && ex.paymentMethod !== latestImportItem.paymentMethod
            );

            if (statusChanged || trackingChanged || notesChanged || paymentChanged) {
              changed = true;
              const nextStatus = latestImportItem.status || ex.status;
              const nextTracking = latestImportItem.trackingNumber || ex.trackingNumber;
              const nextNotes = latestImportItem.notes
                ? ex.notes
                  ? `${ex.notes} | ${latestImportItem.notes}`
                  : latestImportItem.notes
                : ex.notes;
              const nextPayment = latestImportItem.paymentMethod || ex.paymentMethod;

              const updatedItem: OrderItem = {
                ...ex,
                status: nextStatus,
                trackingNumber: nextTracking,
                notes: nextNotes,
                paymentMethod: nextPayment,
              };
              updatedOrderItems.push(updatedItem);
            }
          }

          if (changed) {
            updatedCount += 1;
          } else {
            ignoredCount += 1;
          }
        } else {
          addedCount += 1;
          items.forEach((it, idx) => {
            const newItem: OrderItem = {
              ...it,
              id: `ord-${now}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
              createdAt: now + idx,
            };
            newOrderItemsToAdd.push(newItem);

            if (it.shippingMethod && !nextShipping.some((s) => s.name === it.shippingMethod)) {
              const ship: ShippingCompany = {
                id: `sc-${now}-${Math.random().toString(36).slice(2, 6)}`,
                name: it.shippingMethod,
                defaultPrice: it.shippingPrice || 0,
                createdAt: it.date || getTodayISO(),
              };
              nextShipping.push(ship);
              newShippingToAdd.push(ship);
            }

            if (it.supplier && !nextSuppliers.some((s) => s.name === it.supplier)) {
              const sup: Supplier = {
                id: `sup-${now}-${Math.random().toString(36).slice(2, 6)}`,
                name: it.supplier,
                createdAt: it.date || getTodayISO(),
              };
              nextSuppliers.push(sup);
              newSuppliersToAdd.push(sup);
            }
          });
        }
      }

      const updatedMap = new Map<string, OrderItem>(updatedOrderItems.map((u) => [u.id, u]));
      const nextOrders = prev.orders.map((o) => updatedMap.get(o.id) || o).concat(newOrderItemsToAdd);

      setState({
        ...prev,
        orders: nextOrders,
        shippingCompanies: nextShipping,
        suppliers: nextSuppliers,
      });

      type WriteOp = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
      const setOps: WriteOp[] = [
        ...newOrderItemsToAdd.map((item) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'orders', item.id),
          data: serializeOrderItem(workspaceUid, item),
        })),
        ...newShippingToAdd.map((co) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'shippingCompanies', co.id),
          data: {
            ownerId: workspaceUid,
            id: co.id,
            name: co.name.slice(0, 120),
            defaultPrice: Math.max(0, Number(co.defaultPrice) || 0),
            createdAt: co.createdAt.slice(0, 32),
          },
        })),
        ...newSuppliersToAdd.map((sup) => ({
          ref: doc(db, 'workspaces', workspaceUid, 'suppliers', sup.id),
          data: serializeSupplier(workspaceUid, sup),
        })),
      ];

      type UpdateOp = { ref: ReturnType<typeof doc>; data: Record<string, unknown> };
      const updateOps: UpdateOp[] = updatedOrderItems.map((item) => ({
        ref: doc(db, 'workspaces', workspaceUid, 'orders', item.id),
        data: {
          status: item.status.slice(0, 64),
          ...(item.trackingNumber ? { trackingNumber: item.trackingNumber.slice(0, 100) } : {}),
          notes: item.notes.slice(0, 500),
          ...(item.paymentMethod ? { paymentMethod: item.paymentMethod.slice(0, 100) } : {}),
        },
      }));

      try {
        for (let i = 0; i < setOps.length; i += 400) {
          const chunk = setOps.slice(i, i + 400);
          const b = writeBatch(db);
          chunk.forEach((op) => b.set(op.ref, op.data));
          await b.commit();
        }
        for (let i = 0; i < updateOps.length; i += 400) {
          const chunk = updateOps.slice(i, i + 400);
          const b = writeBatch(db);
          chunk.forEach((op) => b.update(op.ref, op.data));
          await b.commit();
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `workspaces/${workspaceUid}/orders`);
      }

      return {
        addedCount,
        updatedCount,
        ignoredCount,
        totalParsed: importedOrders.length,
      };
    },
    [workspaceUid]
  );

  return {
    state,
    loadingWorkspace,
    saveOrderItems,
    batchImportSallaOrders,
    updateOrderStatusBulk,
    toggleOrderCollected,
    deleteOrderByNo,
    addSupplier,
    deleteSupplier,
    addShippingCompany,
    updateShippingCompany,
    deleteShippingCompany,
    addPayment,
    deletePayment,
    addModification,
    deleteModification,
    addReturn,
    deleteReturn,
    setOpeningCashBalance,
    addManualCashboxEntry,
    deleteManualCashboxEntry,
    clearAllData,
    restoreWorkspaceState,
  };
}

export function formatCurrency(value: number): string {
  const num = Number(value) || 0;
  const formatted = num.toLocaleString('en-US', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  });
  const activeCurrency = getActiveCurrencyOption();
  return activeCurrency.symbol ? `${formatted} ${activeCurrency.symbol}` : formatted;
}

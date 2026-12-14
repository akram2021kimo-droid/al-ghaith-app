import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Search,
  ChevronRight,
  ChevronLeft,
  Plus,
  Save,
  Trash2,
  FilePlus2,
  CheckCircle2,
  Clock,
  Truck,
  PackageCheck,
  Wallet,
  ImagePlus,
  X,
  FileDown,
  FileSpreadsheet,
  Calendar,
  AlertTriangle,
} from 'lucide-react';
import {
  OrderItem,
  OrderStatus,
  ORDER_STATUSES,
  OrderFieldVisibility,
  ShippingCompany,
  Supplier,
  SallaImportSummary,
} from '../types';
import { DEFAULT_ORDER_FIELD_VISIBILITY } from '../services/systemSettingsService';
import { formatCurrency, getTodayISO } from '../store/useAppStore';
import { compressImageFile } from '../utils/imageUtils';
import { ImagePreviewModal } from './ImagePreviewModal';
import { exportTableToArabicPdf } from '../utils/pdfExport';
import { SallaImportModal } from './SallaImportModal';
import {
  PermissionPromptModal,
  hasPermission,
  grantPermission,
} from './PermissionPromptModal';

interface DraftRow {
  localId: string;
  orderNo: string;
  imageUrl: string;
  product: string;
  price: string;
  quantity: string;
  shippingMethod: string;
  supplier: string;
  costPrice: string;
  status: OrderStatus;
  notes: string;
}

interface OrdersSheetProps {
  orders: OrderItem[];
  suppliers: Supplier[];
  shippingCompanies: ShippingCompany[];
  onOpenShippingModal: () => void;
  onSaveOrder: (
    orderNo: string,
    items: Omit<OrderItem, 'id' | 'createdAt'>[],
    replaceExisting: boolean
  ) => void;
  onUpdateStatusBulk: (orderNo: string, status: OrderStatus) => void;
  onToggleCollected: (orderNo: string, collected: boolean) => void;
  onDeleteOrder: (orderNo: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info', durationMs?: number) => void;
  onBatchImportSallaOrders?: (
    importedOrders: Omit<OrderItem, 'id' | 'createdAt'>[]
  ) => Promise<SallaImportSummary>;
  fieldVisibility?: OrderFieldVisibility;
}

function getNextOrderNo(orders: OrderItem[]): string {
  let maxNum = 1000;
  for (const o of orders) {
    const n = parseInt(o.orderNo, 10);
    if (!Number.isNaN(n) && n > maxNum) {
      maxNum = n;
    }
  }
  return String(maxNum + 1);
}

function createEmptyRows(count = 3): DraftRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    localId: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    orderNo: '',
    imageUrl: '',
    product: '',
    price: '',
    quantity: '',
    shippingMethod: '',
    supplier: '',
    costPrice: '',
    status: 'قيد التنفيذ',
    notes: '',
  }));
}

export function renderStatusText(status: string) {
  switch (status) {
    case 'تم التوصيل':
      return (
        <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium whitespace-nowrap">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'جاري التوصيل':
    case 'جاري الشحن':
      return (
        <span className="inline-flex items-center gap-1.5 text-sky-700 dark:text-sky-400 font-medium whitespace-nowrap">
          <Truck className="w-4 h-4 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'تم التنفيذ':
      return (
        <span className="inline-flex items-center gap-1.5 text-teal-700 dark:text-teal-400 font-medium whitespace-nowrap">
          <PackageCheck className="w-4 h-4 shrink-0" />
          <span>{status}</span>
        </span>
      );
    case 'مرتجع':
      return (
        <span className="inline-flex items-center gap-1.5 text-rose-700 dark:text-rose-400 font-medium whitespace-nowrap">
          <span>{status}</span>
        </span>
      );
    case 'تعديل طلب':
    case 'سداد':
      return (
        <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium whitespace-nowrap">
          <span>{status}</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium whitespace-nowrap">
          <Clock className="w-4 h-4 shrink-0" />
          <span>{status}</span>
        </span>
      );
  }
}

export const OrdersSheet: React.FC<OrdersSheetProps> = ({
  orders,
  suppliers,
  shippingCompanies,
  onOpenShippingModal,
  onSaveOrder,
  onUpdateStatusBulk,
  onToggleCollected,
  onDeleteOrder,
  onRequestSecureDelete,
  onNotify,
  onBatchImportSallaOrders,
  fieldVisibility = DEFAULT_ORDER_FIELD_VISIBILITY,
}) => {
  const vis = fieldVisibility;
  const [headerDate, setHeaderDate] = useState<string>(getTodayISO());
  const [headerOrderNo, setHeaderOrderNo] = useState<string>('');
  const [searchOrderNo, setSearchOrderNo] = useState<string>('');
  const [headerStatus, setHeaderStatus] = useState<OrderStatus>('قيد التنفيذ');
  const [collectedToCashbox, setCollectedToCashbox] = useState<boolean>(true);
  const [editingOrderNo, setEditingOrderNo] = useState<string | null>(null);
  const [showSallaModal, setShowSallaModal] = useState<boolean>(false);
  const [sallaImportStartDate, setSallaImportStartDate] = useState<string>('');
  const [rows, setRows] = useState<DraftRow[]>(() => createEmptyRows(3));
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);
  const [activeRowIdForImage, setActiveRowIdForImage] = useState<string | null>(null);
  const [showGalleryPermission, setShowGalleryPermission] = useState<boolean>(false);
  const rowImageInputRef = useRef<HTMLInputElement>(null);
  const [duplicateOrderAlert, setDuplicateOrderAlert] = useState<string | null>(null);
  const duplicateAlertTimerRef = useRef<number | null>(null);
  const orderNoInputRef = useRef<HTMLInputElement>(null);

  const uniqueOrderNos = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const o of orders) {
      if (!seen.has(o.orderNo)) {
        seen.add(o.orderNo);
        list.push(o.orderNo);
      }
    }
    return list.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [orders]);

  const isDuplicateOrderNo = useMemo(() => {
    const clean = headerOrderNo.trim();
    if (!clean) return false;
    if (editingOrderNo && clean === editingOrderNo) return false;
    return uniqueOrderNos.includes(clean);
  }, [headerOrderNo, editingOrderNo, uniqueOrderNos]);

  const showDuplicateNotification = () => {
    onNotify('رقم الطلب مكرر', 'error', 5000);
    setDuplicateOrderAlert('رقم الطلب مكرر');
    if (duplicateAlertTimerRef.current) {
      window.clearTimeout(duplicateAlertTimerRef.current);
    }
    duplicateAlertTimerRef.current = window.setTimeout(() => {
      setDuplicateOrderAlert(null);
    }, 5000);
  };

  const handleOrderNoChange = (val: string) => {
    setHeaderOrderNo(val);
    const clean = val.trim();
    if (clean && (!editingOrderNo || clean !== editingOrderNo) && uniqueOrderNos.includes(clean)) {
      showDuplicateNotification();
    } else {
      setDuplicateOrderAlert(null);
    }
  };

  useEffect(() => {
    return () => {
      if (duplicateAlertTimerRef.current) {
        window.clearTimeout(duplicateAlertTimerRef.current);
      }
    };
  }, []);

  const handleRequestImageUpload = (localId: string) => {
    setActiveRowIdForImage(localId);
    if (!hasPermission('gallery')) {
      setShowGalleryPermission(true);
    } else {
      rowImageInputRef.current?.click();
    }
  };

  const handleAllowGallery = () => {
    grantPermission('gallery');
    setShowGalleryPermission(false);
    setTimeout(() => {
      rowImageInputRef.current?.click();
    }, 120);
  };

  const suggestedOrderNo = useMemo(() => getNextOrderNo(orders), [orders]);

  const loadOrderIntoEditor = (targetOrderNo: string) => {
    const matched = orders.filter((o) => o.orderNo === targetOrderNo);
    if (matched.length === 0) {
      onNotify(`لم يتم العثور على طلب برقم ${targetOrderNo}`, 'error');
      return;
    }
    const first = matched[0];
    setEditingOrderNo(targetOrderNo);
    setHeaderOrderNo(targetOrderNo);
    setSearchOrderNo(targetOrderNo);
    setHeaderDate(first.date);
    setHeaderStatus(first.status);
    setCollectedToCashbox(matched.every((m) => m.collectedToCashbox));

    const loadedRows: DraftRow[] = matched.map((m) => ({
      localId: m.id,
      orderNo: m.orderNo,
      imageUrl: m.imageUrl || '',
      product: m.product,
      price: String(m.price),
      quantity: String(m.quantity),
      shippingMethod: m.shippingMethod,
      supplier: m.supplier,
      costPrice: String(m.costPrice),
      status: m.status,
      notes: m.notes,
    }));
    setRows(loadedRows);
  };

  const resetToNewOrder = () => {
    setEditingOrderNo(null);
    setHeaderOrderNo('');
    setSearchOrderNo('');
    setHeaderDate(getTodayISO());
    setHeaderStatus('قيد التنفيذ');
    setCollectedToCashbox(true);
    setRows(createEmptyRows(3));
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchOrderNo.trim();
    if (!q) {
      resetToNewOrder();
      return;
    }
    const exact = orders.find((o) => o.orderNo === q);
    if (exact) {
      loadOrderIntoEditor(exact.orderNo);
      return;
    }
    const partial = orders.find(
      (o) =>
        o.orderNo.includes(q) ||
        o.product.toLowerCase().includes(q.toLowerCase()) ||
        o.supplier.toLowerCase().includes(q.toLowerCase())
    );
    if (partial) {
      loadOrderIntoEditor(partial.orderNo);
    } else {
      onNotify(`لم يتم العثور على طلب سابق يطابق "${q}"`, 'error');
    }
  };

  const handlePrevOrder = () => {
    if (uniqueOrderNos.length === 0) {
      onNotify('لا توجد طلبات محفوظة للتنقل بينها', 'info');
      return;
    }
    if (!editingOrderNo) {
      loadOrderIntoEditor(uniqueOrderNos[uniqueOrderNos.length - 1]);
      return;
    }
    const idx = uniqueOrderNos.indexOf(editingOrderNo);
    if (idx > 0) {
      loadOrderIntoEditor(uniqueOrderNos[idx - 1]);
    } else {
      onNotify('أنت في الطلب الأول', 'info');
    }
  };

  const handleNextOrder = () => {
    if (uniqueOrderNos.length === 0) {
      onNotify('لا توجد طلبات محفوظة للتنقل بينها', 'info');
      return;
    }
    if (!editingOrderNo) {
      loadOrderIntoEditor(uniqueOrderNos[0]);
      return;
    }
    const idx = uniqueOrderNos.indexOf(editingOrderNo);
    if (idx !== -1 && idx < uniqueOrderNos.length - 1) {
      loadOrderIntoEditor(uniqueOrderNos[idx + 1]);
    } else {
      onNotify('أنت في الطلب الأخير', 'info');
    }
  };

  const handleHeaderStatusChange = (newStatus: OrderStatus) => {
    setHeaderStatus(newStatus);
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        status: newStatus,
      }))
    );
    if (editingOrderNo) {
      onUpdateStatusBulk(editingOrderNo, newStatus);
      onNotify(`تم تحديث حالة الطلب ${editingOrderNo} إلى "${newStatus}"`, 'success');
    }
  };

  const updateRow = (localId: string, field: keyof DraftRow, value: string) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.localId !== localId) return r;
        const updated = { ...r, [field]: value };
        if (field === 'product' && value.trim() !== '') {
          if (!updated.quantity) {
            updated.quantity = '1';
          }
          updated.status = updated.status || headerStatus;
        }
        return updated;
      })
    );
  };

  const handleRowImageUpload = async (
    localId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 520, 0.72);
      updateRow(localId, 'imageUrl', compressed);
    } catch {
      onNotify('تعذر إرفاق الصورة، يرجى اختيار صورة صالحة', 'error');
    }
  };

  const addEmptyRow = () => {
    setRows((prev) => [...prev, ...createEmptyRows(1)]);
  };

  const removeRow = (localId: string) => {
    setRows((prev) => {
      if (prev.length <= 1) return createEmptyRows(1);
      return prev.filter((r) => r.localId !== localId);
    });
  };

  const draftTotals = useMemo(() => {
    let totalSales = 0;
    let totalCost = 0;
    let filledCount = 0;
    for (const r of rows) {
      const hasContent =
        r.product.trim() !== '' ||
        Number(r.price) > 0 ||
        Number(r.costPrice) > 0 ||
        r.supplier.trim() !== '' ||
        r.shippingMethod !== '' ||
        r.notes.trim() !== '' ||
        r.imageUrl !== '';
      if (hasContent) {
        const price = Number(r.price) || 0;
        const qty = Number(r.quantity) || 1;
        const cost = Number(r.costPrice) || 0;
        totalSales += price * qty;
        totalCost += cost * qty;
        filledCount += 1;
      }
    }
    return { totalSales, totalCost, filledCount };
  }, [rows]);

  const handleSave = () => {
    const activeRows = vis.product
      ? rows.filter((r) => r.product.trim() !== '')
      : rows.filter(
          (r) =>
            r.product.trim() !== '' ||
            Number(r.price) > 0 ||
            Number(r.costPrice) > 0 ||
            r.supplier.trim() !== '' ||
            r.shippingMethod !== '' ||
            r.notes.trim() !== '' ||
            r.imageUrl !== ''
        );
    if (activeRows.length === 0) {
      onNotify(
        vis.product
          ? 'يرجى إدخال منتج واحد على الأقل قبل الحفظ'
          : 'يرجى إدخال بيانات بند واحد على الأقل قبل الحفظ',
        'error'
      );
      return;
    }

    const targetOrderNo = (
      (vis.orderNo ? headerOrderNo.trim() : '') ||
      editingOrderNo ||
      searchOrderNo.trim() ||
      suggestedOrderNo
    ).trim();

    // Check if the order number already exists in previous orders
    const isExisting = orders.some((o) => o.orderNo.trim() === targetOrderNo);
    if (isExisting && (!editingOrderNo || targetOrderNo !== editingOrderNo)) {
      showDuplicateNotification();
      orderNoInputRef.current?.focus();
      return; // DO NOT ACCEPT SAVING!
    }

    const prepared: Omit<OrderItem, 'id' | 'createdAt'>[] = activeRows.map((r) => {
      const price = Math.max(0, Number(r.price) || 0);
      const quantity = Math.max(1, Number(r.quantity) || 1);
      const costPrice = Math.max(0, Number(r.costPrice) || 0);
      const matchedShip = shippingCompanies.find((c) => c.name === r.shippingMethod);
      return {
        orderNo: targetOrderNo,
        date: headerDate || getTodayISO(),
        product: r.product.trim() || 'منتج',
        imageUrl: r.imageUrl || undefined,
        price,
        quantity,
        shippingMethod: r.shippingMethod,
        shippingPrice: matchedShip ? Number(matchedShip.defaultPrice) || 0 : 0,
        total: price * quantity,
        supplier: r.supplier.trim(),
        costPrice,
        status: r.status || headerStatus,
        notes: r.notes.trim(),
        collectedToCashbox,
      };
    });

    onSaveOrder(targetOrderNo, prepared, Boolean(editingOrderNo));
    onNotify(
      editingOrderNo
        ? `تم تحديث الطلب رقم ${targetOrderNo} وترحيل البيانات لبقية الأوراق`
        : `تم حفظ الطلب رقم ${targetOrderNo} وترحيله للموردين والصندوق والتقارير`,
      'success'
    );
    resetToNewOrder();
  };

  const savedOrdersSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        orderNo: string;
        date: string;
        itemsCount: number;
        totalSales: number;
        totalCost: number;
        status: OrderStatus;
        suppliers: string[];
        products: string[];
        collected: boolean;
      }
    >();
    for (const item of orders) {
      const existing = map.get(item.orderNo);
      if (existing) {
        existing.itemsCount += 1;
        existing.totalSales += item.total;
        existing.totalCost += item.costPrice * item.quantity;
        if (item.supplier && !existing.suppliers.includes(item.supplier)) {
          existing.suppliers.push(item.supplier);
        }
        if (item.product && !existing.products.includes(item.product)) {
          existing.products.push(item.product);
        }
        existing.collected = existing.collected && item.collectedToCashbox;
      } else {
        map.set(item.orderNo, {
          orderNo: item.orderNo,
          date: item.date,
          itemsCount: 1,
          totalSales: item.total,
          totalCost: item.costPrice * item.quantity,
          status: item.status,
          suppliers: item.supplier ? [item.supplier] : [],
          products: item.product ? [item.product] : [],
          collected: item.collectedToCashbox,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      b.date.localeCompare(a.date) || b.orderNo.localeCompare(a.orderNo, undefined, { numeric: true })
    );
  }, [orders]);

  // Live filter previous orders based on search box
  const filteredSavedOrders = useMemo(() => {
    const q = searchOrderNo.trim().toLowerCase();
    if (!q) return savedOrdersSummary;
    return savedOrdersSummary.filter(
      (ord) =>
        ord.orderNo.toLowerCase().includes(q) ||
        ord.products.some((p) => p.toLowerCase().includes(q)) ||
        ord.suppliers.some((s) => s.toLowerCase().includes(q)) ||
        ord.date.includes(q)
    );
  }, [savedOrdersSummary, searchOrderNo]);

  const handleExportOrdersPdf = async () => {
    try {
      const totalSales = filteredSavedOrders.reduce((s, o) => s + o.totalSales, 0);
      const totalCost = filteredSavedOrders.reduce((s, o) => s + o.totalCost, 0);

      const headers: string[] = [];
      if (vis.orderNo) headers.push('رقم الطلب');
      headers.push('التاريخ');
      if (vis.product) headers.push('المنتجات');
      if (vis.supplier) headers.push('الموردون');
      if (vis.total) headers.push('إجمالي البيع');
      if (vis.costPrice) headers.push('التكلفة');
      if (vis.status) headers.push('الحالة');
      headers.push('التحصيل');

      const pdfRows = filteredSavedOrders.map((ord) => {
        const cols: string[] = [];
        if (vis.orderNo) cols.push(`#${ord.orderNo}`);
        cols.push(ord.date);
        if (vis.product) cols.push(`${ord.products.join('، ')} (${ord.itemsCount})`);
        if (vis.supplier) cols.push(ord.suppliers.join('، ') || '-');
        if (vis.total) cols.push(formatCurrency(ord.totalSales));
        if (vis.costPrice) cols.push(formatCurrency(ord.totalCost));
        if (vis.status) cols.push(ord.status);
        cols.push(ord.collected ? 'محصّل بالصندوق' : 'غير محصّل');
        return cols;
      });

      const footerRow: string[] = [];
      if (vis.orderNo) footerRow.push('الإجمالي');
      footerRow.push(vis.orderNo ? '' : 'الإجمالي');
      if (vis.product) footerRow.push('');
      if (vis.supplier) footerRow.push('');
      if (vis.total) footerRow.push(formatCurrency(totalSales));
      if (vis.costPrice) footerRow.push(formatCurrency(totalCost));
      if (vis.status) footerRow.push('');
      footerRow.push('');

      await exportTableToArabicPdf({
        filename: `كشف_الطلبات_${getTodayISO()}`,
        title: 'كشف الطلبات المسجلة',
        subtitle: searchOrderNo.trim()
          ? `نتائج البحث لـ "${searchOrderNo.trim()}" (${filteredSavedOrders.length} طلب)`
          : `إجمالي الطلبات: ${filteredSavedOrders.length}`,
        summaryCards: [
          { label: 'عدد الطلبات', value: String(filteredSavedOrders.length) },
          { label: 'إجمالي البيع', value: formatCurrency(totalSales) },
          { label: 'إجمالي التكلفة', value: formatCurrency(totalCost) },
          { label: 'الربح التقديري', value: formatCurrency(totalSales - totalCost) },
        ],
        headers,
        rows: pdfRows,
        footerRow,
      });
      onNotify('تم تصدير كشف الطلبات بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  const visibleDraftColumnsCount = [
    vis.productImage,
    vis.product,
    vis.price,
    vis.quantity,
    vis.shippingMethod,
    vis.total,
    vis.supplier,
    vis.costPrice,
    vis.status,
    vis.notes,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5">
      {/* Unified Single Orders Screen */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="p-4 md:p-5 space-y-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">الطلبات</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {editingOrderNo
                  ? `تعديل الطلب المحفوظ${vis.orderNo ? ` رقم ${editingOrderNo}` : ''}`
                  : vis.orderNo
                  ? `طلب جديد · رقم مقترح #${suggestedOrderNo}`
                  : 'طلب جديد'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-600/30 dark:border-emerald-800/60 rounded-xl">
                <button
                  type="button"
                  onClick={() => setShowSallaModal(true)}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shadow-sm"
                  title="استيراد طلبات متجر سلة من ملف إكسل أو CSV"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-200" />
                  <span>استيراد طلبات سلة</span>
                </button>

                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 text-xs">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span className="text-emerald-950 dark:text-emerald-200 font-medium whitespace-nowrap">من تاريخ:</span>
                  <input
                    type="date"
                    value={sallaImportStartDate}
                    onChange={(e) => setSallaImportStartDate(e.target.value)}
                    className="h-7 px-2 rounded-md border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-800 text-xs font-num text-slate-800 dark:text-slate-100 focus:outline-none focus:border-emerald-600"
                    title="استيراد الطلبات ابتداءً من هذا التاريخ فصاعداً (اتركه فارغاً لجلب كامل الطلبات)"
                  />
                  {sallaImportStartDate && (
                    <button
                      type="button"
                      onClick={() => setSallaImportStartDate('')}
                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-0.5 transition-colors"
                      title="مسح التاريخ واستيراد الكل"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={handlePrevOrder}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
                <span>الطلب السابق</span>
              </button>
              <button
                type="button"
                onClick={handleNextOrder}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <span>الطلب التالي</span>
                <ChevronLeft className="w-4 h-4" />
              </button>
              {editingOrderNo && (
                <button
                  type="button"
                  onClick={resetToNewOrder}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl border border-teal-200 dark:border-teal-800/60 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-800 dark:text-teal-300 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
                >
                  <FilePlus2 className="w-4 h-4" />
                  <span>طلب جديد</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenShippingModal}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Truck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>شركات الشحن ({shippingCompanies.length})</span>
              </button>
            </div>
          </div>

          {/* Search in previous orders | Order Status | Date & Order Number directly underneath */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-slate-100 dark:border-slate-800">
            {/* Column 1: Search in Previous Orders + Cashbox Collection */}
            <div className="space-y-3">
              <form onSubmit={handleSearch} className="flex items-end gap-2">
                <div className="flex-1">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                    البحث في الطلبات السابقة (برقم الطلب / المنتج / المورد)
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={searchOrderNo}
                      onChange={(e) => setSearchOrderNo(e.target.value)}
                      placeholder="ابحث برقم الطلب أو المنتج..."
                      list="order-nos-datalist"
                      className="w-full h-11 pr-3 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm"
                    />
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                  <datalist id="order-nos-datalist">
                    {uniqueOrderNos.map((no) => (
                      <option key={no} value={no} />
                    ))}
                  </datalist>
                </div>
                <button
                  type="submit"
                  className="h-11 px-4 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-sm font-medium whitespace-nowrap shrink-0 transition-colors"
                >
                  بحث
                </button>
              </form>

              <label className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-between cursor-pointer select-none">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
                  <Wallet className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  تحصيل المبلغ للصندوق
                </span>
                <input
                  type="checkbox"
                  checked={collectedToCashbox}
                  onChange={(e) => {
                    const val = e.target.checked;
                    setCollectedToCashbox(val);
                    if (editingOrderNo) {
                      onToggleCollected(editingOrderNo, val);
                      onNotify(
                        val
                          ? `تم ترحيل تحصيل الطلب ${editingOrderNo} إلى الصندوق`
                          : `تم إلغاء تحصيل الطلب ${editingOrderNo} من الصندوق`,
                        'info'
                      );
                    }
                  }}
                  className="w-4 h-4 accent-teal-700 rounded"
                />
              </label>
            </div>

            {/* Column 2: Order Status */}
            {vis.status && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">حالة الطلب</label>
                  <select
                    value={headerStatus}
                    onChange={(e) => handleHeaderStatusChange(e.target.value as OrderStatus)}
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm"
                  >
                    {ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* Column 3: Date, and directly under Date: Order Number */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  التاريخ
                </label>
                <input
                  type="date"
                  value={headerDate}
                  onChange={(e) => setHeaderDate(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
                />
              </div>

              {vis.orderNo && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                      رقم الطلب
                    </label>
                    {(isDuplicateOrderNo || duplicateOrderAlert) && (
                      <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 animate-pulse inline-flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        <span>رقم الطلب مكرر</span>
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      ref={orderNoInputRef}
                      type="text"
                      value={headerOrderNo}
                      onChange={(e) => handleOrderNoChange(e.target.value)}
                      placeholder={editingOrderNo || suggestedOrderNo}
                      className={`w-full h-11 px-3 rounded-xl border bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-800 focus:outline-none text-sm font-num font-semibold text-slate-900 dark:text-slate-100 transition-all ${
                        isDuplicateOrderNo || duplicateOrderAlert
                          ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 focus:border-rose-600 ring-2 ring-rose-500/20 text-rose-950 dark:text-rose-200'
                          : 'border-slate-200 dark:border-slate-700 focus:border-teal-600'
                      }`}
                    />
                    {(isDuplicateOrderNo || duplicateOrderAlert) && (
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    )}
                  </div>

                  {(isDuplicateOrderNo || duplicateOrderAlert) && (
                    <div className="mt-1.5 p-2 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs flex items-center justify-between gap-2 shadow-sm animate-in fade-in">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                        <span className="font-bold truncate">
                          رقم الطلب مكرر ومسجل مسبقاً في الطلبات!
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => loadOrderIntoEditor(headerOrderNo.trim())}
                        className="px-2 py-0.5 rounded-lg bg-rose-200 dark:bg-rose-900/60 hover:bg-rose-300 dark:hover:bg-rose-800 text-rose-900 dark:text-rose-100 font-bold text-[11px] whitespace-nowrap shrink-0 transition-colors"
                        title="فتح الطلب السابق لتعديله"
                      >
                        فتح وتعديل
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <datalist id="suppliers-list-options">
          {suppliers.map((s) => (
            <option key={s.id} value={s.name} />
          ))}
        </datalist>

        {/* Single Line-Items Table (Order No column removed; shared from header) */}
        <div className="overflow-x-auto thin-scroll">
          <table
            className={`w-full text-right border-collapse ${
              visibleDraftColumnsCount >= 7 ? 'min-w-[1000px]' : 'min-w-full'
            }`}
          >
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {vis.productImage && (
                  <th className="py-3 px-2.5 whitespace-nowrap text-center">صورة المنتج (اختياري)</th>
                )}
                {vis.product && <th className="py-3 px-2.5 min-w-[170px]">المنتج</th>}
                {vis.price && <th className="py-3 px-2.5 w-24 whitespace-nowrap">السعر</th>}
                {vis.quantity && <th className="py-3 px-2.5 w-20 whitespace-nowrap">الكمية</th>}
                {vis.shippingMethod && (
                  <th className="py-3 px-2.5 w-40 whitespace-nowrap">طريقة الشحن</th>
                )}
                {vis.total && <th className="py-3 px-2.5 w-24 whitespace-nowrap">الإجمالي</th>}
                {vis.supplier && (
                  <th className="py-3 px-2.5 min-w-[160px] whitespace-nowrap">المورد</th>
                )}
                {vis.costPrice && <th className="py-3 px-2.5 w-24 whitespace-nowrap">سعر التكلفة</th>}
                {vis.status && <th className="py-3 px-2.5 w-32 whitespace-nowrap">حالة الطلب</th>}
                {vis.notes && <th className="py-3 px-2.5 min-w-[140px]">الملاحظات</th>}
                <th className="py-3 px-2 w-10"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              {rows.map((row) => {
                const rowTotal = (Number(row.price) || 0) * (Number(row.quantity) || 0);
                return (
                  <tr key={row.localId} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    {vis.productImage && (
                      <td className="p-1.5 text-center">
                        {row.imageUrl ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewImg({
                                  src: row.imageUrl,
                                  title: row.product || 'صورة المنتج',
                                })
                              }
                              className="w-10 h-10 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 hover:border-teal-600 shrink-0"
                              title="عرض الصورة"
                            >
                              <img
                                src={row.imageUrl}
                                alt={row.product || 'صورة المنتج'}
                                className="w-full h-full object-cover"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateRow(row.localId, 'imageUrl', '')}
                              title="إزالة الصورة"
                              className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleRequestImageUpload(row.localId)}
                            className="inline-flex items-center justify-center gap-1 h-10 px-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 text-xs cursor-pointer transition-colors whitespace-nowrap"
                            title="إرفاق صورة للمنتج من المعرض"
                          >
                            <ImagePlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            <span>إرفاق</span>
                          </button>
                        )}
                      </td>
                    )}
                    {vis.product && (
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.product}
                          onChange={(e) => updateRow(row.localId, 'product', e.target.value)}
                          placeholder="اسم المنتج..."
                          className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 focus:outline-none text-xs"
                        />
                      </td>
                    )}
                    {vis.price && (
                      <td className="p-1.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.price}
                          onChange={(e) => updateRow(row.localId, 'price', e.target.value)}
                          placeholder="0"
                          className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none text-xs font-num"
                        />
                      </td>
                    )}
                    {vis.quantity && (
                      <td className="p-1.5">
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={row.quantity}
                          onChange={(e) => updateRow(row.localId, 'quantity', e.target.value)}
                          placeholder="1"
                          className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none text-xs font-num"
                        />
                      </td>
                    )}
                    {vis.shippingMethod && (
                      <td className="p-1.5">
                        <select
                          value={row.shippingMethod}
                          onChange={(e) => updateRow(row.localId, 'shippingMethod', e.target.value)}
                          className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none text-xs"
                        >
                          <option value="">
                            {shippingCompanies.length === 0 ? 'أضف شركة شحن أولاً' : 'اختر شركة...'}
                          </option>
                          {shippingCompanies.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name} ({formatCurrency(c.defaultPrice)})
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    {vis.total && (
                      <td className="p-1.5 font-num text-xs font-semibold text-teal-800 dark:text-teal-400 whitespace-nowrap px-2.5">
                        {rowTotal > 0 ? formatCurrency(rowTotal) : '0'}
                      </td>
                    )}
                    {vis.supplier && (
                      <td className="p-1.5">
                        <input
                          type="text"
                          list="suppliers-list-options"
                          value={row.supplier}
                          onChange={(e) => updateRow(row.localId, 'supplier', e.target.value)}
                          placeholder={suppliers.length === 0 ? 'اكتب اسم المورد...' : 'اختر أو اكتب المورد'}
                          className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 focus:outline-none text-xs"
                        />
                      </td>
                    )}
                    {vis.costPrice && (
                      <td className="p-1.5">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={row.costPrice}
                          onChange={(e) => updateRow(row.localId, 'costPrice', e.target.value)}
                          placeholder="0"
                          className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none text-xs font-num"
                        />
                      </td>
                    )}
                    {vis.status && (
                      <td className="p-1.5">
                        <select
                          value={row.status}
                          onChange={(e) => updateRow(row.localId, 'status', e.target.value)}
                          className="w-full h-10 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-teal-600 focus:outline-none text-xs"
                        >
                          {ORDER_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                    )}
                    {vis.notes && (
                      <td className="p-1.5">
                        <input
                          type="text"
                          value={row.notes}
                          onChange={(e) => updateRow(row.localId, 'notes', e.target.value)}
                          placeholder="ملاحظات..."
                          className="w-full h-10 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 focus:outline-none text-xs"
                        />
                      </td>
                    )}
                    <td className="p-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeRow(row.localId)}
                        title="حذف الصف"
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="p-4 bg-slate-50/70 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={addEmptyRow}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>إضافة</span>
            </button>
            <span className="text-xs text-slate-600 dark:text-slate-400 font-num">
              {draftTotals.filledCount} بنود
              {(vis.total || vis.price) && (
                <>
                  {' '}
                  · إجمالي البيع:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatCurrency(draftTotals.totalSales)}
                  </strong>
                </>
              )}
              {vis.costPrice && (
                <>
                  {' '}
                  · التكلفة:{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {formatCurrency(draftTotals.totalCost)}
                  </strong>
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {duplicateOrderAlert && (
              <div className="px-3.5 py-2 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border border-rose-300 dark:border-rose-800 text-xs font-bold inline-flex items-center gap-1.5 animate-in fade-in shadow-sm">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <span>رقم الطلب مكرر (لا يمكن الحفظ)</span>
              </div>
            )}
            <button
              type="button"
              onClick={handleSave}
              className={`min-h-[46px] px-7 py-2.5 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 transition-all whitespace-nowrap shadow-sm ${
                isDuplicateOrderNo || duplicateOrderAlert
                  ? 'bg-rose-600 hover:bg-rose-700 ring-2 ring-rose-400/40'
                  : 'bg-teal-700 hover:bg-teal-800'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>حفظ</span>
            </button>
          </div>
        </div>
      </section>

      {/* Saved Orders Archive (Filtered live by search box) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            سجل الطلبات السابقة ({filteredSavedOrders.length}
            {searchOrderNo.trim() ? ` من ${savedOrdersSummary.length}` : ''})
          </h3>
          <div className="flex flex-wrap items-center gap-3">
            {searchOrderNo.trim() && (
              <button
                type="button"
                onClick={() => setSearchOrderNo('')}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline"
              >
                عرض الكل
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportOrdersPdf()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>تصدير الطلبات PDF</span>
            </button>
          </div>
        </div>

        {filteredSavedOrders.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {searchOrderNo.trim()
              ? `لا توجد طلبات سابقة مطابقة لـ "${searchOrderNo.trim()}".`
              : 'لا توجد طلبات مسجلة حتى الآن.'}
          </div>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-right border-collapse">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {vis.orderNo && <th className="py-2.5 px-4 whitespace-nowrap">رقم الطلب</th>}
                  <th className="py-2.5 px-4 whitespace-nowrap">التاريخ</th>
                  {vis.product && <th className="py-2.5 px-4 whitespace-nowrap">المنتجات</th>}
                  {vis.supplier && <th className="py-2.5 px-4 whitespace-nowrap">الموردون</th>}
                  {vis.total && <th className="py-2.5 px-4 whitespace-nowrap">إجمالي البيع</th>}
                  {vis.costPrice && <th className="py-2.5 px-4 whitespace-nowrap">إجمالي التكلفة</th>}
                  {vis.status && <th className="py-2.5 px-4 whitespace-nowrap">حالة الطلب</th>}
                  <th className="py-2.5 px-4 whitespace-nowrap">التحصيل</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">إجراء</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredSavedOrders.map((ord) => (
                  <tr
                    key={ord.orderNo}
                    className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors ${
                      editingOrderNo === ord.orderNo ? 'bg-teal-50/50 dark:bg-teal-950/30' : ''
                    }`}
                  >
                    {vis.orderNo && (
                      <td className="py-3 px-4 font-num font-semibold text-slate-900 dark:text-slate-100">
                        <button
                          type="button"
                          onClick={() => loadOrderIntoEditor(ord.orderNo)}
                          className="text-teal-700 dark:text-teal-400 hover:underline font-num"
                        >
                          #{ord.orderNo}
                        </button>
                      </td>
                    )}
                    <td className="py-3 px-4 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {ord.date}
                    </td>
                    {vis.product && (
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300 max-w-[220px] truncate">
                        {ord.products.join('، ')} ({ord.itemsCount})
                      </td>
                    )}
                    {vis.supplier && (
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-400 max-w-[180px] truncate">
                        {ord.suppliers.join('، ') || '-'}
                      </td>
                    )}
                    {vis.total && (
                      <td className="py-3 px-4 font-num font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(ord.totalSales)}
                      </td>
                    )}
                    {vis.costPrice && (
                      <td className="py-3 px-4 font-num text-slate-600 dark:text-slate-400">
                        {formatCurrency(ord.totalCost)}
                      </td>
                    )}
                    {vis.status && (
                      <td className="py-3 px-4 text-xs">{renderStatusText(ord.status)}</td>
                    )}
                    <td className="py-3 px-4 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          onToggleCollected(ord.orderNo, !ord.collected);
                          onNotify(
                            !ord.collected
                              ? `تم تحصيل طلب #${ord.orderNo} في الصندوق`
                              : `تم إلغاء تحصيل طلب #${ord.orderNo}`,
                            'info'
                          );
                        }}
                        className={`font-medium whitespace-nowrap ${
                          ord.collected ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400 hover:text-teal-700 dark:hover:text-teal-400'
                        }`}
                      >
                        {ord.collected ? 'محصّل بالصندوق' : 'تحصيل للصندوق'}
                      </button>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => loadOrderIntoEditor(ord.orderNo)}
                          className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
                        >
                          فتح
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onRequestSecureDelete('حذف الطلب', `الطلب رقم #${ord.orderNo}`, () => {
                              onDeleteOrder(ord.orderNo);
                              if (editingOrderNo === ord.orderNo) {
                                resetToNewOrder();
                              }
                              onNotify(`تم حذف الطلب #${ord.orderNo}`, 'info');
                            });
                          }}
                          className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap"
                        >
                          حذف
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ImagePreviewModal
        src={previewImg?.src || null}
        title={previewImg?.title}
        onClose={() => setPreviewImg(null)}
      />

      <SallaImportModal
        isOpen={showSallaModal}
        onClose={() => setShowSallaModal(false)}
        existingOrders={orders}
        suppliers={suppliers}
        initialMinDate={sallaImportStartDate}
        onConfirmImport={async (imported: Omit<OrderItem, 'id' | 'createdAt'>[]) => {
          if (onBatchImportSallaOrders) {
            return await onBatchImportSallaOrders(imported);
          }
          return { addedCount: 0, updatedCount: 0, ignoredCount: 0, totalParsed: 0 };
        }}
        onNotify={onNotify}
      />

      {/* Hidden file input for product images across rows */}
      <input
        ref={rowImageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          if (activeRowIdForImage) {
            void handleRowImageUpload(activeRowIdForImage, e);
          }
        }}
      />

      {/* First-time Gallery Permission Modal */}
      <PermissionPromptModal
        isOpen={showGalleryPermission}
        type="gallery"
        onAllow={handleAllowGallery}
        onDeny={() => setShowGalleryPermission(false)}
      />
    </div>
  );
};

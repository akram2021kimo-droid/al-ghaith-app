import * as XLSX from 'xlsx';
import { OrderItem, OrderStatus } from '../types';
import { getTodayISO } from '../store/useAppStore';

export interface ParsedSallaOrder {
  orderNo: string;
  date: string;
  product: string;
  price: number;
  quantity: number;
  shippingMethod: string;
  shippingPrice: number;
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
}

function cleanHeader(h: unknown): string {
  if (typeof h !== 'string') return '';
  return h
    .replace(/[\ufeff\u200b\u200e\u200f]/g, '')
    .trim()
    .toLowerCase();
}

function normalizeSallaStatus(raw: string): OrderStatus {
  const s = (raw || '').trim().toLowerCase();
  if (s.includes('جديد') || s.includes('مراجعة') || s.includes('تجهيز') || s.includes('قيد')) {
    return 'قيد التنفيذ';
  }
  if (s.includes('تم التجهيز') || s.includes('جاهز')) {
    return 'تم التنفيذ';
  }
  if (s.includes('جاري الشحن') || s.includes('تم الشحن') || s.includes('شحن')) {
    return 'جاري الشحن';
  }
  if (s.includes('توصيل') || s.includes('مندوب')) {
    return 'جاري التوصيل';
  }
  if (s.includes('مكتمل') || s.includes('تم التوصيل') || s.includes('تم التسليم')) {
    return 'تم التوصيل';
  }
  if (s.includes('ملغ') || s.includes('الغاء') || s.includes('cancel')) {
    return 'ملغي';
  }
  if (s.includes('رجع') || s.includes('استرجاع') || s.includes('return')) {
    return 'مسترجع';
  }
  return 'قيد التنفيذ';
}

function parseSallaDate(raw: unknown): string {
  if (!raw) return getTodayISO();
  if (typeof raw === 'number') {
    // Excel serial date
    try {
      const dateObj = XLSX.SSF.parse_date_code(raw);
      if (dateObj) {
        const y = dateObj.y;
        const m = String(dateObj.m).padStart(2, '0');
        const d = String(dateObj.d).padStart(2, '0');
        return `${y}-${m}-${d}`;
      }
    } catch {
      // Fallback
    }
  }
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const revMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (revMatch) {
    const d = revMatch[1].padStart(2, '0');
    const m = revMatch[2].padStart(2, '0');
    const y = revMatch[3];
    return `${y}-${m}-${d}`;
  }
  return getTodayISO();
}

function normalizePaymentMethod(raw: unknown): string {
  if (!raw) return 'أخرى';
  const s = String(raw).trim();
  const lower = s.toLowerCase();
  if (lower.includes('تابي') || lower.includes('tabby')) return 'تابي';
  if (lower.includes('تمارا') || lower.includes('tamara')) return 'تمارا';
  if (lower.includes('مدى') || lower.includes('mada')) return 'مدى';
  if (lower.includes('أبل') || lower.includes('apple')) return 'أبل باي';
  if (lower.includes('فيزا') || lower.includes('ماستر') || lower.includes('visa') || lower.includes('master'))
    return 'فيزا / ماستركارد';
  if (lower.includes('استلام') || lower.includes('cod') || lower.includes('عند الاستلام'))
    return 'الدفع عند الاستلام';
  if (lower.includes('تحويل') || lower.includes('bank')) return 'تحويل بنكي';
  if (lower.includes('كاش') || lower.includes('نقدي')) return 'نقدي من الصندوق';
  return s;
}

export async function parseSallaFile(
  file: File,
  options?: { defaultSupplier?: string; autoCollectCashbox?: boolean; minImportDate?: string }
): Promise<ParsedSallaOrder[]> {
  const data = await file.arrayBuffer();
  const workbook = XLSX.read(data, {
    type: 'array',
    raw: false,
    codepage: 65001, // UTF-8
    cellDates: true,
  });

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('الملف فارغ أو لا يحتوي على أوراق صالحة');
  }

  const worksheet = workbook.Sheets[firstSheetName];
  const rawRows: Record<string, unknown>[] = XLSX.utils.sheet_to_json(worksheet, {
    defval: '',
  });

  if (rawRows.length === 0) {
    throw new Error('لم يتم العثور على أي صفوف أو بيانات داخل الملف');
  }

  // Build header lookup map
  const sample = rawRows[0];
  const colKeys = Object.keys(sample);

  const findKey = (patterns: string[]): string | undefined => {
    return colKeys.find((k) => {
      const c = cleanHeader(k);
      return patterns.some((p) => c.includes(p.toLowerCase()));
    });
  };

  const keyOrderNo = findKey([
    'رقم الطلب',
    'معرف الطلب',
    'معرّف الطلب',
    'order id',
    'order_id',
    'id',
    'رقم_الطلب',
  ]);
  const keyDate = findKey([
    'تاريخ الطلب',
    'تاريخ الإنشاء',
    'تاريخ التسجيل',
    'التاريخ',
    'date',
    'created at',
    'created_at',
  ]);
  const keyCustomerName = findKey([
    'اسم العميل',
    'العميل',
    'اسم المشتري',
    'المشتري',
    'customer name',
    'customer',
  ]);
  const keyCustomerPhone = findKey([
    'رقم الجوال',
    'الجوال',
    'رقم الهاتف',
    'الهاتف',
    'phone',
    'mobile',
  ]);
  const keyCustomerCity = findKey(['المدينة', 'مدينة الشحن', 'مدينة العميل', 'city']);
  const keyProduct = findKey([
    'المنتجات',
    'اسم المنتج',
    'المنتج',
    'منتج',
    'products',
    'product name',
    'sku',
    'البند',
  ]);
  const keyQty = findKey(['الكمية', 'العدد', 'كمية', 'quantity', 'qty']);
  const keyTotal = findKey([
    'إجمالي الطلب',
    'الإجمالي',
    'المبلغ الإجمالي',
    'المبلغ',
    'total',
    'total amount',
  ]);
  const keyPrice = findKey(['سعر المنتج', 'السعر', 'سعر الوحدة', 'price', 'unit price']);
  const keyShippingCost = findKey([
    'تكلفة الشحن',
    'سعر الشحن',
    'قيمة الشحن',
    'الشحن',
    'shipping',
    'shipping cost',
  ]);
  const keyShippingMethod = findKey([
    'شركة الشحن',
    'شركة التوصيل',
    'طريقة الشحن',
    'الشاحن',
    'shipping company',
    'carrier',
  ]);
  const keyPaymentMethod = findKey([
    'طريقة الدفع',
    'وسيلة الدفع',
    'طريقة السداد',
    'الدفع',
    'payment method',
    'payment',
  ]);
  const keyStatus = findKey(['حالة الطلب', 'الحالة', 'order status', 'status']);
  const keyTracking = findKey([
    'رقم البوليصة',
    'رقم الشحنة',
    'رقم التتبع',
    'البوليصة',
    'tracking',
    'tracking number',
    'airway bill',
  ]);
  const keyNotes = findKey(['ملاحظات', 'ملاحظات العميل', 'ملاحظات الطلب', 'notes', 'comment']);
  const keySupplier = findKey(['المورد', 'اسم المورد', 'supplier']);

  const parsed: ParsedSallaOrder[] = [];
  let autoInc = 1000;

  for (let idx = 0; idx < rawRows.length; idx++) {
    const row = rawRows[idx];

    const rawOrderNo = keyOrderNo ? String(row[keyOrderNo] || '').trim() : '';
    const orderNo = rawOrderNo || `SAL-${Date.now().toString().slice(-4)}-${++autoInc}`;

    const date = parseSallaDate(keyDate ? row[keyDate] : '');
    if (options?.minImportDate && date < options.minImportDate) {
      continue;
    }
    const product = keyProduct
      ? String(row[keyProduct] || '').trim() || 'طلب متجر سلة'
      : 'طلب متجر سلة';
    const quantity = keyQty ? Math.max(1, Number(row[keyQty]) || 1) : 1;

    let total = keyTotal ? Number(String(row[keyTotal]).replace(/[^\d.-]/g, '')) || 0 : 0;
    let price = keyPrice ? Number(String(row[keyPrice]).replace(/[^\d.-]/g, '')) || 0 : 0;

    if (total <= 0 && price > 0) {
      total = price * quantity;
    } else if (price <= 0 && total > 0) {
      price = total / quantity;
    }

    const shippingPrice = keyShippingCost
      ? Number(String(row[keyShippingCost]).replace(/[^\d.-]/g, '')) || 0
      : 0;
    const shippingMethod = keyShippingMethod
      ? String(row[keyShippingMethod] || '').trim() || 'شحن سلة'
      : 'شحن سلة';

    const customerName = keyCustomerName ? String(row[keyCustomerName] || '').trim() : undefined;
    const customerPhone = keyCustomerPhone ? String(row[keyCustomerPhone] || '').trim() : undefined;
    const customerCity = keyCustomerCity ? String(row[keyCustomerCity] || '').trim() : undefined;
    const trackingNumber = keyTracking ? String(row[keyTracking] || '').trim() : undefined;

    const rawPayment = keyPaymentMethod ? row[keyPaymentMethod] : '';
    const paymentMethod = normalizePaymentMethod(rawPayment);

    const rawStatus = keyStatus ? String(row[keyStatus] || '') : 'قيد التنفيذ';
    const status = normalizeSallaStatus(rawStatus);

    const supplier = keySupplier
      ? String(row[keySupplier] || '').trim() || options?.defaultSupplier || ''
      : options?.defaultSupplier || '';

    const rawNote = keyNotes ? String(row[keyNotes] || '').trim() : '';
    const notesParts: string[] = [];
    if (customerName) notesParts.push(`العميل: ${customerName}`);
    if (customerPhone) notesParts.push(`الجوال: ${customerPhone}`);
    if (customerCity) notesParts.push(`المدينة: ${customerCity}`);
    if (trackingNumber) notesParts.push(`بوليصة: ${trackingNumber}`);
    if (paymentMethod && paymentMethod !== 'أخرى') notesParts.push(`الدفع: ${paymentMethod}`);
    if (rawNote) notesParts.push(rawNote);

    const notes = notesParts.join(' | ').slice(0, 500);

    // Auto collect cashbox if payment is confirmed or status completed, or if option requested
    const isPaidOnline =
      paymentMethod === 'تابي' ||
      paymentMethod === 'تمارا' ||
      paymentMethod === 'مدى' ||
      paymentMethod === 'أبل باي' ||
      paymentMethod === 'فيزا / ماستركارد' ||
      paymentMethod === 'تحويل بنكي';

    const collectedToCashbox =
      options?.autoCollectCashbox !== undefined
        ? options.autoCollectCashbox
        : isPaidOnline || status === 'تم التوصيل' || status === 'مكتمل';

    parsed.push({
      orderNo,
      date,
      product,
      price: Math.max(0, price),
      quantity,
      shippingMethod,
      shippingPrice,
      total: Math.max(0, total),
      supplier,
      costPrice: 0,
      status,
      notes,
      collectedToCashbox,
      customerName,
      customerPhone,
      customerCity,
      paymentMethod,
      trackingNumber,
    });
  }

  return parsed;
}

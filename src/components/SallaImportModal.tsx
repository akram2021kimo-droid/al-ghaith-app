import React, { useState, useRef, useMemo } from 'react';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle2,
  AlertCircle,
  X,
  Loader2,
  RefreshCw,
  Wallet,
  ShieldCheck,
  Building2,
} from 'lucide-react';
import { OrderItem, SallaImportSummary, Supplier } from '../types';
import { formatCurrency } from '../store/useAppStore';
import { parseSallaFile, ParsedSallaOrder } from '../utils/sallaImport';

interface SallaImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingOrders: OrderItem[];
  suppliers: Supplier[];
  initialMinDate?: string;
  onConfirmImport: (
    items: Omit<OrderItem, 'id' | 'createdAt'>[]
  ) => Promise<SallaImportSummary>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SallaImportModal: React.FC<SallaImportModalProps> = ({
  isOpen,
  onClose,
  existingOrders,
  suppliers,
  initialMinDate = '',
  onConfirmImport,
  onNotify,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parsedOrders, setParsedOrders] = useState<ParsedSallaOrder[]>([]);
  const [parseError, setParseError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [autoCollectCashbox, setAutoCollectCashbox] = useState(true);
  const [defaultSupplier, setDefaultSupplier] = useState('');
  const [minImportDate, setMinImportDate] = useState(initialMinDate || '');
  const [importResult, setImportResult] = useState<SallaImportSummary | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync initialMinDate from parent OrdersSheet whenever modal opens
  React.useEffect(() => {
    if (isOpen) {
      setMinImportDate(initialMinDate || '');
    }
  }, [isOpen, initialMinDate]);

  if (!isOpen) return null;

  const existingOrderNos = useMemo(() => {
    return new Set(existingOrders.map((o) => o.orderNo.trim()));
  }, [existingOrders]);

  const previewStats = useMemo(() => {
    if (parsedOrders.length === 0) {
      return { totalUnique: 0, newOrders: 0, existingOrders: 0, totalSales: 0 };
    }
    const uniqueMap = new Map<string, number>();
    let totalSales = 0;
    for (const ord of parsedOrders) {
      totalSales += ord.total;
      uniqueMap.set(ord.orderNo, (uniqueMap.get(ord.orderNo) || 0) + 1);
    }
    let newCount = 0;
    let existCount = 0;
    for (const orderNo of uniqueMap.keys()) {
      if (existingOrderNos.has(orderNo)) {
        existCount += 1;
      } else {
        newCount += 1;
      }
    }
    return {
      totalUnique: uniqueMap.size,
      newOrders: newCount,
      existingOrders: existCount,
      totalSales,
    };
  }, [parsedOrders, existingOrderNos]);

  const doParseFile = async (
    targetFile: File,
    dateFilter: string,
    supplier: string,
    autoCollect: boolean
  ) => {
    setParseError('');
    setImportResult(null);
    setParsing(true);

    try {
      const parsed = await parseSallaFile(targetFile, {
        defaultSupplier: supplier,
        autoCollectCashbox: autoCollect,
        minImportDate: dateFilter.trim() || undefined,
      });
      setParsedOrders(parsed);
      if (parsed.length === 0) {
        setParseError('لم يتم العثور على أي طلبات صالحة في الملف تطابق شروط التاريخ المحددة');
      }
    } catch (err) {
      setParsedOrders([]);
      setParseError(err instanceof Error ? err.message : 'تعذر قراءة ملف سلة، تأكد من الصيغة');
    } finally {
      setParsing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;
    setFile(selectedFile);
    await doParseFile(selectedFile, minImportDate, defaultSupplier, autoCollectCashbox);
  };

  const handleMinDateChange = async (newDate: string) => {
    setMinImportDate(newDate);
    if (file) {
      await doParseFile(file, newDate, defaultSupplier, autoCollectCashbox);
    }
  };

  const handleExecuteImport = async () => {
    if (parsedOrders.length === 0) return;
    setSubmitting(true);
    try {
      // Re-apply latest user settings to parsed orders
      const prepared: Omit<OrderItem, 'id' | 'createdAt'>[] = parsedOrders.map((p) => ({
        ...p,
        supplier: p.supplier || defaultSupplier.trim(),
        collectedToCashbox: autoCollectCashbox ? p.collectedToCashbox : false,
      }));

      const res = await onConfirmImport(prepared);
      setImportResult(res);
      onNotify(
        `تم استيراد ${res.addedCount} طلب جديد، وتحديث ${res.updatedCount} طلب بنجاح`,
        'success'
      );
    } catch {
      onNotify('حدث خطأ أثناء حفظ الطلبات المستوردة', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAll = () => {
    setFile(null);
    setParsedOrders([]);
    setParseError('');
    setImportResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-3xl bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 md:p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto thin-scroll border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />

        <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70 text-teal-800 dark:text-teal-300 flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">استيراد طلبات سلة (Excel / CSV)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                قراءة ملفات تصدير سلة تلقائياً وتحديث الحالات ومنع التكرار
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Post-Import Result Card */}
        {importResult ? (
          <div className="p-5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/70 space-y-4 text-center">
            <div className="w-12 h-12 rounded-full bg-teal-700 text-white flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-base font-bold text-teal-950 dark:text-teal-100">تم إكمال الاستيراد بنجاح!</h4>
              <p className="text-xs text-teal-800 dark:text-teal-300 mt-1">
                تم ترحيل البيانات وحفظها في قاعدة البيانات السحابية لتطبيق حسابات سلة.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2.5 max-w-md mx-auto pt-1">
              <div className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-teal-200/80 dark:border-teal-800/60">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">طلبات جديدة أُضيفت</span>
                <span className="font-num text-lg font-bold text-teal-700 dark:text-teal-400">
                  {importResult.addedCount}
                </span>
              </div>
              <div className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-teal-200/80 dark:border-teal-800/60">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">طلبات حُدثت حالتها</span>
                <span className="font-num text-lg font-bold text-sky-700 dark:text-sky-400">
                  {importResult.updatedCount}
                </span>
              </div>
              <div className="p-3 bg-white dark:bg-slate-800 rounded-xl border border-teal-200/80 dark:border-teal-800/60">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 block">طلبات متطابقة لم تتغير</span>
                <span className="font-num text-lg font-bold text-slate-600 dark:text-slate-300">
                  {importResult.ignoredCount}
                </span>
              </div>
            </div>

            <div className="flex gap-2 justify-center pt-2">
              <button
                type="button"
                onClick={resetAll}
                className="h-10 px-4 rounded-xl border border-teal-300 dark:border-teal-700 bg-white dark:bg-slate-800 text-teal-800 dark:text-teal-300 text-xs font-semibold hover:bg-teal-50 dark:hover:bg-slate-700 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>استيراد ملف آخر</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-6 rounded-xl bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800"
              >
                إغلاق والعودة للطلبات
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* File Upload Drop Area */}
            {!file ? (
              <label className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 rounded-2xl p-6 md:p-8 flex flex-col items-center justify-center gap-3 cursor-pointer bg-slate-50 dark:bg-slate-800/60 hover:bg-slate-50/80 dark:hover:bg-slate-800 transition-colors">
                <div className="w-12 h-12 rounded-2xl bg-teal-100/70 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300 flex items-center justify-center">
                  <UploadCloud className="w-6 h-6" />
                </div>
                <div className="text-center">
                  <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    اضغط هنا لاختيار ملف طلبات سلة من جهازك
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    يدعم صيغ إكسل وملفات القيم المفصولة: (.xlsx / .xls / .csv) بالترميز العربي
                  </p>
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx, .xls, .csv, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel, text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            ) : (
              <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
                    <FileSpreadsheet className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">{file.name}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {(file.size / 1024).toFixed(1)} كيلوبايت · تم التعرف على{' '}
                      <span className="font-num font-semibold text-teal-800 dark:text-teal-300">
                        {parsedOrders.length}
                      </span>{' '}
                      بند طلب
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetAll}
                  className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-medium shrink-0"
                >
                  تغيير الملف
                </button>
              </div>
            )}

            {parsing && (
              <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-col items-center justify-center gap-2 text-slate-600 dark:text-slate-300">
                <Loader2 className="w-6 h-6 animate-spin text-teal-700 dark:text-teal-400" />
                <p className="text-xs font-semibold">جاري تحليل أعمدة ملف سلة ومطابقة البيانات...</p>
              </div>
            )}

            {parseError && (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{parseError}</span>
              </div>
            )}

            {/* Parsed Summary & Options */}
            {parsedOrders.length > 0 && (
              <div className="space-y-3.5">
                {/* Stats cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">إجمالي الطلبات المقروءة</span>
                    <span className="font-num text-base font-bold text-slate-900 dark:text-slate-100">
                      {previewStats.totalUnique} طلب
                    </span>
                  </div>
                  <div className="p-3 bg-teal-50/70 dark:bg-teal-950/50 rounded-xl border border-teal-200 dark:border-teal-800/70">
                    <span className="text-[11px] text-teal-800 dark:text-teal-300 block">طلبات جديدة</span>
                    <span className="font-num text-base font-bold text-teal-900 dark:text-teal-200">
                      {previewStats.newOrders} (إضافة)
                    </span>
                  </div>
                  <div className="p-3 bg-sky-50/70 dark:bg-sky-950/50 rounded-xl border border-sky-200 dark:border-sky-800/70">
                    <span className="text-[11px] text-sky-800 dark:text-sky-300 block">طلبات موجودة مسبقاً</span>
                    <span className="font-num text-base font-bold text-sky-900 dark:text-sky-200">
                      {previewStats.existingOrders} (تحديث الحالة)
                    </span>
                  </div>
                  <div className="p-3 bg-slate-50 dark:bg-slate-800/70 rounded-xl border border-slate-200 dark:border-slate-700">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 block">إجمالي مبالغ المبيعات</span>
                    <span className="font-num text-base font-bold text-slate-900 dark:text-slate-100">
                      {formatCurrency(previewStats.totalSales)}
                    </span>
                  </div>
                </div>

                {/* Import Configuration Controls */}
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-medium text-slate-800 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={autoCollectCashbox}
                        onChange={(e) => setAutoCollectCashbox(e.target.checked)}
                        className="w-4 h-4 accent-teal-700 rounded"
                      />
                      <span className="inline-flex items-center gap-1">
                        <Wallet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                        تحصيل مبالغ الطلبات المسددة عبر بوابات الدفع (تابي، تمارا، مدى، فيزا) إلى
                        الصندوق
                      </span>
                    </label>

                    {suppliers.length > 0 && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-600 dark:text-slate-300 inline-flex items-center gap-1">
                          <Building2 className="w-3.5 h-3.5 text-slate-400" />
                          المورد الافتراضي (اختياري):
                        </span>
                        <select
                          value={defaultSupplier}
                          onChange={(e) => setDefaultSupplier(e.target.value)}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                        >
                          <option value="">بدون مورد افتراضي</option>
                          {suppliers.map((s) => (
                            <option key={s.id} value={s.name}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-700">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-700 dark:text-slate-300 font-medium">
                        استيراد الطلبات من تاريخ (اختياري):
                      </span>
                      <input
                        type="date"
                        value={minImportDate}
                        onChange={(e) => handleMinDateChange(e.target.value)}
                        className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-num text-slate-800 dark:text-slate-100 focus:outline-none focus:border-teal-600"
                      />
                      {minImportDate && (
                        <button
                          type="button"
                          onClick={() => handleMinDateChange('')}
                          className="text-xs text-rose-600 dark:text-rose-400 hover:underline"
                        >
                          إلغاء التصفية
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      اتركه فارغاً لاستيراد كافة الطلبات الموجودة بالملف
                    </span>
                  </div>
                </div>

                {/* Quick Sample Preview Table */}
                <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                  <div className="px-3 py-2 bg-slate-100/70 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center justify-between">
                    <span>معاينة أولية (أول 10 طلبات من الملف):</span>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-num">
                      عرض 10 من {parsedOrders.length} بند
                    </span>
                  </div>
                  <div className="overflow-x-auto max-h-56 thin-scroll">
                    <table className="w-full text-right text-xs border-collapse min-w-[700px]">
                      <thead>
                        <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                          <th className="py-2 px-2.5 whitespace-nowrap">رقم الطلب</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">التاريخ</th>
                          <th className="py-2 px-2.5 min-w-[140px]">العميل</th>
                          <th className="py-2 px-2.5 min-w-[150px]">المنتج</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">المبلغ</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">طريقة الدفع</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">حالة الطلب</th>
                          <th className="py-2 px-2.5 whitespace-nowrap">الشحن / البوليصة</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {parsedOrders.slice(0, 10).map((row, i) => {
                          const isExisting = existingOrderNos.has(row.orderNo.trim());
                          return (
                            <tr key={i} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                              <td className="py-2 px-2.5 font-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1">
                                  #{row.orderNo}
                                  {isExisting ? (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/60 text-sky-800 dark:text-sky-300">
                                      موجود
                                    </span>
                                  ) : (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300">
                                      جديد
                                    </span>
                                  )}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 font-num text-slate-600 dark:text-slate-400 whitespace-nowrap">
                                {row.date}
                              </td>
                              <td className="py-2 px-2.5 text-slate-800 dark:text-slate-200 truncate max-w-[140px]">
                                {row.customerName || '-'}
                                {row.customerCity ? ` (${row.customerCity})` : ''}
                              </td>
                              <td className="py-2 px-2.5 text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                                {row.product} {row.quantity > 1 ? `(×${row.quantity})` : ''}
                              </td>
                              <td className="py-2 px-2.5 font-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                                {formatCurrency(row.total)}
                              </td>
                              <td className="py-2 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                {row.paymentMethod || '-'}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap">
                                <span className="text-[11px] font-medium text-teal-800 dark:text-teal-300">
                                  {row.status}
                                </span>
                              </td>
                              <td className="py-2 px-2.5 text-slate-600 dark:text-slate-400 whitespace-nowrap truncate max-w-[120px]">
                                {row.shippingMethod}
                                {row.trackingNumber ? ` (${row.trackingNumber})` : ''}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Confirmation Action Buttons */}
                <div className="flex gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleExecuteImport}
                    className="flex-1 min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {submitting ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <ShieldCheck className="w-4 h-4" />
                    )}
                    <span>
                      تأكيد استيراد وتحديث {previewStats.totalUnique} طلب في قاعدة البيانات
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={onClose}
                    className="min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

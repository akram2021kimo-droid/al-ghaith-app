import React, { useState, useMemo, useRef } from 'react';
import { Save, Trash2, Receipt, ImagePlus, X, Eye, FileDown, FolderOpen } from 'lucide-react';
import { AppState, PAYMENT_METHODS, SupplierPayment } from '../types';
import { computeSupplierLedger, formatCurrency, getTodayISO } from '../store/useAppStore';
import { compressImageFile } from '../utils/imageUtils';
import { ImagePreviewModal } from './ImagePreviewModal';
import { exportTableToArabicPdf } from '../utils/pdfExport';
import {
  PermissionPromptModal,
  hasPermission,
  grantPermission,
} from './PermissionPromptModal';

interface PaymentsSheetProps {
  state: AppState;
  onAddPayment: (payment: Omit<SupplierPayment, 'id' | 'createdAt'>) => void;
  onDeletePayment: (id: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

function getNextVoucherNo(payments: SupplierPayment[]): string {
  let maxNum = 100;
  for (const p of payments) {
    const match = p.voucherNo.match(/(\d+)$/);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `PAY-${maxNum + 1}`;
}

export const PaymentsSheet: React.FC<PaymentsSheetProps> = ({
  state,
  onAddPayment,
  onDeletePayment,
  onRequestSecureDelete,
  onNotify,
}) => {
  const nextVoucher = useMemo(() => getNextVoucherNo(state.payments), [state.payments]);

  const [voucherNo, setVoucherNo] = useState<string>('');
  const [date, setDate] = useState<string>(getTodayISO());
  const [orderNo, setOrderNo] = useState<string>('');
  const [supplier, setSupplier] = useState<string>('');
  const [debit, setDebit] = useState<string>('');
  const [discount, setDiscount] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [notes, setNotes] = useState<string>('');
  const [documentImage, setDocumentImage] = useState<string>('');
  const [previewImage, setPreviewImage] = useState<{ src: string; title: string } | null>(null);
  const [showFilesPermission, setShowFilesPermission] = useState<boolean>(false);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  const handleRequestDocumentUpload = () => {
    if (!hasPermission('files')) {
      setShowFilesPermission(true);
    } else {
      docFileInputRef.current?.click();
    }
  };

  const handleAllowFiles = () => {
    grantPermission('files');
    setShowFilesPermission(false);
    setTimeout(() => {
      docFileInputRef.current?.click();
    }, 120);
  };

  const uniqueOrderNos = useMemo(() => {
    const set = new Set<string>();
    state.orders.forEach((o) => set.add(o.orderNo));
    return Array.from(set);
  }, [state.orders]);

  const selectedSupplierLedger = useMemo(
    () => (supplier ? computeSupplierLedger(state, supplier) : null),
    [state, supplier]
  );

  // If user types an orderNo, auto-suggest supplier if not chosen yet
  const handleOrderNoChange = (val: string) => {
    setOrderNo(val);
    const trimmed = val.trim();
    if (trimmed) {
      const match = state.orders.find((o) => o.orderNo === trimmed);
      if (match && match.supplier && !supplier) {
        setSupplier(match.supplier);
      }
    }
  };

  const handleDocumentUpload = async (file: File | null) => {
    if (!file) return;
    if (file.type === 'application/pdf') {
      onNotify('يرجى اختيار ملف صورة للمستند (JPG أو PNG) ليتم حفظه ومعاينته', 'info');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 640, 0.72);
      setDocumentImage(compressed);
    } catch {
      onNotify('تعذر قراءة صورة المستند المرفقة', 'error');
    }
  };

  const resetFields = () => {
    setVoucherNo('');
    setDate(getTodayISO());
    setOrderNo('');
    setSupplier('');
    setDebit('');
    setDiscount('');
    setPaymentMethod(PAYMENT_METHODS[0]);
    setNotes('');
    setDocumentImage('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!supplier) {
      onNotify('يرجى اختيار اسم المورد', 'error');
      return;
    }
    const debitVal = Number(debit) || 0;
    const discountVal = Number(discount) || 0;
    if (debitVal <= 0 && discountVal <= 0) {
      onNotify('يرجى إدخال مبلغ السداد (مدين) أو قيمة الخصم', 'error');
      return;
    }

    const finalVoucher = voucherNo.trim() || nextVoucher;
    onAddPayment({
      voucherNo: finalVoucher,
      date: date || getTodayISO(),
      orderNo: orderNo.trim(),
      supplier,
      debit: Math.max(0, debitVal),
      discount: Math.max(0, discountVal),
      paymentMethod,
      notes: notes.trim(),
      documentImage: documentImage || undefined,
    });

    onNotify(
      `تم حفظ سند السداد ${finalVoucher} وتحديث حساب المورد وحركة الصندوق والتقارير`,
      'success'
    );
    resetFields();
  };

  const sortedPayments = useMemo(
    () =>
      [...state.payments].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [state.payments]
  );

  const handleExportPdf = async () => {
    try {
      const totalDebit = sortedPayments.reduce((s, p) => s + (Number(p.debit) || 0), 0);
      const totalDiscount = sortedPayments.reduce((s, p) => s + (Number(p.discount) || 0), 0);
      await exportTableToArabicPdf({
        filename: `كشف_السندات_${getTodayISO()}`,
        title: 'كشف سندات السداد',
        subtitle: `إجمالي السندات: ${sortedPayments.length}`,
        summaryCards: [
          { label: 'عدد السندات', value: String(sortedPayments.length) },
          { label: 'إجمالي المدين', value: formatCurrency(totalDebit) },
          { label: 'إجمالي الخصم', value: formatCurrency(totalDiscount) },
          { label: 'الصافي المسدد', value: formatCurrency(totalDebit) },
        ],
        headers: ['رقم السند', 'التاريخ', 'رقم الطلب', 'المورد', 'مدين', 'الخصم', 'طريقة الدفع', 'الملاحظات'],
        rows: sortedPayments.map((p) => [
          p.voucherNo,
          p.date,
          p.orderNo || '-',
          p.supplier,
          formatCurrency(p.debit),
          formatCurrency(p.discount),
          p.paymentMethod,
          p.notes || '-',
        ]),
        footerRow: [
          'الإجمالي',
          '',
          '',
          '',
          formatCurrency(totalDebit),
          formatCurrency(totalDiscount),
          '',
          '',
        ],
      });
      onNotify('تم تصدير كشف السندات بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">السداد</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              تسجيل دفعات الموردين والخصومات وترحيلها تلقائياً لحساب المورد والصندوق والتقارير
            </p>
          </div>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-num">رقم السند المقترح: {nextVoucher}</span>
        </div>

        <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">رقم السند</label>
              <input
                type="text"
                value={voucherNo}
                onChange={(e) => setVoucherNo(e.target.value)}
                placeholder={nextVoucher}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">التاريخ</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                رقم الطلب (إن وجد)
              </label>
              <input
                type="text"
                list="payments-orders-list"
                value={orderNo}
                onChange={(e) => handleOrderNoChange(e.target.value)}
                placeholder="اختياري..."
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
              <datalist id="payments-orders-list">
                {uniqueOrderNos.map((no) => (
                  <option key={no} value={no} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">اسم المورد *</label>
              <select
                required
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">اختر المورد...</option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                مدين (المبلغ المدفوع) *
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={debit}
                onChange={(e) => setDebit(e.target.value)}
                placeholder="0"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">الخصم</label>
              <input
                type="number"
                min="0"
                step="any"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
                placeholder="0"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">طريقة الدفع</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {pm}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">الملاحظات</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="بيان السداد..."
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-4">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                إرفاق صورة المستند (اختياري)
              </label>
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                <button
                  type="button"
                  onClick={handleRequestDocumentUpload}
                  className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors shadow-sm"
                  title="إرفاق مستند من مدير الملفات"
                >
                  <FolderOpen className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>{documentImage ? 'تغيير صورة المستند' : 'اختر صورة المستند'}</span>
                </button>
                <input
                  ref={docFileInputRef}
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    void handleDocumentUpload(file);
                    e.target.value = '';
                  }}
                />

                {documentImage ? (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          src: documentImage,
                          title: `مستند السند ${voucherNo.trim() || nextVoucher}`,
                        })
                      }
                      className="relative group rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                      title="عرض صورة المستند"
                    >
                      <img
                        src={documentImage}
                        alt="معاينة المستند"
                        className="w-12 h-12 object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewImage({
                          src: documentImage,
                          title: `مستند السند ${voucherNo.trim() || nextVoucher}`,
                        })
                      }
                      className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" /> معاينة
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocumentImage('')}
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline inline-flex items-center gap-0.5"
                    >
                      <X className="w-3.5 h-3.5" /> إزالة
                    </button>
                  </div>
                ) : (
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    يمكنك إرفاق صورة إيصال التحويل أو السند الورقي للرجوع إليها لاحقاً
                  </span>
                )}
              </div>
            </div>
          </div>

          {selectedSupplierLedger && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-600 dark:text-slate-300">
                الرصيد الحالي المستحق للمورد{' '}
                <strong className="text-slate-900 dark:text-slate-100">{supplier}</strong>:
              </span>
              <span className="font-num font-bold text-sm text-rose-700 dark:text-rose-400">
                {formatCurrency(selectedSupplierLedger.remainingBalance)}
              </span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={resetFields}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              تفريغ الحقول
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-6 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>حفظ وترحيل السند</span>
            </button>
          </div>
        </form>
      </section>

      {/* Payments Log Table */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              سجل سندات السداد ({sortedPayments.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>تصدير كشف السندات PDF</span>
          </button>
        </div>

        {sortedPayments.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد سندات سداد مسجلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-right border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3 whitespace-nowrap">رقم السند</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">رقم الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">اسم المورد</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">مدين</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">الخصم</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">طريقة الدفع</th>
                  <th className="py-2.5 px-3">الملاحظات</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">المستند</th>
                  <th className="py-2.5 px-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {sortedPayments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">
                      {p.voucherNo}
                    </td>
                    <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {p.date}
                    </td>
                    <td className="py-3 px-3 font-num text-slate-700 dark:text-slate-300">{p.orderNo || '-'}</td>
                    <td className="py-3 px-3 font-medium text-slate-800 dark:text-slate-200">{p.supplier}</td>
                    <td className="py-3 px-3 font-num font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(p.debit)}
                    </td>
                    <td className="py-3 px-3 font-num text-sky-700 dark:text-sky-400">
                      {formatCurrency(p.discount)}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{p.paymentMethod}</td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400">{p.notes || '-'}</td>
                    <td className="py-3 px-3 text-center">
                      {p.documentImage ? (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewImage({
                              src: p.documentImage!,
                              title: `مستند السند ${p.voucherNo}`,
                            })
                          }
                          title="عرض صورة المستند"
                          className="inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden hover:border-teal-600 transition-colors"
                        >
                          <img
                            src={p.documentImage}
                            alt={`مستند ${p.voucherNo}`}
                            className="w-9 h-9 object-cover"
                          />
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          onRequestSecureDelete(
                            'حذف سند السداد',
                            `سند السداد رقم ${p.voucherNo} الخاص بالمورد (${p.supplier})`,
                            () => {
                              onDeletePayment(p.id);
                              onNotify(`تم حذف سند السداد ${p.voucherNo}`, 'info');
                            }
                          );
                        }}
                        title="حذف السند"
                        className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ImagePreviewModal
        src={previewImage?.src || null}
        title={previewImage?.title}
        onClose={() => setPreviewImage(null)}
      />

      {/* First-time File Manager Permission Modal */}
      <PermissionPromptModal
        isOpen={showFilesPermission}
        type="files"
        onAllow={handleAllowFiles}
        onDeny={() => setShowFilesPermission(false)}
      />
    </div>
  );
};

import React, { useState, useMemo, useEffect } from 'react';
import { Save, Trash2, FileEdit, Search, Plus, FileDown, Check } from 'lucide-react';
import { AppState, OrderModification } from '../types';
import { formatCurrency, getTodayISO } from '../store/useAppStore';
import { exportTableToArabicPdf } from '../utils/pdfExport';

interface ModificationsSheetProps {
  state: AppState;
  onOpenShippingModal: () => void;
  onAddModification: (mod: Omit<OrderModification, 'id' | 'createdAt'>) => void;
  onDeleteModification: (id: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ModificationsSheet: React.FC<ModificationsSheetProps> = ({
  state,
  onOpenShippingModal,
  onAddModification,
  onDeleteModification,
  onRequestSecureDelete,
  onNotify,
}) => {
  const [orderNo, setOrderNo] = useState('');
  const [date, setDate] = useState(getTodayISO());
  const [reason, setReason] = useState('');
  const [shippingMethod, setShippingMethod] = useState('');
  const [includeShippingPrice, setIncludeShippingPrice] = useState(false);
  const [shippingPrice, setShippingPrice] = useState('');
  const [supplierAmount, setSupplierAmount] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [selectedItemId, setSelectedItemId] = useState<string>('');
  const [selectedProductName, setSelectedProductName] = useState<string>('');
  const [notes, setNotes] = useState('');

  const uniqueOrderNos = useMemo(() => {
    const set = new Set<string>();
    state.orders.forEach((o) => set.add(o.orderNo));
    return Array.from(set);
  }, [state.orders]);

  const matchedOrderItems = useMemo(() => {
    const q = orderNo.trim();
    if (!q) return [];
    return state.orders.filter((o) => o.orderNo === q);
  }, [state.orders, orderNo]);

  const orderSuppliers = useMemo(() => {
    const set = new Set<string>();
    matchedOrderItems.forEach((o) => {
      if (o.supplier) set.add(o.supplier);
    });
    return Array.from(set);
  }, [matchedOrderItems]);

  useEffect(() => {
    if (matchedOrderItems.length > 0) {
      const active =
        matchedOrderItems.find((o) => o.id === selectedItemId) || matchedOrderItems[0];
      setSelectedItemId(active.id);
      setSelectedProductName(active.product);
      setSupplierName(active.supplier || '');
      if (!shippingMethod && active.shippingMethod) {
        const company = state.shippingCompanies.find((c) => c.name === active.shippingMethod);
        if (company) {
          setShippingMethod(company.name);
        }
      }
    } else {
      setSelectedItemId('');
      setSelectedProductName('');
      setSupplierName('');
    }
  }, [matchedOrderItems, state.shippingCompanies]);

  const handleShippingCompanyChange = (companyName: string) => {
    setShippingMethod(companyName);
    const found = state.shippingCompanies.find((c) => c.name === companyName);
    if (found && includeShippingPrice) {
      setShippingPrice(String(found.defaultPrice));
    } else if (!companyName) {
      setShippingPrice('');
    }
  };

  const remainingCashbox = useMemo(() => {
    const ship = includeShippingPrice ? Number(shippingPrice) || 0 : 0;
    const sup = Number(supplierAmount) || 0;
    return ship - sup;
  }, [includeShippingPrice, shippingPrice, supplierAmount]);

  const resetFields = () => {
    setOrderNo('');
    setDate(getTodayISO());
    setReason('');
    setShippingMethod('');
    setIncludeShippingPrice(false);
    setShippingPrice('');
    setSupplierAmount('');
    setSupplierName('');
    setSelectedItemId('');
    setSelectedProductName('');
    setNotes('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanOrderNo = orderNo.trim();
    if (!cleanOrderNo) {
      onNotify('يرجى إدخال رقم الطلب', 'error');
      return;
    }
    if (!reason.trim()) {
      onNotify('يرجى إدخال سبب التعديل', 'error');
      return;
    }

    const ship = includeShippingPrice ? Math.max(0, Number(shippingPrice) || 0) : 0;
    const supAmt = Math.max(0, Number(supplierAmount) || 0);
    const rem = ship - supAmt;

    onAddModification({
      orderNo: cleanOrderNo,
      date: date || getTodayISO(),
      reason: reason.trim(),
      shippingMethod: shippingMethod.trim() || '-',
      shippingPrice: ship,
      supplierAmount: supAmt,
      cashboxRemaining: rem,
      supplierName: supplierName || orderSuppliers[0] || '',
      productName: selectedProductName.trim() || undefined,
      notes: notes.trim(),
    });

    const prodLabel = selectedProductName ? ` للمنتج (${selectedProductName})` : '';
    onNotify(
      `تم ترحيل تعديل الطلب #${cleanOrderNo}${prodLabel} (خصم المورد: ${formatCurrency(supAmt)} · الصندوق: ${formatCurrency(rem)})`,
      'success'
    );
    resetFields();
  };

  const sortedMods = useMemo(
    () =>
      [...state.modifications].sort(
        (a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt
      ),
    [state.modifications]
  );

  const handleExportPdf = async () => {
    try {
      const totalShipping = sortedMods.reduce((s, m) => s + (Number(m.shippingPrice) || 0), 0);
      const totalSupplier = sortedMods.reduce((s, m) => s + (Number(m.supplierAmount) || 0), 0);
      const totalCashbox = sortedMods.reduce((s, m) => s + (Number(m.cashboxRemaining) || 0), 0);
      await exportTableToArabicPdf({
        filename: `تعديل_الطلبات_${getTodayISO()}`,
        title: 'سجل تعديلات الطلبات',
        subtitle: `إجمالي السجلات: ${sortedMods.length}`,
        summaryCards: [
          { label: 'عدد التعديلات', value: String(sortedMods.length) },
          { label: 'إجمالي الشحن', value: formatCurrency(totalShipping) },
          { label: 'على الموردين', value: formatCurrency(totalSupplier) },
          { label: 'المتبقي بالصندوق', value: formatCurrency(totalCashbox) },
        ],
        headers: ['رقم الطلب', 'التاريخ', 'سبب التعديل', 'المورد', 'شركة الشحن', 'سعر الشحن', 'على المورد', 'على الصندوق'],
        rows: sortedMods.map((m) => [
          `#${m.orderNo}`,
          m.date,
          m.reason,
          m.supplierName || '-',
          m.shippingMethod,
          m.shippingPrice > 0 ? formatCurrency(m.shippingPrice) : '-',
          formatCurrency(m.supplierAmount),
          formatCurrency(m.cashboxRemaining),
        ]),
        footerRow: [
          'الإجمالي',
          '',
          '',
          '',
          '',
          formatCurrency(totalShipping),
          formatCurrency(totalSupplier),
          formatCurrency(totalCashbox),
        ],
      });
      onNotify('تم تصدير سجل تعديلات الطلبات بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  return (
    <div className="space-y-5">
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">تعديل الطلبات</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            أدخل رقم الطلب لجلب بياناته تلقائياً، ومبالغ شركة الشحن اختيارية ويمكن تفعيلها عند الحاجة فقط
          </p>
        </div>

        <form onSubmit={handleSave} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">رقم الطلب *</label>
              <div className="relative">
                <input
                  type="text"
                  required
                  list="mod-orders-list"
                  value={orderNo}
                  onChange={(e) => setOrderNo(e.target.value)}
                  placeholder="أدخل رقم الطلب..."
                  className="w-full h-11 pr-3 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
                />
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              <datalist id="mod-orders-list">
                {uniqueOrderNos.map((no) => (
                  <option key={no} value={no} />
                ))}
              </datalist>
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
                المورد المعني بالخصم
              </label>
              <select
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {state.suppliers.length === 0 ? 'لا يوجد موردون مضافون' : 'اختر المورد...'}
                </option>
                {state.suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Fetched Order Summary Box */}
          {orderNo.trim() !== '' && (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2">
              {matchedOrderItems.length === 0 ? (
                <p className="text-xs text-amber-700 dark:text-amber-400 font-medium">
                  لم يتم العثور على طلب مسجل برقم {orderNo.trim()} في ورقة الطلبات.
                </p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      بيانات الطلب #{orderNo.trim()} ({matchedOrderItems.length} بنود)
                    </span>
                    <span className="text-slate-600 dark:text-slate-300 font-num">
                      التاريخ: {matchedOrderItems[0].date} · الحالة: {matchedOrderItems[0].status} ·
                      الإجمالي:{' '}
                      {formatCurrency(
                        matchedOrderItems.reduce((acc, it) => acc + it.total, 0)
                      )}
                    </span>
                  </div>
                  {matchedOrderItems.length > 1 ? (
                    <div className="pt-2 border-t border-slate-200/80 dark:border-slate-700 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-bold text-slate-900 dark:text-slate-100">
                          اختر المنتج المُراد تطبيق التعديل عليه (الطلب يحتوي على {matchedOrderItems.length} منتجات):
                        </span>
                        {selectedProductName && (
                          <span className="text-[11px] font-semibold text-teal-800 dark:text-teal-300 bg-teal-100/70 dark:bg-teal-900/60 px-2 py-0.5 rounded-md">
                            تم اختيار: {selectedProductName}
                          </span>
                        )}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {matchedOrderItems.map((it) => {
                          const isSelected = selectedItemId === it.id;
                          return (
                            <button
                              type="button"
                              key={it.id}
                              onClick={() => {
                                setSelectedItemId(it.id);
                                setSelectedProductName(it.product);
                                if (it.supplier) setSupplierName(it.supplier);
                              }}
                              className={`p-2.5 rounded-xl border text-right transition-all flex items-start justify-between gap-2 ${
                                isSelected
                                  ? 'border-teal-600 bg-teal-50/90 dark:bg-teal-950/60 ring-2 ring-teal-600/30 shadow-sm'
                                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                                      isSelected
                                        ? 'border-teal-700 bg-teal-700 text-white'
                                        : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900'
                                    }`}
                                  >
                                    {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                                  </span>
                                  <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                    {it.product}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                                  الكمية: {it.quantity} · المورد: {it.supplier || '-'}
                                </p>
                              </div>
                              <span className="font-num text-xs font-semibold text-teal-800 dark:text-teal-300 shrink-0">
                                {formatCurrency(it.total)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700 flex items-center gap-2 text-xs">
                      <span className="text-slate-500 dark:text-slate-400">المنتج المعني بالتعديل:</span>
                      <span className="font-bold text-teal-900 dark:text-teal-200 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded border border-teal-200 dark:border-teal-800/70">
                        {matchedOrderItems[0].product} (×{matchedOrderItems[0].quantity}) · المورد: {matchedOrderItems[0].supplier || '-'}
                      </span>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2 lg:col-span-1">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                سبب التعديل *
              </label>
              <input
                type="text"
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: تعديل عنوان، تغيير مقاس..."
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                  شركة الشحن (اختياري)
                </label>
                <button
                  type="button"
                  onClick={onOpenShippingModal}
                  className="text-[11px] font-semibold text-teal-700 dark:text-teal-400 hover:underline inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" /> إضافة شركة
                </button>
              </div>
              <select
                value={shippingMethod}
                onChange={(e) => handleShippingCompanyChange(e.target.value)}
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="">
                  {state.shippingCompanies.length === 0
                    ? 'بدون شركة شحن (اختياري)...'
                    : 'اختر شركة الشحن (اختياري)...'}
                </option>
                {state.shippingCompanies.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} (افتراضي: {formatCurrency(c.defaultPrice)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeShippingPrice}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setIncludeShippingPrice(checked);
                      if (checked && !shippingPrice && shippingMethod) {
                        const found = state.shippingCompanies.find(
                          (c) => c.name === shippingMethod
                        );
                        if (found) setShippingPrice(String(found.defaultPrice));
                      }
                    }}
                    className="w-4 h-4 rounded text-teal-700 focus:ring-teal-600"
                  />
                  <span>إضافة مبلغ شركة الشحن (اختياري)</span>
                </label>
                {includeShippingPrice && (
                  <span className="text-[11px] text-teal-700 dark:text-teal-400 font-medium">مفعّل</span>
                )}
              </div>
              {includeShippingPrice ? (
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={shippingPrice}
                  onChange={(e) => setShippingPrice(e.target.value)}
                  placeholder="0 (اختياري)"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIncludeShippingPrice(true);
                    if (!shippingPrice && shippingMethod) {
                      const found = state.shippingCompanies.find(
                        (c) => c.name === shippingMethod
                      );
                      if (found) setShippingPrice(String(found.defaultPrice));
                    }
                  }}
                  className="w-full h-11 px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs text-slate-500 dark:text-slate-400 font-medium text-right transition-colors"
                >
                  بدون مبلغ لشركة الشحن (اختياري — اضغط للإضافة)
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                المبلغ الذي يحتسب على المورد
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={supplierAmount}
                onChange={(e) => setSupplierAmount(e.target.value)}
                placeholder="0"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                المبلغ المتبقي (محسوب على الصندوق)
              </label>
              <div className="w-full h-11 px-3 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50/70 dark:bg-teal-950/50 flex items-center justify-between text-sm font-num font-bold text-teal-900 dark:text-teal-200">
                <span>{formatCurrency(remainingCashbox)}</span>
                <span className="text-[11px] font-normal text-teal-700 dark:text-teal-400">تلقائي</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">ملاحظات</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ملاحظات إضافية..."
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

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
              <span>حفظ</span>
            </button>
          </div>
        </form>
      </section>

      {/* Modifications History */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileEdit className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              سجل تعديلات الطلبات ({sortedMods.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>تصدير PDF</span>
          </button>
        </div>

        {sortedMods.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد تعديلات طلبات مسجلة حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-right border-collapse min-w-[800px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3 whitespace-nowrap">رقم الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                  <th className="py-2.5 px-3">سبب التعديل</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">طريقة الشحن</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">سعر الشحن</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">على المورد</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">المتبقي (الصندوق)</th>
                  <th className="py-2.5 px-3 w-12"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {sortedMods.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">#{m.orderNo}</td>
                    <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {m.date}
                    </td>
                    <td className="py-3 px-3 text-slate-800 dark:text-slate-200">
                      <div className="font-medium">{m.reason}</div>
                      {m.productName && (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 text-[11px] font-semibold mt-0.5 border border-teal-200/60 dark:border-teal-800/60">
                          المنتج: {m.productName}
                        </span>
                      )}
                      {m.supplierName ? (
                        <span className="text-xs text-slate-500 dark:text-slate-400 block">المورد: {m.supplierName}</span>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{m.shippingMethod}</td>
                    <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">
                      {m.shippingPrice > 0 ? formatCurrency(m.shippingPrice) : '-'}
                    </td>
                    <td className="py-3 px-3 font-num font-medium text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(m.supplierAmount)}
                    </td>
                    <td className="py-3 px-3 font-num font-semibold text-rose-700 dark:text-rose-400">
                      {formatCurrency(m.cashboxRemaining)}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          onRequestSecureDelete(
                            'حذف تعديل الطلب',
                            `تعديل الطلب #${m.orderNo}`,
                            () => {
                              onDeleteModification(m.id);
                              onNotify(`تم حذف تعديل الطلب #${m.orderNo}`, 'info');
                            }
                          );
                        }}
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
    </div>
  );
};

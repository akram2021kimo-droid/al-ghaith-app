import React, { useState, useMemo } from 'react';
import { UserPlus, Users, X, Phone, FileText, Truck, Plus, FileDown, Trash2 } from 'lucide-react';
import { AppState, Supplier } from '../types';
import {
  computeSupplierLedger,
  computeShippingCompanyLedger,
  formatCurrency,
  getTodayISO,
} from '../store/useAppStore';
import { renderStatusText } from './OrdersSheet';
import { exportTableToArabicPdf } from '../utils/pdfExport';

interface SuppliersSheetProps {
  state: AppState;
  onAddSupplier: (supplier: Omit<Supplier, 'id' | 'createdAt'>) => boolean;
  onDeleteSupplier: (id: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onAddShippingCompany: (name: string, defaultPrice: number) => boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const SuppliersSheet: React.FC<SuppliersSheetProps> = ({
  state,
  onAddSupplier,
  onDeleteSupplier,
  onRequestSecureDelete,
  onAddShippingCompany,
  onNotify,
}) => {
  const [selectedSupplier, setSelectedSupplier] = useState<string>(
    () => state.suppliers[0]?.name || ''
  );
  const [showAddModal, setShowAddModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newNotes, setNewNotes] = useState('');

  // Shipping company registration & account view state
  const [shipName, setShipName] = useState('');
  const [shipDefaultPrice, setShipDefaultPrice] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<string>(
    () => state.shippingCompanies[0]?.name || ''
  );

  const activeSupplierName = useMemo(() => {
    if (selectedSupplier && state.suppliers.some((s) => s.name === selectedSupplier)) {
      return selectedSupplier;
    }
    return state.suppliers[0]?.name || '';
  }, [selectedSupplier, state.suppliers]);

  const activeCompanyName = useMemo(() => {
    if (selectedCompany && state.shippingCompanies.some((c) => c.name === selectedCompany)) {
      return selectedCompany;
    }
    return state.shippingCompanies[0]?.name || '';
  }, [selectedCompany, state.shippingCompanies]);

  const ledger = useMemo(
    () => computeSupplierLedger(state, activeSupplierName),
    [state, activeSupplierName]
  );

  const shippingLedger = useMemo(
    () => computeShippingCompanyLedger(state, activeCompanyName),
    [state, activeCompanyName]
  );

  const allSupplierBalances = useMemo(() => {
    return state.suppliers.map((s) => {
      const l = computeSupplierLedger(state, s.name);
      return {
        ...s,
        ...l,
      };
    });
  }, [state]);

  const handleCreateSupplier = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      onNotify('يرجى إدخال اسم المورد', 'error');
      return;
    }
    const created = onAddSupplier({
      name: trimmed,
      phone: newPhone,
      notes: newNotes,
    });
    if (!created) {
      onNotify('هذا المورد مسجل بالفعل', 'error');
      return;
    }
    setSelectedSupplier(trimmed);
    setNewName('');
    setNewPhone('');
    setNewNotes('');
    setShowAddModal(false);
    onNotify(`تمت إضافة المورد "${trimmed}" بنجاح`, 'success');
  };

  const handleRegisterShippingCompany = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = shipName.trim();
    if (!trimmed) {
      onNotify('يرجى إدخال اسم شركة الشحن', 'error');
      return;
    }
    const price = Math.max(0, Number(shipDefaultPrice) || 0);
    const created = onAddShippingCompany(trimmed, price);
    if (!created) {
      onNotify('شركة الشحن هذه مسجلة بالفعل', 'error');
      return;
    }
    setSelectedCompany(trimmed);
    setShipName('');
    setShipDefaultPrice('');
    onNotify(
      `تم تسجيل شركة الشحن "${trimmed}" بسعر افتراضي ${formatCurrency(price)} وتوفيرها في الطلبات`,
      'success'
    );
  };

  const handleExportSupplierPdf = async () => {
    if (!activeSupplierName) {
      onNotify('يرجى اختيار مورد أولاً للتصدير', 'error');
      return;
    }
    try {
      await exportTableToArabicPdf({
        filename: `كشف_حساب_المورد_${activeSupplierName}_${getTodayISO()}`,
        title: `كشف حساب المورد: ${activeSupplierName}`,
        subtitle: `إجمالي الحركات: ${ledger.rows.length}`,
        summaryCards: [
          { label: 'إجمالي الدائن', value: formatCurrency(ledger.totalCredit) },
          { label: 'إجمالي المدين', value: formatCurrency(ledger.totalDebit) },
          { label: 'إجمالي الخصم', value: formatCurrency(ledger.totalDiscount) },
          { label: 'الرصيد المتبقي', value: formatCurrency(ledger.remainingBalance) },
        ],
        headers: ['رقم الطلب', 'التاريخ', 'المنتج / البيان', 'السعر', 'الحالة', 'الخصم', 'دائن', 'مدين', 'الإجمالي'],
        rows: ledger.rows.map((r) => [
          r.orderNo,
          r.date,
          r.product,
          r.price > 0 ? formatCurrency(r.price) : '-',
          r.status,
          formatCurrency(r.discount),
          formatCurrency(r.credit),
          formatCurrency(r.debit),
          formatCurrency(r.total),
        ]),
        footerRow: [
          'الإجمالي',
          '',
          '',
          '',
          '',
          formatCurrency(ledger.totalDiscount),
          formatCurrency(ledger.totalCredit),
          formatCurrency(ledger.totalDebit),
          formatCurrency(ledger.remainingBalance),
        ],
      });
      onNotify('تم تصدير كشف حساب المورد بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  const handleExportShippingPdf = async () => {
    if (!activeCompanyName) {
      onNotify('يرجى اختيار شركة شحن أولاً للتصدير', 'error');
      return;
    }
    try {
      await exportTableToArabicPdf({
        filename: `كشف_حساب_شركة_الشحن_${activeCompanyName}_${getTodayISO()}`,
        title: `كشف حساب شركة الشحن: ${activeCompanyName}`,
        subtitle: `إجمالي حركات الشحن: ${shippingLedger.rows.length}`,
        summaryCards: [
          { label: 'شحن الطلبات', value: formatCurrency(shippingLedger.ordersTotal) },
          { label: 'شحن التعديلات', value: formatCurrency(shippingLedger.modificationsTotal) },
          { label: 'شحن المرتجعات', value: formatCurrency(shippingLedger.returnsTotal) },
          { label: 'الإجمالي المستحق', value: formatCurrency(shippingLedger.grandTotal) },
        ],
        headers: ['رقم الطلب', 'التاريخ', 'المصدر', 'البيان', 'مبلغ الشحن', 'الإجمالي التراكمي'],
        rows: shippingLedger.rows.map((r) => [
          `#${r.orderNo}`,
          r.date,
          r.source,
          r.description,
          formatCurrency(r.amount),
          formatCurrency(r.total),
        ]),
        footerRow: [
          'الإجمالي النهائي',
          '',
          '',
          '',
          formatCurrency(shippingLedger.grandTotal),
          formatCurrency(shippingLedger.grandTotal),
        ],
      });
      onNotify('تم تصدير كشف حساب شركة الشحن بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Section 1: Suppliers Management & Ledger */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">الموردون</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              كشف حساب المورد المختار من الطلبات (بسعر التكلفة) مع السداد والمرتجعات والتعديلات
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {activeSupplierName && (
              <button
                type="button"
                onClick={() => void handleExportSupplierPdf()}
                className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>تصدير PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-4 h-4" />
              <span>إضافة مورد جديد</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              اختيار اسم المورد
            </label>
            <select
              value={activeSupplierName}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-medium text-slate-900 dark:text-slate-100"
            >
              {state.suppliers.length === 0 ? (
                <option value="">لا يوجد موردون مسجلون</option>
              ) : (
                state.suppliers.map((s) => (
                  <option key={s.id} value={s.name}>
                    {s.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {activeSupplierName && (
            <div className="flex items-end">
              <div className="w-full h-11 px-4 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs">
                <span className="text-slate-600 dark:text-slate-300">الرصيد المتبقي للمورد:</span>
                <span
                  className={`font-num text-base font-bold ${
                    ledger.remainingBalance > 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : ledger.remainingBalance < 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {formatCurrency(ledger.remainingBalance)}
                </span>
              </div>
            </div>
          )}
        </div>

        {activeSupplierName && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الدائن (المستحق)</p>
              <p className="text-lg font-bold font-num text-slate-900 dark:text-slate-100 mt-1">
                {formatCurrency(ledger.totalCredit)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي المدين (المسدد/المخصوم)</p>
              <p className="text-lg font-bold font-num text-emerald-700 dark:text-emerald-400 mt-1">
                {formatCurrency(ledger.totalDebit)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الخصم</p>
              <p className="text-lg font-bold font-num text-sky-700 dark:text-sky-400 mt-1">
                {formatCurrency(ledger.totalDiscount)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">الإجمالي المتبقي</p>
              <p className="text-lg font-bold font-num text-rose-700 dark:text-rose-400 mt-1">
                {formatCurrency(ledger.remainingBalance)}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Supplier Ledger Table */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            حركات المورد: {activeSupplierName || 'غير محدد'}
          </h3>
          <span className="text-xs text-slate-500 dark:text-slate-400 font-num">{ledger.rows.length} حركة</span>
        </div>

        {ledger.rows.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            لا توجد حركات مسجلة لهذا المورد في الطلبات أو السداد حتى الآن.
          </div>
        ) : (
          <div className="overflow-x-auto thin-scroll">
            <table className="w-full text-right border-collapse min-w-[820px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3 whitespace-nowrap">رقم الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                  <th className="py-2.5 px-3 min-w-[180px]">المنتج</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">السعر</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">حالة الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">الخصم</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">دائن</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">مدين</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">الإجمالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {ledger.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                    <td className="py-3 px-3 font-num font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {row.orderNo}
                    </td>
                    <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {row.date}
                    </td>
                    <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{row.product}</td>
                    <td className="py-3 px-3 font-num text-slate-700 dark:text-slate-300">
                      {row.price > 0 ? formatCurrency(row.price) : '-'}
                    </td>
                    <td className="py-3 px-3 text-xs">{renderStatusText(row.status)}</td>
                    <td className="py-3 px-3 font-num text-sky-700 dark:text-sky-400">
                      {row.discount > 0 ? formatCurrency(row.discount) : '0'}
                    </td>
                    <td className="py-3 px-3 font-num font-medium text-slate-900 dark:text-slate-100">
                      {row.credit > 0 ? formatCurrency(row.credit) : '0'}
                    </td>
                    <td className="py-3 px-3 font-num font-medium text-emerald-700 dark:text-emerald-400">
                      {row.debit > 0 ? formatCurrency(row.debit) : '0'}
                    </td>
                    <td className="py-3 px-3 font-num font-bold text-slate-900 dark:text-slate-100">
                      {formatCurrency(row.total)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 font-semibold text-sm">
                  <td colSpan={5} className="py-3 px-3 text-slate-700 dark:text-slate-200">
                    إجمالي كشف الحساب
                  </td>
                  <td className="py-3 px-3 font-num text-sky-700 dark:text-sky-400">
                    {formatCurrency(ledger.totalDiscount)}
                  </td>
                  <td className="py-3 px-3 font-num text-slate-900 dark:text-slate-100">
                    {formatCurrency(ledger.totalCredit)}
                  </td>
                  <td className="py-3 px-3 font-num text-emerald-700 dark:text-emerald-400">
                    {formatCurrency(ledger.totalDebit)}
                  </td>
                  <td className="py-3 px-3 font-num text-rose-700 dark:text-rose-400 font-bold">
                    {formatCurrency(ledger.remainingBalance)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Shipping Companies Registration & Shipping Account */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                تسجيل شركات الشحن وحساباتها
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                سجّل شركة الشحن بنفس الاسم المستخدم في الطلبات، واختر الشركة لعرض حسابها من المبالغ المخصصة للشحن
              </p>
            </div>
          </div>
          {activeCompanyName && (
            <button
              type="button"
              onClick={() => void handleExportShippingPdf()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>تصدير كشف الشحن PDF</span>
            </button>
          )}
        </div>

        {/* Register Shipping Company Form */}
        <form
          onSubmit={handleRegisterShippingCompany}
          className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              اسم شركة الشحن الجديدة *
            </label>
            <input
              type="text"
              required
              value={shipName}
              onChange={(e) => setShipName(e.target.value)}
              placeholder="مثال: سمسا، أرامكس..."
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              سعر الشحن الافتراضي *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={shipDefaultPrice}
              onChange={(e) => setShipDefaultPrice(e.target.value)}
              placeholder="0"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full h-11 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>تسجيل شركة الشحن</span>
            </button>
          </div>
        </form>

        {/* Select Shipping Company to fetch its Shipping Account */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              اختيار شركة الشحن (لعرض حسابها من مبالغ الشحن)
            </label>
            <select
              value={activeCompanyName}
              onChange={(e) => setSelectedCompany(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-medium text-slate-900 dark:text-slate-100"
            >
              {state.shippingCompanies.length === 0 ? (
                <option value="">لا توجد شركات شحن مسجلة</option>
              ) : (
                state.shippingCompanies.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name} (السعر الافتراضي: {formatCurrency(c.defaultPrice)})
                  </option>
                ))
              )}
            </select>
          </div>

          {activeCompanyName && (
            <div className="flex items-end">
              <div className="w-full h-11 px-4 rounded-xl bg-teal-50/70 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 flex items-center justify-between text-xs">
                <span className="text-teal-900 dark:text-teal-200 font-medium">
                  إجمالي حساب شركة ({activeCompanyName}):
                </span>
                <span className="font-num text-base font-bold text-teal-800 dark:text-teal-300">
                  {formatCurrency(shippingLedger.grandTotal)}
                </span>
              </div>
            </div>
          )}
        </div>

        {/* Shipping Company KPIs */}
        {activeCompanyName && (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">شحن الطلبات</p>
              <p className="text-lg font-bold font-num text-slate-900 dark:text-slate-100 mt-1">
                {formatCurrency(shippingLedger.ordersTotal)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">شحن تعديل الطلبات</p>
              <p className="text-lg font-bold font-num text-amber-700 dark:text-amber-400 mt-1">
                {formatCurrency(shippingLedger.modificationsTotal)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400">شحن المرتجعات</p>
              <p className="text-lg font-bold font-num text-rose-700 dark:text-rose-400 mt-1">
                {formatCurrency(shippingLedger.returnsTotal)}
              </p>
            </div>
            <div className="p-3.5 rounded-xl bg-teal-700 text-white">
              <p className="text-xs text-teal-100">إجمالي حساب الشحن</p>
              <p className="text-lg font-bold font-num mt-1">
                {formatCurrency(shippingLedger.grandTotal)}
              </p>
            </div>
          </div>
        )}

        {/* Shipping Company Account Table */}
        {activeCompanyName && (
          <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
            {shippingLedger.rows.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                لا توجد مبالغ شحن مسجلة لشركة «{activeCompanyName}» في الطلبات أو التعديلات أو المرتجعات حتى الآن.
              </div>
            ) : (
              <div className="overflow-x-auto thin-scroll">
                <table className="w-full text-right border-collapse min-w-[680px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3 whitespace-nowrap">رقم الطلب</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">المصدر</th>
                      <th className="py-2.5 px-3">البيان</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">مبلغ الشحن</th>
                      <th className="py-2.5 px-3 whitespace-nowrap">الإجمالي التراكمي</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {shippingLedger.rows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50">
                        <td className="py-2.5 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">
                          #{row.orderNo}
                        </td>
                        <td className="py-2.5 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                          {row.date}
                        </td>
                        <td className="py-2.5 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {row.source}
                        </td>
                        <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{row.description}</td>
                        <td className="py-2.5 px-3 font-num font-semibold text-teal-800 dark:text-teal-300">
                          {formatCurrency(row.amount)}
                        </td>
                        <td className="py-2.5 px-3 font-num font-bold text-slate-900 dark:text-slate-100">
                          {formatCurrency(row.total)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Quick Directory of All Suppliers */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            قائمة الموردين وأرصدتهم ({allSupplierBalances.length})
          </h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {allSupplierBalances.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              لا يوجد موردون مسجلون بعد. اضغط على «إضافة مورد جديد» لإضافة أول مورد.
            </div>
          ) : (
            allSupplierBalances.map((sup) => (
              <div
                key={sup.id}
                className={`w-full px-4 py-3.5 text-right flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors border-b border-slate-100 dark:border-slate-800 last:border-b-0 ${
                  sup.name === activeSupplierName ? 'bg-teal-50/50 dark:bg-teal-950/40' : ''
                }`}
              >
                <div
                  className="flex-1 cursor-pointer"
                  onClick={() => setSelectedSupplier(sup.name)}
                >
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{sup.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {sup.phone ? `${sup.phone} · ` : ''}
                    {sup.rows.length} حركات
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <div
                    className="text-left cursor-pointer"
                    onClick={() => setSelectedSupplier(sup.name)}
                  >
                    <p className="text-xs text-slate-500 dark:text-slate-400">الرصيد المتبقي</p>
                    <p className="text-sm font-bold font-num text-slate-900 dark:text-slate-100">
                      {formatCurrency(sup.remainingBalance)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onRequestSecureDelete(
                        'حذف المورد',
                        `المورد "${sup.name}" وكافة سجلاته المرتبطة`,
                        () => {
                          onDeleteSupplier(sup.id);
                          onNotify(`تم حذف المورد "${sup.name}"`, 'info');
                        }
                      );
                    }}
                    title="حذف المورد"
                    className="p-1.5 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Add New Supplier Bottom Sheet / Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4">
          <div className="w-full md:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-800">
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">إضافة مورد جديد</h3>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSupplier} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  اسم المورد *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="مثال: شركة التوريد الحديثة"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5" /> رقم الجوال (اختياري)
                  </span>
                </label>
                <input
                  type="tel"
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  placeholder="05XXXXXXXX"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <FileText className="w-3.5 h-3.5" /> ملاحظات (اختياري)
                  </span>
                </label>
                <input
                  type="text"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="تصنيف المنتجات أو شروط الدفع..."
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 h-12 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
                >
                  حفظ المورد
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="h-12 px-5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

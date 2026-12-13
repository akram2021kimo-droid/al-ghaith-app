import React, { useState, useMemo } from 'react';
import { BarChart3, Download, Calendar, FileDown } from 'lucide-react';
import { AppState, ORDER_STATUSES } from '../types';
import {
  computeCashboxLedger,
  computeSupplierLedger,
  formatCurrency,
  getTodayISO,
} from '../store/useAppStore';
import { renderStatusText } from './OrdersSheet';
import { exportTableToArabicPdf } from '../utils/pdfExport';

type ReportType =
  | 'orders'
  | 'supplier'
  | 'payments'
  | 'products'
  | 'returns'
  | 'modifications';

const REPORT_TYPES: { id: ReportType; label: string }[] = [
  { id: 'orders', label: 'الطلبات' },
  { id: 'supplier', label: 'المورد' },
  { id: 'payments', label: 'السداد' },
  { id: 'products', label: 'المنتجات' },
  { id: 'returns', label: 'المرتجعات' },
  { id: 'modifications', label: 'تعديل الطلبات' },
];

interface ReportsSheetProps {
  state: AppState;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ReportsSheet: React.FC<ReportsSheetProps> = ({ state, onNotify }) => {
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [reportType, setReportType] = useState<ReportType>('orders');
  const [selectedSupplier, setSelectedSupplier] = useState<string>('ALL');
  const [selectedOrderStatus, setSelectedOrderStatus] = useState<string>('ALL');

  const inDateRange = (d: string) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const applyPreset = (preset: 'all' | 'today' | 'week' | 'month') => {
    const today = getTodayISO();
    if (preset === 'all') {
      setFromDate('');
      setToDate('');
      return;
    }
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
      return;
    }
    if (preset === 'week') {
      const d = new Date();
      d.setDate(d.getDate() - 7);
      setFromDate(d.toISOString().slice(0, 10));
      setToDate(today);
      return;
    }
    if (preset === 'month') {
      setFromDate(`${today.slice(0, 7)}-01`);
      setToDate(today);
    }
  };

  // Filtered datasets
  const filteredOrders = useMemo(() => {
    return state.orders.filter((o) => {
      if (!inDateRange(o.date)) return false;
      if (selectedOrderStatus !== 'ALL' && o.status !== selectedOrderStatus) return false;
      return true;
    });
  }, [state.orders, fromDate, toDate, selectedOrderStatus]);

  const filteredPayments = useMemo(
    () => state.payments.filter((p) => inDateRange(p.date)),
    [state.payments, fromDate, toDate]
  );

  const filteredModifications = useMemo(
    () => state.modifications.filter((m) => inDateRange(m.date)),
    [state.modifications, fromDate, toDate]
  );

  const filteredReturns = useMemo(
    () => state.returns.filter((r) => inDateRange(r.date)),
    [state.returns, fromDate, toDate]
  );

  // Global Financial KPIs
  const summaryKPIs = useMemo(() => {
    const totalSales = filteredOrders.reduce((s, o) => s + Number(o.total), 0);
    const totalCost = filteredOrders.reduce(
      (s, o) => s + Number(o.costPrice) * Number(o.quantity),
      0
    );
    const modCashboxCost = filteredModifications.reduce(
      (s, m) => s + Number(m.cashboxRemaining),
      0
    );
    const retCashboxCost = filteredReturns.reduce(
      (s, r) => s + Number(r.cashboxRemaining),
      0
    );
    const netProfit = totalSales - totalCost - modCashboxCost - retCashboxCost;

    const totalSuppliersRemaining = state.suppliers.reduce((sum, sup) => {
      const l = computeSupplierLedger(state, sup.name);
      return sum + l.remainingBalance;
    }, 0);

    const cashbox = computeCashboxLedger(state);

    return {
      totalSales,
      totalCost,
      netProfit,
      totalSuppliersRemaining,
      cashboxBalance: cashbox.currentBalance,
    };
  }, [filteredOrders, filteredModifications, filteredReturns, state]);

  // Products aggregation
  const productAggregates = useMemo(() => {
    const map = new Map<
      string,
      {
        product: string;
        qty: number;
        totalSales: number;
        totalCost: number;
        profit: number;
        ordersCount: number;
      }
    >();
    for (const o of filteredOrders) {
      const key = o.product.trim();
      const cost = Number(o.costPrice) * Number(o.quantity);
      const sales = Number(o.total);
      const existing = map.get(key);
      if (existing) {
        existing.qty += Number(o.quantity);
        existing.totalSales += sales;
        existing.totalCost += cost;
        existing.profit += sales - cost;
        existing.ordersCount += 1;
      } else {
        map.set(key, {
          product: key,
          qty: Number(o.quantity),
          totalSales: sales,
          totalCost: cost,
          profit: sales - cost,
          ordersCount: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.totalSales - a.totalSales);
  }, [filteredOrders]);

  // Supplier report rows
  const supplierSummaryRows = useMemo(() => {
    const targetSuppliers =
      selectedSupplier === 'ALL'
        ? state.suppliers
        : state.suppliers.filter((s) => s.name === selectedSupplier);

    return targetSuppliers.map((sup) => {
      const l = computeSupplierLedger(state, sup.name);
      const periodRows = l.rows.filter((r) => inDateRange(r.date));
      const periodCredit = periodRows.reduce((s, r) => s + r.credit, 0);
      const periodDebit = periodRows.reduce((s, r) => s + r.debit, 0);
      const periodDiscount = periodRows.reduce((s, r) => s + r.discount, 0);
      return {
        id: sup.id,
        name: sup.name,
        opsCount: periodRows.length,
        periodCredit,
        periodDebit,
        periodDiscount,
        currentRemaining: l.remainingBalance,
      };
    });
  }, [state, selectedSupplier, fromDate, toDate]);

  const exportCurrentCSV = () => {
    let headers: string[] = [];
    let bodyRows: (string | number)[][] = [];

    if (reportType === 'orders') {
      headers = ['رقم الطلب', 'التاريخ', 'المنتج', 'الكمية', 'السعر', 'الإجمالي', 'المورد', 'التكلفة', 'الحالة'];
      bodyRows = filteredOrders.map((o) => [
        o.orderNo,
        o.date,
        o.product,
        o.quantity,
        o.price,
        o.total,
        o.supplier,
        o.costPrice * o.quantity,
        o.status,
      ]);
    } else if (reportType === 'supplier') {
      headers = ['المورد', 'عدد الحركات', 'دائن الفترة', 'مدين الفترة', 'الخصم', 'الرصيد المتبقي الحالي'];
      bodyRows = supplierSummaryRows.map((s) => [
        s.name,
        s.opsCount,
        s.periodCredit,
        s.periodDebit,
        s.periodDiscount,
        s.currentRemaining,
      ]);
    } else if (reportType === 'payments') {
      headers = ['رقم السند', 'التاريخ', 'رقم الطلب', 'المورد', 'مدين', 'الخصم', 'طريقة الدفع', 'الملاحظات'];
      bodyRows = filteredPayments.map((p) => [
        p.voucherNo,
        p.date,
        p.orderNo,
        p.supplier,
        p.debit,
        p.discount,
        p.paymentMethod,
        p.notes,
      ]);
    } else if (reportType === 'products') {
      headers = ['المنتج', 'عدد الطلبات', 'إجمالي الكمية', 'إجمالي المبيعات', 'إجمالي التكلفة', 'الربح'];
      bodyRows = productAggregates.map((p) => [
        p.product,
        p.ordersCount,
        p.qty,
        p.totalSales,
        p.totalCost,
        p.profit,
      ]);
    } else if (reportType === 'returns') {
      headers = ['رقم الطلب', 'التاريخ', 'سبب المرتجع', 'طريقة الشحن', 'سعر الشحن', 'على المورد', 'على الصندوق'];
      bodyRows = filteredReturns.map((r) => [
        r.orderNo,
        r.date,
        r.reason,
        r.shippingMethod,
        r.returnShippingPrice,
        r.supplierAmount,
        r.cashboxRemaining,
      ]);
    } else {
      headers = ['رقم الطلب', 'التاريخ', 'سبب التعديل', 'طريقة الشحن', 'سعر الشحن', 'على المورد', 'على الصندوق'];
      bodyRows = filteredModifications.map((m) => [
        m.orderNo,
        m.date,
        m.reason,
        m.shippingMethod,
        m.shippingPrice,
        m.supplierAmount,
        m.cashboxRemaining,
      ]);
    }

    const escape = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = '\uFEFF' + [headers.map(escape).join(','), ...bodyRows.map((r) => r.map(escape).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `report-${reportType}-${getTodayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('تم تصدير التقرير بصيغة CSV', 'success');
  };

  const exportCurrentPDF = async () => {
    let headers: string[] = [];
    let bodyRows: (string | number)[][] = [];
    const label = REPORT_TYPES.find((r) => r.id === reportType)?.label || reportType;

    if (reportType === 'orders') {
      headers = ['رقم الطلب', 'التاريخ', 'المنتج', 'الكمية', 'الإجمالي', 'المورد', 'التكلفة', 'الربح', 'الحالة'];
      bodyRows = filteredOrders.map((o) => {
        const cost = o.costPrice * o.quantity;
        return [
          `#${o.orderNo}`,
          o.date,
          o.product,
          o.quantity,
          formatCurrency(o.total),
          o.supplier || '-',
          formatCurrency(cost),
          formatCurrency(o.total - cost),
          o.status,
        ];
      });
    } else if (reportType === 'supplier') {
      headers = ['المورد', 'عدد الحركات', 'دائن الفترة', 'مدين الفترة', 'الخصم', 'الرصيد المتبقي الحالي'];
      bodyRows = supplierSummaryRows.map((s) => [
        s.name,
        s.opsCount,
        formatCurrency(s.periodCredit),
        formatCurrency(s.periodDebit),
        formatCurrency(s.periodDiscount),
        formatCurrency(s.currentRemaining),
      ]);
    } else if (reportType === 'payments') {
      headers = ['رقم السند', 'التاريخ', 'رقم الطلب', 'المورد', 'مدين', 'الخصم', 'طريقة الدفع'];
      bodyRows = filteredPayments.map((p) => [
        p.voucherNo,
        p.date,
        p.orderNo || '-',
        p.supplier,
        formatCurrency(p.debit),
        formatCurrency(p.discount),
        p.paymentMethod,
      ]);
    } else if (reportType === 'products') {
      headers = ['المنتج', 'عدد البنود', 'إجمالي الكمية', 'إجمالي المبيعات', 'إجمالي التكلفة', 'صافي الربح'];
      bodyRows = productAggregates.map((p) => [
        p.product,
        p.ordersCount,
        p.qty,
        formatCurrency(p.totalSales),
        formatCurrency(p.totalCost),
        formatCurrency(p.profit),
      ]);
    } else if (reportType === 'returns') {
      headers = ['رقم الطلب', 'التاريخ', 'سبب المرتجع', 'طريقة الشحن', 'سعر الشحن', 'على المورد', 'على الصندوق'];
      bodyRows = filteredReturns.map((r) => [
        `#${r.orderNo}`,
        r.date,
        r.reason,
        r.shippingMethod,
        formatCurrency(r.returnShippingPrice),
        formatCurrency(r.supplierAmount),
        formatCurrency(r.cashboxRemaining),
      ]);
    } else {
      headers = ['رقم الطلب', 'التاريخ', 'سبب التعديل', 'طريقة الشحن', 'سعر الشحن', 'على المورد', 'على الصندوق'];
      bodyRows = filteredModifications.map((m) => [
        `#${m.orderNo}`,
        m.date,
        m.reason,
        m.shippingMethod,
        formatCurrency(m.shippingPrice),
        formatCurrency(m.supplierAmount),
        formatCurrency(m.cashboxRemaining),
      ]);
    }

    try {
      await exportTableToArabicPdf({
        filename: `تقرير_${label}_${getTodayISO()}`,
        title: `تقرير: ${label}`,
        subtitle:
          fromDate || toDate
            ? `الفترة: من ${fromDate || 'البداية'} إلى ${toDate || 'اليوم'}`
            : 'كامل الفترة المسجلة',
        summaryCards: [
          { label: 'إجمالي المبيعات', value: formatCurrency(summaryKPIs.totalSales) },
          { label: 'إجمالي التكلفة', value: formatCurrency(summaryKPIs.totalCost) },
          { label: 'الأرباح التقديرية', value: formatCurrency(summaryKPIs.netProfit) },
          { label: 'رصيد الصندوق', value: formatCurrency(summaryKPIs.cashboxBalance) },
        ],
        headers,
        rows: bodyRows,
      });
      onNotify('تم تصدير التقرير بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Financial Summary KPIs */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">التقارير</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              ملخص مالي شامل وتفاصيل العمليات مع التصفية بالتاريخ ونوع التقرير
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void exportCurrentPDF()}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <FileDown className="w-4 h-4" />
              <span>تصدير PDF</span>
            </button>
            <button
              type="button"
              onClick={exportCurrentCSV}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>تصدير CSV</span>
            </button>
          </div>
        </div>

        {/* 5 Core Financial KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الطلبات (المبيعات)</p>
            <p className="text-lg font-bold font-num text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(summaryKPIs.totalSales)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي التكلفة</p>
            <p className="text-lg font-bold font-num text-slate-700 dark:text-slate-200 mt-1">
              {formatCurrency(summaryKPIs.totalCost)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
            <p className="text-xs text-emerald-700 dark:text-emerald-400">الأرباح التقديرية</p>
            <p className="text-lg font-bold font-num text-emerald-800 dark:text-emerald-300 mt-1">
              {formatCurrency(summaryKPIs.netProfit)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50">
            <p className="text-xs text-rose-700 dark:text-rose-400">الرصيد المتبقي للموردين</p>
            <p className="text-lg font-bold font-num text-rose-800 dark:text-rose-300 mt-1">
              {formatCurrency(summaryKPIs.totalSuppliersRemaining)}
            </p>
          </div>
          <div className="col-span-2 md:col-span-1 p-3.5 rounded-xl bg-teal-700 text-white">
            <p className="text-xs text-teal-100">رصيد الصندوق</p>
            <p className="text-lg font-bold font-num mt-1">
              {formatCurrency(summaryKPIs.cashboxBalance)}
            </p>
          </div>
        </div>
      </section>

      {/* Filters: Date Range + Report Type */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> من تاريخ
              </span>
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              <span className="inline-flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5" /> إلى تاريخ
              </span>
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
            />
          </div>

          <div className="flex items-end gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => applyPreset('all')}
              className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => applyPreset('today')}
              className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              اليوم
            </button>
            <button
              type="button"
              onClick={() => applyPreset('week')}
              className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              7 أيام
            </button>
            <button
              type="button"
              onClick={() => applyPreset('month')}
              className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              هذا الشهر
            </button>
          </div>
        </div>

        {/* Report Type Segmented Selector */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
            {REPORT_TYPES.map((rt) => (
              <button
                key={rt.id}
                type="button"
                onClick={() => setReportType(rt.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  reportType === rt.id
                    ? 'bg-white dark:bg-slate-700 text-teal-800 dark:text-teal-300 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {rt.label}
              </button>
            ))}
          </div>

          {reportType === 'supplier' && (
            <select
              value={selectedSupplier}
              onChange={(e) => setSelectedSupplier(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">جميع الموردين</option>
              {state.suppliers.map((s) => (
                <option key={s.id} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          )}

          {reportType === 'orders' && (
            <select
              value={selectedOrderStatus}
              onChange={(e) => setSelectedOrderStatus(e.target.value)}
              className="h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100"
            >
              <option value="ALL">جميع حالات الطلبات</option>
              {ORDER_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          )}
        </div>
      </section>

      {/* Report Data Table */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            تفاصيل تقرير: {REPORT_TYPES.find((r) => r.id === reportType)?.label}
          </h3>
        </div>

        <div className="overflow-x-auto thin-scroll">
          {reportType === 'orders' && (
            <table className="w-full text-right border-collapse min-w-[780px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">رقم الطلب</th>
                  <th className="py-2.5 px-3">التاريخ</th>
                  <th className="py-2.5 px-3">المنتج</th>
                  <th className="py-2.5 px-3">الكمية</th>
                  <th className="py-2.5 px-3">الإجمالي</th>
                  <th className="py-2.5 px-3">المورد</th>
                  <th className="py-2.5 px-3">التكلفة</th>
                  <th className="py-2.5 px-3">الربح</th>
                  <th className="py-2.5 px-3">الحالة</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا توجد طلبات ضمن الفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((o) => {
                    const cost = o.costPrice * o.quantity;
                    const profit = o.total - cost;
                    return (
                      <tr key={o.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">#{o.orderNo}</td>
                        <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400">{o.date}</td>
                        <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{o.product}</td>
                        <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{o.quantity}</td>
                        <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">{formatCurrency(o.total)}</td>
                        <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400">{o.supplier}</td>
                        <td className="py-3 px-3 font-num text-slate-700 dark:text-slate-300">{formatCurrency(cost)}</td>
                        <td className="py-3 px-3 font-num font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(profit)}
                        </td>
                        <td className="py-3 px-3 text-xs">{renderStatusText(o.status)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          )}

          {reportType === 'supplier' && (
            <table className="w-full text-right border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">المورد</th>
                  <th className="py-2.5 px-3">عدد الحركات</th>
                  <th className="py-2.5 px-3">دائن الفترة</th>
                  <th className="py-2.5 px-3">مدين الفترة</th>
                  <th className="py-2.5 px-3">الخصم</th>
                  <th className="py-2.5 px-3">الرصيد المتبقي الحالي</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {supplierSummaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا يوجد موردون لعرضهم.
                    </td>
                  </tr>
                ) : (
                  supplierSummaryRows.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-slate-100">{s.name}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{s.opsCount}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{formatCurrency(s.periodCredit)}</td>
                      <td className="py-3 px-3 font-num text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(s.periodDebit)}
                      </td>
                      <td className="py-3 px-3 font-num text-sky-700 dark:text-sky-400">
                        {formatCurrency(s.periodDiscount)}
                      </td>
                      <td className="py-3 px-3 font-num font-bold text-rose-700 dark:text-rose-400">
                        {formatCurrency(s.currentRemaining)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportType === 'payments' && (
            <table className="w-full text-right border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">رقم السند</th>
                  <th className="py-2.5 px-3">التاريخ</th>
                  <th className="py-2.5 px-3">رقم الطلب</th>
                  <th className="py-2.5 px-3">المورد</th>
                  <th className="py-2.5 px-3">مدين</th>
                  <th className="py-2.5 px-3">الخصم</th>
                  <th className="py-2.5 px-3">طريقة الدفع</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredPayments.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا توجد عمليات سداد ضمن الفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  filteredPayments.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">{p.voucherNo}</td>
                      <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400">{p.date}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{p.orderNo || '-'}</td>
                      <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{p.supplier}</td>
                      <td className="py-3 px-3 font-num font-semibold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(p.debit)}
                      </td>
                      <td className="py-3 px-3 font-num text-sky-700 dark:text-sky-400">
                        {formatCurrency(p.discount)}
                      </td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{p.paymentMethod}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportType === 'products' && (
            <table className="w-full text-right border-collapse min-w-[660px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">المنتج</th>
                  <th className="py-2.5 px-3">عدد البنود</th>
                  <th className="py-2.5 px-3">إجمالي الكمية</th>
                  <th className="py-2.5 px-3">إجمالي المبيعات</th>
                  <th className="py-2.5 px-3">إجمالي التكلفة</th>
                  <th className="py-2.5 px-3">صافي الربح</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {productAggregates.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا توجد مبيعات منتجات ضمن الفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  productAggregates.map((prod) => (
                    <tr key={prod.product} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-semibold text-slate-900 dark:text-slate-100">{prod.product}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{prod.ordersCount}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{prod.qty}</td>
                      <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(prod.totalSales)}
                      </td>
                      <td className="py-3 px-3 font-num text-slate-700 dark:text-slate-300">
                        {formatCurrency(prod.totalCost)}
                      </td>
                      <td className="py-3 px-3 font-num font-bold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(prod.profit)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportType === 'returns' && (
            <table className="w-full text-right border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">رقم الطلب</th>
                  <th className="py-2.5 px-3">التاريخ</th>
                  <th className="py-2.5 px-3">سبب المرتجع</th>
                  <th className="py-2.5 px-3">طريقة الشحن</th>
                  <th className="py-2.5 px-3">سعر الشحن</th>
                  <th className="py-2.5 px-3">على المورد</th>
                  <th className="py-2.5 px-3">على الصندوق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredReturns.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا توجد مرتجعات ضمن الفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  filteredReturns.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">#{r.orderNo}</td>
                      <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400">{r.date}</td>
                      <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{r.reason}</td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{r.shippingMethod}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{formatCurrency(r.returnShippingPrice)}</td>
                      <td className="py-3 px-3 font-num text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(r.supplierAmount)}
                      </td>
                      <td className="py-3 px-3 font-num font-semibold text-rose-700 dark:text-rose-400">
                        {formatCurrency(r.cashboxRemaining)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {reportType === 'modifications' && (
            <table className="w-full text-right border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3">رقم الطلب</th>
                  <th className="py-2.5 px-3">التاريخ</th>
                  <th className="py-2.5 px-3">سبب التعديل</th>
                  <th className="py-2.5 px-3">طريقة الشحن</th>
                  <th className="py-2.5 px-3">سعر الشحن</th>
                  <th className="py-2.5 px-3">على المورد</th>
                  <th className="py-2.5 px-3">على الصندوق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredModifications.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-8 text-center text-slate-500 dark:text-slate-400">
                      لا توجد تعديلات ضمن الفترة المحددة.
                    </td>
                  </tr>
                ) : (
                  filteredModifications.map((m) => (
                    <tr key={m.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-num font-semibold text-slate-900 dark:text-slate-100">#{m.orderNo}</td>
                      <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400">{m.date}</td>
                      <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{m.reason}</td>
                      <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">{m.shippingMethod}</td>
                      <td className="py-3 px-3 font-num text-slate-800 dark:text-slate-200">{formatCurrency(m.shippingPrice)}</td>
                      <td className="py-3 px-3 font-num text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(m.supplierAmount)}
                      </td>
                      <td className="py-3 px-3 font-num font-semibold text-rose-700 dark:text-rose-400">
                        {formatCurrency(m.cashboxRemaining)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};

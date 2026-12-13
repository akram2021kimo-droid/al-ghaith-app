import React, { useState, useMemo } from 'react';
import {
  Wallet,
  ArrowDownLeft,
  ArrowUpRight,
  PlusCircle,
  Trash2,
  Check,
  FileDown,
  CreditCard,
  Layers,
  Search,
  CheckCircle2,
  Clock,
  Filter,
} from 'lucide-react';
import { AppState, ManualCashboxEntry } from '../types';
import { computeCashboxLedger, formatCurrency, getTodayISO } from '../store/useAppStore';
import { exportTableToArabicPdf } from '../utils/pdfExport';

interface CashboxSheetProps {
  state: AppState;
  onSetOpeningBalance: (amount: number) => void;
  onAddManualEntry: (entry: Omit<ManualCashboxEntry, 'id' | 'createdAt'>) => void;
  onDeleteManualEntry: (id: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
  onToggleCollected?: (orderNo: string, collected: boolean) => void;
}

const MANUAL_CATEGORIES = ['التحصيل', 'إيراد', 'مصروف', 'عهدة', 'تغذية صندوق', 'أخرى'];

function resolveOrderPaymentMethod(order: { paymentMethod?: string; notes?: string }): string {
  if (order.paymentMethod && order.paymentMethod.trim() !== '') {
    return order.paymentMethod.trim();
  }
  const n = (order.notes || '').toLowerCase();
  if (n.includes('تابي') || n.includes('tabby')) return 'تابي';
  if (n.includes('تمارا') || n.includes('tamara')) return 'تمارا';
  if (n.includes('مدى') || n.includes('mada')) return 'مدى';
  if (n.includes('أبل') || n.includes('apple')) return 'أبل باي';
  if (n.includes('فيزا') || n.includes('ماستركارد') || n.includes('visa') || n.includes('mastercard'))
    return 'فيزا / ماستركارد';
  if (n.includes('كاش') || n.includes('استلام') || n.includes('cod')) return 'الدفع عند الاستلام';
  if (n.includes('تحويل') || n.includes('bank')) return 'تحويل بنكي';
  return 'أخرى / غير محدد';
}

interface OrderPaymentGroup {
  orderNo: string;
  date: string;
  customerName: string;
  customerCity: string;
  paymentMethod: string;
  totalAmount: number;
  itemsCount: number;
  products: string[];
  collected: boolean;
  status: string;
}

export const CashboxSheet: React.FC<CashboxSheetProps> = ({
  state,
  onSetOpeningBalance,
  onAddManualEntry,
  onDeleteManualEntry,
  onRequestSecureDelete,
  onNotify,
  onToggleCollected,
}) => {
  const [openingInput, setOpeningInput] = useState<string>(String(state.openingCashBalance));
  const [entryType, setEntryType] = useState<'in' | 'out'>('in');
  const [entryDate, setEntryDate] = useState<string>(getTodayISO());
  const [category, setCategory] = useState<string>('التحصيل');
  const [amount, setAmount] = useState<string>('');
  const [reference, setReference] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  // Payment Intermediary Section State
  const [selectedGateway, setSelectedGateway] = useState<string>('الكل');
  const [gatewaySearch, setGatewaySearch] = useState<string>('');
  const [gatewayStatusFilter, setGatewayStatusFilter] = useState<'all' | 'collected' | 'pending'>('all');

  const ledger = useMemo(() => computeCashboxLedger(state), [state]);

  const handleUpdateOpening = (e: React.FormEvent) => {
    e.preventDefault();
    const val = Number(openingInput) || 0;
    onSetOpeningBalance(val);
    onNotify(`تم تحديث الرصيد الافتتاحي للصندوق إلى ${formatCurrency(val)}`, 'success');
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(amount) || 0;
    if (amt <= 0) {
      onNotify('يرجى إدخال مبلغ صحيح أكبر من صفر', 'error');
      return;
    }

    onAddManualEntry({
      date: entryDate || getTodayISO(),
      type: entryType,
      category,
      amount: amt,
      reference: reference.trim(),
      notes: notes.trim(),
    });

    onNotify(
      `تمت إضافة حركة ${entryType === 'in' ? 'داخل' : 'خارج'} بقيمة ${formatCurrency(amt)} إلى الصندوق`,
      'success'
    );
    setAmount('');
    setReference('');
    setNotes('');
  };

  const handleExportPdf = async () => {
    try {
      await exportTableToArabicPdf({
        filename: `حركة_الصندوق_${getTodayISO()}`,
        title: 'كشف حركة الصندوق التراكمية',
        subtitle: `إجمالي الحركات: ${ledger.rows.length}`,
        summaryCards: [
          { label: 'الرصيد الافتتاحي', value: formatCurrency(state.openingCashBalance) },
          { label: 'إجمالي الداخل', value: formatCurrency(ledger.totalIn) },
          { label: 'إجمالي الخارج', value: formatCurrency(ledger.totalOut) },
          { label: 'الرصيد الحالي', value: formatCurrency(ledger.currentBalance) },
        ],
        headers: ['التاريخ', 'المصدر', 'البيان', 'المرجع', 'داخل', 'خارج', 'الرصيد'],
        rows: ledger.rows.map((r) => [
          r.date,
          r.source,
          r.description,
          r.reference || '-',
          r.cashIn > 0 ? formatCurrency(r.cashIn) : '0',
          r.cashOut > 0 ? formatCurrency(r.cashOut) : '0',
          formatCurrency(r.balance),
        ]),
        footerRow: [
          'الإجمالي',
          '',
          '',
          '',
          formatCurrency(ledger.totalIn),
          formatCurrency(ledger.totalOut),
          formatCurrency(ledger.currentBalance),
        ],
      });
      onNotify('تم تصدير كشف الصندوق بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  // Group orders by orderNo for payment gateways
  const groupedOrders = useMemo<OrderPaymentGroup[]>(() => {
    const map = new Map<string, OrderPaymentGroup>();
    for (const o of state.orders) {
      const pm = resolveOrderPaymentMethod(o);
      const existing = map.get(o.orderNo);
      if (existing) {
        existing.totalAmount += o.total;
        existing.itemsCount += 1;
        if (o.product && !existing.products.includes(o.product)) {
          existing.products.push(o.product);
        }
        if (o.customerName && !existing.customerName) existing.customerName = o.customerName;
        if (o.customerCity && !existing.customerCity) existing.customerCity = o.customerCity;
        existing.collected = existing.collected && o.collectedToCashbox;
      } else {
        map.set(o.orderNo, {
          orderNo: o.orderNo,
          date: o.date,
          customerName: o.customerName || '',
          customerCity: o.customerCity || '',
          paymentMethod: pm,
          totalAmount: o.total,
          itemsCount: 1,
          products: o.product ? [o.product] : [],
          collected: o.collectedToCashbox,
          status: o.status,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
  }, [state.orders]);

  // Detected Gateways for chips
  const detectedGateways = useMemo(() => {
    const defaultList = [
      'الكل',
      'تابي',
      'تمارا',
      'مدى',
      'أبل باي',
      'فيزا / ماستركارد',
      'الدفع عند الاستلام',
      'تحويل بنكي',
    ];
    const customSet = new Set<string>();
    for (const ord of groupedOrders) {
      if (ord.paymentMethod && !defaultList.includes(ord.paymentMethod)) {
        customSet.add(ord.paymentMethod);
      }
    }
    return [...defaultList, ...Array.from(customSet)];
  }, [groupedOrders]);

  // Summary per gateway for chip badges
  const gatewayBreakdown = useMemo(() => {
    const map = new Map<string, { total: number; count: number; pending: number }>();
    for (const ord of groupedOrders) {
      const pm = ord.paymentMethod;
      const cur = map.get(pm) || { total: 0, count: 0, pending: 0 };
      cur.total += ord.totalAmount;
      cur.count += 1;
      if (!ord.collected) {
        cur.pending += ord.totalAmount;
      }
      map.set(pm, cur);
    }
    return map;
  }, [groupedOrders]);

  // Filtered orders according to selection, search query, and status
  const filteredGatewayOrders = useMemo(() => {
    return groupedOrders.filter((ord) => {
      let matchesGateway = true;
      if (selectedGateway !== 'الكل') {
        matchesGateway =
          ord.paymentMethod.toLowerCase() === selectedGateway.toLowerCase() ||
          ord.paymentMethod.toLowerCase().includes(selectedGateway.toLowerCase());
      }
      const q = gatewaySearch.trim().toLowerCase();
      let matchesSearch = true;
      if (q) {
        matchesSearch =
          ord.paymentMethod.toLowerCase().includes(q) ||
          ord.orderNo.toLowerCase().includes(q) ||
          ord.customerName.toLowerCase().includes(q) ||
          ord.customerCity.toLowerCase().includes(q) ||
          ord.products.some((p) => p.toLowerCase().includes(q));
      }
      let matchesStatus = true;
      if (gatewayStatusFilter === 'collected') {
        matchesStatus = ord.collected;
      } else if (gatewayStatusFilter === 'pending') {
        matchesStatus = !ord.collected;
      }
      return matchesGateway && matchesSearch && matchesStatus;
    });
  }, [groupedOrders, selectedGateway, gatewaySearch, gatewayStatusFilter]);

  // Stats for the current gateway selection
  const gatewayStats = useMemo(() => {
    let totalSales = 0;
    let collectedSales = 0;
    let pendingSales = 0;
    for (const ord of filteredGatewayOrders) {
      totalSales += ord.totalAmount;
      if (ord.collected) {
        collectedSales += ord.totalAmount;
      } else {
        pendingSales += ord.totalAmount;
      }
    }
    return {
      totalSales,
      collectedSales,
      pendingSales,
      ordersCount: filteredGatewayOrders.length,
      collectionRatio: totalSales > 0 ? Math.round((collectedSales / totalSales) * 100) : 0,
    };
  }, [filteredGatewayOrders]);

  const handleExportGatewayPdf = async () => {
    try {
      const titleName = selectedGateway === 'الكل' ? 'كافة طرق الدفع والوسطاء' : selectedGateway;
      await exportTableToArabicPdf({
        filename: `كشف_وسيط_الدفع_${selectedGateway}_${getTodayISO()}`,
        title: `كشف مبالغ ومبيعات وسيط الدفع (${titleName})`,
        subtitle: `عدد الطلبات: ${filteredGatewayOrders.length} · إجمالي المبالغ: ${formatCurrency(
          gatewayStats.totalSales
        )}`,
        summaryCards: [
          { label: 'إجمالي المبيعات', value: formatCurrency(gatewayStats.totalSales) },
          { label: 'محصل بالصندوق', value: formatCurrency(gatewayStats.collectedSales) },
          { label: 'معلق / قيد التحصيل', value: formatCurrency(gatewayStats.pendingSales) },
          { label: 'عدد الطلبات', value: String(gatewayStats.ordersCount) },
        ],
        headers: [
          'رقم الطلب',
          'التاريخ',
          'طريقة الدفع / الوسيط',
          'العميل والمدينة',
          'المبلغ',
          'الحالة',
          'التحصيل بالصندوق',
        ],
        rows: filteredGatewayOrders.map((o) => [
          `#${o.orderNo}`,
          o.date,
          o.paymentMethod,
          o.customerName ? `${o.customerName} (${o.customerCity || '-'})` : '-',
          formatCurrency(o.totalAmount),
          o.status,
          o.collected ? 'محصّل بالصندوق' : 'معلق / غير محصّل',
        ]),
        footerRow: [
          'الإجمالي',
          '',
          '',
          '',
          formatCurrency(gatewayStats.totalSales),
          '',
          `المحصل: ${formatCurrency(gatewayStats.collectedSales)}`,
        ],
      });
      onNotify('تم تصدير كشف وسيط الدفع بصيغة PDF', 'success');
    } catch {
      onNotify('تعذر تصدير ملف PDF حالياً', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Cashbox KPI Summary & Opening Balance */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 dark:text-slate-100">الصندوق</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              تُرحَّل إليه تلقائياً التحصيلات والسداد والمبالغ المتبقية من التعديلات والمرتجعات
            </p>
          </div>

          <form onSubmit={handleUpdateOpening} className="flex items-end gap-2">
            <div>
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                الرصيد الافتتاحي
              </label>
              <input
                type="number"
                step="any"
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                className="w-36 h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
              />
            </div>
            <button
              type="submit"
              className="h-10 px-3.5 rounded-xl bg-slate-900 dark:bg-slate-700 hover:bg-slate-800 dark:hover:bg-slate-600 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Check className="w-3.5 h-3.5" />
              <span>تحديث</span>
            </button>
          </form>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
            <p className="text-xs text-slate-500 dark:text-slate-400">الرصيد الافتتاحي</p>
            <p className="text-lg font-bold font-num text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(state.openingCashBalance)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
            <p className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
              <ArrowDownLeft className="w-3.5 h-3.5" /> إجمالي الداخل
            </p>
            <p className="text-lg font-bold font-num text-emerald-800 dark:text-emerald-300 mt-1">
              {formatCurrency(ledger.totalIn)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/70 dark:border-rose-900/50">
            <p className="text-xs text-rose-700 dark:text-rose-400 inline-flex items-center gap-1">
              <ArrowUpRight className="w-3.5 h-3.5" /> إجمالي الخارج
            </p>
            <p className="text-lg font-bold font-num text-rose-800 dark:text-rose-300 mt-1">
              {formatCurrency(ledger.totalOut)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-teal-700 text-white">
            <p className="text-xs text-teal-100 inline-flex items-center gap-1">
              <Wallet className="w-3.5 h-3.5" /> الرصيد التراكمي الحالي
            </p>
            <p className="text-xl font-bold font-num mt-1">
              {formatCurrency(ledger.currentBalance)}
            </p>
          </div>
        </div>
      </section>

      {/* DEDICATED SECTION: Payment Gateways & Intermediaries (تابي، تمارا، مدى، الخ) */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="p-4 md:p-5 border-b border-slate-200 dark:border-slate-800 bg-gradient-to-r from-slate-50 via-white to-teal-50/30 dark:from-slate-900 dark:via-slate-900 dark:to-teal-950/30 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-teal-700/10 dark:bg-teal-500/15 border border-teal-700/20 dark:border-teal-500/30 text-teal-700 dark:text-teal-400 flex items-center justify-center">
                <CreditCard className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                  متابعة طرق الدفع والوسطاء (تابي، تمارا، مدى، وغيرها)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  اختر الوسيط لمطابقة مبالغ المبيعات، ما تم تحصيله في الصندوق، والمبالغ المعلقة
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleExportGatewayPdf()}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-teal-600/30 dark:border-teal-700/50 bg-teal-50 dark:bg-teal-950/40 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-900 dark:text-teal-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>تصدير كشف الوسيط PDF</span>
              </button>
            </div>
          </div>

          {/* Quick Intermediary Selector Chips */}
          <div className="space-y-2 pt-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1.5">
                <Filter className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                اختر الوسيط / طريقة الدفع:
              </span>
              {selectedGateway !== 'الكل' && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedGateway('الكل');
                    setGatewaySearch('');
                  }}
                  className="text-xs text-teal-700 dark:text-teal-400 hover:underline font-medium"
                >
                  إعادة ضبط على الكل
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {detectedGateways.map((gw) => {
                const isSelected = selectedGateway.toLowerCase() === gw.toLowerCase();
                const bInfo = gatewayBreakdown.get(gw);
                const hasOrders = Boolean(bInfo && bInfo.count > 0);

                return (
                  <button
                    key={gw}
                    type="button"
                    onClick={() => {
                      setSelectedGateway(gw);
                    }}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-2 transition-all border ${
                      isSelected
                        ? 'bg-teal-700 border-teal-700 text-white shadow-sm'
                        : hasOrders
                        ? 'bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                        : 'bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200/70 dark:border-slate-800'
                    }`}
                  >
                    <span>{gw}</span>
                    {gw !== 'الكل' && bInfo && bInfo.count > 0 && (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-num font-semibold ${
                          isSelected
                            ? 'bg-teal-800/80 text-teal-100'
                            : 'bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {formatCurrency(bInfo.total)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Search by custom gateway / customer / order + Status Filter */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 pt-2 border-t border-slate-200/70 dark:border-slate-800">
            <div className="relative">
              <input
                type="text"
                value={gatewaySearch}
                onChange={(e) => setGatewaySearch(e.target.value)}
                placeholder="ابحث باسم الوسيط أو العميل أو رقم الطلب..."
                className="w-full h-10 pr-3 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-teal-600 focus:outline-none text-xs"
              />
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl h-10">
              <button
                type="button"
                onClick={() => setGatewayStatusFilter('all')}
                className={`flex-1 h-full rounded-lg text-xs font-semibold transition-colors ${
                  gatewayStatusFilter === 'all'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                الكل
              </button>
              <button
                type="button"
                onClick={() => setGatewayStatusFilter('collected')}
                className={`flex-1 h-full rounded-lg text-xs font-semibold transition-colors ${
                  gatewayStatusFilter === 'collected'
                    ? 'bg-emerald-700 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                محصّل بالصندوق
              </button>
              <button
                type="button"
                onClick={() => setGatewayStatusFilter('pending')}
                className={`flex-1 h-full rounded-lg text-xs font-semibold transition-colors ${
                  gatewayStatusFilter === 'pending'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                معلق قيد التحصيل
              </button>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-end font-num">
              عرض {filteredGatewayOrders.length} طلب عبر{' '}
              <strong className="text-slate-800 dark:text-slate-200 mx-1">«{selectedGateway}»</strong>
            </div>
          </div>
        </div>

        {/* Selected Gateway Metric Cards */}
        <div className="p-4 md:p-5 bg-white dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
              <p className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                <CreditCard className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" /> إجمالي مبيعات الوسيط
              </p>
              <p className="text-lg font-bold font-num text-slate-900 dark:text-slate-100 mt-1">
                {formatCurrency(gatewayStats.totalSales)}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50">
              <p className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> محصّل بالصندوق
              </p>
              <p className="text-lg font-bold font-num text-emerald-800 dark:text-emerald-300 mt-1">
                {formatCurrency(gatewayStats.collectedSales)}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/50">
              <p className="text-xs text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> معلق / قيد التحصيل
              </p>
              <p className="text-lg font-bold font-num text-amber-800 dark:text-amber-300 mt-1">
                {formatCurrency(gatewayStats.pendingSales)}
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-teal-50/60 dark:bg-teal-950/30 border border-teal-200/70 dark:border-teal-900/50">
              <p className="text-xs text-teal-700 dark:text-teal-400 inline-flex items-center gap-1">
                <Layers className="w-3.5 h-3.5" /> عدد الطلبات · نسبة التحصيل
              </p>
              <p className="text-lg font-bold font-num text-teal-900 dark:text-teal-200 mt-1">
                {gatewayStats.ordersCount} طلب{' '}
                <span className="text-xs font-medium text-teal-700 dark:text-teal-400">
                  ({gatewayStats.collectionRatio}%)
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Gateway Orders Ledger Table */}
        <div className="overflow-x-auto thin-scroll">
          {filteredGatewayOrders.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد طلبات مطابقة للوسيط «{selectedGateway}» وفق الفلاتر المحددة.
            </div>
          ) : (
            <table className="w-full text-right border-collapse min-w-[860px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-2.5 px-3.5 whitespace-nowrap">رقم الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                  <th className="py-2.5 px-3 min-w-[150px]">العميل والمدينة</th>
                  <th className="py-2.5 px-3 min-w-[180px]">المنتجات</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">طريقة الدفع / الوسيط</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">المبلغ</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">حالة الطلب</th>
                  <th className="py-2.5 px-3 whitespace-nowrap text-center">التحصيل للصندوق</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {filteredGatewayOrders.map((ord) => (
                  <tr key={ord.orderNo} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-3.5 font-num font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      #{ord.orderNo}
                    </td>
                    <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {ord.date}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-700 dark:text-slate-300">
                      {ord.customerName ? (
                        <div>
                          <span className="font-medium text-slate-900 dark:text-slate-100">{ord.customerName}</span>
                          {ord.customerCity && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400 block">
                              {ord.customerCity}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500">-</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-xs text-slate-600 dark:text-slate-400 max-w-[220px] truncate">
                      {ord.products.join('، ')} ({ord.itemsCount})
                    </td>
                    <td className="py-3 px-3 text-xs font-medium whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 font-semibold text-[11px]">
                        {ord.paymentMethod}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-num font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {formatCurrency(ord.totalAmount)}
                    </td>
                    <td className="py-3 px-3 text-xs whitespace-nowrap">
                      <span className="px-2 py-0.5 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {ord.status}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-center whitespace-nowrap">
                      {onToggleCollected ? (
                        <button
                          type="button"
                          onClick={() => {
                            onToggleCollected(ord.orderNo, !ord.collected);
                            onNotify(
                              !ord.collected
                                ? `تم ترحيل تحصيل طلب #${ord.orderNo} (${ord.paymentMethod}) إلى الصندوق`
                                : `تم إلغاء تحصيل طلب #${ord.orderNo} من الصندوق`,
                              'info'
                            );
                          }}
                          className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                            ord.collected
                              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 border border-emerald-200 dark:border-emerald-800/60'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 border border-amber-200 dark:border-amber-800/60'
                          }`}
                        >
                          {ord.collected ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>محصّل بالصندوق</span>
                            </>
                          ) : (
                            <>
                              <Clock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                              <span>تحصيل للصندوق</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <span
                          className={`text-xs font-medium ${
                            ord.collected ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                          }`}
                        >
                          {ord.collected ? 'محصّل' : 'معلق'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Manual Movement Entry */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <PlusCircle className="w-4 h-4 text-teal-700 dark:text-teal-400" />
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">إضافة حركة صندوق يدوية</h3>
        </div>

        <form onSubmit={handleAddManual} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">نوع الحركة</label>
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl h-11">
              <button
                type="button"
                onClick={() => setEntryType('in')}
                className={`rounded-lg text-xs font-semibold transition-colors ${
                  entryType === 'in'
                    ? 'bg-emerald-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                داخل
              </button>
              <button
                type="button"
                onClick={() => setEntryType('out')}
                className={`rounded-lg text-xs font-semibold transition-colors ${
                  entryType === 'out'
                    ? 'bg-rose-700 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                خارج
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">التاريخ</label>
            <input
              type="date"
              required
              value={entryDate}
              onChange={(e) => setEntryDate(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">التصنيف</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm"
            >
              {MANUAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">المبلغ *</label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">المرجع</label>
            <input
              type="text"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="رقم مرجعي..."
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              className="w-full h-11 px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              إضافة حركة
            </button>
          </div>

          <div className="sm:col-span-2 lg:col-span-6">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="بيان / ملاحظات الحركة اليدوية..."
              className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm"
            />
          </div>
        </form>
      </section>

      {/* Cashbox Cumulative Ledger Table */}
      <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            حركة الصندوق التراكمية ({ledger.rows.length} حركة)
          </h3>
          <button
            type="button"
            onClick={() => void handleExportPdf()}
            className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <FileDown className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <span>تصدير الصندوق PDF</span>
          </button>
        </div>

        <div className="overflow-x-auto thin-scroll">
          <table className="w-full text-right border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-2.5 px-3 whitespace-nowrap">التاريخ</th>
                <th className="py-2.5 px-3 whitespace-nowrap">المصدر</th>
                <th className="py-2.5 px-3 min-w-[220px]">البيان</th>
                <th className="py-2.5 px-3 whitespace-nowrap">المرجع</th>
                <th className="py-2.5 px-3 whitespace-nowrap">داخل</th>
                <th className="py-2.5 px-3 whitespace-nowrap">خارج</th>
                <th className="py-2.5 px-3 whitespace-nowrap">الرصيد التراكمي</th>
                <th className="py-2.5 px-3 w-12"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
              <tr className="bg-slate-50/50 dark:bg-slate-800/40">
                <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400">-</td>
                <td className="py-2.5 px-3 text-xs font-medium text-slate-600 dark:text-slate-300">افتتاحي</td>
                <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">الرصيد الافتتاحي للصندوق</td>
                <td className="py-2.5 px-3 text-xs text-slate-500 dark:text-slate-400">-</td>
                <td className="py-2.5 px-3 font-num text-slate-500 dark:text-slate-400">-</td>
                <td className="py-2.5 px-3 font-num text-slate-500 dark:text-slate-400">-</td>
                <td className="py-2.5 px-3 font-num font-bold text-slate-900 dark:text-slate-100">
                  {formatCurrency(state.openingCashBalance)}
                </td>
                <td></td>
              </tr>

              {ledger.rows.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                    {row.date}
                  </td>
                  <td className="py-3 px-3 text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {row.source}
                  </td>
                  <td className="py-3 px-3 text-slate-800 dark:text-slate-200">{row.description}</td>
                  <td className="py-3 px-3 font-num text-xs text-slate-600 dark:text-slate-400">{row.reference}</td>
                  <td className="py-3 px-3 font-num font-semibold text-emerald-700 dark:text-emerald-400">
                    {row.cashIn > 0 ? formatCurrency(row.cashIn) : '0'}
                  </td>
                  <td className="py-3 px-3 font-num font-semibold text-rose-700 dark:text-rose-400">
                    {row.cashOut > 0 ? formatCurrency(row.cashOut) : '0'}
                  </td>
                  <td className="py-3 px-3 font-num font-bold text-slate-900 dark:text-slate-100">
                    {formatCurrency(row.balance)}
                  </td>
                  <td className="py-3 px-3 text-center">
                    {row.isManual && row.manualId ? (
                      <button
                        type="button"
                        onClick={() => {
                          onRequestSecureDelete(
                            'حذف حركة الصندوق',
                            `الحركة اليدوية (${row.description || 'صندوق'}) بقيمة ${formatCurrency(row.cashIn || row.cashOut)}`,
                            () => {
                              onDeleteManualEntry(row.manualId!);
                              onNotify('تم حذف الحركة اليدوية من الصندوق', 'info');
                            }
                          );
                        }}
                        title="حذف الحركة اليدوية"
                        className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

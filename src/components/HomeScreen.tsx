import React from 'react';
import {
  ShoppingBag,
  Users,
  Receipt,
  FileEdit,
  RotateCcw,
  Wallet,
  BarChart3,
  ArrowRight,
  Building2,
} from 'lucide-react';
import { SheetId, AppState } from '../types';
import { computeCashboxLedger, formatCurrency } from '../store/useAppStore';
import { StoreBranding } from '../utils/storeBranding';

interface HomeScreenProps {
  state: AppState;
  branding: StoreBranding;
  onSelectSheet: (sheetId: SheetId) => void;
  onOpenShippingModal: () => void;
  onOpenSettings: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  state,
  branding,
  onSelectSheet,
}) => {
  const cashboxSummary = computeCashboxLedger(state);
  const uniqueOrdersCount = new Set(state.orders.map((o) => o.orderNo)).size;

  const displayStoreName = branding.storeName.trim() || 'حسابات سلة';
  const displayLogoSrc =
    branding.storeLogoDataUrl || './assets/aistudio/1797279441877_42a7c9d0.jpg';

  const modules = [
    {
      id: 'orders' as SheetId,
      title: 'الطلبات',
      description: 'إضافة ومتابعة الطلبات، استيراد سلة، وحركات الشحن',
      icon: ShoppingBag,
      color: 'bg-teal-500 text-white',
      border: 'border-teal-200 dark:border-teal-800/70 hover:border-teal-500 dark:hover:border-teal-500',
      bgLight: 'bg-teal-50/60 dark:bg-slate-900/90',
      count: `${uniqueOrdersCount} طلب`,
    },
    {
      id: 'suppliers' as SheetId,
      title: 'الموردون',
      description: 'إدارة الموردين وحساباتهم وشركات الشحن',
      icon: Users,
      color: 'bg-sky-500 text-white',
      border: 'border-sky-200 dark:border-sky-800/70 hover:border-sky-500 dark:hover:border-sky-500',
      bgLight: 'bg-sky-50/60 dark:bg-slate-900/90',
      count: `${state.suppliers.length} مورد`,
    },
    {
      id: 'payments' as SheetId,
      title: 'السداد',
      description: 'سداد سندات الموردين وإرفاق المستندات',
      icon: Receipt,
      color: 'bg-indigo-500 text-white',
      border: 'border-indigo-200 dark:border-indigo-800/70 hover:border-indigo-500 dark:hover:border-indigo-500',
      bgLight: 'bg-indigo-50/60 dark:bg-slate-900/90',
      count: `${state.payments.length} سند`,
    },
    {
      id: 'cashbox' as SheetId,
      title: 'الصندوق',
      description: 'متابعة النقدية، الرصيد، الإيرادات والمصروفات',
      icon: Wallet,
      color: 'bg-emerald-600 text-white',
      border: 'border-emerald-200 dark:border-emerald-800/70 hover:border-emerald-500 dark:hover:border-emerald-500',
      bgLight: 'bg-emerald-50/60 dark:bg-slate-900/90',
      count: formatCurrency(cashboxSummary.currentBalance),
    },
    {
      id: 'modifications' as SheetId,
      title: 'تعديل الطلبات',
      description: 'إدارة تعديلات الطلبات وتكاليف الشحن والتسعير',
      icon: FileEdit,
      color: 'bg-amber-600 text-white',
      border: 'border-amber-200 dark:border-amber-800/70 hover:border-amber-500 dark:hover:border-amber-500',
      bgLight: 'bg-amber-50/60 dark:bg-slate-900/90',
      count: `${state.modifications.length} تعديل`,
    },
    {
      id: 'returns' as SheetId,
      title: 'المرتجعات',
      description: 'تسجيل ومتابعة مرتجعات الطلبات والمبالغ',
      icon: RotateCcw,
      color: 'bg-rose-600 text-white',
      border: 'border-rose-200 dark:border-rose-800/70 hover:border-rose-500 dark:hover:border-rose-500',
      bgLight: 'bg-rose-50/60 dark:bg-slate-900/90',
      count: `${state.returns.length} مرتجع`,
    },
    {
      id: 'reports' as SheetId,
      title: 'التقارير',
      description: 'التقارير المالية والمحاسبية الشاملة وتصدير PDF',
      icon: BarChart3,
      color: 'bg-violet-600 text-white',
      border: 'border-violet-200 dark:border-violet-800/70 hover:border-violet-500 dark:hover:border-violet-500',
      bgLight: 'bg-violet-50/60 dark:bg-slate-900/90',
      count: 'تحليل شامل',
    },
  ];

  return (
    <div className="space-y-6 max-w-6xl mx-auto py-2" dir="rtl">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-l from-teal-800 via-teal-700 to-teal-900 text-white p-6 md:p-8 shadow-xl">
        <div className="absolute -left-10 -bottom-10 w-48 h-48 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/15 backdrop-blur-md text-teal-100 text-xs font-semibold">
                <Building2 className="w-3.5 h-3.5" />
                <span>إدارة حسابات المتجر الإلكتروني</span>
              </span>
            </div>

            <div className="flex items-center gap-3.5 pt-0.5">
              <div className="shrink-0">
                <img
                  src={displayLogoSrc}
                  alt={displayStoreName}
                  className="w-14 h-14 md:w-16 md:h-16 rounded-2xl bg-white object-contain p-1 shadow-md border border-white/30"
                />
              </div>
              <h1 className="text-2xl sm:text-3xl md:text-4xl font-bold font-display tracking-tight truncate">
                {displayStoreName}
              </h1>
            </div>

            <p className="text-teal-100/90 text-xs sm:text-sm max-w-xl leading-relaxed">
              اختر القسم المطلوب لإدارة الطلبات، الموردين، الحسابات، والتقارير بكل سهولة ودون اتصال.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 min-w-[140px]">
              <p className="text-teal-200 text-xs">رصيد الصندوق الحالي</p>
              <p className="text-xl font-bold font-num mt-0.5">
                {formatCurrency(cashboxSummary.currentBalance)}
              </p>
            </div>
            <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 min-w-[120px]">
              <p className="text-teal-200 text-xs">إجمالي الطلبات</p>
              <p className="text-xl font-bold font-num mt-0.5">{uniqueOrdersCount} طلب</p>
            </div>
          </div>
        </div>
      </div>

      {/* Modules Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
        {modules.map((mod) => {
          const Icon = mod.icon;
          return (
            <div
              key={mod.id}
              onClick={() => onSelectSheet(mod.id)}
              className={`group relative rounded-2xl border ${mod.border} ${mod.bgLight} p-5 shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between gap-4`}
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl ${mod.color} flex items-center justify-center shadow-md group-hover:scale-105 transition-transform`}
                >
                  <Icon className="w-6 h-6" />
                </div>
                <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-num font-semibold shadow-xs">
                  {mod.count}
                </span>
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 group-hover:text-teal-800 dark:group-hover:text-teal-300 transition-colors flex items-center justify-between">
                  <span>{mod.title}</span>
                  <ArrowRight className="w-4 h-4 text-slate-400 dark:text-slate-500 group-hover:text-teal-700 dark:group-hover:text-teal-400 group-hover:-translate-x-1 transition-all" />
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">{mod.description}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

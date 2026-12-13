import React, { useRef, useState } from 'react';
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
  Pencil,
  Check,
  ImagePlus,
  X,
} from 'lucide-react';
import { SheetId, AppState } from '../types';
import { computeCashboxLedger, formatCurrency } from '../store/useAppStore';
import {
  getStoreBranding,
  resizeLogoImageToDataUrl,
  saveStoreBranding,
  StoreBranding,
} from '../utils/storeBranding';

interface HomeScreenProps {
  state: AppState;
  onSelectSheet: (sheetId: SheetId) => void;
  onOpenShippingModal: () => void;
  onOpenSettings: () => void;
  onNotify?: (message: string, tone?: 'success' | 'error' | 'info') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  state,
  onSelectSheet,
  onNotify,
}) => {
  const cashboxSummary = computeCashboxLedger(state);
  const uniqueOrdersCount = new Set(state.orders.map((o) => o.orderNo)).size;

  const [branding, setBranding] = useState<StoreBranding>(() => getStoreBranding());
  const [storeNameInput, setStoreNameInput] = useState<string>(() => getStoreBranding().storeName);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const handleSaveStoreName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const updated = saveStoreBranding({ storeName: storeNameInput });
      setBranding(updated);
      setStoreNameInput(updated.storeName);
      onNotify?.(
        updated.storeName
          ? `تم اعتماد اسم المتجر "${updated.storeName}" بنجاح`
          : 'تم مسح اسم المتجر',
        updated.storeName ? 'success' : 'info'
      );
    } catch {
      onNotify?.('تعذر حفظ اسم المتجر في التخزين المحلي', 'error');
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onNotify?.('يرجى اختيار ملف صورة صالح لشعار المتجر', 'error');
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await resizeLogoImageToDataUrl(file);
      const updated = saveStoreBranding({ storeLogoDataUrl: dataUrl });
      setBranding(updated);
      onNotify?.('تم حفظ شعار المتجر بنجاح وسيظهر في تقارير PDF', 'success');
    } catch {
      onNotify?.('تعذر حفظ شعار المتجر، جرّب صورة أصغر حجماً', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleRemoveLogo = () => {
    try {
      const updated = saveStoreBranding({ storeLogoDataUrl: '' });
      setBranding(updated);
      onNotify?.('تمت إزالة شعار المتجر', 'info');
    } catch {
      onNotify?.('تعذر تحديث الشعار محلياً', 'error');
    }
  };

  const isStoreNameDirty = storeNameInput.trim() !== branding.storeName;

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
                <span>نظام الغيث المحاسبي</span>
              </span>
              {branding.storeName && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-400/20 border border-emerald-300/30 text-white text-xs font-bold">
                  {branding.storeName}
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {branding.storeLogoDataUrl && (
                <div className="relative shrink-0">
                  <img
                    src={branding.storeLogoDataUrl}
                    alt={branding.storeName || 'شعار المتجر'}
                    className="w-12 h-12 md:w-14 md:h-14 rounded-2xl bg-white object-contain p-1 shadow-md border border-white/30"
                  />
                  <button
                    type="button"
                    onClick={handleRemoveLogo}
                    title="إزالة الشعار"
                    aria-label="إزالة شعار المتجر"
                    className="absolute -top-1.5 -left-1.5 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
              <h1 className="text-xl sm:text-2xl md:text-3xl font-bold font-display tracking-tight">
                اداره حسابات المتجر الإلكتروني
              </h1>
            </div>

            {/* Store Name Input & Store Logo Upload directly below the title */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <form
                onSubmit={handleSaveStoreName}
                className="flex items-center gap-1.5 bg-white/15 backdrop-blur-md border border-white/25 rounded-xl px-2.5 py-1.5 w-full sm:w-auto sm:min-w-[260px] focus-within:bg-white/20 focus-within:border-white/50 transition-colors"
              >
                <Pencil className="w-4 h-4 text-teal-100 shrink-0" />
                <input
                  type="text"
                  value={storeNameInput}
                  onChange={(e) => setStoreNameInput(e.target.value)}
                  placeholder="اكتب اسم متجرك..."
                  aria-label="اسم المتجر"
                  maxLength={80}
                  className="bg-transparent text-white placeholder:text-teal-100/75 text-xs sm:text-sm font-semibold focus:outline-none flex-1 min-w-0"
                />
                <button
                  type="submit"
                  title="اعتماد اسم المتجر"
                  className={`min-h-[30px] px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-colors shrink-0 ${
                    isStoreNameDirty || !branding.storeName
                      ? 'bg-white text-teal-900 hover:bg-teal-50 shadow-xs'
                      : 'bg-emerald-500/30 text-white hover:bg-emerald-500/45 border border-emerald-300/30'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{isStoreNameDirty || !branding.storeName ? 'اعتماد' : 'معتمد'}</span>
                </button>
              </form>

              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleLogoFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingLogo}
                onClick={() => logoInputRef.current?.click()}
                className="min-h-[42px] px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 shrink-0"
              >
                <ImagePlus className="w-4 h-4 text-teal-100 shrink-0" />
                <span>{uploadingLogo ? 'جاري الرفع...' : 'رفع شعار المتجر'}</span>
              </button>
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

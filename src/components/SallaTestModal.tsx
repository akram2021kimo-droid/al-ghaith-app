import React, { useState } from 'react';
import {
  X,
  ShoppingBag,
  KeyRound,
  Globe,
  Eye,
  EyeOff,
  Play,
  Save,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  ShieldAlert,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  readSallaTestConfig,
  SallaTestErrorKind,
  SallaTestResult,
  saveSallaTestConfig,
  testSallaProductsConnection,
} from '../services/sallaTestService';

interface SallaTestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const ERROR_KIND_BADGES: Record<
  SallaTestErrorKind,
  { label: string; badgeClass: string }
> = {
  token: {
    label: 'مشكلة في رمز الوصول (Token)',
    badgeClass: 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200',
  },
  cors: {
    label: 'حظر المتصفح (CORS)',
    badgeClass: 'bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200',
  },
  proxy: {
    label: 'مشكلة في رابط الوسيط (Proxy)',
    badgeClass: 'bg-orange-100 dark:bg-orange-900/50 text-orange-800 dark:text-orange-200',
  },
  network: {
    label: 'مشكلة في الاتصال بالإنترنت',
    badgeClass: 'bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-100',
  },
  unknown: {
    label: 'خطأ في الاستجابة',
    badgeClass: 'bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200',
  },
};

export const SallaTestModal: React.FC<SallaTestModalProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const initialConfig = readSallaTestConfig();
  const [accessToken, setAccessToken] = useState(initialConfig.accessToken);
  const [proxyUrl, setProxyUrl] = useState(initialConfig.proxyUrl);
  const [showToken, setShowToken] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<SallaTestResult | null>(null);

  if (!isOpen) return null;

  const handleSaveConfig = () => {
    saveSallaTestConfig({ accessToken, proxyUrl });
    onNotify('تم حفظ إعدادات اختبار سلة محلياً بنجاح', 'success');
  };

  const handleClearConfig = () => {
    setAccessToken('');
    setProxyUrl('');
    setResult(null);
    saveSallaTestConfig({ accessToken: '', proxyUrl: '' });
    onNotify('تم مسح إعدادات اختبار سلة المحفوظة', 'info');
  };

  const handleRunTest = async (e: React.FormEvent) => {
    e.preventDefault();
    saveSallaTestConfig({ accessToken, proxyUrl });
    setTesting(true);
    setResult(null);
    try {
      const testOutcome = await testSallaProductsConnection(accessToken, proxyUrl);
      setResult(testOutcome);
      if (testOutcome.ok) {
        onNotify(
          `نجح الاتصال بسلة! تم جلب ${testOutcome.products.length} منتج (الاسم والسعر فقط)`,
          'success'
        );
      }
    } finally {
      setTesting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-2xl bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 md:p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto thin-scroll border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />

        {/* Header */}
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70 text-teal-700 dark:text-teal-300 flex items-center justify-center">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                اختبار استيراد من سلة (الاسم والسعر فقط)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                فحص الاتصال وجلب قائمة المنتجات للمعاينة فقط دون حفظها في البيانات المحاسبية
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form */}
        <form onSubmit={(e) => void handleRunTest(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <KeyRound className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>رمز الوصول الخاص بمتجر سلة (Salla Access Token)</span>
            </label>
            <div className="relative">
              <input
                type={showToken ? 'text' : 'password'}
                value={accessToken}
                onChange={(e) => setAccessToken(e.target.value)}
                placeholder="أدخل رمز Bearer Token من تطبيقات سلة..."
                dir="ltr"
                autoComplete="off"
                className="w-full h-11 pl-11 pr-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-xs sm:text-sm font-num"
              />
              <button
                type="button"
                onClick={() => setShowToken((prev) => !prev)}
                aria-label={showToken ? 'إخفاء التوكن' : 'إظهار التوكن'}
                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-700"
              >
                {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <Globe className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span>رابط وسيط Proxy (اختياري — لتجاوز حظر CORS في المتصفح)</span>
            </label>
            <input
              type="url"
              value={proxyUrl}
              onChange={(e) => setProxyUrl(e.target.value)}
              placeholder="مثال: https://your-proxy.workers.dev/?url="
              dir="ltr"
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-xs sm:text-sm font-num"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              إذا فشل الطلب المباشر بسبب حظر المتصفح (CORS)، أدخل رابط الوسيط الذي يمرر الطلب مع ترويسة{' '}
              <span className="font-num font-semibold" dir="ltr">
                Authorization
              </span>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={testing}
              className="flex-1 min-w-[180px] min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              {testing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>{testing ? 'جاري فحص الاتصال وجلب المنتجات...' : 'بدء الاختبار وجلب المنتجات'}</span>
            </button>

            <button
              type="button"
              disabled={testing}
              onClick={handleSaveConfig}
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Save className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>حفظ الإعدادات</span>
            </button>

            {(accessToken || proxyUrl) && (
              <button
                type="button"
                disabled={testing}
                onClick={handleClearConfig}
                title="مسح الحقول المحفوظة"
                className="min-h-[44px] px-3 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>مسح</span>
              </button>
            )}
          </div>
        </form>

        {/* Results Section */}
        {result && result.ok && (
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <div>
                  <p className="text-xs sm:text-sm font-bold">
                    تم الاتصال بنجاح وجلب {result.products.length} منتج
                    {result.totalInStore !== null ? ` (إجمالي منتجات المتجر: ${result.totalInStore})` : ''}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                    طريقة الاتصال: {result.usedProxy ? 'عبر رابط الوسيط (Proxy)' : 'اتصال مباشر بواجهة سلة'} · عرض للمعاينة فقط (لم تُحفظ في الحسابات)
                  </p>
                </div>
              </div>
            </div>

            {result.products.length === 0 ? (
              <div className="p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-center text-xs text-slate-600 dark:text-slate-300">
                نجح الاتصال بمتجر سلة، ولكن لا توجد منتجات مسجلة حالياً في المتجر.
              </div>
            ) : (
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                <div className="px-3.5 py-2 bg-slate-100/80 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <span>المنتجات المجلوبة (الاسم والسعر فقط)</span>
                  <span className="font-num text-[11px] text-slate-500 dark:text-slate-400">
                    {result.products.length} منتج
                  </span>
                </div>
                <div className="max-h-64 overflow-y-auto thin-scroll">
                  <table className="w-full text-right text-xs border-collapse">
                    <thead className="sticky top-0 bg-slate-50 dark:bg-slate-800/95 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300">
                      <tr>
                        <th className="py-2 px-3 w-10">#</th>
                        <th className="py-2 px-3">اسم المنتج</th>
                        <th className="py-2 px-3 whitespace-nowrap text-left">السعر</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {result.products.map((prod, idx) => (
                        <tr key={`${prod.name}-${idx}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                          <td className="py-2 px-3 font-num text-slate-400">{idx + 1}</td>
                          <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                            {prod.name}
                          </td>
                          <td className="py-2 px-3 font-num font-bold text-teal-700 dark:text-teal-400 whitespace-nowrap text-left">
                            {prod.priceDisplay}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {result && !result.ok && (
          <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-rose-900 dark:text-rose-200">
                {result.errorKind === 'network' ? (
                  <WifiOff className="w-4 h-4 shrink-0" />
                ) : result.errorKind === 'cors' ? (
                  <ShieldAlert className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                )}
                <span className="text-xs font-bold">فشل اختبار الاتصال بسلة</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  ERROR_KIND_BADGES[result.errorKind].badgeClass
                }`}
              >
                {ERROR_KIND_BADGES[result.errorKind].label}
              </span>
            </div>

            <p className="text-xs text-rose-900 dark:text-rose-200 leading-relaxed">
              {result.message}
            </p>

            {result.details && (
              <p className="text-[11px] font-num text-rose-700/80 dark:text-rose-300/80 bg-white/60 dark:bg-slate-900/40 px-2.5 py-1.5 rounded-lg border border-rose-200/70 dark:border-rose-800/50" dir="ltr">
                {result.details}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

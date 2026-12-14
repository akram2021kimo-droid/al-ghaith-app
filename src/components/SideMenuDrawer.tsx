import React, { useState } from 'react';
import {
  X,
  Share2,
  Coins,
  Moon,
  Sun,
  ChevronDown,
  ChevronUp,
  Check,
  RefreshCw,
  MessageSquare,
  SlidersHorizontal,
} from 'lucide-react';
import { CURRENCY_OPTIONS } from '../utils/currency';
import { APP_VERSION } from '../config/appVersion';

interface SideMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currencyCode: string;
  onSelectCurrency: (code: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onShareApp: () => void;
  onCheckForUpdate: () => void | Promise<void>;
  onOpenContact: () => void;
  onOpenSystemManagement: () => void;
  checkingUpdate?: boolean;
}

export const SideMenuDrawer: React.FC<SideMenuDrawerProps> = ({
  isOpen,
  onClose,
  currencyCode,
  onSelectCurrency,
  darkMode,
  onToggleDarkMode,
  onShareApp,
  onCheckForUpdate,
  onOpenContact,
  onOpenSystemManagement,
  checkingUpdate = false,
}) => {
  const [showCurrencies, setShowCurrencies] = useState(false);

  if (!isOpen) return null;

  const activeCurrency =
    CURRENCY_OPTIONS.find((c) => c.code === currencyCode) || CURRENCY_OPTIONS[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-start"
      dir="rtl"
      onClick={onClose}
    >
      <aside
        aria-label="القائمة الجانبية"
        className="w-[46vw] max-w-[300px] h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto thin-scroll"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-3 sm:p-4 space-y-3">
          {/* Drawer Header */}
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-sm sm:text-base font-bold font-display text-slate-900 dark:text-slate-100 truncate">
              القائمة
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق القائمة"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-4 h-4 sm:w-5 sm:h-5" />
            </button>
          </div>

          {/* Menu Options */}
          <nav className="space-y-1.5">
            {/* 1. Share App */}
            <button
              type="button"
              onClick={() => {
                onShareApp();
                onClose();
              }}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-teal-100 dark:bg-teal-900/60 text-teal-700 dark:text-teal-300 flex items-center justify-center shrink-0">
                <Share2 className="w-4 h-4" />
              </span>
              <span className="truncate">مشاركة التطبيق</span>
            </button>

            {/* 2. Contact Us (Messaging icon + opens Contact Modal) */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenContact();
              }}
              aria-label="تواصل معنا"
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <MessageSquare className="w-4 h-4" />
              </span>
              <span className="truncate">تواصل معنا</span>
            </button>

            {/* 3. Currency Selection */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCurrencies((prev) => !prev)}
                className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-between gap-1.5 transition-colors text-right"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-amber-100 dark:bg-amber-900/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <Coins className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block truncate">اختيار العملة</span>
                    <span className="block text-[10px] font-medium text-teal-700 dark:text-teal-400 truncate">
                      {activeCurrency.symbol
                        ? `${activeCurrency.name} (${activeCurrency.symbol})`
                        : activeCurrency.name}
                    </span>
                  </div>
                </div>
                {showCurrencies ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {showCurrencies && (
                <div className="px-2 pb-2 pt-1 space-y-1 border-t border-slate-200/70 dark:border-slate-700/70 max-h-52 overflow-y-auto thin-scroll">
                  {CURRENCY_OPTIONS.map((opt) => {
                    const selected = opt.code === currencyCode;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => {
                          onSelectCurrency(opt.code);
                          setShowCurrencies(false);
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg text-[11px] sm:text-xs font-medium flex items-center justify-between gap-1 transition-colors text-right ${
                          selected
                            ? 'bg-teal-700 text-white'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700'
                        }`}
                      >
                        <span className="truncate">{opt.name}</span>
                        <span className="flex items-center gap-1 shrink-0">
                          {opt.symbol && <span className="font-bold">{opt.symbol}</span>}
                          {selected && <Check className="w-3.5 h-3.5" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 4. Dark Mode Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={darkMode}
              onClick={onToggleDarkMode}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-between gap-2 transition-colors text-right"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-8 h-8 rounded-lg bg-indigo-100 dark:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0">
                  {darkMode ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                </span>
                <span className="truncate">الوضع الداكن</span>
              </div>
              <span
                className={`w-9 h-5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                  darkMode ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    darkMode ? '-translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            {/* 5. Check for Updates */}
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void onCheckForUpdate()}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 disabled:opacity-60 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-900/50 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
                <RefreshCw className={`w-4 h-4 ${checkingUpdate ? 'animate-spin' : ''}`} />
              </span>
              <span className="truncate">
                {checkingUpdate ? 'جاري التحقق...' : 'البحث عن تحديث'}
              </span>
            </button>

            {/* 6. System Management (Directly below Check for Updates) */}
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSystemManagement();
              }}
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-teal-50 dark:hover:bg-teal-950/60 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </span>
              <span className="truncate">إدارة النظام</span>
            </button>
          </nav>
        </div>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400 dark:text-slate-500 text-center">
          حسابات سلة · الإصدار <span className="font-num">{APP_VERSION}</span>
        </div>
      </aside>
    </div>
  );
};

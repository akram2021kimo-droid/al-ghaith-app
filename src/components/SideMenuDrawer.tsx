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
} from 'lucide-react';
import { CURRENCY_OPTIONS } from '../utils/currency';

interface SideMenuDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  currencyCode: string;
  onSelectCurrency: (code: string) => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onShareApp: () => void;
  onCheckForUpdate: () => void | Promise<void>;
  checkingUpdate?: boolean;
}

const WHATSAPP_URL = 'https://wa.me/967770720835';

export const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M16.002 3.2c-7.058 0-12.8 5.741-12.8 12.8 0 2.256.591 4.457 1.714 6.398L3.2 28.8l6.58-1.725a12.74 12.74 0 0 0 6.222 1.625h.005c7.057 0 12.795-5.741 12.795-12.8 0-3.418-1.331-6.632-3.748-9.05A12.715 12.715 0 0 0 16.002 3.2zm0 23.337h-.004a10.6 10.6 0 0 1-5.405-1.478l-.388-.23-3.904 1.024 1.042-3.806-.252-.402a10.583 10.583 0 0 1-1.628-5.645c0-5.862 4.77-10.631 10.637-10.631 2.84 0 5.51 1.107 7.518 3.116a10.562 10.562 0 0 1 3.112 7.515c0 5.863-4.769 10.637-10.63 10.637zm5.832-7.965c-.32-.16-1.89-.933-2.183-1.04-.293-.106-.506-.16-.72.16-.213.32-.826 1.04-1.013 1.253-.187.213-.373.24-.693.08-.32-.16-1.35-.498-2.571-1.586-.95-.847-1.592-1.894-1.778-2.214-.187-.32-.02-.493.14-.652.144-.144.32-.373.48-.56.16-.187.213-.32.32-.533.107-.213.053-.4-.027-.56-.08-.16-.72-1.733-.986-2.373-.26-.624-.524-.54-.72-.55l-.613-.011c-.213 0-.56.08-.853.4-.293.32-1.12 1.093-1.12 2.667 0 1.573 1.146 3.093 1.306 3.307.16.213 2.256 3.445 5.465 4.83.763.33 1.358.526 1.823.674.766.244 1.464.21 2.015.127.615-.092 1.89-.773 2.157-1.52.267-.747.267-1.387.187-1.52-.08-.133-.293-.213-.613-.373z" />
  </svg>
);

export const SideMenuDrawer: React.FC<SideMenuDrawerProps> = ({
  isOpen,
  onClose,
  currencyCode,
  onSelectCurrency,
  darkMode,
  onToggleDarkMode,
  onShareApp,
  onCheckForUpdate,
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

            {/* 2. Contact Us (Icon + Label only, opens WhatsApp directly) */}
            <a
              href={WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClose}
              title="تواصل معنا عبر واتساب"
              aria-label="تواصل معنا عبر واتساب"
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-[#25D366] text-white flex items-center justify-center shadow-sm shrink-0">
                <WhatsAppIcon className="w-4 h-4" />
              </span>
              <span className="truncate">تواصل معنا</span>
            </a>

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
                      {activeCurrency.symbol ? `${activeCurrency.name} (${activeCurrency.symbol})` : activeCurrency.name}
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
                          {opt.symbol && (
                            <span className="font-bold">{opt.symbol}</span>
                          )}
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

            {/* 5. Check for Updates (Directly below Dark Mode) */}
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
          </nav>
        </div>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400 dark:text-slate-500 text-center">
          الغيث المحاسبي
        </div>
      </aside>
    </div>
  );
};

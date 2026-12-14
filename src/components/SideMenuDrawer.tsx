import React, { useEffect, useState } from 'react';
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
  Mail,
  SlidersHorizontal,
  Copy,
  Send,
} from 'lucide-react';
import { CURRENCY_OPTIONS } from '../utils/currency';

const SUPPORT_EMAIL = 'akram2021kimo@gmail.com';
const TABLE_COLUMNS_STORAGE_KEY = 'salla_table_columns_v1';

export interface TableColumnToggleItem {
  id: string;
  label: string;
  defaultVisible: boolean;
}

export const SYSTEM_TABLE_COLUMNS: TableColumnToggleItem[] = [
  { id: 'col_1', label: 'العمود 1: رقم الطلب', defaultVisible: true },
  { id: 'col_2', label: 'العمود 2: اسم العميل', defaultVisible: true },
  { id: 'col_3', label: 'العمود 3: المورد', defaultVisible: true },
  { id: 'col_4', label: 'العمود 4: تاريخ الطلب', defaultVisible: true },
  { id: 'col_5', label: 'العمود 5: قيمة الطلب', defaultVisible: true },
  { id: 'col_6', label: 'العمود 6: تكلفة الشحن', defaultVisible: true },
  { id: 'col_7', label: 'العمود 7: حالة السداد', defaultVisible: true },
  { id: 'col_8', label: 'العمود 8: المرتجع', defaultVisible: true },
  { id: 'col_9', label: 'العمود 9: صافي الربح', defaultVisible: true },
  { id: 'col_10', label: 'العمود 10: الملاحظات', defaultVisible: true },
];

export function getSavedTableColumnsVisibility(): Record<string, boolean> {
  const defaults: Record<string, boolean> = {};
  SYSTEM_TABLE_COLUMNS.forEach((col) => {
    defaults[col.id] = col.defaultVisible;
  });

  try {
    const raw = localStorage.getItem(TABLE_COLUMNS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    SYSTEM_TABLE_COLUMNS.forEach((col) => {
      if (typeof parsed[col.id] === 'boolean') {
        defaults[col.id] = parsed[col.id] as boolean;
      }
    });
  } catch {
    // Fallback to defaults if storage is unavailable
  }

  return defaults;
}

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
  const [showSystemAdmin, setShowSystemAdmin] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [columnsVisibility, setColumnsVisibility] = useState<Record<string, boolean>>(() =>
    getSavedTableColumnsVisibility()
  );

  useEffect(() => {
    if (isOpen) {
      setColumnsVisibility(getSavedTableColumnsVisibility());
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const activeCurrency =
    CURRENCY_OPTIONS.find((c) => c.code === currencyCode) || CURRENCY_OPTIONS[0];

  const handleToggleColumn = (columnId: string) => {
    setColumnsVisibility((prev) => {
      const next = {
        ...prev,
        [columnId]: !(prev[columnId] ?? true),
      };
      try {
        localStorage.setItem(TABLE_COLUMNS_STORAGE_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent('salla-columns-updated', { detail: next }));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  };

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2000);
    } catch {
      setCopiedEmail(false);
    }
  };

  const visibleColumnsCount = Object.values(columnsVisibility).filter(Boolean).length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-start"
      dir="rtl"
      onClick={onClose}
    >
      <aside
        aria-label="القائمة الجانبية"
        className="w-[78vw] max-w-[320px] h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col justify-between overflow-y-auto thin-scroll"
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

            {/* 2. Contact Us (Opens Contact Modal with akram2021kimo@gmail.com) */}
            <button
              type="button"
              onClick={() => setShowContactModal(true)}
              title="تواصل معنا"
              aria-label="تواصل معنا"
              className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center gap-2 transition-colors text-right"
            >
              <span className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shadow-sm shrink-0">
                <Mail className="w-4 h-4" />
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

            {/* 6. System Management (Toggle 10 Table Columns) */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowSystemAdmin((prev) => !prev)}
                className="w-full min-h-[44px] px-2.5 sm:px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs sm:text-sm font-semibold flex items-center justify-between gap-1.5 transition-colors text-right"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-900/50 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
                    <SlidersHorizontal className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block truncate">إدارة النظام</span>
                    <span className="block text-[10px] font-medium text-violet-700 dark:text-violet-400 truncate">
                      أعمدة الجدول: {visibleColumnsCount} من {SYSTEM_TABLE_COLUMNS.length}
                    </span>
                  </div>
                </div>
                {showSystemAdmin ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {showSystemAdmin && (
                <div className="px-2 pb-2.5 pt-1.5 space-y-1 border-t border-slate-200/70 dark:border-slate-700/70 max-h-64 overflow-y-auto thin-scroll">
                  <p className="px-1.5 pb-1 text-[10px] text-slate-500 dark:text-slate-400">
                    تفعيل أو إخفاء الأعمدة العشرة في جداول النظام:
                  </p>
                  {SYSTEM_TABLE_COLUMNS.map((col) => {
                    const enabled = columnsVisibility[col.id] ?? col.defaultVisible;
                    return (
                      <button
                        key={col.id}
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        onClick={() => handleToggleColumn(col.id)}
                        className="w-full px-2 py-1.5 rounded-lg bg-white dark:bg-slate-900/80 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium flex items-center justify-between gap-2 transition-colors text-right"
                      >
                        <span className="truncate text-slate-800 dark:text-slate-200">
                          {col.label}
                        </span>
                        <span
                          className={`w-8 h-4.5 rounded-full p-0.5 transition-colors shrink-0 flex items-center ${
                            enabled ? 'bg-teal-600' : 'bg-slate-300 dark:bg-slate-600'
                          }`}
                        >
                          <span
                            className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                              enabled ? '-translate-x-3.5' : 'translate-x-0'
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </nav>
        </div>

        <div className="p-3 border-t border-slate-100 dark:border-slate-800 text-[10px] text-slate-400 dark:text-slate-500 text-center">
          حسابات سلة
        </div>
      </aside>

      {/* Contact Us Modal */}
      {showContactModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setShowContactModal(false);
          }}
        >
          <div
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-4 space-y-3.5 shadow-2xl border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Mail className="w-4 h-4" />
                </span>
                <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">تواصل معنا</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                aria-label="إغلاق نافذة التواصل"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              للدعم الفني أو الاستفسارات والملاحظات حول تطبيق «حسابات سلة»، يمكنك التواصل عبر البريد الإلكتروني الرسمي:
            </p>

            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2">
              <span
                dir="ltr"
                className="text-xs font-mono font-semibold text-slate-900 dark:text-slate-100 truncate select-all"
              >
                {SUPPORT_EMAIL}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyEmail()}
                className="px-2.5 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
              >
                {copiedEmail ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedEmail ? 'تم النسخ' : 'نسخ'}</span>
              </button>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('تواصل - تطبيق حسابات سلة')}`}
                onClick={() => setShowContactModal(false)}
                className="flex-1 min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Send className="w-3.5 h-3.5" />
                <span>إرسال بريد إلكتروني</span>
              </a>
              <button
                type="button"
                onClick={() => setShowContactModal(false)}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useEffect, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  X,
  Cloud,
  CloudUpload,
  CloudDownload,
  LockKeyhole,
  Unlock,
  LogOut,
  CalendarClock,
  ShieldCheck,
  Loader2,
  Truck,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  Store,
  ImagePlus,
  Check,
  Pencil,
} from 'lucide-react';
import {
  AppState,
  UserBackupMeta,
  UserSecurityConfig,
  UserSubscription,
} from '../types';
import { verifyPinHash } from '../utils/subscriptionCrypto';
import { disableUserPin, saveUserPin } from '../services/securityAndBackupService';
import {
  resizeLogoImageToDataUrl,
  saveStoreBranding,
  StoreBranding,
} from '../utils/storeBranding';
import { APP_VERSION } from '../config/appVersion';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  isAdmin: boolean;
  subscription: UserSubscription | null;
  state: AppState;
  branding: StoreBranding;
  onBrandingUpdated: (next: StoreBranding) => void;
  shippingCompaniesCount: number;
  securityConfig: UserSecurityConfig | null;
  backupMeta: UserBackupMeta | null;
  autoSyncEnabled: boolean;
  syncingBackup: boolean;
  onToggleAutoSync: (enabled: boolean) => Promise<void>;
  onManualBackup: () => Promise<void>;
  onRestoreBackup: () => Promise<void>;
  onSecurityUpdated: (cfg: UserSecurityConfig) => void;
  onLockNow: () => void;
  onOpenShippingModal: () => void;
  onSignOut: () => Promise<void>;
  onClearAllData: () => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onCheckForUpdate: () => void | Promise<void>;
  checkingUpdate?: boolean;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

type SettingsTab = 'store' | 'backup' | 'pin' | 'account';

function formatDateTimeArabic(ms: number | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDateArabic(ms: number | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  user,
  isAdmin,
  subscription,
  state,
  branding,
  onBrandingUpdated,
  shippingCompaniesCount,
  securityConfig,
  backupMeta,
  autoSyncEnabled,
  syncingBackup,
  onToggleAutoSync,
  onManualBackup,
  onRestoreBackup,
  onSecurityUpdated,
  onLockNow,
  onOpenShippingModal,
  onSignOut,
  onClearAllData,
  onRequestSecureDelete,
  onCheckForUpdate,
  checkingUpdate = false,
  onNotify,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>('store');

  // Store branding state
  const [storeNameInput, setStoreNameInput] = useState(branding.storeName);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStoreNameInput(branding.storeName);
    }
  }, [isOpen, branding.storeName]);

  // PIN form state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinBusy, setPinBusy] = useState(false);

  // Confirmations (no window.confirm)
  const [confirmRestore, setConfirmRestore] = useState(false);

  if (!isOpen) return null;

  const pinEnabled = Boolean(securityConfig?.pinEnabled);
  const isStoreNameDirty = storeNameInput.trim() !== branding.storeName;

  const handleSaveStoreName = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    try {
      const updated = saveStoreBranding({ storeName: storeNameInput });
      onBrandingUpdated(updated);
      setStoreNameInput(updated.storeName);
      onNotify(
        updated.storeName
          ? `تم اعتماد اسم المتجر "${updated.storeName}" بنجاح`
          : 'تم مسح اسم المتجر',
        updated.storeName ? 'success' : 'info'
      );
    } catch {
      onNotify('تعذر حفظ اسم المتجر في التخزين المحلي', 'error');
    }
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      onNotify('يرجى اختيار ملف صورة صالح لشعار المتجر', 'error');
      return;
    }

    setUploadingLogo(true);
    try {
      const dataUrl = await resizeLogoImageToDataUrl(file);
      const updated = saveStoreBranding({ storeLogoDataUrl: dataUrl });
      onBrandingUpdated(updated);
      onNotify('تم حفظ شعار المتجر بنجاح وسيظهر في الرئيسية وتقارير PDF', 'success');
    } catch {
      onNotify('تعذر حفظ شعار المتجر، جرّب صورة أصغر حجماً', 'error');
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleEnableOrChangePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinEnabled && securityConfig) {
      const ok = await verifyPinHash(
        currentPin.trim(),
        securityConfig.pinSalt,
        securityConfig.pinHash
      );
      if (!ok) {
        onNotify('الرمز السري الحالي غير صحيح', 'error');
        return;
      }
    }

    const cleanNew = newPin.trim();
    if (cleanNew.length < 4 || cleanNew.length > 8) {
      onNotify('الرمز السري يجب أن يتكون من 4 إلى 8 خانات', 'error');
      return;
    }
    if (cleanNew !== confirmPin.trim()) {
      onNotify('تأكيد الرمز السري غير متطابق', 'error');
      return;
    }

    setPinBusy(true);
    try {
      const next = await saveUserPin(user, cleanNew, securityConfig);
      onSecurityUpdated(next);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      onNotify(
        pinEnabled ? 'تم تحديث الرمز السري بنجاح' : 'تم تفعيل قفل التطبيق بالرمز السري',
        'success'
      );
    } catch {
      onNotify('تعذر حفظ الرمز السري في السحابة', 'error');
    } finally {
      setPinBusy(false);
    }
  };

  const handleDisablePin = async () => {
    if (!securityConfig || !pinEnabled) return;
    if (!currentPin.trim()) {
      onNotify('أدخل الرمز السري الحالي أولاً لتأكيد الإلغاء', 'error');
      return;
    }
    setPinBusy(true);
    try {
      const ok = await verifyPinHash(
        currentPin.trim(),
        securityConfig.pinSalt,
        securityConfig.pinHash
      );
      if (!ok) {
        onNotify('الرمز السري الحالي غير صحيح', 'error');
        return;
      }
      const next = await disableUserPin(user, securityConfig);
      onSecurityUpdated(next);
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      onNotify('تم إلغاء قفل الرمز السري بنجاح مع بقاء جميع بياناتك محفوظة', 'info');
    } catch {
      onNotify('تعذر إلغاء قفل الرمز السري', 'error');
    } finally {
      setPinBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto thin-scroll border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />

        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              إعدادات حسابات سلة والنسخ الاحتياطي
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate" dir="ltr">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Tabs */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setActiveTab('store')}
            className={`min-h-[38px] rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors px-1 ${
              activeTab === 'store'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Store className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">المتجر</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('backup')}
            className={`min-h-[38px] rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors px-1 ${
              activeTab === 'backup'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Cloud className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">المزامنة</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('pin')}
            className={`min-h-[38px] rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors px-1 ${
              activeTab === 'pin'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <LockKeyhole className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">الرمز</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('account')}
            className={`min-h-[38px] rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors px-1 ${
              activeTab === 'account'
                ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">الحساب</span>
          </button>
        </div>

        {/* Tab 1: Store Branding (Name + Logo upload ONLY here, no × delete button over logo) */}
        {activeTab === 'store' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 space-y-4">
              <div className="flex items-center gap-3">
                <img
                  src={
                    branding.storeLogoDataUrl ||
                    './assets/aistudio/1797279441877_42a7c9d0.jpg'
                  }
                  alt={branding.storeName || 'شعار المتجر'}
                  className="w-16 h-16 rounded-2xl bg-white object-contain p-1 border border-slate-200 dark:border-slate-700 shadow-xs shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                    {branding.storeName || 'اسم المتجر غير محدد'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    يظهر اسم المتجر وشعاره في الشاشة الرئيسية وفي ترويسة تقارير PDF ويعمل دون إنترنت.
                  </p>
                </div>
              </div>

              <form onSubmit={handleSaveStoreName} className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  اسم المتجر
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex-1 relative">
                    <Pencil className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={storeNameInput}
                      onChange={(e) => setStoreNameInput(e.target.value)}
                      placeholder="اكتب اسم متجرك هنا..."
                      aria-label="اسم المتجر"
                      maxLength={80}
                      className="w-full h-11 pr-9 pl-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none text-sm font-semibold"
                    />
                  </div>
                  <button
                    type="submit"
                    className={`min-h-[44px] px-4 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0 ${
                      isStoreNameDirty || !branding.storeName
                        ? 'bg-teal-700 hover:bg-teal-800 text-white shadow-sm'
                        : 'bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    }`}
                  >
                    <Check className="w-4 h-4" />
                    <span>{isStoreNameDirty || !branding.storeName ? 'اعتماد' : 'معتمد'}</span>
                  </button>
                </div>
              </form>

              <div className="pt-1">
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
                  className="w-full min-h-[46px] px-4 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/50 hover:bg-teal-100 dark:hover:bg-teal-900/50 text-teal-900 dark:text-teal-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" />
                  <span>{uploadingLogo ? 'جاري رفع الشعار...' : 'رفع شعار المتجر'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Cloud Sync & Encrypted Backup */}
        {activeTab === 'backup' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-teal-900 dark:text-teal-200">حساب النسخ الاحتياطي المرتبط:</span>
                <span className="font-num font-bold text-teal-950 dark:text-teal-100 truncate" dir="ltr">
                  {user.email}
                </span>
              </div>
              <p className="text-teal-800 dark:text-teal-300 leading-relaxed">
                يتم تشفير بياناتك المحاسبية تلقائياً (AES-256) وربطها ببريدك الإلكتروني في مساحة معزولة تماماً، لتتمكن من استعادتها عند تغيير الهاتف أو إعادة تثبيت التطبيق.
              </p>
            </div>

            {/* Auto-Sync Toggle */}
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">المزامنة السحابية التلقائية</p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  حفظ نسخة احتياطية مشفرة تلقائياً عند تعديل البيانات
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoSyncEnabled}
                onClick={() => void onToggleAutoSync(!autoSyncEnabled)}
                className={`w-12 h-7 rounded-full transition-colors p-0.5 shrink-0 ${
                  autoSyncEnabled ? 'bg-teal-700' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`block w-6 h-6 rounded-full bg-white shadow transition-transform ${
                    autoSyncEnabled ? '-translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Backup Metadata */}
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 space-y-1.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">آخر نسخة احتياطية سحابية:</span>
                <span className="font-num font-semibold text-slate-900 dark:text-slate-100">
                  {backupMeta ? formatDateTimeArabic(backupMeta.updatedAtMs) : 'لم يتم الحفظ بعد'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">البيانات الحالية على الجهاز:</span>
                <span className="font-num text-slate-800 dark:text-slate-200">
                  {new Set(state.orders.map((o) => o.orderNo)).size} طلب · {state.suppliers.length}{' '}
                  مورد · {state.payments.length} سند
                </span>
              </div>
              {backupMeta && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">البيانات في النسخة السحابية:</span>
                  <span className="font-num text-teal-800 dark:text-teal-300 font-semibold">
                    {backupMeta.ordersCount} طلب · {backupMeta.suppliersCount} مورد ·{' '}
                    {backupMeta.paymentsCount} سند
                  </span>
                </div>
              )}
            </div>

            {/* Manual Backup & Restore Buttons */}
            <div className="space-y-2.5">
              <button
                type="button"
                disabled={syncingBackup}
                onClick={() => void onManualBackup()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {syncingBackup ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CloudUpload className="w-4 h-4" />
                )}
                <span>حفظ نسخة احتياطية مشفرة الآن</span>
              </button>

              {!confirmRestore ? (
                <button
                  type="button"
                  disabled={syncingBackup || !backupMeta}
                  onClick={() => setConfirmRestore(true)}
                  className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <CloudDownload className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                  <span>استعادة النسخة الاحتياطية من السحابة</span>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 space-y-2.5">
                  <p className="text-xs text-amber-900 dark:text-amber-200 font-medium flex items-start gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700 dark:text-amber-400" />
                    <span>
                      سيتم استبدال السجلات الحالية بالنسخة الاحتياطية المشفرة المحفوظة بتاريخ{' '}
                      {formatDateTimeArabic(backupMeta?.updatedAtMs)}. هل تريد المتابعة؟
                    </span>
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={syncingBackup}
                      onClick={async () => {
                        await onRestoreBackup();
                        setConfirmRestore(false);
                      }}
                      className="flex-1 h-10 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
                    >
                      نعم، استعادة النسخة
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestore(false)}
                      className="h-10 px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 text-xs font-medium"
                    >
                      إلغاء
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: PIN Lock Settings */}
        {activeTab === 'pin' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {pinEnabled ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                ) : (
                  <Unlock className="w-5 h-5 text-slate-400 shrink-0" />
                )}
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {pinEnabled ? 'قفل الرمز السري مفعّل' : 'قفل الرمز السري غير مفعّل'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {pinEnabled
                      ? 'يطلب التطبيق الرمز عند الفتح مع بقاء البيانات محفوظة'
                      : 'فعّل رمزاً سرياً لحماية بياناتك عند فتح التطبيق'}
                  </p>
                </div>
              </div>
              {pinEnabled && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLockNow();
                  }}
                  className="h-9 px-3 rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold whitespace-nowrap"
                >
                  قفل الآن
                </button>
              )}
            </div>

            <form onSubmit={handleEnableOrChangePin} className="space-y-3">
              {pinEnabled && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    الرمز السري الحالي (مطلوب للتعديل أو الإلغاء) *
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={currentPin}
                    onChange={(e) => setCurrentPin(e.target.value)}
                    placeholder="أدخل الرمز الحالي"
                    dir="ltr"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-center text-slate-900 dark:text-slate-100"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {pinEnabled ? 'الرمز السري الجديد' : 'تعيين رمز سري (4–8 خانات)'}
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    placeholder="••••"
                    dir="ltr"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-center text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    تأكيد الرمز السري
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={confirmPin}
                    onChange={(e) => setConfirmPin(e.target.value)}
                    placeholder="••••"
                    dir="ltr"
                    className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-center text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={pinBusy}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {pinBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <LockKeyhole className="w-4 h-4" />
                )}
                <span>{pinEnabled ? 'حفظ الرمز السري الجديد' : 'تفعيل قفل التطبيق'}</span>
              </button>
            </form>

            {pinEnabled && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  disabled={pinBusy}
                  onClick={() => void handleDisablePin()}
                  className="w-full min-h-[44px] px-4 rounded-xl border border-rose-200 dark:border-rose-800/70 bg-rose-50 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-rose-800 dark:text-rose-200 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Unlock className="w-4 h-4" />
                  <span>إلغاء قفل الرمز السري نهائياً (يتطلب الرمز الحالي أعلاه)</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 4: Account & General Data */}
        {activeTab === 'account' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400">الحساب المسجل:</span>
                <span className="font-num font-semibold text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                  {user.email || '-'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-500 dark:text-slate-400 inline-flex items-center gap-1">
                  <CalendarClock className="w-3.5 h-3.5" />
                  حالة الاشتراك:
                </span>
                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                  {isAdmin && !subscription
                    ? 'صلاحية الإدارة'
                    : `نشط حتى ${formatDateArabic(subscription?.expiresAtMs)}`}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={checkingUpdate}
                onClick={() => void onCheckForUpdate()}
                className="w-full min-h-[46px] px-4 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 disabled:opacity-60 text-teal-900 dark:text-teal-200 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 text-teal-700 dark:text-teal-400 ${checkingUpdate ? 'animate-spin' : ''}`} />
                <span>
                  {checkingUpdate
                    ? 'جاري التحقق من التحديث...'
                    : `البحث عن تحديث التطبيق (v${APP_VERSION})`}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenShippingModal();
                }}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Truck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
                <span>إدارة شركات الشحن ({shippingCompaniesCount})</span>
              </button>

              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/60 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LogOut className="w-4 h-4" />
                <span>تسجيل الخروج / تبديل البريد</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onRequestSecureDelete(
                    'مسح جميع البيانات المحاسبية',
                    'كافة الطلبات والموردين وسندات السداد والصندوق',
                    () => {
                      onClearAllData();
                      onClose();
                      onNotify('تم تصفير جميع الأوراق والبدء من الصفر', 'info');
                    }
                  );
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>مسح جميع البيانات المحاسبية</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

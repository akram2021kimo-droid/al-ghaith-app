import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { registerPlugin } from '@capacitor/core';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import {
  ShoppingBag,
  Users,
  Receipt,
  FileEdit,
  RotateCcw,
  Wallet,
  BarChart3,
  LayoutGrid,
  Settings,
  Truck,
  X,
  CheckCircle2,
  AlertCircle,
  Info,
  Loader2,
  ShieldCheck,
  Lock,
  LogIn,
  Home,
  Menu,
} from 'lucide-react';
import {
  AppState,
  OrderFieldKey,
  OrderFieldVisibility,
  SheetId,
  UserBackupMeta,
  UserSecurityConfig,
  UserSubscription,
} from './types';
import { auth, googleProvider } from './firebase';
import { getOrCreateDeviceId } from './utils/subscriptionCrypto';
import {
  checkUserIsAdmin,
  clearUserOfflineAccessCache,
  evaluateSubscriptionObject,
  fetchAppUpdateControl,
  readCachedAdminStatus,
  readCachedSubscription,
  redeemActivationCode,
  verifyUserSubscription,
} from './services/subscriptionService';
import {
  APP_VERSION,
  compareVersions,
  DEFAULT_APK_UPDATE_URL,
  isStandaloneCapacitorNative,
} from './config/appVersion';

interface AppSharePluginInterface {
  shareApk: () => Promise<{ shared: boolean; fileName?: string }>;
  downloadAndInstallApk: (options: {
    url: string;
  }) => Promise<{ status?: string; fileReady?: boolean }>;
  installDownloadedApk: () => Promise<{ status?: string; fileReady?: boolean }>;
  addListener?: (
    eventName: 'apkDownloadProgress',
    listenerFunc: (data: {
      progress?: number;
      downloadedBytes?: number;
      totalBytes?: number;
    }) => void
  ) => Promise<{ remove: () => Promise<void> }>;
}

const AppShareNative = registerPlugin<AppSharePluginInterface>('AppShare');
import {
  fetchUserBackupMeta,
  fetchUserSecurity,
  readCachedBackupMeta,
  readCachedSecurityConfig,
  restoreEncryptedUserBackup,
  saveEncryptedUserBackup,
} from './services/securityAndBackupService';
import {
  DEFAULT_ORDER_FIELD_VISIBILITY,
  fetchAndSyncOrderFieldVisibility,
  readLocalOrderFieldVisibility,
  syncOrderFieldVisibilityToCloud,
  writeLocalOrderFieldVisibility,
} from './services/systemSettingsService';
import { sendSupportContactMessage } from './services/supportContactService';
import { computeCashboxLedger, formatCurrency, useAppStore } from './store/useAppStore';
import { OrdersSheet } from './components/OrdersSheet';
import { SuppliersSheet } from './components/SuppliersSheet';
import { PaymentsSheet } from './components/PaymentsSheet';
import { ModificationsSheet } from './components/ModificationsSheet';
import { ReturnsSheet } from './components/ReturnsSheet';
import { CashboxSheet } from './components/CashboxSheet';
import { ReportsSheet } from './components/ReportsSheet';
import { ShippingCompanyModal } from './components/ShippingCompanyModal';
import { LockScreen } from './components/LockScreen';
import { PinLockScreen } from './components/PinLockScreen';
import { SettingsModal } from './components/SettingsModal';
import { AdminPanel } from './components/AdminPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { HomeScreen } from './components/HomeScreen';
import { SecurityConfirmModal } from './components/SecurityConfirmModal';
import { SideMenuDrawer } from './components/SideMenuDrawer';
import { ContactUsModal } from './components/ContactUsModal';
import { SystemManagementModal } from './components/SystemManagementModal';
import {
  CURRENCY_OPTIONS,
  applyDarkMode,
  getSavedCurrencyCode,
  getSavedDarkMode,
  setSavedCurrencyCode,
} from './utils/currency';
import { getStoreBranding, StoreBranding } from './utils/storeBranding';

interface SheetNavItem {
  id: SheetId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ALL_SHEETS: SheetNavItem[] = [
  { id: 'orders', label: 'الطلبات', icon: ShoppingBag },
  { id: 'suppliers', label: 'الموردون', icon: Users },
  { id: 'payments', label: 'السداد', icon: Receipt },
  { id: 'modifications', label: 'تعديل الطلبات', icon: FileEdit },
  { id: 'returns', label: 'المرتجعات', icon: RotateCcw },
  { id: 'cashbox', label: 'الصندوق', icon: Wallet },
  { id: 'reports', label: 'التقارير', icon: BarChart3 },
];

type LockReason = 'none' | 'expired' | 'revoked' | 'device_mismatch' | 'unverified';

function formatExpiryArabic(ms: number | undefined): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function checkUrlHasAdminTrigger(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return window.location.hash === '#admin' || params.get('admin') === '1';
}

function buildStateSignature(s: AppState): string {
  const orderSig = s.orders
    .map((o) => `${o.id}:${o.status}:${o.collectedToCashbox ? 1 : 0}:${o.total}:${o.costPrice}`)
    .join('|');
  const paySig = s.payments.map((p) => `${p.id}:${p.debit}:${p.discount}`).join('|');
  const modSig = s.modifications.map((m) => `${m.id}:${m.shippingPrice}:${m.supplierAmount}`).join('|');
  const retSig = s.returns.map((r) => `${r.id}:${r.returnShippingPrice}:${r.supplierAmount}`).join('|');
  const cashSig = s.manualCashbox.map((c) => `${c.id}:${c.amount}`).join('|');
  return `${s.openingCashBalance}#${s.suppliers.length}#${s.shippingCompanies.length}#${orderSig}#${paySig}#${modSig}#${retSig}#${cashSig}`;
}

function hasAnyAccountingData(s: AppState): boolean {
  return (
    s.orders.length > 0 ||
    s.suppliers.length > 0 ||
    s.shippingCompanies.length > 0 ||
    s.payments.length > 0 ||
    s.modifications.length > 0 ||
    s.returns.length > 0 ||
    s.manualCashbox.length > 0 ||
    s.openingCashBalance !== 0
  );
}

export default function App() {
  const deviceId = useMemo(() => getOrCreateDeviceId(), []);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [subscription, setSubscription] = useState<UserSubscription | null>(null);
  const [accessGranted, setAccessGranted] = useState(false);
  const [lockReason, setLockReason] = useState<LockReason>('none');

  // Per-user PIN lock & encrypted cloud backup state
  const [checkingSecurity, setCheckingSecurity] = useState(false);
  const [securityConfig, setSecurityConfig] = useState<UserSecurityConfig | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [backupMeta, setBackupMeta] = useState<UserBackupMeta | null>(null);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [syncingBackup, setSyncingBackup] = useState(false);

  const [showAdminGate, setShowAdminGate] = useState(false);
  const [showAdminPanel, setShowAdminPanel] = useState(false);
  const [authActionBusy, setAuthActionBusy] = useState(false);

  const [activeSheet, setActiveSheet] = useState<SheetId>('home');
  const [showMoreSheet, setShowMoreSheet] = useState(false);
  const [showSideMenu, setShowSideMenu] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showSystemManagementModal, setShowSystemManagementModal] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [apkUpdateModal, setApkUpdateModal] = useState<{
    version: string;
    notes: string;
    apkUrl: string;
    phase: 'downloading' | 'permission_required' | 'ready' | 'error';
    progress: number;
    errorMessage?: string;
  } | null>(null);
  const [showShippingModal, setShowShippingModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [storeBranding, setStoreBranding] = useState<StoreBranding>(() => getStoreBranding());
  const [orderFieldVisibility, setOrderFieldVisibility] = useState<OrderFieldVisibility>(() =>
    readLocalOrderFieldVisibility()
  );
  const [currencyCode, setCurrencyCode] = useState<string>(() => getSavedCurrencyCode());
  const [darkMode, setDarkMode] = useState<boolean>(() => getSavedDarkMode());
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'error' | 'info';
  } | null>(null);

  const [deleteModalState, setDeleteModalState] = useState<{
    isOpen: boolean;
    title: string;
    itemName: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    itemName: '',
    onConfirm: () => {},
  });

  const requestSecureDelete = useCallback(
    (title: string, itemName: string, onConfirm: () => void) => {
      setDeleteModalState({
        isOpen: true,
        title,
        itemName,
        onConfirm,
      });
    },
    []
  );

  const toastTimerRef = useRef<number | null>(null);
  const headerTapCountRef = useRef(0);
  const headerTapTimerRef = useRef<number | null>(null);
  const pendingAdminOpenRef = useRef(false);
  const lastLoadedUidRef = useRef<string | null>(null);
  const lastSyncedSigRef = useRef<string | null>(null);
  const prevLoadingWorkspaceRef = useRef(false);
  const showAdminPanelRef = useRef(showAdminPanel);
  showAdminPanelRef.current = showAdminPanel;

  const notify = useCallback(
    (message: string, tone: 'success' | 'error' | 'info' = 'success', durationMs = 3500) => {
      setToast({ message, tone });
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    applyDarkMode(darkMode);
  }, [darkMode]);

  const handleSelectCurrency = useCallback(
    (code: string) => {
      const saved = setSavedCurrencyCode(code);
      setCurrencyCode(saved);
      const opt = CURRENCY_OPTIONS.find((c) => c.code === saved);
      notify(
        opt && opt.symbol
          ? `تم تغيير العملة إلى ${opt.name} (${opt.symbol})`
          : 'تم اختيار العرض بالأرقام بدون رمز عملة',
        'success'
      );
    },
    [notify]
  );

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
  }, []);

  const handleShareApp = useCallback(async () => {
    if (isStandaloneCapacitorNative()) {
      notify('جاري تجهيز ملف التطبيق (APK) للمشاركة...', 'info', 2500);
      try {
        await AppShareNative.shareApk();
        return;
      } catch {
        notify(
          'تعذر تجهيز ملف APK للمشاركة، يرجى المحاولة مجدداً',
          'error',
          4000
        );
        return;
      }
    }

    const shareUrl = window.location.origin;
    const shareText =
      'تطبيق حسابات سلة لإدارة حسابات المتجر الإلكتروني والطلبات والموردين والصندوق والتقارير';

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        if (typeof navigator.canShare === 'function') {
          const apkResp = await fetch('./app-debug.apk', { cache: 'no-store' }).catch(() => null);
          if (apkResp && apkResp.ok) {
            const blob = await apkResp.blob();
            if (blob.size > 100000) {
              const apkFile = new File([blob], 'Hisabat-Salla.apk', {
                type: 'application/vnd.android.package-archive',
              });
              if (navigator.canShare({ files: [apkFile] })) {
                await navigator.share({
                  title: 'تطبيق حسابات سلة',
                  text: shareText,
                  files: [apkFile],
                });
                return;
              }
            }
          }
        }
        await navigator.share({
          title: 'حسابات سلة',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      notify('تم نسخ رابط التطبيق للمشاركة بنجاح', 'success');
    } catch {
      notify(`رابط التطبيق: ${shareUrl}`, 'info', 5000);
    }
  }, [notify]);

  const runNativeApkDownloadAndInstall = useCallback(
    async (apkUrl: string, versionLabel: string, notes: string) => {
      setApkUpdateModal({
        version: versionLabel,
        notes,
        apkUrl,
        phase: 'downloading',
        progress: 0,
      });

      let listenerHandle: { remove: () => Promise<void> } | null = null;
      try {
        if (typeof AppShareNative.addListener === 'function') {
          listenerHandle = await AppShareNative.addListener('apkDownloadProgress', (data) => {
            const pct = typeof data?.progress === 'number' ? data.progress : -1;
            setApkUpdateModal((prev) =>
              prev && prev.phase === 'downloading'
                ? { ...prev, progress: pct >= 0 ? Math.min(100, pct) : prev.progress }
                : prev
            );
          });
        }

        const result = await AppShareNative.downloadAndInstallApk({ url: apkUrl });
        if (result?.status === 'permission_required') {
          setApkUpdateModal((prev) =>
            prev ? { ...prev, phase: 'permission_required', progress: 100 } : prev
          );
        } else {
          setApkUpdateModal((prev) =>
            prev ? { ...prev, phase: 'ready', progress: 100 } : prev
          );
        }
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : '';
        const friendlyError = rawMsg.includes('HTTP 404')
          ? 'لم يُعثر على ملف التحديث المنشور بعد؛ يرجى التأكد من نشر نسخة APK في GitHub Releases أو ضبط رابط التحديث في لوحة الإدارة.'
          : 'تعذر تنزيل ملف التحديث حالياً، يرجى التحقق من الاتصال بالإنترنت والمحاولة مرة أخرى.';
        setApkUpdateModal((prev) =>
          prev
            ? {
                ...prev,
                phase: 'error',
                errorMessage: friendlyError,
              }
            : prev
        );
      } finally {
        if (listenerHandle) {
          void listenerHandle.remove().catch(() => {});
        }
      }
    },
    []
  );

  const handleInstallReadyApk = useCallback(async () => {
    try {
      const result = await AppShareNative.installDownloadedApk();
      if (result?.status === 'permission_required') {
        notify('يرجى تفعيل خيار «السماح من هذا المصدر» ثم الضغط على إكمال التثبيت', 'info', 4500);
        return;
      }
      setApkUpdateModal((prev) =>
        prev ? { ...prev, phase: 'ready', progress: 100 } : prev
      );
    } catch {
      if (apkUpdateModal?.apkUrl) {
        void runNativeApkDownloadAndInstall(
          apkUpdateModal.apkUrl,
          apkUpdateModal.version,
          apkUpdateModal.notes
        );
      }
    }
  }, [apkUpdateModal, notify, runNativeApkDownloadAndInstall]);

  const handleCheckForAppUpdate = useCallback(async () => {
    if (checkingUpdate) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      notify(
        `وضع بدون إنترنت — الإصدار الحالي (${APP_VERSION}) يعمل محلياً دون اتصال`,
        'info',
        4000
      );
      return;
    }

    setCheckingUpdate(true);
    let updateInfo;
    try {
      updateInfo = await fetchAppUpdateControl();
    } catch {
      notify(
        'تعذر الوصول للخادم للتحقق من التحديث، التطبيق يعمل ببياناتك المحلية بأمان',
        'error'
      );
      setCheckingUpdate(false);
      return;
    }

    if (!updateInfo.updatesEnabled) {
      setCheckingUpdate(false);
      notify(
        `التحديث غير مفعّل من الإدارة حالياً، أنت على الإصدار (${APP_VERSION})`,
        'info'
      );
      return;
    }

    const remoteVersion = updateInfo.latestVersion.trim();
    const isSameOrOlderVersion =
      Boolean(remoteVersion) && compareVersions(remoteVersion, APP_VERSION) <= 0;

    if (isSameOrOlderVersion) {
      setCheckingUpdate(false);
      notify(`لا توجد تحديثات متاحة حالياً، أنت على أحدث إصدار (${APP_VERSION})`, 'info');
      return;
    }

    // Standalone Capacitor APK: download & launch Android's package installer directly inside the app
    if (isStandaloneCapacitorNative()) {
      setCheckingUpdate(false);
      setShowSideMenu(false);
      const targetApkUrl = updateInfo.apkDownloadUrl.trim() || DEFAULT_APK_UPDATE_URL;
      void runNativeApkDownloadAndInstall(
        targetApkUrl,
        remoteVersion || 'إصدار جديد',
        updateInfo.releaseNotes
      );
      return;
    }

    notify('جاري تحديث التطبيق إلى أحدث إصدار...', 'info', 4000);
    setShowSideMenu(false);

    try {
      let activatedUpdate = false;
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        const waitForInstalling = (reg: ServiceWorkerRegistration) =>
          new Promise<ServiceWorker | null>((resolve) => {
            const sw = reg.installing;
            if (!sw) {
              resolve(reg.waiting);
              return;
            }
            const timer = window.setTimeout(() => resolve(reg.waiting), 8000);
            sw.addEventListener('statechange', () => {
              if (sw.state === 'installed') {
                window.clearTimeout(timer);
                resolve(reg.waiting || sw);
              } else if (sw.state === 'redundant') {
                window.clearTimeout(timer);
                resolve(null);
              }
            });
          });

        for (const registration of registrations) {
          await registration.update().catch(() => {});
          const waitingWorker =
            registration.waiting || (await waitForInstalling(registration));
          if (waitingWorker) {
            activatedUpdate = true;
            await new Promise<void>((resolve) => {
              let settled = false;
              const done = () => {
                if (!settled) {
                  settled = true;
                  resolve();
                }
              };
              navigator.serviceWorker.addEventListener('controllerchange', done, {
                once: true,
              });
              window.setTimeout(done, 1500);
              waitingWorker.postMessage({ type: 'SKIP_WAITING' });
            });
          }
        }
      }

      // Refresh static asset caches only; never clear localStorage or IndexedDB accounting data
      if (!activatedUpdate && typeof window !== 'undefined' && 'caches' in window) {
        const keys = await window.caches.keys();
        await Promise.all(keys.map((key) => window.caches.delete(key)));
      }
    } catch {
      // Proceed with reload so the browser fetches latest app assets online
    } finally {
      setCheckingUpdate(false);
      window.setTimeout(() => {
        window.location.reload();
      }, 650);
    }
  }, [checkingUpdate, notify]);

  const evaluateAccess = useCallback(
    async (currentUser: User | null) => {
      if (!currentUser) {
        setIsAdmin(false);
        setSubscription(null);
        setAccessGranted(false);
        setLockReason('none');
        setShowAdminPanel(false);
        setCheckingAccess(false);
        return;
      }

      const cachedAdmin = readCachedAdminStatus(currentUser.uid);
      const cachedSub = readCachedSubscription(currentUser.uid);
      const cachedSubEval = cachedSub
        ? evaluateSubscriptionObject(cachedSub, deviceId)
        : null;

      let hasOptimisticAccess = false;
      if (cachedAdmin) {
        hasOptimisticAccess = true;
        setIsAdmin(true);
        setSubscription(null);
        setAccessGranted(true);
        setLockReason('none');
        setCheckingAccess(false);
        if (pendingAdminOpenRef.current || checkUrlHasAdminTrigger()) {
          pendingAdminOpenRef.current = false;
          setShowAdminGate(false);
          setShowAdminPanel(true);
        }
      } else if (cachedSubEval && cachedSubEval.accessGranted) {
        hasOptimisticAccess = true;
        setIsAdmin(false);
        setSubscription(cachedSubEval.subscription);
        setAccessGranted(true);
        setLockReason('none');
        setCheckingAccess(false);
      }

      const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;
      if (hasOptimisticAccess && !isOnline) {
        return;
      }

      if (!hasOptimisticAccess) {
        setCheckingAccess(true);
      }

      try {
        const adminOk = await checkUserIsAdmin(currentUser);
        if (adminOk) {
          setIsAdmin(true);
          setSubscription(null);
          setAccessGranted(true);
          setLockReason('none');

          if (pendingAdminOpenRef.current || checkUrlHasAdminTrigger()) {
            pendingAdminOpenRef.current = false;
            setShowAdminGate(false);
            setShowAdminPanel(true);
          }
          return;
        }

        const subRes = await verifyUserSubscription(currentUser, deviceId);
        setIsAdmin(false);
        setSubscription(subRes.subscription);
        setAccessGranted(subRes.accessGranted);
        setLockReason(subRes.lockReason);

        if (showAdminPanelRef.current) {
          setShowAdminPanel(false);
        }
      } catch {
        if (hasOptimisticAccess) {
          return;
        }
        // Fallback to local offline caches before locking access on network errors
        if (readCachedAdminStatus(currentUser.uid)) {
          setIsAdmin(true);
          setSubscription(null);
          setAccessGranted(true);
          setLockReason('none');
          return;
        }
        const fallbackSub = readCachedSubscription(currentUser.uid);
        if (fallbackSub) {
          const evaluated = evaluateSubscriptionObject(fallbackSub, deviceId);
          setIsAdmin(false);
          setSubscription(evaluated.subscription);
          setAccessGranted(evaluated.accessGranted);
          setLockReason(evaluated.lockReason);
          return;
        }
        setIsAdmin(false);
        setAccessGranted(false);
        setLockReason('none');
        notify('تعذر التحقق من حالة الاشتراك، تحقق من الاتصال بالإنترنت', 'error');
      } finally {
        setCheckingAccess(false);
      }
    },
    [deviceId, notify]
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      void evaluateAccess(firebaseUser);
    });
    const handleOnline = () => {
      if (auth.currentUser) {
        void evaluateAccess(auth.currentUser);
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      unsub();
      window.removeEventListener('online', handleOnline);
    };
  }, [evaluateAccess]);

  const triggerHiddenAdminEntry = useCallback(() => {
    if (isAdmin) {
      setShowAdminGate(false);
      setShowAdminPanel(true);
      return;
    }
    pendingAdminOpenRef.current = true;
    setShowAdminGate(true);
  }, [isAdmin]);

  useEffect(() => {
    if (checkUrlHasAdminTrigger()) {
      pendingAdminOpenRef.current = true;
      setShowAdminGate(true);
    }
    const handleHashChange = () => {
      if (checkUrlHasAdminTrigger()) {
        triggerHiddenAdminEntry();
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [triggerHiddenAdminEntry]);

  const handleHeaderSecretTap = () => {
    headerTapCountRef.current += 1;
    if (headerTapTimerRef.current) window.clearTimeout(headerTapTimerRef.current);
    if (headerTapCountRef.current >= 5) {
      headerTapCountRef.current = 0;
      triggerHiddenAdminEntry();
      return;
    }
    headerTapTimerRef.current = window.setTimeout(() => {
      headerTapCountRef.current = 0;
    }, 1800);
  };

  const handleSignInGoogle = useCallback(async () => {
    if (isStandaloneCapacitorNative()) {
      notify(
        'نافذة تسجيل دخول Google غير مدعومة داخل نسخة APK بدون ربط SHA-1 في Firebase؛ يرجى الدخول عبر «البريد الإلكتروني»',
        'info',
        5500
      );
      return;
    }
    setAuthActionBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        notify('تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية', 'info');
      } else if (code === 'auth/popup-blocked') {
        notify('المتصفح منع نافذة تسجيل الدخول، يرجى السماح بالنوافذ المنبثقة', 'error');
      } else {
        notify('تعذر تسجيل الدخول عبر Google، يرجى المحاولة مجدداً', 'error');
      }
    } finally {
      setAuthActionBusy(false);
    }
  }, [notify]);

  const handleSignInEmail = useCallback(
    async (email: string, password: string, mode: 'login' | 'register') => {
      setAuthActionBusy(true);
      try {
        if (mode === 'register') {
          const cred = await createUserWithEmailAndPassword(auth, email, password);
          try {
            await sendEmailVerification(cred.user);
            notify('تم إنشاء الحساب وإرسال رابط تأكيد إلى بريدك الإلكتروني', 'info');
          } catch {
            notify('تم إنشاء الحساب بنجاح، يرجى تأكيد بريدك الإلكتروني', 'info');
          }
        } else {
          await signInWithEmailAndPassword(auth, email, password);
        }
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: string }).code)
            : '';
        if (code === 'auth/operation-not-allowed') {
          notify(
            'تسجيل الدخول بالبريد الإلكتروني غير مفعّل بعد من وحدة تحكم Firebase — يرجى تفعيله أو استخدام Google',
            'error'
          );
        } else if (
          code === 'auth/invalid-credential' ||
          code === 'auth/wrong-password' ||
          code === 'auth/user-not-found'
        ) {
          notify('البريد الإلكتروني أو كلمة المرور غير صحيحة', 'error');
        } else if (code === 'auth/email-already-in-use') {
          notify('هذا البريد الإلكتروني مسجل مسبقاً، اختر تسجيل دخول', 'error');
        } else if (code === 'auth/weak-password') {
          notify('كلمة المرور ضعيفة، يجب أن لا تقل عن 6 أحرف', 'error');
        } else if (code === 'auth/invalid-email') {
          notify('صيغة البريد الإلكتروني غير صحيحة', 'error');
        } else if (code === 'auth/too-many-requests') {
          notify('محاولات كثيرة متتالية، يرجى الانتظار قليلاً ثم المحاولة', 'error');
        } else {
          notify('تعذر تسجيل الدخول بالبريد الإلكتروني، حاول مجدداً', 'error');
        }
      } finally {
        setAuthActionBusy(false);
      }
    },
    [notify]
  );

  const handleResendVerification = useCallback(async () => {
    if (!auth.currentUser) return;
    setAuthActionBusy(true);
    try {
      await sendEmailVerification(auth.currentUser);
      notify('تمت إعادة إرسال رابط التحقق إلى بريدك الإلكتروني', 'success');
    } catch {
      notify('تعذر إعادة إرسال رابط التحقق حالياً، حاول بعد لحظات', 'error');
    } finally {
      setAuthActionBusy(false);
    }
  }, [notify]);

  const handleRefreshStatus = useCallback(async () => {
    if (!auth.currentUser) return;
    setCheckingAccess(true);
    try {
      await auth.currentUser.reload();
    } catch {
      // Ignore reload failure and evaluate current user
    }
    setUser(auth.currentUser);
    await evaluateAccess(auth.currentUser);
  }, [evaluateAccess]);

  const handleSignOut = useCallback(async () => {
    setAuthActionBusy(true);
    try {
      const currentUid = auth.currentUser?.uid || user?.uid;
      pendingAdminOpenRef.current = false;
      setShowAdminPanel(false);
      setShowAdminGate(false);
      setShowSettingsModal(false);
      setPinUnlocked(false);
      setSecurityConfig(null);
      setBackupMeta(null);
      lastLoadedUidRef.current = null;
      lastSyncedSigRef.current = null;
      clearUserOfflineAccessCache(currentUid);
      await signOut(auth);
      notify('تم تسجيل الخروج بنجاح', 'info');
    } catch {
      notify('تعذر تسجيل الخروج حالياً', 'error');
    } finally {
      setAuthActionBusy(false);
    }
  }, [notify, user]);

  const handleRedeemCode = useCallback(
    async (rawCode: string): Promise<{ ok: boolean; message?: string }> => {
      if (!user) {
        return { ok: false, message: 'يرجى تسجيل الدخول أولاً' };
      }
      const res = await redeemActivationCode(user, rawCode, deviceId);
      if (res.ok) {
        setSubscription(res.subscription);
        setAccessGranted(true);
        setLockReason('none');
        notify('تم تفعيل اشتراكك بنجاح، أهلاً بك في حسابات سلة!', 'success');
        return { ok: true };
      }
      return { ok: false, message: res.message };
    },
    [deviceId, notify, user]
  );

  const isSubscriptionExpired = Boolean(
    !isAdmin &&
    subscription &&
    subscription.expiresAtMs > 0 &&
    subscription.expiresAtMs <= Date.now()
  );

  const effectiveLockReason: LockReason = isAdmin
    ? 'none'
    : isSubscriptionExpired
    ? 'expired'
    : lockReason;

  const canAccessWorkspace = Boolean(
    authReady &&
    user &&
    (isAdmin || (accessGranted && !isSubscriptionExpired))
  );
  const workspaceUid = canAccessWorkspace && user ? user.uid : null;

  // Active runtime check to instantly lock out any subscriber whose subscription has expired
  useEffect(() => {
    if (isAdmin || !user || !subscription || !subscription.expiresAtMs) return;

    const checkSubscriptionExpiry = () => {
      if (subscription.expiresAtMs <= Date.now()) {
        setAccessGranted(false);
        setLockReason('expired');
        setPinUnlocked(false);
      }
    };

    checkSubscriptionExpiry();
    const interval = window.setInterval(checkSubscriptionExpiry, 15000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkSubscriptionExpiry();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', checkSubscriptionExpiry);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', checkSubscriptionExpiry);
    };
  }, [isAdmin, user, subscription]);

  // Load user PIN security config & cloud backup metadata offline-first
  useEffect(() => {
    let active = true;
    if (!workspaceUid || !user) {
      setSecurityConfig(null);
      setBackupMeta(null);
      setPinUnlocked(false);
      setCheckingSecurity(false);
      lastLoadedUidRef.current = null;
      lastSyncedSigRef.current = null;
      return;
    }

    const uidChanged = lastLoadedUidRef.current !== workspaceUid;
    if (uidChanged) {
      lastLoadedUidRef.current = workspaceUid;
      lastSyncedSigRef.current = null;
      setPinUnlocked(false);
    }

    const cachedSec = readCachedSecurityConfig(workspaceUid);
    const cachedMeta = readCachedBackupMeta(workspaceUid);
    const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine;

    const applyAutoSyncPref = (meta: UserBackupMeta | null) => {
      try {
        const localPref = localStorage.getItem(`alghaith_autosync_${workspaceUid}`);
        if (localPref === 'false') {
          setAutoSyncEnabled(false);
        } else if (localPref === 'true') {
          setAutoSyncEnabled(true);
        } else if (meta) {
          setAutoSyncEnabled(meta.autoSyncEnabled);
        } else {
          setAutoSyncEnabled(true);
        }
      } catch {
        setAutoSyncEnabled(meta ? meta.autoSyncEnabled : true);
      }
    };

    if (cachedSec) {
      setSecurityConfig(cachedSec);
      if (cachedMeta) {
        setBackupMeta(cachedMeta);
      }
      if (!cachedSec.pinEnabled) {
        setPinUnlocked(true);
      }
      applyAutoSyncPref(cachedMeta);
      setCheckingSecurity(false);
    } else if (!isOnline) {
      if (cachedMeta) {
        setBackupMeta(cachedMeta);
      }
      applyAutoSyncPref(cachedMeta);
      setPinUnlocked(true);
      setCheckingSecurity(false);
      return;
    } else {
      setCheckingSecurity(true);
    }

    if (!isOnline) {
      return;
    }

    Promise.all([
      fetchUserSecurity(workspaceUid).catch(() => cachedSec),
      fetchUserBackupMeta(workspaceUid).catch(() => cachedMeta),
    ])
      .then(([secCfg, bMeta]) => {
        if (!active) return;
        setSecurityConfig(secCfg);
        setBackupMeta(bMeta);
        if (!secCfg?.pinEnabled) {
          setPinUnlocked(true);
        }
        applyAutoSyncPref(bMeta);
      })
      .finally(() => {
        if (active) setCheckingSecurity(false);
      });

    return () => {
      active = false;
    };
  }, [workspaceUid, user]);

  // Load & background-sync Orders field visibility (Offline-First localStorage + Firebase)
  useEffect(() => {
    let active = true;
    const localVis = readLocalOrderFieldVisibility(workspaceUid);
    setOrderFieldVisibility(localVis);

    if (!workspaceUid) return;

    const syncNow = () => {
      void fetchAndSyncOrderFieldVisibility(workspaceUid)
        .then((synced) => {
          if (active) setOrderFieldVisibility(synced);
        })
        .catch(() => {
          // Keep offline cache silently
        });
    };

    syncNow();
    window.addEventListener('online', syncNow);
    return () => {
      active = false;
      window.removeEventListener('online', syncNow);
    };
  }, [workspaceUid]);

  const handleToggleOrderField = useCallback(
    (field: OrderFieldKey) => {
      setOrderFieldVisibility((prev) => {
        const next: OrderFieldVisibility = {
          ...DEFAULT_ORDER_FIELD_VISIBILITY,
          ...prev,
          [field]: !prev[field],
        };
        writeLocalOrderFieldVisibility(workspaceUid, next);
        if (workspaceUid) {
          void syncOrderFieldVisibilityToCloud(workspaceUid, next).catch(() => {
            // Marked pending for next online sync
          });
        }
        return next;
      });
    },
    [workspaceUid]
  );

  const handleSubmitContactMessage = useCallback(
    (message: string) => {
      if (!user) {
        notify('يرجى تسجيل الدخول لإرسال رسالتك', 'error');
        return;
      }
      void sendSupportContactMessage(user, message)
        .then(() => {
          notify('تم إرسال رسالتك بنجاح', 'success');
        })
        .catch((err: unknown) => {
          const isOfflineErr = err instanceof Error && err.message === 'offline';
          notify(
            isOfflineErr
              ? 'تعذر إرسال الرسالة لعدم توفر اتصال بالإنترنت، يرجى المحاولة عند توفر الاتصال'
              : 'تعذر إرسال الرسالة حالياً، يرجى المحاولة لاحقاً',
            'error'
          );
        });
    },
    [notify, user]
  );

  const {
    state,
    loadingWorkspace,
    saveOrderItems,
    batchImportSallaOrders,
    updateOrderStatusBulk,
    toggleOrderCollected,
    deleteOrderByNo,
    addSupplier,
    deleteSupplier,
    addShippingCompany,
    updateShippingCompany,
    deleteShippingCompany,
    addPayment,
    deletePayment,
    addModification,
    deleteModification,
    addReturn,
    deleteReturn,
    setOpeningCashBalance,
    addManualCashboxEntry,
    deleteManualCashboxEntry,
    clearAllData,
    restoreWorkspaceState,
  } = useAppStore(workspaceUid);

  // Debounced encrypted auto-sync after workspace finishes loading
  useEffect(() => {
    const justFinishedLoading = prevLoadingWorkspaceRef.current && !loadingWorkspace;
    prevLoadingWorkspaceRef.current = loadingWorkspace;

    if (!workspaceUid || !user || loadingWorkspace || checkingSecurity) return;

    const currentSig = buildStateSignature(state);
    if (justFinishedLoading || lastSyncedSigRef.current === null) {
      lastSyncedSigRef.current = currentSig;
      return;
    }

    if (!autoSyncEnabled || currentSig === lastSyncedSigRef.current) return;

    // Protect existing non-empty cloud backup from accidental blank-state overwrite
    if (!hasAnyAccountingData(state) && backupMeta && backupMeta.ordersCount + backupMeta.suppliersCount + backupMeta.paymentsCount > 0) {
      return;
    }

    const timer = window.setTimeout(() => {
      setSyncingBackup(true);
      void saveEncryptedUserBackup(user, state, true)
        .then((res) => {
          lastSyncedSigRef.current = currentSig;
          setBackupMeta(res.meta);
        })
        .catch(() => {
          // Silent retry on next mutation; manual backup exposes errors directly
        })
        .finally(() => {
          setSyncingBackup(false);
        });
    }, 2600);

    return () => window.clearTimeout(timer);
  }, [autoSyncEnabled, backupMeta, checkingSecurity, loadingWorkspace, state, user, workspaceUid]);

  const handleManualBackup = useCallback(async () => {
    if (!user) return;
    setSyncingBackup(true);
    try {
      const res = await saveEncryptedUserBackup(user, state, autoSyncEnabled);
      lastSyncedSigRef.current = buildStateSignature(state);
      setBackupMeta(res.meta);
      notify(
        res.trimmedImages
          ? 'تم حفظ النسخة الاحتياطية المشفرة (تم استثناء الصور الكبيرة لتوافق السعة)'
          : 'تم حفظ النسخة الاحتياطية المشفرة وربطها ببريدك بنجاح',
        'success'
      );
    } catch {
      notify('تعذر حفظ النسخة الاحتياطية في السحابة، تأكد من الاتصال', 'error');
    } finally {
      setSyncingBackup(false);
    }
  }, [autoSyncEnabled, notify, state, user]);

  const handleRestoreBackup = useCallback(async () => {
    if (!user) return;
    setSyncingBackup(true);
    try {
      const res = await restoreEncryptedUserBackup(user);
      if (!res) {
        notify('لا توجد نسخة احتياطية محفوظة لهذا الحساب بعد', 'info');
        return;
      }
      await restoreWorkspaceState(res.state);
      lastSyncedSigRef.current = buildStateSignature(res.state);
      setBackupMeta(res.meta);
      notify('تمت استعادة النسخة الاحتياطية المشفرة بالكامل بنجاح', 'success');
    } catch {
      notify('تعذر فك تشفير أو استعادة النسخة الاحتياطية', 'error');
    } finally {
      setSyncingBackup(false);
    }
  }, [notify, restoreWorkspaceState, user]);

  const handleToggleAutoSync = useCallback(
    async (enabled: boolean) => {
      setAutoSyncEnabled(enabled);
      if (user) {
        try {
          localStorage.setItem(`alghaith_autosync_${user.uid}`, String(enabled));
        } catch {
          // Ignore local storage errors
        }
        if (enabled && hasAnyAccountingData(state)) {
          setSyncingBackup(true);
          try {
            const res = await saveEncryptedUserBackup(user, state, true);
            lastSyncedSigRef.current = buildStateSignature(state);
            setBackupMeta(res.meta);
          } catch {
            // Will retry on next change
          } finally {
            setSyncingBackup(false);
          }
        }
      }
      notify(
        enabled ? 'تم تفعيل المزامنة السحابية التلقائية' : 'تم إيقاف المزامنة التلقائية',
        'info'
      );
    },
    [notify, state, user]
  );

  const cashboxSummary = useMemo(() => computeCashboxLedger(state), [state]);
  const activeSheetMeta = ALL_SHEETS.find((s) => s.id === activeSheet) || ALL_SHEETS[0];

  const selectSheet = (id: SheetId) => {
    setActiveSheet(id);
    setShowMoreSheet(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const renderMainBody = () => {
    if (!authReady || (user && checkingAccess) || (canAccessWorkspace && checkingSecurity)) {
      return (
        <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex items-center justify-center p-4" dir="rtl">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl px-8 py-8 flex flex-col items-center gap-3 shadow-sm">
            <img
              src="./assets/aistudio/1797279441877_42a7c9d0.jpg"
              alt="شعار تطبيق حسابات سلة"
              className="w-14 h-14 rounded-2xl object-contain bg-white border border-slate-200 p-1 shadow-xs"
            />
            <Loader2 className="w-7 h-7 animate-spin text-teal-700 dark:text-teal-400" />
            <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
              جاري التحقق من الحساب والأمان في حسابات سلة...
            </p>
          </div>
        </div>
      );
    }

    if (showAdminPanel && isAdmin) {
      return (
        <AdminPanel
          onClose={() => {
            setShowAdminPanel(false);
            if (window.location.hash === '#admin') {
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
            }
          }}
          onNotify={notify}
        />
      );
    }

    if (!canAccessWorkspace || !user) {
      return (
        <LockScreen
          user={user}
          subscription={subscription}
          lockReason={effectiveLockReason}
          deviceId={deviceId}
          isLoading={authActionBusy || checkingAccess}
          onSignInGoogle={handleSignInGoogle}
          onSignInEmail={handleSignInEmail}
          onResendVerification={handleResendVerification}
          onSignOut={handleSignOut}
          onRedeemCode={handleRedeemCode}
          onRefreshStatus={handleRefreshStatus}
          onTriggerHiddenAdmin={triggerHiddenAdminEntry}
        />
      );
    }

    if (securityConfig?.pinEnabled && !pinUnlocked) {
      return (
        <PinLockScreen
          user={user}
          securityConfig={securityConfig}
          onUnlock={() => setPinUnlocked(true)}
          onRecovered={(nextConfig) => {
            setSecurityConfig(nextConfig);
            setPinUnlocked(true);
          }}
          onSignOut={handleSignOut}
          onNotify={notify}
        />
      );
    }

    return (
      <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col transition-colors">
        {/* Compact Android Top App Bar */}
        <header className="sticky top-0 z-30 min-h-14 pt-safe bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            {activeSheet === 'home' && (
              <button
                type="button"
                onClick={() => setShowSideMenu(true)}
                aria-label="فتح القائمة الجانبية"
                title="القائمة"
                className="min-h-[38px] min-w-[38px] rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-colors shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
            )}
            <div
              onClick={handleHeaderSecretTap}
              className="flex items-center gap-1.5 sm:gap-2 min-w-0 select-none cursor-default"
            >
              <img
                src="./assets/aistudio/1797279441877_42a7c9d0.jpg"
                alt="شعار تطبيق حسابات سلة"
                className="w-8 h-8 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 p-0.5 shadow-xs shrink-0"
              />
              <span className="text-sm sm:text-base md:text-lg font-bold font-display text-slate-900 dark:text-slate-100 whitespace-nowrap truncate">
                {storeBranding.storeName.trim() || 'حسابات سلة'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowShippingModal(true)}
              className="min-h-[38px] min-w-[38px] px-2 sm:px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Truck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span className="hidden sm:inline">شركات الشحن</span>
            </button>

            <button
              type="button"
              onClick={() => selectSheet('cashbox')}
              className="h-9 px-2.5 sm:px-3 rounded-xl bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>الصندوق:</span>
              <span className="font-num font-bold">
                {formatCurrency(cashboxSummary.currentBalance)}
              </span>
            </button>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              title="الإعدادات"
              className="min-h-[38px] min-w-[38px] px-2 sm:px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Settings className="w-4 h-4" />
              <span className="hidden sm:inline">الإعدادات</span>
            </button>
          </div>
        </header>

        {/* Main Layout Content Workspace */}
        <div className="flex-1 w-full max-w-[1440px] mx-auto flex flex-col">
          {activeSheet !== 'home' && (
            <div className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-2.5 flex items-center justify-between">
              <button
                type="button"
                onClick={() => selectSheet('home')}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-teal-50 dark:bg-teal-950/70 hover:bg-teal-100 dark:hover:bg-teal-900/70 text-teal-800 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Home className="w-4 h-4" />
                <span>العودة للرئيسية</span>
              </button>
              <span className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {activeSheetMeta.label}
              </span>
            </div>
          )}

          {/* Main Content Viewport */}
          <main className="flex-1 min-w-0 p-3 md:p-5 lg:p-6 pb-24 lg:pb-8 space-y-4">
            {loadingWorkspace ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-12 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-teal-700 dark:text-teal-400" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  جاري تحميل بيانات حسابك المحاسبية...
                </p>
              </div>
            ) : (
              <>
                {activeSheet === 'home' && (
                  <HomeScreen
                    state={state}
                    branding={storeBranding}
                    onSelectSheet={selectSheet}
                    onOpenShippingModal={() => setShowShippingModal(true)}
                    onOpenSettings={() => setShowSettingsModal(true)}
                    onNotify={notify}
                  />
                )}

                {activeSheet === 'orders' && (
                  <OrdersSheet
                    orders={state.orders}
                    suppliers={state.suppliers}
                    shippingCompanies={state.shippingCompanies}
                    onOpenShippingModal={() => setShowShippingModal(true)}
                    onSaveOrder={saveOrderItems}
                    onUpdateStatusBulk={updateOrderStatusBulk}
                    onToggleCollected={toggleOrderCollected}
                    onDeleteOrder={deleteOrderByNo}
                    onRequestSecureDelete={requestSecureDelete}
                    onNotify={notify}
                    onBatchImportSallaOrders={batchImportSallaOrders}
                    fieldVisibility={orderFieldVisibility}
                  />
                )}

                {activeSheet === 'suppliers' && (
                  <SuppliersSheet
                    state={state}
                    onAddSupplier={addSupplier}
                    onDeleteSupplier={deleteSupplier}
                    onRequestSecureDelete={requestSecureDelete}
                    onAddShippingCompany={addShippingCompany}
                    onNotify={notify}
                  />
                )}

                {activeSheet === 'payments' && (
                  <PaymentsSheet
                    state={state}
                    onAddPayment={addPayment}
                    onDeletePayment={deletePayment}
                    onRequestSecureDelete={requestSecureDelete}
                    onNotify={notify}
                  />
                )}

                {activeSheet === 'modifications' && (
                  <ModificationsSheet
                    state={state}
                    onOpenShippingModal={() => setShowShippingModal(true)}
                    onAddModification={addModification}
                    onDeleteModification={deleteModification}
                    onRequestSecureDelete={requestSecureDelete}
                    onNotify={notify}
                  />
                )}

                {activeSheet === 'returns' && (
                  <ReturnsSheet
                    state={state}
                    onOpenShippingModal={() => setShowShippingModal(true)}
                    onAddReturn={addReturn}
                    onDeleteReturn={deleteReturn}
                    onRequestSecureDelete={requestSecureDelete}
                    onNotify={notify}
                  />
                )}

                {activeSheet === 'cashbox' && (
                  <CashboxSheet
                    state={state}
                    onSetOpeningBalance={setOpeningCashBalance}
                    onAddManualEntry={addManualCashboxEntry}
                    onDeleteManualEntry={deleteManualCashboxEntry}
                    onRequestSecureDelete={requestSecureDelete}
                    onNotify={notify}
                    onToggleCollected={toggleOrderCollected}
                  />
                )}

                {activeSheet === 'reports' && <ReportsSheet state={state} onNotify={notify} />}
              </>
            )}
          </main>
        </div>

        {/* Mobile Fixed Android Material Bottom Navigation Bar */}
        <nav
          aria-label="التنقل الرئيسي"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
        >
          <div className="grid grid-cols-2 h-16 items-center max-w-md mx-auto px-4">
            <button
              type="button"
              onClick={() => selectSheet('home')}
              className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                activeSheet === 'home'
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Home className="w-5 h-5" />
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                الرئيسية
              </span>
            </button>

            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="h-full flex flex-col items-center justify-center gap-0.5 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
            >
              <Settings className="w-5 h-5" />
              <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                الإعدادات
              </span>
            </button>
          </div>
        </nav>

        {/* Android Material Bottom Sheet for Secondary Sheets */}
        {showMoreSheet && (
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end justify-center lg:hidden"
            onClick={() => setShowMoreSheet(false)}
          >
            <div
              className="w-full bg-white dark:bg-slate-900 rounded-t-3xl p-5 pb-8 space-y-4 shadow-xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  الأوراق الإضافية ({activeSheetMeta.label})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowMoreSheet(false)}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2">
                {ALL_SHEETS.filter((s) =>
                  ['modifications', 'returns', 'reports'].includes(s.id)
                ).map((item) => {
                  const Icon = item.icon;
                  const isActive = activeSheet === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectSheet(item.id)}
                      className={`w-full min-h-[52px] px-4 rounded-2xl flex items-center gap-3 text-sm font-semibold border transition-colors ${
                        isActive
                          ? 'bg-teal-50 dark:bg-teal-950/60 border-teal-200 dark:border-teal-800 text-teal-800 dark:text-teal-300'
                          : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Icon className="w-5 h-5 text-teal-700 dark:text-teal-400" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Manual Shipping Companies Modal */}
        <ShippingCompanyModal
          isOpen={showShippingModal}
          onClose={() => setShowShippingModal(false)}
          companies={state.shippingCompanies}
          onAddCompany={addShippingCompany}
          onUpdateCompany={updateShippingCompany}
          onDeleteCompany={deleteShippingCompany}
          onRequestSecureDelete={requestSecureDelete}
          onNotify={notify}
        />

        {/* Settings, Backup & PIN Lock Modal */}
        <SettingsModal
          isOpen={showSettingsModal}
          onClose={() => setShowSettingsModal(false)}
          user={user}
          isAdmin={isAdmin}
          subscription={subscription}
          state={state}
          branding={storeBranding}
          onBrandingUpdated={setStoreBranding}
          shippingCompaniesCount={state.shippingCompanies.length}
          securityConfig={securityConfig}
          backupMeta={backupMeta}
          autoSyncEnabled={autoSyncEnabled}
          syncingBackup={syncingBackup}
          onToggleAutoSync={handleToggleAutoSync}
          onManualBackup={handleManualBackup}
          onRestoreBackup={handleRestoreBackup}
          onSecurityUpdated={(cfg) => setSecurityConfig(cfg)}
          onLockNow={() => setPinUnlocked(false)}
          onOpenShippingModal={() => setShowShippingModal(true)}
          onSignOut={handleSignOut}
          onClearAllData={clearAllData}
          onRequestSecureDelete={requestSecureDelete}
          onCheckForUpdate={handleCheckForAppUpdate}
          checkingUpdate={checkingUpdate}
          onNotify={notify}
        />

        {/* Global Security Confirmation Modal for All Deletions */}
        <SecurityConfirmModal
          isOpen={deleteModalState.isOpen}
          onClose={() => setDeleteModalState((prev) => ({ ...prev, isOpen: false }))}
          title={deleteModalState.title}
          itemName={deleteModalState.itemName}
          securityConfig={securityConfig}
          onConfirm={deleteModalState.onConfirm}
        />

        {/* Side Menu Drawer (< 50% width) */}
        <SideMenuDrawer
          isOpen={showSideMenu}
          onClose={() => setShowSideMenu(false)}
          currencyCode={currencyCode}
          onSelectCurrency={handleSelectCurrency}
          darkMode={darkMode}
          onToggleDarkMode={handleToggleDarkMode}
          onShareApp={handleShareApp}
          onCheckForUpdate={handleCheckForAppUpdate}
          onOpenContact={() => setShowContactModal(true)}
          onOpenSystemManagement={() => setShowSystemManagementModal(true)}
          checkingUpdate={checkingUpdate}
        />

        {/* Background Support Contact Modal */}
        <ContactUsModal
          isOpen={showContactModal}
          onClose={() => setShowContactModal(false)}
          onSubmitMessage={handleSubmitContactMessage}
          onNotify={notify}
        />

        {/* System Management (11 Orders Field Toggles) */}
        <SystemManagementModal
          isOpen={showSystemManagementModal}
          onClose={() => setShowSystemManagementModal(false)}
          visibility={orderFieldVisibility}
          onToggleField={handleToggleOrderField}
        />

        {/* Standalone APK Self-Update Modal (downloads & installs directly inside app) */}
        {apkUpdateModal && (
          <div
            className="fixed inset-0 z-[65] bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
            dir="rtl"
            onClick={() => {
              if (apkUpdateModal.phase !== 'downloading') {
                setApkUpdateModal(null);
              }
            }}
          >
            <div
              className="w-full md:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {apkUpdateModal.phase === 'downloading'
                    ? 'جاري تنزيل التحديث...'
                    : apkUpdateModal.phase === 'permission_required'
                    ? 'مطلوب إذن تثبيت التحديث'
                    : apkUpdateModal.phase === 'error'
                    ? 'تعذر تنزيل التحديث'
                    : 'جاهز لتثبيت التحديث'}
                </h3>
                {apkUpdateModal.phase !== 'downloading' && (
                  <button
                    type="button"
                    onClick={() => setApkUpdateModal(null)}
                    aria-label="إغلاق"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              <div className="p-3.5 rounded-2xl bg-teal-50/70 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800/70 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">الإصدار المثبت حالياً:</span>
                  <span className="font-num font-bold text-slate-900 dark:text-slate-100">
                    {APP_VERSION}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300">الإصدار المتاح:</span>
                  <span className="font-num font-bold text-teal-800 dark:text-teal-300">
                    {apkUpdateModal.version}
                  </span>
                </div>
              </div>

              {apkUpdateModal.notes && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  {apkUpdateModal.notes}
                </div>
              )}

              {apkUpdateModal.phase === 'downloading' && (
                <div className="space-y-2">
                  <div className="w-full h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-teal-600 transition-all duration-200 rounded-full"
                      style={{ width: `${Math.max(8, apkUpdateModal.progress)}%` }}
                    />
                  </div>
                  <p className="text-xs text-center font-num font-semibold text-teal-700 dark:text-teal-300">
                    {apkUpdateModal.progress > 0
                      ? `جاري التحميل... ${apkUpdateModal.progress}%`
                      : 'جاري الاتصال وتنزيل حزمة التحديث...'}
                  </p>
                </div>
              )}

              {apkUpdateModal.phase === 'permission_required' && (
                <p className="text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl p-3 leading-relaxed">
                  تم تنزيل التحديث بنجاح. يرجى تفعيل خيار «السماح بتثبيت التطبيقات من هذا المصدر» في الشاشة التي فُتحت، ثم الرجوع والضغط على زر «إكمال التثبيت الآن».
                </p>
              )}

              {apkUpdateModal.phase === 'ready' && (
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  تم تنزيل التحديث وفتح نافذة تثبيت أندرويد. اضغط «تثبيت» لتحديث التطبيق فوراً وستبقى جميع بياناتك المحاسبية المحلية والسحابية محفوظة بالكامل.
                </p>
              )}

              {apkUpdateModal.phase === 'error' && (
                <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-xl p-3 leading-relaxed">
                  {apkUpdateModal.errorMessage || 'تعذر تنزيل التحديث حالياً.'}
                </p>
              )}

              <div className="flex gap-2">
                {(apkUpdateModal.phase === 'permission_required' || apkUpdateModal.phase === 'ready') && (
                  <button
                    type="button"
                    onClick={() => void handleInstallReadyApk()}
                    className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
                  >
                    {apkUpdateModal.phase === 'permission_required'
                      ? 'إكمال التثبيت الآن'
                      : 'فتح نافذة التثبيت مجدداً'}
                  </button>
                )}
                {apkUpdateModal.phase === 'error' && (
                  <button
                    type="button"
                    onClick={() =>
                      void runNativeApkDownloadAndInstall(
                        apkUpdateModal.apkUrl,
                        apkUpdateModal.version,
                        apkUpdateModal.notes
                      )
                    }
                    className="flex-1 min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold transition-colors"
                  >
                    إعادة المحاولة
                  </button>
                )}
                {apkUpdateModal.phase !== 'downloading' && (
                  <button
                    type="button"
                    onClick={() => setApkUpdateModal(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold transition-colors"
                  >
                    إغلاق
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {renderMainBody()}

      {/* Hidden Admin Authentication Gate Modal */}
      {showAdminGate && (
        <div
          className="fixed inset-0 z-[60] bg-black/60 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
          dir="rtl"
          onClick={() => {
            pendingAdminOpenRef.current = false;
            setShowAdminGate(false);
          }}
        >
          <div
            className="w-full md:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-800 text-teal-400 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">بوابة التحقق الإداري</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  pendingAdminOpenRef.current = false;
                  setShowAdminGate(false);
                }}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!user ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-600 leading-relaxed">
                  هذه المنطقة مخصصة لصاحب التطبيق فقط. سجّل الدخول بحساب المدير المصرح به للتحقق
                  من الصلاحيات عبر الخادم.
                </p>
                <button
                  type="button"
                  disabled={authActionBusy}
                  onClick={() => void handleSignInGoogle()}
                  className="w-full min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {authActionBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <LogIn className="w-4 h-4" />
                  )}
                  <span>تسجيل الدخول بحساب المدير</span>
                </button>
              </div>
            ) : !isAdmin ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs leading-relaxed">
                  الحساب الحالي (
                  <span className="font-num font-semibold" dir="ltr">
                    {user.email}
                  </span>
                  ) غير مصرح له بالدخول إلى لوحة الإدارة.
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={authActionBusy}
                    onClick={() => void handleSignInGoogle()}
                    className="flex-1 min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>تبديل لحساب المدير</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      pendingAdminOpenRef.current = false;
                      setShowAdminGate(false);
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-slate-700 text-xs font-medium"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setShowAdminGate(false);
                  setShowAdminPanel(true);
                }}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>فتح لوحة الإدارة</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Offline Connectivity Indicator */}
      <OfflineIndicator />

      {/* Material Snackbar Toast */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] w-[calc(100%-2rem)] max-w-md">
          <div
            className={`px-4 py-3 rounded-2xl shadow-lg text-white text-xs md:text-sm font-medium flex items-center gap-2.5 ${
              toast.tone === 'error'
                ? 'bg-rose-700'
                : toast.tone === 'info'
                  ? 'bg-slate-900'
                  : 'bg-teal-800'
            }`}
          >
            {toast.tone === 'error' ? (
              <AlertCircle className="w-4 h-4 shrink-0" />
            ) : toast.tone === 'info' ? (
              <Info className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span className="flex-1">{toast.message}</span>
          </div>
        </div>
      )}
    </>
  );
}

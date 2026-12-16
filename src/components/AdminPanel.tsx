import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  ShieldCheck,
  Plus,
  Copy,
  Check,
  RefreshCw,
  Ban,
  CheckCircle2,
  Clock,
  Unlink,
  CalendarPlus,
  Search,
  X,
  Loader2,
  KeyRound,
  LockKeyhole,
  ShoppingBag,
  MessageSquare,
} from 'lucide-react';
import { AdminCodeRow, AdminPinRecoveryInfo, SupportMessageRecord } from '../types';
import {
  createActivationCode,
  extendCodeAndSubscription,
  fetchAdminCodesList,
  fetchAppUpdateControl,
  saveAppUpdateControl,
  setCodeAndSubscriptionStatus,
  unbindSubscriberDevice,
} from '../services/subscriptionService';
import { APP_VERSION, DEFAULT_APK_UPDATE_URL } from '../config/appVersion';
import {
  createAdminPinRecoveryToken,
  fetchAdminPinRecoveries,
} from '../services/securityAndBackupService';
import {
  fetchAdminSupportMessages,
  markSupportMessageRead,
} from '../services/supportContactService';
import { SallaTestModal } from './SallaTestModal';

interface AdminPanelProps {
  onClose: () => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

const PRESET_DURATIONS = [
  { days: 30, label: '30 يوماً' },
  { days: 90, label: '90 يوماً' },
  { days: 365, label: '365 يوماً' },
];

type FilterTab = 'all' | 'active' | 'used' | 'expired' | 'revoked';

function getDisplayStatus(row: AdminCodeRow): {
  key: FilterTab;
  label: string;
  colorClass: string;
} {
  if (row.status === 'revoked') {
    return { key: 'revoked', label: 'موقوف', colorClass: 'text-rose-700 dark:text-rose-400' };
  }
  if (row.status === 'used' && row.expiresAtMs && row.expiresAtMs <= Date.now()) {
    return { key: 'expired', label: 'منتهي', colorClass: 'text-amber-700 dark:text-amber-400' };
  }
  if (row.status === 'used') {
    return { key: 'used', label: 'مستخدم (نشط)', colorClass: 'text-emerald-700 dark:text-emerald-400' };
  }
  return { key: 'active', label: 'متاح للتفعيل', colorClass: 'text-sky-700 dark:text-sky-400' };
}

function formatDateTime(ms: number | null): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const AdminPanel: React.FC<AdminPanelProps> = ({ onClose, onNotify }) => {
  const [rows, setRows] = useState<AdminCodeRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Code Generator state
  const [subscriberName, setSubscriberName] = useState('');
  const [durationDays, setDurationDays] = useState<number>(30);
  const [customDaysInput, setCustomDaysInput] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [lastGeneratedCode, setLastGeneratedCode] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  // Filter / Search / Extend Modal / PIN Recovery
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [extendTarget, setExtendTarget] = useState<AdminCodeRow | null>(null);
  const [extendDays, setExtendDays] = useState('30');
  const [recoveryMap, setRecoveryMap] = useState<Map<string, AdminPinRecoveryInfo>>(new Map());
  const [latestRecoveryModal, setLatestRecoveryModal] = useState<AdminPinRecoveryInfo | null>(null);
  const [updatesEnabled, setUpdatesEnabled] = useState(false);
  const [latestUpdateVersion, setLatestUpdateVersion] = useState('');
  const [updateReleaseNotes, setUpdateReleaseNotes] = useState('');
  const [apkDownloadUrl, setApkDownloadUrl] = useState('');
  const [togglingUpdates, setTogglingUpdates] = useState(false);
  const [showSallaTestModal, setShowSallaTestModal] = useState(false);
  const [supportMessages, setSupportMessages] = useState<SupportMessageRecord[]>([]);
  const [showInbox, setShowInbox] = useState(false);

  const loadCodes = useCallback(async () => {
    setLoading(true);
    try {
      const [list, recoveries, remoteUpdateCtrl, inboxMessages] = await Promise.all([
        fetchAdminCodesList(),
        fetchAdminPinRecoveries(),
        fetchAppUpdateControl().catch(() => ({
          updatesEnabled: false,
          latestVersion: '',
          releaseNotes: '',
          apkDownloadUrl: '',
          updatedAtMs: 0,
        })),
        fetchAdminSupportMessages().catch(() => [] as SupportMessageRecord[]),
      ]);
      setRows(list);
      setRecoveryMap(recoveries);
      setUpdatesEnabled(remoteUpdateCtrl.updatesEnabled);
      setLatestUpdateVersion(remoteUpdateCtrl.latestVersion);
      setUpdateReleaseNotes(remoteUpdateCtrl.releaseNotes);
      setApkDownloadUrl(remoteUpdateCtrl.apkDownloadUrl);
      setSupportMessages(inboxMessages);
    } catch {
      onNotify('تعذر تحميل قائمة الأكواد والمشتركين', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadCodes();
  }, [loadCodes]);

  const handleMarkMessageRead = async (msgId: string) => {
    try {
      await markSupportMessageRead(msgId);
      setSupportMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, status: 'read' } : m))
      );
    } catch {
      onNotify('تعذر تحديث حالة الرسالة', 'error');
    }
  };

  const handleToggleUserUpdates = async () => {
    const nextValue = !updatesEnabled;
    setTogglingUpdates(true);
    try {
      const saved = await saveAppUpdateControl({
        updatesEnabled: nextValue,
        latestVersion: latestUpdateVersion,
        releaseNotes: updateReleaseNotes,
        apkDownloadUrl,
      });
      setUpdatesEnabled(saved.updatesEnabled);
      setLatestUpdateVersion(saved.latestVersion);
      setUpdateReleaseNotes(saved.releaseNotes);
      setApkDownloadUrl(saved.apkDownloadUrl);
      onNotify(
        saved.updatesEnabled
          ? 'تم تفعيل التحديث للمستخدمين بنجاح'
          : 'تم إيقاف التحديث للمستخدمين',
        saved.updatesEnabled ? 'success' : 'info'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.includes('https://') ? msg : 'تعذر حفظ حالة التحديث، تأكد من الاتصال بالإنترنت',
        'error'
      );
    } finally {
      setTogglingUpdates(false);
    }
  };

  const handleSaveUpdateMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    setTogglingUpdates(true);
    try {
      const saved = await saveAppUpdateControl({
        updatesEnabled,
        latestVersion: latestUpdateVersion,
        releaseNotes: updateReleaseNotes,
        apkDownloadUrl,
      });
      setLatestUpdateVersion(saved.latestVersion);
      setUpdateReleaseNotes(saved.releaseNotes);
      setApkDownloadUrl(saved.apkDownloadUrl);
      onNotify('تم حفظ بيانات التحديث والرابط بنجاح', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      onNotify(
        msg.includes('https://') ? msg : 'تعذر حفظ بيانات التحديث، تأكد من الاتصال بالإنترنت',
        'error'
      );
    } finally {
      setTogglingUpdates(false);
    }
  };

  const handleCopy = async (codeText: string) => {
    try {
      await navigator.clipboard.writeText(codeText);
      setCopiedCode(codeText);
      onNotify('تم نسخ الكود بنجاح', 'success');
      window.setTimeout(() => setCopiedCode((prev) => (prev === codeText ? null : prev)), 2200);
    } catch {
      onNotify('تعذر النسخ التلقائي، يمكنك نسخ الكود يدوياً', 'info');
    }
  };

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalDays = customDaysInput.trim() ? Number(customDaysInput) : durationDays;
    if (!Number.isFinite(finalDays) || finalDays < 1 || finalDays > 3650) {
      onNotify('يرجى إدخال عدد أيام صحيح بين 1 و 3650', 'error');
      return;
    }

    setGenerating(true);
    try {
      const created = await createActivationCode(subscriberName, finalDays);
      setLastGeneratedCode(created.codePlain);
      setSubscriberName('');
      setCustomDaysInput('');
      onNotify(`تم توليد كود جديد لمدة ${Math.round(finalDays)} يوم`, 'success');
      await loadCodes();
    } catch {
      onNotify('تعذر إنشاء كود التفعيل، تحقق من الصلاحيات', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmExtend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!extendTarget) return;
    const days = Number(extendDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      onNotify('أدخل عدد أيام صالح للتمديد', 'error');
      return;
    }
    setBusyId(extendTarget.codeHash);
    try {
      await extendCodeAndSubscription(extendTarget, days);
      onNotify(`تم تمديد الاشتراك بمقدار ${Math.round(days)} يوماً`, 'success');
      setExtendTarget(null);
      await loadCodes();
    } catch {
      onNotify('تعذر تمديد الاشتراك', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleStatus = async (row: AdminCodeRow) => {
    const action = row.status === 'revoked' ? 'reactivate' : 'revoke';
    setBusyId(row.codeHash);
    try {
      await setCodeAndSubscriptionStatus(row, action);
      onNotify(
        action === 'revoke' ? 'تم إيقاف الكود واشتراك المشترك فوراً' : 'تمت إعادة تفعيل الكود',
        'info'
      );
      await loadCodes();
    } catch {
      onNotify('تعذر تحديث حالة الكود', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleUnbindDevice = async (row: AdminCodeRow) => {
    setBusyId(row.codeHash);
    try {
      await unbindSubscriberDevice(row);
      onNotify('تم فك ارتباط الجهاز بنجاح، يمكن للمشترك الدخول من هاتفه الجديد الآن', 'success');
      await loadCodes();
    } catch {
      onNotify('تعذر فك ارتباط الجهاز', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleGeneratePinRecovery = async (row: AdminCodeRow) => {
    if (!row.assignedUid) return;
    setBusyId(row.codeHash);
    try {
      const info = await createAdminPinRecoveryToken(
        row.assignedUid,
        row.assignedEmail,
        row.subscriberName,
        15
      );
      setLatestRecoveryModal(info);
      onNotify('تم إنشاء رمز استعادة مؤقت للرمز السري صالح لمدة 15 دقيقة', 'success');
      await loadCodes();
    } catch {
      onNotify('تعذر إنشاء رمز الاستعادة المؤقت', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      const meta = getDisplayStatus(r);
      if (filterTab !== 'all' && meta.key !== filterTab) return false;
      if (!q) return true;
      return (
        r.codePlain.toLowerCase().includes(q) ||
        r.subscriberName.toLowerCase().includes(q) ||
        r.assignedEmail.toLowerCase().includes(q)
      );
    });
  }, [rows, filterTab, searchQuery]);

  const counts = useMemo(() => {
    let active = 0;
    let used = 0;
    let expired = 0;
    let revoked = 0;
    for (const r of rows) {
      const k = getDisplayStatus(r).key;
      if (k === 'active') active += 1;
      else if (k === 'used') used += 1;
      else if (k === 'expired') expired += 1;
      else if (k === 'revoked') revoked += 1;
    }
    return { total: rows.length, active, used, expired, revoked };
  }, [rows]);

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col" dir="rtl">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 bg-slate-900 dark:bg-slate-950 border-b border-slate-800 text-white px-4 lg:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShieldCheck className="w-5 h-5 text-teal-400 shrink-0" />
          <h1 className="text-base md:text-lg font-bold font-display truncate">
            حسابات سلة — لوحة تحكم المدير (الاشتراكات والأكواد)
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadCodes()}
            className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">تحديث</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <X className="w-4 h-4" />
            <span>العودة للتطبيق</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1280px] mx-auto p-3 md:p-6 space-y-5">
        {/* KPIs */}
        <section className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">إجمالي الأكواد</p>
            <p className="text-xl font-bold font-num text-slate-900 dark:text-slate-100 mt-1">{counts.total}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">متاحة للتفعيل</p>
            <p className="text-xl font-bold font-num text-sky-700 dark:text-sky-400 mt-1">{counts.active}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">اشتراكات نشطة</p>
            <p className="text-xl font-bold font-num text-emerald-700 dark:text-emerald-400 mt-1">{counts.used}</p>
          </div>
          <div className="p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">منتهية الصلاحية</p>
            <p className="text-xl font-bold font-num text-amber-700 dark:text-amber-400 mt-1">{counts.expired}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <p className="text-xs text-slate-500 dark:text-slate-400">موقوفة</p>
            <p className="text-xl font-bold font-num text-rose-700 dark:text-rose-400 mt-1">{counts.revoked}</p>
          </div>
        </section>

        {/* Global App Update Control Toggle & Version Info */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  updatesEnabled
                    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                <RefreshCw className={`w-5 h-5 ${togglingUpdates ? 'animate-spin' : ''}`} />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                    تفعيل التحديث للمستخدمين
                  </h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      updatesEnabled
                        ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-300'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {updatesEnabled ? 'مفعل' : 'متوقف'}
                  </span>
                  <span className="text-[11px] text-slate-400 font-num">
                    (الإصدار الحالي: {APP_VERSION})
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  عند التفعيل سيتمكن المستخدمون من التحقق وتحديث التطبيق عند الضغط على «البحث عن تحديث» من القائمة الجانبية.
                </p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={updatesEnabled}
              aria-label="تفعيل التحديث للمستخدمين"
              disabled={loading || togglingUpdates}
              onClick={() => void handleToggleUserUpdates()}
              className={`min-h-[42px] px-3.5 rounded-xl border inline-flex items-center gap-3 font-semibold text-xs transition-colors disabled:opacity-60 shrink-0 ${
                updatesEnabled
                  ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
              }`}
            >
              <span>{updatesEnabled ? 'مفعل' : 'متوقف'}</span>
              <span
                className={`w-10 h-5 rounded-full p-0.5 transition-colors flex items-center ${
                  updatesEnabled ? 'bg-emerald-600' : 'bg-slate-300 dark:bg-slate-600'
                }`}
              >
                <span
                  className={`block w-4 h-4 rounded-full bg-white shadow transition-transform ${
                    updatesEnabled ? '-translate-x-5' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>
          </div>

          <form
            onSubmit={handleSaveUpdateMetadata}
            className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end"
          >
            <div className="md:col-span-3">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                رقم الإصدار الجديد (اختياري)
              </label>
              <input
                type="text"
                dir="ltr"
                maxLength={32}
                value={latestUpdateVersion}
                onChange={(e) => setLatestUpdateVersion(e.target.value)}
                placeholder="1.0.1"
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-num focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div className="md:col-span-6">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                ملاحظات التحديث للمستخدمين (اختياري)
              </label>
              <input
                type="text"
                maxLength={400}
                value={updateReleaseNotes}
                onChange={(e) => setUpdateReleaseNotes(e.target.value)}
                placeholder="مثال: تحسينات في الأداء وإصلاحات..."
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div className="md:col-span-3">
              <button
                type="submit"
                disabled={loading || togglingUpdates}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-900 dark:bg-teal-700 hover:bg-slate-800 dark:hover:bg-teal-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors"
              >
                حفظ بيانات التحديث
              </button>
            </div>
            <div className="md:col-span-12">
              <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                رابط تحميل التحديث المباشر APK (اختياري — يُستخدم رابط GitHub Releases تلقائياً إذا تُرك فارغاً)
              </label>
              <input
                type="url"
                dir="ltr"
                maxLength={500}
                value={apkDownloadUrl}
                onChange={(e) => setApkDownloadUrl(e.target.value)}
                placeholder={DEFAULT_APK_UPDATE_URL}
                className="w-full h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-xs font-num focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none"
              />
            </div>
          </form>
        </section>

        {/* Salla Products Connection Test Card */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                اختبار الربط مع منصة سلة (Salla)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                اختبار جلب أسماء وأسعار المنتجات من متجر سلة عبر التوكن أو رابط وسيط Proxy دون تعديل البيانات المحاسبية.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSallaTestModal(true)}
            className="min-h-[42px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors shrink-0"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>اختبار استيراد من سلة (الاسم والسعر فقط)</span>
          </button>
        </section>

        {/* User Support Messages Inbox */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowInbox((prev) => !prev)}
            className="w-full p-4 md:p-5 flex items-center justify-between gap-3 text-right hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100">
                    رسائل تواصل معنا من المستخدمين
                  </h2>
                  {supportMessages.filter((m) => m.status === 'new').length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/50 text-rose-800 dark:text-rose-200 text-[11px] font-bold font-num">
                      {supportMessages.filter((m) => m.status === 'new').length} جديد
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  عرض الرسائل الواردة من نافذة «تواصل معنا» ({supportMessages.length} رسالة)
                </p>
              </div>
            </div>
            <span className="text-xs font-semibold text-teal-700 dark:text-teal-400 shrink-0">
              {showInbox ? 'إخفاء' : 'عرض الرسائل'}
            </span>
          </button>

          {showInbox && (
            <div className="border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 max-h-96 overflow-y-auto thin-scroll">
              {supportMessages.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  لا توجد رسائل واردة حالياً.
                </div>
              ) : (
                supportMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`p-4 space-y-2 ${
                      msg.status === 'new' ? 'bg-teal-50/40 dark:bg-teal-950/20' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                          {msg.senderName || 'مستخدم'}
                        </span>
                        {msg.senderEmail && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-num mr-2" dir="ltr">
                            ({msg.senderEmail})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-slate-400 font-num">
                          {formatDateTime(msg.createdAtMs)}
                        </span>
                        {msg.status === 'new' && (
                          <button
                            type="button"
                            onClick={() => void handleMarkMessageRead(msg.id)}
                            className="px-2.5 py-1 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-semibold"
                          >
                            تمت القراءة
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {msg.message}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </section>

        {/* Generator Card */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 md:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <div>
              <h2 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                توليد كود تفعيل جديد
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                يتم إنشاء كود عشوائي قوي وحفظه مشفراً في قاعدة البيانات المحمية
              </p>
            </div>
          </div>

          <form onSubmit={handleGenerateCode} className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  اسم المشترك / الصديق (ملاحظة)
                </label>
                <input
                  type="text"
                  value={subscriberName}
                  onChange={(e) => setSubscriberName(e.target.value)}
                  placeholder="مثال: أحمد محمد"
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  اختر مدة الاشتراك
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {PRESET_DURATIONS.map((d) => {
                    const selected = !customDaysInput.trim() && durationDays === d.days;
                    return (
                      <button
                        key={d.days}
                        type="button"
                        onClick={() => {
                          setDurationDays(d.days);
                          setCustomDaysInput('');
                        }}
                        className={`h-11 rounded-xl text-xs font-semibold border transition-colors ${
                          selected
                            ? 'bg-teal-700 border-teal-700 text-white'
                            : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  أو عدد أيام مخصص (اختياري)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="1"
                    max="3650"
                    value={customDaysInput}
                    onChange={(e) => setCustomDaysInput(e.target.value)}
                    placeholder="مثال: 14"
                    className="flex-1 h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
                  />
                  <button
                    type="submit"
                    disabled={generating}
                    className="min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    {generating ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                    <span>توليد كود</span>
                  </button>
                </div>
              </div>
            </div>

            {lastGeneratedCode && (
              <div className="p-3.5 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800/60 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="text-xs text-teal-800 dark:text-teal-300 block">تم إنشاء الكود الجديد بنجاح:</span>
                  <span className="font-num font-bold text-base text-teal-950 dark:text-teal-100 tracking-wider" dir="ltr">
                    {lastGeneratedCode}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(lastGeneratedCode)}
                  className="min-h-[40px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  {copiedCode === lastGeneratedCode ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>{copiedCode === lastGeneratedCode ? 'تم النسخ' : 'نسخ الكود'}</span>
                </button>
              </div>
            )}
          </form>
        </section>

        {/* Subscribers & Codes Management */}
        <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
              {(
                [
                  { id: 'all', label: `الكل (${counts.total})` },
                  { id: 'used', label: `نشط (${counts.used})` },
                  { id: 'active', label: `متاح (${counts.active})` },
                  { id: 'expired', label: `منتهي (${counts.expired})` },
                  { id: 'revoked', label: `موقوف (${counts.revoked})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors ${
                    filterTab === tab.id
                      ? 'bg-white dark:bg-slate-700 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="بحث بالكود أو اسم المشترك..."
                className="w-full h-10 pr-3 pl-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-xs"
              />
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {loading ? (
            <div className="p-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin text-teal-700 dark:text-teal-400" />
              <span>جاري تحميل السجلات...</span>
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              لا توجد أكواد مطابقة حالياً.
            </div>
          ) : (
            <>
              {/* Mobile Responsive Cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {filteredRows.map((row) => {
                  const statusMeta = getDisplayStatus(row);
                  const isBusy = busyId === row.codeHash;
                  return (
                    <div key={row.codeHash} className="p-4 space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-num font-bold text-sm text-slate-900 dark:text-slate-100" dir="ltr">
                              {row.codePlain}
                            </span>
                            <button
                              type="button"
                              onClick={() => void handleCopy(row.codePlain)}
                              className="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300"
                              title="نسخ الكود"
                            >
                              {copiedCode === row.codePlain ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 mt-1">
                            {row.subscriberName || 'بدون اسم'}
                          </p>
                          {row.assignedEmail && (
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-num" dir="ltr">
                              {row.assignedEmail}
                            </p>
                          )}
                        </div>
                        <span className={`text-xs font-semibold inline-flex items-center gap-1 ${statusMeta.colorClass}`}>
                          {statusMeta.key === 'revoked' ? (
                            <Ban className="w-3.5 h-3.5" />
                          ) : statusMeta.key === 'expired' ? (
                            <Clock className="w-3.5 h-3.5" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          )}
                          <span>{statusMeta.label}</span>
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 dark:bg-slate-800/60 rounded-xl p-2.5 text-slate-600 dark:text-slate-400">
                        <div>
                          <span className="block text-slate-400 dark:text-slate-500">المدة</span>
                          <span className="font-num font-semibold text-slate-800 dark:text-slate-200">
                            {row.durationDays} يوم
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 dark:text-slate-500">التفعيل</span>
                          <span className="font-num text-slate-800 dark:text-slate-200">
                            {formatDateTime(row.activatedAtMs)}
                          </span>
                        </div>
                        <div>
                          <span className="block text-slate-400 dark:text-slate-500">الانتهاء</span>
                          <span className="font-num font-semibold text-slate-800 dark:text-slate-200">
                            {formatDateTime(row.expiresAtMs)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => {
                            setExtendTarget(row);
                            setExtendDays('30');
                          }}
                          className="flex-1 min-h-[38px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center justify-center gap-1"
                        >
                          <CalendarPlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>تمديد</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleStatus(row)}
                          className={`flex-1 min-h-[38px] px-2.5 rounded-xl border text-xs font-medium inline-flex items-center justify-center gap-1 ${
                            row.status === 'revoked'
                              ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                              : 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300'
                          }`}
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>{row.status === 'revoked' ? 'تفعيل' : 'إيقاف'}</span>
                        </button>
                        {row.boundDeviceId && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleUnbindDevice(row)}
                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 text-xs font-medium inline-flex items-center justify-center gap-1"
                          >
                            <Unlink className="w-3.5 h-3.5" />
                            <span>فك ارتباط الجهاز ({row.boundDeviceId.slice(0, 10)}...)</span>
                          </button>
                        )}
                        {row.assignedUid && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleGeneratePinRecovery(row)}
                            className="w-full min-h-[38px] px-2.5 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 text-xs font-medium inline-flex items-center justify-center gap-1"
                          >
                            <LockKeyhole className="w-3.5 h-3.5" />
                            <span>إنشاء رمز استعادة مؤقت (PIN)</span>
                          </button>
                        )}
                      </div>
                      {row.assignedUid && recoveryMap.get(row.assignedUid) && (
                        <div className="p-2.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 flex items-center justify-between gap-2 text-xs">
                          <div>
                            <span className="text-amber-800 dark:text-amber-300 block text-[11px]">
                              آخر رمز استعادة مؤقت ({recoveryMap.get(row.assignedUid)?.status === 'used' ? 'مستخدم' : (recoveryMap.get(row.assignedUid)?.expiresAtMs || 0) > Date.now() ? 'نشط 15د' : 'منتهي'}):
                            </span>
                            <span className="font-num font-bold text-amber-950 dark:text-amber-200" dir="ltr">
                              {recoveryMap.get(row.assignedUid)?.tokenPlain}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopy(recoveryMap.get(row.assignedUid)?.tokenPlain || '')
                            }
                            className="p-1.5 rounded-lg bg-white dark:bg-slate-800 border border-amber-200 dark:border-amber-700 text-amber-900 dark:text-amber-200"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto thin-scroll">
                <table className="w-full text-right border-collapse min-w-[920px]">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">الكود</th>
                      <th className="py-3 px-4">المشترك / الصديق</th>
                      <th className="py-3 px-4">المدة</th>
                      <th className="py-3 px-4">تاريخ التفعيل</th>
                      <th className="py-3 px-4">تاريخ الانتهاء</th>
                      <th className="py-3 px-4">الجهاز</th>
                      <th className="py-3 px-4">الحالة</th>
                      <th className="py-3 px-4">التحكم السريع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                    {filteredRows.map((row) => {
                      const statusMeta = getDisplayStatus(row);
                      const isBusy = busyId === row.codeHash;
                      return (
                        <tr key={row.codeHash} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4">
                            <div className="inline-flex items-center gap-2">
                              <span className="font-num font-semibold text-slate-900 dark:text-slate-100" dir="ltr">
                                {row.codePlain}
                              </span>
                              <button
                                type="button"
                                onClick={() => void handleCopy(row.codePlain)}
                                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-teal-700 dark:hover:text-teal-400"
                                title="نسخ الكود"
                              >
                                {copiedCode === row.codePlain ? (
                                  <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                                ) : (
                                  <Copy className="w-4 h-4" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <p className="font-medium text-slate-900 dark:text-slate-100">
                              {row.subscriberName || '-'}
                            </p>
                            {row.assignedEmail && (
                              <p className="text-xs text-slate-500 dark:text-slate-400 font-num" dir="ltr">
                                {row.assignedEmail}
                              </p>
                            )}
                          </td>
                          <td className="py-3 px-4 font-num text-xs text-slate-700 dark:text-slate-300">
                            {row.durationDays} يوم
                          </td>
                          <td className="py-3 px-4 font-num text-xs text-slate-600 dark:text-slate-400">
                            {formatDateTime(row.activatedAtMs)}
                          </td>
                          <td className="py-3 px-4 font-num text-xs font-semibold text-slate-900 dark:text-slate-100">
                            {formatDateTime(row.expiresAtMs)}
                          </td>
                          <td className="py-3 px-4 font-num text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                            {row.boundDeviceId ? row.boundDeviceId.slice(0, 14) : '-'}
                          </td>
                          <td className="py-3 px-4 text-xs">
                            <span className={`font-semibold inline-flex items-center gap-1.5 ${statusMeta.colorClass}`}>
                              {statusMeta.key === 'revoked' ? (
                                <Ban className="w-4 h-4" />
                              ) : statusMeta.key === 'expired' ? (
                                <Clock className="w-4 h-4" />
                              ) : (
                                <CheckCircle2 className="w-4 h-4" />
                              )}
                              <span>{statusMeta.label}</span>
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setExtendTarget(row);
                                  setExtendDays('30');
                                }}
                                className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
                              >
                                <CalendarPlus className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                                <span>تمديد</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleStatus(row)}
                                className={`h-9 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                                  row.status === 'revoked'
                                    ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                                    : 'border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50'
                                }`}
                              >
                                <Ban className="w-3.5 h-3.5" />
                                <span>{row.status === 'revoked' ? 'تفعيل' : 'إيقاف'}</span>
                              </button>
                              {row.boundDeviceId && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleUnbindDevice(row)}
                                  className="h-9 px-2.5 rounded-lg border border-sky-200 dark:border-sky-800/60 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-sky-800 dark:text-sky-300 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <Unlink className="w-3.5 h-3.5" />
                                  <span>فك الجهاز</span>
                                </button>
                              )}
                              {row.assignedUid && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleGeneratePinRecovery(row)}
                                  title="إنشاء رمز استعادة مؤقت لمدة 15 دقيقة"
                                  className="h-9 px-2.5 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/50 text-amber-900 dark:text-amber-300 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                                >
                                  <LockKeyhole className="w-3.5 h-3.5" />
                                  <span>رمز استعادة PIN</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </main>

      {/* Extend Subscription Modal */}
      {extendTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setExtendTarget(null)}
        >
          <div
            className="w-full md:max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">تمديد الاشتراك</h3>
              <button
                type="button"
                onClick={() => setExtendTarget(null)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              تمديد صلاحية الكود{' '}
              <strong className="font-num text-slate-900 dark:text-slate-100" dir="ltr">
                {extendTarget.codePlain}
              </strong>{' '}
              ({extendTarget.subscriberName || extendTarget.assignedEmail || 'غير مفعل بعد'})
            </p>
            <form onSubmit={handleConfirmExtend} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                  عدد الأيام المراد إضافتها
                </label>
                <input
                  type="number"
                  min="1"
                  max="3650"
                  required
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-800 focus:border-teal-600 focus:outline-none text-sm font-num"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyId === extendTarget.codeHash}
                  className="flex-1 h-11 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold"
                >
                  تأكيد التمديد
                </button>
                <button
                  type="button"
                  onClick={() => setExtendTarget(null)}
                  className="h-11 px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-sm font-medium"
                >
                  إلغاء
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Temporary PIN Recovery Code Issued Modal */}
      {latestRecoveryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/70 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setLatestRecoveryModal(null)}
        >
          <div
            className="w-full md:max-w-sm bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <LockKeyhole className="w-5 h-5 text-amber-700 dark:text-amber-400" />
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">رمز الاستعادة المؤقت (PIN)</h3>
              </div>
              <button
                type="button"
                onClick={() => setLatestRecoveryModal(null)}
                className="p-2 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              هذا الرمز صالح للاستخدام <strong>مرة واحدة فقط خلال 15 دقيقة</strong> لحساب{' '}
              <strong className="font-num text-slate-900 dark:text-slate-100" dir="ltr">
                {latestRecoveryModal.email || latestRecoveryModal.subscriberName}
              </strong>
              :
            </p>

            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 text-center space-y-2">
              <span className="font-num font-bold text-2xl text-amber-950 dark:text-amber-200 tracking-wider block" dir="ltr">
                {latestRecoveryModal.tokenPlain}
              </span>
              <button
                type="button"
                onClick={() => void handleCopy(latestRecoveryModal.tokenPlain)}
                className="min-h-[38px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                {copiedCode === latestRecoveryModal.tokenPlain ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>
                  {copiedCode === latestRecoveryModal.tokenPlain ? 'تم النسخ' : 'نسخ الرمز المؤقت'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Salla Products API Test Modal */}
      <SallaTestModal
        isOpen={showSallaTestModal}
        onClose={() => setShowSallaTestModal(false)}
        onNotify={onNotify}
      />
    </div>
  );
};

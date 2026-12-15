import React, { useState, useRef } from 'react';
import { User } from 'firebase/auth';
import {
  KeyRound,
  LogIn,
  LogOut,
  ShieldCheck,
  Smartphone,
  AlertCircle,
  Loader2,
  RefreshCw,
  Mail,
} from 'lucide-react';
import { UserSubscription } from '../types';
import { PWAInstallButton } from './PWAInstallButton';
import { isStandaloneCapacitorNative } from '../config/appVersion';

interface LockScreenProps {
  user: User | null;
  subscription: UserSubscription | null;
  lockReason: 'none' | 'expired' | 'revoked' | 'device_mismatch' | 'unverified';
  deviceId: string;
  isLoading: boolean;
  onSignInGoogle: () => Promise<void>;
  onSignInEmail: (email: string, password: string, mode: 'login' | 'register') => Promise<void>;
  onResendVerification: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onRedeemCode: (code: string) => Promise<{ ok: boolean; message?: string }>;
  onRefreshStatus: () => Promise<void>;
  onTriggerHiddenAdmin: () => void;
}

function formatDateArabic(ms: number): string {
  if (!ms) return '-';
  return new Date(ms).toLocaleDateString('ar-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const LockScreen: React.FC<LockScreenProps> = ({
  user,
  subscription,
  lockReason,
  deviceId,
  isLoading,
  onSignInGoogle,
  onSignInEmail,
  onResendVerification,
  onSignOut,
  onRedeemCode,
  onRefreshStatus,
  onTriggerHiddenAdmin,
}) => {
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const isNativeApk = isStandaloneCapacitorNative();

  // Optional Email/Password Auth Tab (default to email inside Standalone APK where browser popups fail)
  const [authTab, setAuthTab] = useState<'google' | 'email'>(() =>
    isNativeApk ? 'email' : 'google'
  );
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [emailInput, setEmailInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');

  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const handleSecretTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onTriggerHiddenAdmin();
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 1800);
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!code.trim()) {
      setErrorMsg('يرجى إدخال كود التفعيل');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onRedeemCode(code);
      if (!res.ok) {
        setErrorMsg(res.message || 'تعذر تفعيل الكود');
      } else {
        setCode('');
      }
    } catch {
      setErrorMsg('تعذر التحقق من الكود، يرجى التأكد من الاتصال والمحاولة مجدداً');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!emailInput.trim() || !passwordInput) {
      setErrorMsg('يرجى إدخال البريد الإلكتروني وكلمة المرور');
      return;
    }
    await onSignInEmail(emailInput.trim(), passwordInput, emailMode);
  };

  const statusHeadline = (() => {
    if (!user) return 'تسجيل الدخول مطلوب';
    if (lockReason === 'unverified') return 'يرجى تأكيد البريد الإلكتروني';
    if (lockReason === 'revoked') return 'تم إيقاف الاشتراك';
    if (lockReason === 'expired') return 'انتهت مدة الاشتراك';
    if (lockReason === 'device_mismatch') return 'الاشتراك مرتبط بجهاز آخر';
    return 'تفعيل الاشتراك';
  })();

  const statusDescription = (() => {
    if (!user) {
      return 'سجّل الدخول بحساب Google أو البريد الإلكتروني للوصول إلى مساحتك المحاسبية الخاصة ونسختك الاحتياطية المشفرة، أو لتفعيل اشتراكك بكود التفعيل.';
    }
    if (lockReason === 'unverified') {
      return 'أرسلنا رابط تحقق إلى بريدك الإلكتروني. افتح الرسالة واضغط على رابط التفعيل ثم اضغط «تم التأكيد — تحديث الحالة».';
    }
    if (lockReason === 'revoked') {
      return 'تم إيقاف كود التفعيل أو الاشتراك الحالي من قبل الإدارة. أدخل كود تجديد صالحاً أو تواصل مع الرقم 770720835.';
    }
    if (lockReason === 'expired') {
      return `انتهت صلاحية اشتراكك بتاريخ ${formatDateArabic(subscription?.expiresAtMs || 0)}. أدخل كود تجديد للمتابعة أو تواصل مع الرقم 770720835.`;
    }
    if (lockReason === 'device_mismatch') {
      return 'هذا الاشتراك مفعّل حالياً على هاتف/متصفح آخر. إذا قمت بتغيير جهازك اطلب من الإدارة فك ارتباط الجهاز، أو أدخل كوداً جديداً، أو تواصل مع الرقم 770720835.';
    }
    return 'لا يوجد اشتراك نشط لهذا الحساب حالياً. أدخل كود التفعيل المرسل لك لفتح تطبيق حسابات سلة والعمل على بياناتك الخاصة أو تواصل مع الرقم 770720835.';
  })();

  return (
    <div className="h-full min-h-full w-full bg-[#F5F7FA] dark:bg-slate-950 flex items-center justify-center p-3 sm:p-4 overflow-y-auto thin-scroll" dir="rtl">
      <div className="w-full max-w-md my-auto bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        {/* Top Accent Header */}
        <div className="p-6 bg-slate-900 dark:bg-slate-950 text-white space-y-3 border-b border-slate-800">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={handleSecretTap}
              aria-label="شعار حسابات سلة"
              className="w-12 h-12 rounded-2xl bg-white border border-slate-700/60 p-1 flex items-center justify-center shadow-sm active:scale-95 transition-transform overflow-hidden"
            >
              <img
                src="./assets/aistudio/1797279441877_42a7c9d0.jpg"
                alt="شعار تطبيق حسابات سلة"
                className="w-full h-full object-contain rounded-xl"
              />
            </button>
            <div className="flex items-center gap-2">
              <PWAInstallButton />
              {user && (
                <button
                  type="button"
                  onClick={() => void onSignOut()}
                  className="min-h-[38px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>تبديل الحساب</span>
                </button>
              )}
            </div>
          </div>
          <div>
            <h1
              onClick={handleSecretTap}
              className="text-xl font-bold font-display select-none cursor-default"
            >
              حسابات سلة — إدارة حسابات المتجر الإلكتروني
            </h1>
            <p className="text-xs text-slate-300 mt-1">{statusHeadline}</p>
          </div>
        </div>

        <div className="p-6 space-y-5">
          <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {statusDescription}
          </div>

          {!user ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('google');
                    setErrorMsg('');
                  }}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                    authTab === 'google'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  حساب Google
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('email');
                    setErrorMsg('');
                  }}
                  className={`h-9 rounded-lg text-xs font-semibold transition-colors ${
                    authTab === 'email'
                      ? 'bg-white dark:bg-slate-900 text-teal-800 dark:text-teal-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  البريد الإلكتروني
                </button>
              </div>

              {authTab === 'google' ? (
                <div className="space-y-3">
                  {isNativeApk && (
                    <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200 text-xs leading-relaxed space-y-2">
                      <p>
                        تسجيل الدخول بنافذة Google المنبثقة يتعذر داخل تطبيق APK المستقل (يفتح متصفحاً خارجياً ويظهر خطأ الجلسة). يُنصح بتسجيل الدخول عبر <strong>البريد الإلكتروني</strong> مباشرة داخل التطبيق.
                      </p>
                      <button
                        type="button"
                        onClick={() => setAuthTab('email')}
                        className="px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold transition-colors"
                      >
                        الانتقال لتسجيل الدخول بالبريد الإلكتروني
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={() => void onSignInGoogle()}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <LogIn className="w-4 h-4" />
                    )}
                    <span>تسجيل الدخول بحساب Google</span>
                  </button>
                </div>
              ) : (
                <form onSubmit={handleEmailAuthSubmit} className="space-y-3">
                  <div className="flex gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setEmailMode('login')}
                      className={`flex-1 h-9 rounded-xl border font-semibold ${
                        emailMode === 'login'
                          ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      تسجيل دخول
                    </button>
                    <button
                      type="button"
                      onClick={() => setEmailMode('register')}
                      className={`flex-1 h-9 rounded-xl border font-semibold ${
                        emailMode === 'register'
                          ? 'border-teal-700 bg-teal-50 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      حساب جديد
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      البريد الإلكتروني
                    </label>
                    <input
                      type="email"
                      required
                      value={emailInput}
                      onChange={(e) => setEmailInput(e.target.value)}
                      placeholder="name@example.com"
                      dir="ltr"
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      كلمة المرور
                    </label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={passwordInput}
                      onChange={(e) => setPasswordInput(e.target.value)}
                      placeholder="••••••"
                      dir="ltr"
                      className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                  >
                    {isLoading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Mail className="w-4 h-4" />
                    )}
                    <span>
                      {emailMode === 'login' ? 'الدخول بالبريد الإلكتروني' : 'إنشاء حساب بالبريد'}
                    </span>
                  </button>
                </form>
              )}
            </div>
          ) : lockReason === 'unverified' ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void onRefreshStatus()}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <RefreshCw className="w-4 h-4" />
                <span>تم التأكيد — تحديث الحالة</span>
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void onResendVerification()}
                className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold"
              >
                إعادة إرسال رابط التحقق إلى {user.email}
              </button>
            </div>
          ) : (
            <>
              <div className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-xl p-3 bg-white dark:bg-slate-800/70">
                <div className="flex items-center justify-between gap-2">
                  <span>الحساب الحالي:</span>
                  <span className="font-num font-medium text-slate-900 dark:text-slate-100 truncate" dir="ltr">
                    {user.email}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                    معرّف الجهاز:
                  </span>
                  <span className="font-num text-[11px] text-slate-500 dark:text-slate-400" dir="ltr">
                    {deviceId}
                  </span>
                </div>
              </div>

              <form onSubmit={handleActivate} className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    أدخل كود التفعيل أو التجديد
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      value={code}
                      onChange={(e) => {
                        setCode(e.target.value.toUpperCase());
                        if (errorMsg) setErrorMsg('');
                      }}
                      placeholder="ACC-XXXX-XXXX-XXXX"
                      dir="ltr"
                      className="w-full h-12 pr-3 pl-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-center tracking-wider uppercase text-slate-900 dark:text-slate-100"
                    />
                    <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || isLoading}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-4 h-4" />
                  )}
                  <span>تفعيل الاشتراك</span>
                </button>
              </form>

              {lockReason === 'device_mismatch' && (
                <button
                  type="button"
                  onClick={() => void onRefreshStatus()}
                  className="w-full min-h-[42px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>التحقق من فك الارتباط مجدداً</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

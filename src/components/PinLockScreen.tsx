import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  Unlock,
  HelpCircle,
  KeyRound,
  AlertCircle,
  Loader2,
  ArrowRight,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { UserSecurityConfig } from '../types';
import { verifyPinHash } from '../utils/subscriptionCrypto';
import { redeemPinRecoveryCode } from '../services/securityAndBackupService';

interface PinLockScreenProps {
  user: User;
  securityConfig: UserSecurityConfig;
  onUnlock: () => void;
  onRecovered: (nextConfig: UserSecurityConfig) => void;
  onSignOut: () => Promise<void>;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const PinLockScreen: React.FC<PinLockScreenProps> = ({
  user,
  securityConfig,
  onUnlock,
  onRecovered,
  onSignOut,
  onNotify,
}) => {
  const [pinInput, setPinInput] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Recovery mode state
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryAction, setRecoveryAction] = useState<'new_pin' | 'disable'>('new_pin');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [recovering, setRecovering] = useState(false);

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const clean = pinInput.trim();
    if (!clean) {
      setErrorMsg('يرجى إدخال الرمز السري');
      return;
    }

    setVerifying(true);
    try {
      const ok = await verifyPinHash(clean, securityConfig.pinSalt, securityConfig.pinHash);
      if (!ok) {
        setErrorMsg('الرمز السري غير صحيح، حاول مرة أخرى');
        setPinInput('');
        return;
      }
      setPinInput('');
      onUnlock();
    } catch {
      setErrorMsg('تعذر التحقق من الرمز السري');
    } finally {
      setVerifying(false);
    }
  };

  const handleDigitTap = (digit: string) => {
    if (verifying) return;
    if (pinInput.length < 8) {
      setPinInput((prev) => prev + digit);
      if (errorMsg) setErrorMsg('');
    }
  };

  const handleRecoverSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!recoveryCode.trim()) {
      setErrorMsg('يرجى إدخال رمز الاستعادة المؤقت الصادر من المدير');
      return;
    }

    if (recoveryAction === 'new_pin') {
      if (newPin.trim().length < 4 || newPin.trim().length > 8) {
        setErrorMsg('الرمز السري الجديد يجب أن يكون من 4 إلى 8 أرقام');
        return;
      }
      if (newPin.trim() !== confirmPin.trim()) {
        setErrorMsg('تأكيد الرمز السري غير متطابق');
        return;
      }
    }

    setRecovering(true);
    try {
      const res = await redeemPinRecoveryCode(user, recoveryCode, recoveryAction, newPin);
      if (!res.ok) {
        setErrorMsg(res.message);
        return;
      }
      onNotify(
        recoveryAction === 'new_pin'
          ? 'تم تعيين رمز سري جديد وفتح التطبيق بنجاح مع حفظ جميع بياناتك'
          : 'تم إلغاء قفل الرمز السري وفتح التطبيق بنجاح مع حفظ جميع بياناتك',
        'success'
      );
      onRecovered(res.config);
    } catch {
      setErrorMsg('تعذر التحقق من الرمز المؤقت، تأكد من الاتصال وحاول مجدداً');
    } finally {
      setRecovering(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FA] dark:bg-slate-950 flex items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="p-6 bg-slate-900 dark:bg-slate-950 text-white space-y-2.5 border-b border-slate-800">
          <div className="flex items-center justify-between">
            <div className="w-11 h-11 rounded-2xl bg-white border border-slate-700/60 p-1 flex items-center justify-center shadow-sm overflow-hidden">
              <img
                src="./assets/aistudio/1797279441877_42a7c9d0.jpg"
                alt="شعار تطبيق حسابات سلة"
                className="w-full h-full object-contain rounded-xl"
              />
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>تبديل الحساب</span>
            </button>
          </div>
          <div>
            <h1 className="text-xl font-bold font-display">حسابات سلة — التطبيق مقفل</h1>
            <p className="text-xs text-slate-300 mt-0.5 truncate" dir="ltr">
              {user.email}
            </p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {!recoveryMode ? (
            <>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                أدخل الرمز السري (PIN) لفتح بياناتك المحاسبية. تبقى جميع سجلاتك محفوظة محلياً وسحابياً دون أي تغيير.
              </p>

              <form onSubmit={handleVerifyPin} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    الرمز السري (PIN)
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value);
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="••••"
                    dir="ltr"
                    autoFocus
                    className="w-full h-12 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-center font-num text-xl tracking-[0.4em] text-slate-900 dark:text-slate-100"
                  />
                </div>

                {/* Quick Mobile Numeric Keypad */}
                <div className="grid grid-cols-3 gap-2" dir="ltr">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => handleDigitTap(digit)}
                      className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 font-num font-bold text-slate-900 dark:text-slate-100 text-base transition-colors"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setPinInput('')}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    مسح
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDigitTap('0')}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 active:bg-slate-200 font-num font-bold text-slate-900 dark:text-slate-100 text-base transition-colors"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={() => setPinInput((p) => p.slice(0, -1))}
                    className="h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300"
                  >
                    حذف
                  </button>
                </div>

                {errorMsg && (
                  <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{errorMsg}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={verifying}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {verifying ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Unlock className="w-4 h-4" />
                  )}
                  <span>فتح التطبيق</span>
                </button>
              </form>

              <button
                type="button"
                onClick={() => {
                  setRecoveryMode(true);
                  setErrorMsg('');
                }}
                className="w-full min-h-[40px] rounded-xl text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <HelpCircle className="w-4 h-4" />
                <span>نسيت الرمز السري؟</span>
              </button>
            </>
          ) : (
            <form onSubmit={handleRecoverSubmit} className="space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">استعادة الرمز السري المفقود</h2>
                <button
                  type="button"
                  onClick={() => {
                    setRecoveryMode(false);
                    setErrorMsg('');
                  }}
                  className="text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                  <span>رجوع</span>
                </button>
              </div>

              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-xl p-3">
                اطلب من مدير التطبيق إنشاء «رمز استعادة مؤقت» لحسابك من لوحة الإدارة، ثم أدخله هنا لتعيين رمز سري جديد أو إلغاء القفل دون فقدان بياناتك.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  رمز الاستعادة المؤقت *
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={recoveryCode}
                    onChange={(e) => {
                      setRecoveryCode(e.target.value.toUpperCase());
                      if (errorMsg) setErrorMsg('');
                    }}
                    placeholder="REC-XXXX-XXXX"
                    dir="ltr"
                    className="w-full h-11 pr-3 pl-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-center tracking-wider uppercase text-slate-900 dark:text-slate-100"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecoveryAction('new_pin')}
                  className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                    recoveryAction === 'new_pin'
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  تعيين رمز جديد
                </button>
                <button
                  type="button"
                  onClick={() => setRecoveryAction('disable')}
                  className={`h-10 rounded-xl border text-xs font-semibold transition-colors ${
                    recoveryAction === 'disable'
                      ? 'bg-teal-700 border-teal-700 text-white'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  إلغاء القفل
                </button>
              </div>

              {recoveryAction === 'new_pin' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      الرمز الجديد (4–8 أرقام)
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
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                      تأكيد الرمز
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
              )}

              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/70 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={recovering}
                className="w-full min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                {recovering ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
                <span>تأكيد الاستعادة وفتح حسابات سلة</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

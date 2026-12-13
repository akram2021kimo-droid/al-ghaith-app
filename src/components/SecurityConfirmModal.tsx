import React, { useState, useEffect, useRef } from 'react';
import { LockKeyhole, AlertTriangle, X, Loader2, Trash2 } from 'lucide-react';
import { UserSecurityConfig } from '../types';
import { verifyPinHash } from '../utils/subscriptionCrypto';

export interface SecurityConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  itemName: string;
  securityConfig: UserSecurityConfig | null;
  onConfirm: () => void;
}

export const SecurityConfirmModal: React.FC<SecurityConfirmModalProps> = ({
  isOpen,
  onClose,
  title,
  itemName,
  securityConfig,
  onConfirm,
}) => {
  const pinEnabled = Boolean(
    securityConfig?.pinEnabled && securityConfig?.pinSalt && securityConfig?.pinHash
  );

  const [enteredPin, setEnteredPin] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [verifying, setVerifying] = useState(false);
  const pinInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setEnteredPin('');
      setErrorMsg('');
      setVerifying(false);
      if (pinEnabled) {
        setTimeout(() => pinInputRef.current?.focus(), 100);
      }
    }
  }, [isOpen, pinEnabled]);

  if (!isOpen) return null;

  const handleConfirmWithPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enteredPin.trim()) {
      setErrorMsg('يرجى إدخال رمز التطبيق السري');
      return;
    }

    if (!securityConfig) {
      onConfirm();
      onClose();
      return;
    }

    setVerifying(true);
    setErrorMsg('');
    try {
      const isMatch = await verifyPinHash(
        enteredPin.trim(),
        securityConfig.pinSalt,
        securityConfig.pinHash
      );
      if (!isMatch) {
        setErrorMsg('الرمز السري غير صحيح، يرجى المحاولة مرة أخرى');
        setVerifying(false);
        return;
      }
      onConfirm();
      onClose();
    } catch {
      setErrorMsg('حدث خطأ أثناء التحقق من الرمز السري');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmDirect = () => {
    onConfirm();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      dir="rtl"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl space-y-4 border border-slate-100 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                pinEnabled
                  ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 border border-rose-100 dark:border-rose-800/70'
                  : 'bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-100 dark:border-amber-800/70'
              }`}
            >
              {pinEnabled ? <LockKeyhole className="w-6 h-6" /> : <AlertTriangle className="w-6 h-6" />}
            </div>
            <div>
              <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-slate-100">
                {title || (pinEnabled ? 'تأكيد الحذف برمز التطبيق' : 'تأكيد الحذف')}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {pinEnabled
                  ? 'يتطلب هذا الإجراء إدخال رمز التطبيق السري'
                  : 'تأكيد أمان قبل تنفيذ عملية الحذف'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          {pinEnabled ? (
            <p>
              أنت على وشك حذف:{' '}
              <strong className="text-rose-700 dark:text-rose-400 font-semibold">{itemName}</strong>
              <br />
              لحماية بياناتك، يرجى إدخال رمز التطبيق السري للموافقة على الحذف نهائياً.
            </p>
          ) : (
            <p>
              هل أنت متأكد من رغبتك في حذف:{' '}
              <strong className="text-rose-700 dark:text-rose-400 font-semibold">{itemName}</strong>؟
              <br />
              <span className="text-slate-500 dark:text-slate-400">لا يمكن التراجع عن هذا الإجراء بعد تنفيذه.</span>
            </p>
          )}
        </div>

        {pinEnabled ? (
          <form onSubmit={handleConfirmWithPin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                رمز التطبيق السري (PIN) *
              </label>
              <input
                ref={pinInputRef}
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={enteredPin}
                onChange={(e) => {
                  setEnteredPin(e.target.value);
                  if (errorMsg) setErrorMsg('');
                }}
                placeholder="أدخل رمز التطبيق"
                dir="ltr"
                className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-rose-600 focus:ring-2 focus:ring-rose-500/20 focus:outline-none text-center font-num text-lg font-bold tracking-widest text-slate-900 dark:text-slate-100"
              />
              {errorMsg && (
                <p className="text-xs text-rose-600 dark:text-rose-400 font-medium mt-1.5 flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{errorMsg}</span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="submit"
                disabled={verifying}
                className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60 shadow-sm"
              >
                {verifying ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>تأكيد الحذف نهائياً</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
              >
                إلغاء
              </button>
            </div>
          </form>
        ) : (
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={handleConfirmDirect}
              className="flex-1 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Trash2 className="w-4 h-4" />
              <span>نعم، تأكيد الحذف</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors"
            >
              إلغاء
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

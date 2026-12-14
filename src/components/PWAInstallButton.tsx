import React, { useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        title="تثبيت تطبيق حسابات سلة على الهاتف"
        className="min-h-[38px] px-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
      >
        <Download className="w-3.5 h-3.5" />
        <span className={compact ? 'hidden md:inline' : ''}>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          title="تثبيت حسابات سلة على الآيفون"
          className="min-h-[38px] px-2.5 rounded-xl border border-teal-200 dark:border-teal-800/70 bg-teal-50 dark:bg-teal-950/60 hover:bg-teal-100 dark:hover:bg-teal-900/60 text-teal-800 dark:text-teal-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
        >
          <Smartphone className="w-3.5 h-3.5" />
          <span className={compact ? 'hidden md:inline' : ''}>تثبيت كتطبيق</span>
        </button>

        {showGuide && (
          <div
            className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
            dir="rtl"
            onClick={() => setShowGuide(false)}
          >
            <div
              className="w-full md:max-w-sm bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-3.5 shadow-xl border border-slate-200 dark:border-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">تثبيت حسابات سلة كتطبيق مستقل</h3>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <ol className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed space-y-2 list-decimal list-inside bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <li>تأكد من فتح رابط التطبيق مباشرة في متصفح Safari (وليس داخل المحرر).</li>
                <li>اضغط على زر المشاركة (المربع بسهم للأعلى) أسفل الشاشة.</li>
                <li>اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».</li>
                <li>سيعمل التطبيق بعدها كبرنامج مستقل ويدعم العمل دون إنترنت.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[42px] rounded-xl bg-teal-700 text-white text-xs font-semibold"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const [visible, setVisible] = useState(true);

  React.useEffect(() => {
    if (!isOnline) {
      setVisible(true);
      const timer = window.setTimeout(() => {
        setVisible(false);
      }, 60000); // Auto-hide after 60 seconds (1 minute)
      return () => window.clearTimeout(timer);
    } else {
      setVisible(false);
    }
  }, [isOnline]);

  if (isOnline || !visible) return null;

  return (
    <div
      dir="rtl"
      className="fixed bottom-20 lg:bottom-4 right-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-300"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>وضع بدون إنترنت — يتم الحفظ محلياً والمزامنة تلقائياً عند الاتصال</span>
      <button
        type="button"
        onClick={() => setVisible(false)}
        className="p-1 -ml-1 text-white/80 hover:text-white hover:bg-white/10 rounded-lg transition-colors mr-1 shrink-0"
        aria-label="إغلاق الإشعار"
        title="إغلاق الإشعار"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

import React from 'react';
import { Image as ImageIcon, FolderOpen, ShieldCheck, X, Check } from 'lucide-react';

export type PermissionType = 'gallery' | 'files';

interface PermissionPromptModalProps {
  isOpen: boolean;
  type: PermissionType;
  onAllow: () => void;
  onDeny: () => void;
}

export const PERMISSION_KEYS = {
  gallery: 'alghaith_perm_gallery_granted',
  files: 'alghaith_perm_files_granted',
};

export function hasPermission(type: PermissionType): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return localStorage.getItem(PERMISSION_KEYS[type]) === 'true';
  } catch {
    return false;
  }
}

export function grantPermission(type: PermissionType): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(PERMISSION_KEYS[type], 'true');
  } catch {
    // Ignore localStorage errors
  }
}

export const PermissionPromptModal: React.FC<PermissionPromptModalProps> = ({
  isOpen,
  type,
  onAllow,
  onDeny,
}) => {
  if (!isOpen) return null;

  const isGallery = type === 'gallery';

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4"
      dir="rtl"
      onClick={onDeny}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-100 dark:border-slate-800 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div
              className={`w-12 h-12 rounded-2xl flex items-center justify-center shadow-inner ${
                isGallery
                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70'
                  : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/70'
              }`}
            >
              {isGallery ? (
                <ImageIcon className="w-6 h-6 stroke-[2.2]" />
              ) : (
                <FolderOpen className="w-6 h-6 stroke-[2.2]" />
              )}
            </div>
            <div>
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-[11px] font-medium mb-0.5">
                <ShieldCheck className="w-3 h-3 text-teal-700 dark:text-teal-400" />
                <span>إذن الوصول للجهاز</span>
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isGallery ? 'السماح للتطبيق بدخول المعرض' : 'السماح للتطبيق بدخول مدير الملفات'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onDeny}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700 space-y-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            {isGallery
              ? 'يرغب التطبيق في الوصول إلى معرض الصور لاختيار وإرفاق صورة المنتج.'
              : 'يرغب التطبيق في الوصول إلى مدير الملفات لاختيار وإرفاق ملف المستند.'}
          </p>
          <div className="pt-1.5 border-t border-slate-200/60 dark:border-slate-700 flex items-center gap-1.5 text-[11px] text-teal-800 dark:text-teal-300 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-600 shrink-0" />
            <span>سيظهر هذا الإذن للمرة الأولى فقط ولن يُطلب منك مجدداً.</span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onAllow}
            className={`flex-1 min-h-[44px] px-4 rounded-xl text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.98] ${
              isGallery
                ? 'bg-emerald-700 hover:bg-emerald-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            <Check className="w-4 h-4 stroke-[2.5]" />
            <span>سماح</span>
          </button>
          <button
            type="button"
            onClick={onDeny}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
          >
            رفض
          </button>
        </div>
      </div>
    </div>
  );
};

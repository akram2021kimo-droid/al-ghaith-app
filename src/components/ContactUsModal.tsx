import React, { useState } from 'react';
import { MessageSquare, Send, X } from 'lucide-react';

interface ContactUsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmitMessage: (message: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ContactUsModal: React.FC<ContactUsModalProps> = ({
  isOpen,
  onClose,
  onSubmitMessage,
  onNotify,
}) => {
  const [message, setMessage] = useState('');

  if (!isOpen) return null;

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = message.trim();
    if (!clean) {
      onNotify('يرجى كتابة رسالتك قبل الإرسال', 'error');
      return;
    }

    setMessage('');
    onClose();
    onSubmitMessage(clean);
  };

  const handleCancel = () => {
    setMessage('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      dir="rtl"
      onClick={handleCancel}
    >
      <div
        className="w-full md:max-w-md bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden" />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800/70 text-teal-700 dark:text-teal-300 flex items-center justify-center">
              <MessageSquare className="w-4 h-4" />
            </span>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              تواصل معنا
            </h3>
          </div>
          <button
            type="button"
            onClick={handleCancel}
            aria-label="إغلاق"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSend} className="space-y-4">
          <div>
            <label
              htmlFor="contact-message-textarea"
              className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
            >
              اكتب رسالتك
            </label>
            <textarea
              id="contact-message-textarea"
              rows={5}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="اكتب استفسارك أو ملاحظاتك هنا..."
              autoFocus
              className="w-full p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm resize-none leading-relaxed"
            />
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="submit"
              className="flex-1 min-h-[46px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors shadow-sm"
            >
              <Send className="w-4 h-4" />
              <span>إرسال</span>
            </button>
            <button
              type="button"
              onClick={handleCancel}
              className="min-h-[46px] px-5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors"
            >
              إلغاء
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

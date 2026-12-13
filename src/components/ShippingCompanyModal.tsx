import React, { useState } from 'react';
import { Truck, X, Plus, Trash2 } from 'lucide-react';
import { ShippingCompany } from '../types';
import { formatCurrency } from '../store/useAppStore';

interface ShippingCompanyModalProps {
  isOpen: boolean;
  onClose: () => void;
  companies: ShippingCompany[];
  onAddCompany: (name: string, defaultPrice: number) => boolean;
  onUpdateCompany: (id: string, name: string, defaultPrice: number) => void;
  onDeleteCompany: (id: string) => void;
  onRequestSecureDelete: (title: string, itemName: string, onConfirm: () => void) => void;
  onNotify: (msg: string, tone?: 'success' | 'error' | 'info') => void;
}

export const ShippingCompanyModal: React.FC<ShippingCompanyModalProps> = ({
  isOpen,
  onClose,
  companies,
  onAddCompany,
  onUpdateCompany,
  onDeleteCompany,
  onRequestSecureDelete,
  onNotify,
}) => {
  const [name, setName] = useState('');
  const [defaultPrice, setDefaultPrice] = useState('');

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      onNotify('يرجى إدخال اسم شركة الشحن', 'error');
      return;
    }
    const price = Math.max(0, Number(defaultPrice) || 0);
    const created = onAddCompany(trimmed, price);
    if (!created) {
      onNotify('شركة الشحن هذه مضافة بالفعل', 'error');
      return;
    }
    setName('');
    setDefaultPrice('');
    onNotify(`تمت إضافة شركة الشحن "${trimmed}" بسعر افتراضي ${formatCurrency(price)}`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end md:items-center justify-center p-0 md:p-4"
      onClick={onClose}
    >
      <div
        className="w-full md:max-w-lg bg-white dark:bg-slate-900 rounded-t-3xl md:rounded-2xl p-5 space-y-4 shadow-xl max-h-[88vh] flex flex-col border border-slate-200 dark:border-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto md:hidden shrink-0" />
        <div className="flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-teal-700 dark:text-teal-400" />
            <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">إدارة شركات الشحن</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 shrink-0">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              اسم شركة الشحن *
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="أدخل اسم شركة الشحن..."
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
              سعر الشحن الافتراضي *
            </label>
            <input
              type="number"
              min="0"
              step="any"
              required
              value={defaultPrice}
              onChange={(e) => setDefaultPrice(e.target.value)}
              placeholder="0"
              className="w-full h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:bg-white dark:focus:bg-slate-900 focus:border-teal-600 focus:outline-none text-sm font-num text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              className="w-full h-11 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>إضافة شركة شحن</span>
            </button>
          </div>
        </form>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-3 overflow-y-auto thin-scroll space-y-2 flex-1">
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            الشركات المضافة ({companies.length})
          </p>
          {companies.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
              لم تتم إضافة أي شركة شحن بعد. أضف شركة شحن أعلاه لتظهر في قوائم طريقة الشحن.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
              {companies.map((c) => (
                <div key={c.id} className="p-3 flex items-center justify-between gap-3 bg-white dark:bg-slate-800/70">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{c.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">السعر الافتراضي للشحن</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={c.defaultPrice}
                      onChange={(e) =>
                        onUpdateCompany(c.id, c.name, Math.max(0, Number(e.target.value) || 0))
                      }
                      aria-label={`سعر الشحن الافتراضي لـ ${c.name}`}
                      className="w-24 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 focus:bg-white dark:focus:bg-slate-950 focus:border-teal-600 focus:outline-none text-sm font-num text-center text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onRequestSecureDelete('حذف شركة الشحن', `شركة الشحن "${c.name}"`, () => {
                          onDeleteCompany(c.id);
                          onNotify(`تم حذف شركة الشحن "${c.name}"`, 'info');
                        });
                      }}
                      title="حذف الشركة"
                      className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

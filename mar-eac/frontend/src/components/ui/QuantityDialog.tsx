import React, { useEffect, useState } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';

interface Props {
  open: boolean;
  title: string;
  label: string;
  initial?: number | string;
  onCancel: () => void;
  onConfirm: (value: number) => void;
}

// Replaces window.prompt(): RTL-aware, translated, validates a number ≥ 0.
export const QuantityDialog: React.FC<Props> = ({ open, title, label, initial = '', onCancel, onConfirm }) => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const [value, setValue] = useState(String(initial));
  const [error, setError] = useState('');

  useEffect(() => { if (open) { setValue(String(initial)); setError(''); } }, [open, initial]);
  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = Number(value);
    if (value.trim() === '' || !Number.isFinite(n) || n < 0) {
      setError(ar ? 'أدخل كمية صحيحة (0 أو أكثر)' : 'Entrez une quantité valide (0 ou plus)');
      return;
    }
    onConfirm(n);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" dir={ar ? 'rtl' : 'ltr'} onClick={onCancel}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white dark:bg-gray-800 rounded-2xl shadow-xl p-5 space-y-4">
        <h3 className="text-base font-bold text-gray-900 dark:text-white">{title}</h3>
        <div>
          <label className="block text-sm text-gray-600 dark:text-gray-300 mb-1">{label}</label>
          <input autoFocus type="number" min={0} step="any" value={value} onChange={(e) => setValue(e.target.value)}
            className="w-full border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white" />
          {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
        </div>
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onCancel} className="px-4 py-2 text-sm rounded-xl bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-200">{ar ? 'إلغاء' : 'Annuler'}</button>
          <button type="submit" className="px-4 py-2 text-sm rounded-xl bg-emerald-600 text-white hover:bg-emerald-700">{ar ? 'تأكيد' : 'Confirmer'}</button>
        </div>
      </form>
    </div>
  );
};

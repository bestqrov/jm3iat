import React, { useState } from 'react';
import { BookOpen, Download, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

export const GUIDE_URL = { ar: '/guide/guide-ar.pdf', fr: '/guide/guide-fr.pdf' } as const;

// Shown at the top of the app until the user closes it (remembered per user).
export const GuideBanner: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const key = `guideBannerDismissed:${(user as any)?.id || 'anon'}`;
  const [hidden, setHidden] = useState(() => localStorage.getItem(key) === '1');
  if (hidden || !user || (user as any).role === 'SUPER_ADMIN') return null;

  const close = () => { localStorage.setItem(key, '1'); setHidden(true); };

  return (
    <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50 dark:bg-primary-900/20 p-4">
      <div className="w-10 h-10 rounded-xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0">
        <BookOpen size={20} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-gray-900 dark:text-white text-sm">
          {ar ? 'مرحباً بك! دليل الاستعمال المصوّر متاح لك' : "Bienvenue ! Le guide d'utilisation illustré est disponible"}
        </p>
        <p className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
          {ar ? 'كل وحدات المنصة مشروحة خطوة بخطوة مع الصور. تجده دائماً في أيقونة الكتاب أعلى الصفحة.'
              : 'Chaque module expliqué pas à pas avec des captures. Toujours accessible via l’icône livre en haut de page.'}
        </p>
      </div>
      <div className="flex items-center gap-2 flex-shrink-0">
        <a href={GUIDE_URL[ar ? 'ar' : 'fr']} target="_blank" rel="noopener noreferrer"
          className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary-600 hover:bg-primary-700 text-white text-xs font-medium">
          <Download size={14} />{ar ? 'تحميل الدليل' : 'Télécharger le guide'}
        </a>
        <a href={GUIDE_URL[ar ? 'fr' : 'ar']} target="_blank" rel="noopener noreferrer"
          className="px-3 py-2 rounded-lg border border-primary-200 dark:border-primary-700 text-primary-700 dark:text-primary-300 text-xs font-medium hover:bg-white dark:hover:bg-gray-800">
          {ar ? 'Version française' : 'النسخة العربية'}
        </a>
        <button onClick={close} title={ar ? 'إخفاء' : 'Masquer'} className="p-2 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-white dark:hover:bg-gray-800">
          <X size={16} />
        </button>
      </div>
    </div>
  );
};

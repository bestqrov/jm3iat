import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { membersApi } from '../../lib/api';

// Legal quota warning: the bureau must include at least one woman.
// Not dismissible; meetings are blocked server-side until it is met.
export const WomenQuotaBanner: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const { pathname } = useLocation();
  const [ok, setOk] = useState(true);
  const ar = lang === 'ar';
  const skip = !user || (user as any).role === 'SUPER_ADMIN' || !(user as any).organizationId;

  useEffect(() => {
    if (skip) return;
    membersApi.getWomenQuota().then((r) => setOk(!!r.data?.ok)).catch(() => {});
  }, [skip, pathname]);

  if (skip || ok) return null;
  return (
    <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-900/20 p-4">
      <AlertTriangle className="text-red-600 flex-shrink-0" size={22} />
      <div className="flex-1 text-sm">
        <p className="font-semibold text-red-800 dark:text-red-300">
          {ar ? 'تنبيه: المكتب لا يضم أي امرأة' : 'Alerte : aucune femme dans le bureau'}
        </p>
        <p className="text-xs text-red-700 dark:text-red-400 mt-0.5">
          {ar ? 'يجب أن يضم المكتب امرأة واحدة على الأقل. لن يُسمح بإنشاء أي اجتماع حتى يتم استيفاء هذا الشرط (حدّد جنس أعضاء المكتب أو أضف عضوة).'
              : "Le bureau doit compter au moins une femme. Aucune réunion ne peut être créée tant que cette condition n'est pas remplie (renseignez le genre des membres du bureau ou ajoutez une femme)."}
        </p>
      </div>
      <Link to="/administratifs" className="px-3 py-2 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium flex-shrink-0">
        {ar ? 'تعديل المكتب' : 'Modifier le bureau'}
      </Link>
    </div>
  );
};

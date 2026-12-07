import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Scale, Sprout, CheckCircle2, Circle, ChevronDown, ChevronUp, LifeBuoy, Download } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';
import { onboardingApi } from '../../lib/api';

export const LAW_PDF = '/guide/loi-112-12-cooperatives.pdf';

// Cooperatives not yet adapted to law 112.12: alert + guided checklist + assistance request.
export const LawAdaptationBanner: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const ar = lang === 'ar';
  const [info, setInfo] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const skip = !user || (user as any).role === 'SUPER_ADMIN' || !(user as any).organizationId;

  const load = () => onboardingApi.getLawAdaptation().then((r) => setInfo(r.data)).catch(() => {});
  useEffect(() => { if (!skip) load(); }, [skip, pathname]);

  if (skip || !info || pathname === '/coop-creation') return null;
  // Founding in progress: point to the founding wizard instead
  if (info.founding) return (
    <div className="mb-4 flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-green-300 dark:border-green-800 bg-green-50 dark:bg-green-900/20 p-4">
      <Sprout className="text-green-600 flex-shrink-0" size={22} />
      <p className="flex-1 text-sm font-semibold text-green-900 dark:text-green-200">
        {ar ? 'تعاونيتك في طور التأسيس — تابع المراحل خطوة بخطوة' : 'Votre coopérative est en cours de constitution — suivez les étapes'}
      </p>
      <Link to="/coop-creation" className="px-3 py-2 rounded-lg bg-green-600 hover:bg-green-700 text-white text-xs font-medium">{ar ? 'مسار التأسيس' : 'Parcours de création'}</Link>
    </div>
  );
  if (!info.applies || info.adapted) return null;
  const startFounding = async () => { await onboardingApi.saveCoopCreation({ active: true }); navigate('/coop-creation'); };
  const steps: any[] = info.steps || [];
  const done = steps.filter((s) => s.done).length;

  const askHelp = async () => {
    setSending(true);
    try { await onboardingApi.requestLawAssistance(); await load(); } finally { setSending(false); }
  };

  return (
    <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <Scale className="text-amber-600 flex-shrink-0" size={22} />
        <div className="flex-1 text-sm">
          <p className="font-semibold text-amber-900 dark:text-amber-200">
            {ar ? 'تعاونيتك لم تتم ملاءمتها بعد مع القانون 112.12' : "Votre coopérative n'est pas encore adaptée à la loi 112.12"}
          </p>
          <p className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">
            {ar ? `لا تقلق، سنواكبك خطوة بخطوة حتى تُكمل كل شيء. التقدم: ${done}/${steps.length}`
                : `Pas d'inquiétude : nous vous accompagnons pas à pas jusqu'à la fin. Progression : ${done}/${steps.length}`}
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-amber-200 dark:bg-amber-900 overflow-hidden">
            <div className="h-full bg-amber-500" style={{ width: `${steps.length ? (done / steps.length) * 100 : 0}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          <button onClick={startFounding} className="flex items-center gap-1 px-3 py-2 rounded-lg border border-green-400 text-green-800 dark:text-green-300 text-xs font-medium hover:bg-white dark:hover:bg-gray-800">
            <Sprout size={14} />{ar ? 'تعاونية جديدة؟ مسار التأسيس' : 'Nouvelle coopérative ? Créer'}
          </button>
          <button onClick={() => setOpen(!open)} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium">
            {ar ? 'دليل الملاءمة' : 'Guide d’adaptation'}{open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {info.assistanceRequestedAt ? (
            <span className="text-xs px-3 py-2 rounded-lg bg-white dark:bg-gray-800 text-emerald-700 dark:text-emerald-400 border border-emerald-200">
              {ar ? '✓ تم طلب المواكبة، سنتواصل معك قريباً' : '✓ Assistance demandée, nous vous contactons bientôt'}
            </span>
          ) : (
            <button onClick={askHelp} disabled={sending} className="flex items-center gap-1 px-3 py-2 rounded-lg border border-amber-400 text-amber-800 dark:text-amber-200 text-xs font-medium hover:bg-white dark:hover:bg-gray-800">
              <LifeBuoy size={14} />{ar ? 'اطلب المواكبة' : 'Demander une assistance'}
            </button>
          )}
        </div>
      </div>
      {open && (
        <ol className="mt-4 space-y-2">
          {steps.map((s, i) => (
            <li key={s.key} className="flex items-center gap-3 bg-white dark:bg-gray-800 rounded-lg px-3 py-2 text-sm">
              {s.done ? <CheckCircle2 size={18} className="text-emerald-600 flex-shrink-0" /> : <Circle size={18} className="text-gray-300 flex-shrink-0" />}
              {s.article && s.article !== '—' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 flex-shrink-0">{ar ? `المادة ${s.article}` : `Art. ${s.article}`}</span>}
              <span className={`flex-1 ${s.done ? 'text-gray-400 line-through' : 'text-gray-800 dark:text-gray-200'}`}>{i + 1}. {ar ? s.ar : s.fr}</span>
              {!s.done && <Link to={s.link} className="text-xs text-amber-700 dark:text-amber-300 font-medium hover:underline">{ar ? 'أكمل ←' : 'Compléter →'}</Link>}
            </li>
          ))}
        </ol>
      )}
      {open && (
        <a href={LAW_PDF} target="_blank" rel="noopener noreferrer" download
          className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-200 hover:underline">
          <Download size={14} />{ar ? 'تحميل نص القانون 112.12 المتعلق بالتعاونيات (PDF)' : 'Télécharger le texte de la loi 112.12 (PDF)'}
        </a>
      )}
    </div>
  );
};

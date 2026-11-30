import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CheckCircle2, Circle, ChevronDown, ChevronUp, Rocket, PartyPopper } from 'lucide-react';
import { onboardingApi } from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useLanguage } from '../../contexts/LanguageContext';

interface Step { key: string; link: string; done: boolean; ar: { title: string; hint: string }; fr: { title: string; hint: string } }
interface State { eligible: boolean; completed: boolean; isCoop: boolean; steps: Step[]; doneCount: number }

// Setup assistant for a newly registered association or cooperative.
// Each step ticks itself from the real data; finishing it alerts the super admin.
export const OnboardingAssistant: React.FC = () => {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const location = useLocation();
  const [state, setState] = useState<State | null>(null);
  const [open, setOpen] = useState(true);
  const [finishing, setFinishing] = useState(false);
  const [justDone, setJustDone] = useState(false);
  const [error, setError] = useState('');

  const role = (user as any)?.role;
  const canSetup = role === 'ADMIN' || role === 'PRESIDENT';

  const load = useCallback(async () => {
    if (!canSetup) return;
    try { setState((await onboardingApi.get()).data); } catch { /* not blocking */ }
  }, [canSetup]);

  // Re-check after each page change: steps tick themselves as data is entered
  useEffect(() => { load(); }, [load, location.pathname]);

  if (justDone) {
    return (
      <div className="mb-4 flex items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-900/20 p-4">
        <PartyPopper className="text-emerald-600" size={22} />
        <p className="flex-1 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          {ar ? 'مبروك! حسابك جاهز تماماً، ويمكنك الآن الاستفادة من كل مميزات المنصة.' : 'Bravo ! Votre espace est prêt, profitez de toutes les fonctionnalités.'}
        </p>
        <button onClick={() => setJustDone(false)} className="text-xs text-emerald-700 hover:underline">{ar ? 'إغلاق' : 'Fermer'}</button>
      </div>
    );
  }
  if (!canSetup || !state || !state.eligible || state.completed) return null;

  const total = state.steps.length;
  const pct = Math.round((state.doneCount / total) * 100);
  const allDone = state.doneCount === total;

  const finish = async () => {
    setFinishing(true); setError('');
    try { await onboardingApi.complete(); setJustDone(true); setState({ ...state, completed: true }); }
    catch (e: any) { setError(e.response?.data?.message || (ar ? 'حدث خطأ' : 'Erreur')); }
    finally { setFinishing(false); }
  };

  return (
    <div className="mb-4 rounded-xl border border-primary-200 dark:border-primary-800 bg-white dark:bg-gray-800 shadow-sm overflow-hidden">
      <button onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-3 p-4 text-start">
        <div className="w-10 h-10 rounded-xl bg-primary-600 text-white flex items-center justify-center flex-shrink-0"><Rocket size={20} /></div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-gray-900 dark:text-white text-sm">
            {ar ? `مساعد الإعداد — ${state.isCoop ? 'جهّز تعاونيتك' : 'جهّز جمعيتك'} في دقائق` : `Assistant de démarrage — préparez votre ${state.isCoop ? 'coopérative' : 'association'}`}
          </p>
          <div className="flex items-center gap-2 mt-1.5">
            <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden">
              <div className="h-full bg-primary-600 rounded-full transition-all" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-xs text-gray-500 whitespace-nowrap">{state.doneCount}/{total}</span>
          </div>
        </div>
        {open ? <ChevronUp size={18} className="text-gray-400" /> : <ChevronDown size={18} className="text-gray-400" />}
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-2">
          {state.steps.map((s, i) => (
            <div key={s.key} className={`flex items-start gap-3 rounded-lg p-3 ${s.done ? 'bg-emerald-50/60 dark:bg-emerald-900/10' : 'bg-gray-50 dark:bg-gray-700/40'}`}>
              {s.done ? <CheckCircle2 size={20} className="text-emerald-600 flex-shrink-0 mt-0.5" /> : <Circle size={20} className="text-gray-300 flex-shrink-0 mt-0.5" />}
              <div className="flex-1 min-w-0">
                <p className={`text-sm font-medium ${s.done ? 'text-emerald-800 dark:text-emerald-300' : 'text-gray-900 dark:text-white'}`}>
                  {i + 1}. {ar ? s.ar.title : s.fr.title}
                </p>
                {!s.done && <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{ar ? s.ar.hint : s.fr.hint}</p>}
              </div>
              {!s.done && (
                <Link to={s.link} className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-primary-600 text-white hover:bg-primary-700 whitespace-nowrap">
                  {ar ? 'أكمل' : 'Compléter'}
                </Link>
              )}
            </div>
          ))}
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end pt-1">
            <button onClick={finish} disabled={!allDone || finishing}
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed">
              {finishing ? (ar ? 'جاري...' : 'En cours...') : allDone ? (ar ? '🎉 إنهاء الإعداد' : '🎉 Terminer') : (ar ? `أكمل ${total - state.doneCount} خطوات متبقية` : `${total - state.doneCount} étape(s) restante(s)`)}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

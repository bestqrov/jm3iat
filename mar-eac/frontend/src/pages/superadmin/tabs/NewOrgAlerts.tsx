import React, { useEffect, useState } from 'react';
import { BellRing, LifeBuoy, Check, Mail, Phone, CalendarClock, Users as Handshake } from 'lucide-react';
import { superadminApi } from '../../../lib/api';

// Organizations that finished the setup assistant: who they are, how to reach them,
// when their trial ends and whether a partner brought them.
const HELP_TYPES = ['LAW_ADAPTATION_HELP', 'COOP_CREATION_HELP'];

// variant "new": organizations that finished setup; variant "help": assistance requests
export const NewOrgAlerts: React.FC<{ isAr: boolean; kind?: 'ASSOC' | 'COOP'; variant?: 'new' | 'help' }> = ({ isAr, kind, variant = 'new' }) => {
  const [alerts, setAlerts] = useState<any[]>([]);
  const load = () => superadminApi.getAlerts(true).then((r) => setAlerts(r.data.alerts)).catch(() => {});
  useEffect(() => { load(); }, []);

  const shown = alerts.filter((a) => (variant === 'help' ? HELP_TYPES.includes(a.type) : a.type === 'ONBOARDING_COMPLETED') && (!kind || a.data?.kind === kind));
  if (!shown.length) return null;

  const markRead = async (id: string) => { await superadminApi.markAlertRead(id); load(); };
  const d = (x?: string) => (x ? new Date(x).toLocaleDateString(isAr ? 'ar-MA' : 'fr-FR') : '—');
  const daysLeft = (x?: string) => (x ? Math.ceil((new Date(x).getTime() - Date.now()) / 86400000) : null);

  return (
    <div className={`mb-6 rounded-2xl border-2 p-4 ${variant === 'help' ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-900/10' : 'border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-900/10'}`}>
      <h3 className={`flex items-center gap-2 font-bold mb-3 ${variant === 'help' ? 'text-amber-900 dark:text-amber-200' : 'text-indigo-900 dark:text-indigo-200'}`}>
        {variant === 'help' ? <LifeBuoy size={18} /> : <BellRing size={18} />}
        {variant === 'help'
          ? (isAr ? 'طلبات المواكبة (التأسيس والملاءمة مع 112.12)' : "Demandes d'accompagnement (création et loi 112.12)")
          : (isAr ? 'منظمات جديدة أكملت الإعداد' : 'Nouvelles organisations prêtes')}
        <span className={`text-xs text-white px-2 py-0.5 rounded-full ${variant === 'help' ? 'bg-amber-600' : 'bg-indigo-600'}`}>{shown.length}</span>
      </h3>
      <div className="space-y-2">
        {shown.map((a) => {
          const x = a.data || {};
          const left = daysLeft(x.trialEndsAt);
          return (
            <div key={a.id} className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-indigo-100 dark:border-indigo-900 flex flex-wrap items-start gap-4">
              <div className="flex-1 min-w-[220px]">
                <div className="flex items-center gap-2">
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${x.kind === 'COOP' ? 'bg-teal-100 text-teal-700' : 'bg-indigo-100 text-indigo-700'}`}>
                    {x.kind === 'COOP' ? (isAr ? 'تعاونية' : 'Coopérative') : (isAr ? 'جمعية' : 'Association')}
                  </span>
                  {a.type === 'COOP_CREATION_HELP' && <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-green-100 text-green-800">{isAr ? 'طلب مواكبة التأسيس' : 'Assistance création'}</span>}
                  {a.type === 'LAW_ADAPTATION_HELP' && <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-amber-100 text-amber-800">{isAr ? 'طلب مواكبة 112.12' : 'Assistance loi 112.12'}</span>}
                  <span className="font-semibold text-gray-900 dark:text-white">{x.orgName}</span>
                  {x.city && <span className="text-xs text-gray-400">· {x.city}</span>}
                </div>
                <div className="mt-2 grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm text-gray-600 dark:text-gray-300">
                  <a href={`mailto:${x.adminEmail || x.email}`} className="flex items-center gap-1.5 hover:text-indigo-600" dir="ltr"><Mail size={14} />{x.adminEmail || x.email}</a>
                  {x.phone && <a href={`tel:${x.phone}`} className="flex items-center gap-1.5 hover:text-indigo-600" dir="ltr"><Phone size={14} />{x.phone}</a>}
                  {variant !== 'help' && <>
                  <span className="flex items-center gap-1.5"><CalendarClock size={14} />
                    {isAr ? 'نهاية التجربة:' : "Fin d'essai :"} <b>{d(x.trialEndsAt)}</b>
                    {left !== null && <span className={`text-xs ${left <= 3 ? 'text-red-600' : 'text-gray-400'}`}>({left > 0 ? (isAr ? `بعد ${left} يوم` : `dans ${left} j`) : (isAr ? 'انتهت' : 'terminé')})</span>}
                  </span>
                  <span className="flex items-center gap-1.5"><Handshake size={14} />
                    {x.partner ? <>{isAr ? 'عن طريق الشريك:' : 'Via le partenaire :'} <b>{x.partner.name}</b> <span className="text-xs text-gray-400">({x.partner.code})</span></> : <span className="text-gray-400">{isAr ? 'بدون شريك' : 'Sans partenaire'}</span>}
                  </span>
                  </>}
                </div>
                {['LAW_ADAPTATION_HELP', 'COOP_CREATION_HELP'].includes(a.type) && x.missing?.length > 0 && (
                  <ul className="mt-2 text-xs text-amber-800 dark:text-amber-300 list-disc ps-5">{x.missing.map((m: string) => <li key={m}>{m}</li>)}</ul>
                )}
              </div>
              <button onClick={() => markRead(a.id)} className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 text-gray-700 dark:text-gray-200">
                <Check size={13} />{variant === 'help' ? (isAr ? 'تم التواصل' : 'Contacté') : (isAr ? 'تمت المعاينة' : 'Vu')}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

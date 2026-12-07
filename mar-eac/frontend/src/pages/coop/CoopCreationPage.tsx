import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Circle, Download, LifeBuoy, FileText, Sprout, Save } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { onboardingApi } from '../../lib/api';
import { LAW_PDF } from '../../components/layout/LawAdaptationBanner';

export const ODCO_MODEL_PDF = '/guide/odco-statuts-modele.pdf';

const LISTS = ['purposes', 'admission', 'services', 'commitments', 'sanctions', 'proxyCases'];

// Founding a cooperative from scratch: steps of law 112.12 + statuts from the ODCO model.
export const CoopCreationPage: React.FC = () => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const [data, setData] = useState<any>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState('');

  const apply = (d: any) => {
    setData(d);
    const st = d.statuts || {};
    const f: Record<string, string> = {};
    Object.keys(st).forEach((k) => { f[k] = LISTS.includes(k) ? (st[k] || []).join('\n') : (st[k] ?? ''); });
    if (!f.partValue) f.partValue = '100';
    if (!f.capital) f.capital = '1000';
    if (!f.seat && d.defaults?.seat) f.seat = d.defaults.seat;
    if (!f.nameFr && d.defaults?.nameFr) f.nameFr = d.defaults.nameFr;
    setForm(f);
  };
  const load = () => onboardingApi.getCoopCreation().then((r) => apply(r.data));
  useEffect(() => { load(); }, []);

  const save = async (extra: any = {}) => {
    setSaving(true);
    try {
      const statuts: any = { ...form };
      LISTS.forEach((k) => { statuts[k] = (form[k] || '').split('\n'); });
      const r = await onboardingApi.saveCoopCreation({ active: true, statuts, ...extra });
      apply({ ...data, ...r.data });
      setSaved(true); setTimeout(() => setSaved(false), 2000);
    } finally { setSaving(false); }
  };
  const toggleManual = async (key: string, done: boolean) => {
    const r = await onboardingApi.saveCoopCreation({ manual: { [key]: !done } });
    apply({ ...data, ...r.data });
  };
  const downloadStatuts = async () => {
    setBusy('pdf');
    try {
      await save();
      const r = await onboardingApi.downloadStatuts();
      const url = URL.createObjectURL(r.data);
      const a = document.createElement('a'); a.href = url; a.download = 'statuts-cooperative.pdf'; a.click();
      URL.revokeObjectURL(url);
    } finally { setBusy(''); }
  };
  const askHelp = async () => {
    setBusy('help');
    try { await onboardingApi.requestCreationAssistance(); await load(); } finally { setBusy(''); }
  };

  if (!data) return <div className="p-6 text-gray-400">…</div>;
  const steps: any[] = data.steps || [];
  const done = steps.filter((s) => s.done).length;
  const set = (k: string) => (e: any) => setForm({ ...form, [k]: e.target.value });

  const field = (k: string, labelAr: string, labelFr: string, type = 'text', hintAr = '', hintFr = '') => (
    <div key={k}>
      <label className="label">{ar ? labelAr : labelFr}</label>
      {LISTS.includes(k)
        ? <textarea className="input" rows={3} value={form[k] || ''} onChange={set(k)} placeholder={ar ? 'سطر لكل بند' : 'Une ligne par point'} />
        : type === 'board'
          ? <select className="input" value={form[k] || ''} onChange={set(k)}><option value="">—</option>{['3', '6', '9', '12'].map((n) => <option key={n} value={n}>{n}</option>)}</select>
          : type === 'liability'
            ? <select className="input" value={form[k] || ''} onChange={set(k)}><option value="">—</option>{['1', '2', '3', '4', '5'].map((n) => <option key={n} value={n}>{n}</option>)}</select>
            : <input className="input" type={type} value={form[k] || ''} onChange={set(k)} />}
      {(hintAr || hintFr) && <p className="text-[11px] text-gray-400 mt-0.5">{ar ? hintAr : hintFr}</p>}
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="card">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-green-600 text-white flex items-center justify-center flex-shrink-0"><Sprout size={22} /></div>
          <div className="flex-1">
            <h1 className="text-lg font-bold text-gray-900 dark:text-white">{ar ? 'مسار تأسيس تعاونية — من الصفر إلى التسجيل' : 'Créer une coopérative — de zéro à l’immatriculation'}</h1>
            <p className="text-sm text-gray-500 mt-1">
              {ar ? 'وفق القانون 112.12 والنظام الأساسي النموذجي لمكتب تنمية التعاون. نواكبك خطوة بخطوة.'
                  : 'Selon la loi 112.12 et le modèle de statuts de l’ODCO. Nous vous accompagnons pas à pas.'}
            </p>
            <div className="mt-3 h-2 rounded-full bg-gray-100 dark:bg-gray-700 overflow-hidden">
              <div className="h-full bg-green-500" style={{ width: `${(done / steps.length) * 100}%` }} />
            </div>
            <p className="text-xs text-gray-500 mt-1">{done}/{steps.length}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <a href={ODCO_MODEL_PDF} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs flex items-center gap-1"><FileText size={14} />{ar ? 'النموذج الرسمي لـ ODCO' : 'Modèle ODCO'}</a>
          <a href={LAW_PDF} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs flex items-center gap-1"><Download size={14} />{ar ? 'نص القانون 112.12' : 'Loi 112.12'}</a>
          {data.assistanceRequestedAt
            ? <span className="text-xs px-3 py-2 rounded-lg bg-emerald-50 text-emerald-700">{ar ? '✓ تم طلب المواكبة، سنتواصل معك' : '✓ Assistance demandée'}</span>
            : <button onClick={askHelp} disabled={busy === 'help'} className="btn-secondary text-xs flex items-center gap-1"><LifeBuoy size={14} />{ar ? 'اطلب مواكبة شخصية' : 'Demander un accompagnement'}</button>}
        </div>
        {data.completedAt && (
          <p className="mt-3 text-sm text-emerald-700 font-medium">{ar ? '🎉 مبروك! اكتملت كل مراحل التأسيس.' : '🎉 Félicitations ! Toutes les étapes sont terminées.'}</p>
        )}
      </div>

      <div className="card">
        <h2 className="font-semibold text-gray-900 dark:text-white mb-3">{ar ? 'المراحل' : 'Étapes'}</h2>
        <ol className="space-y-2">
          {steps.map((s, i) => (
            <li key={s.key} className="rounded-lg border border-gray-100 dark:border-gray-700 p-3">
              <div className="flex items-start gap-3">
                {s.auto
                  ? (s.done ? <CheckCircle2 size={20} className="text-emerald-600 flex-shrink-0" /> : <Circle size={20} className="text-gray-300 flex-shrink-0" />)
                  : <input type="checkbox" className="mt-1 w-4 h-4 flex-shrink-0" checked={s.done} onChange={() => toggleManual(s.key, s.done)} />}
                <div className="flex-1 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={s.done ? 'text-gray-400 line-through' : 'text-gray-800 dark:text-gray-200'}>{i + 1}. {ar ? s.ar : s.fr}</span>
                    {s.article !== '—' && <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-50 text-green-800">{ar ? `المادة ${s.article}` : `Art. ${s.article}`}</span>}
                  </div>
                  {s.docs?.length > 0 && !s.done && (
                    <ul className="mt-1 text-xs text-gray-500 list-disc ps-5">{((!ar && s.docsFr) || s.docs).map((d: string) => <li key={d}>{d}</li>)}</ul>
                  )}
                  {!s.auto && !s.done && <p className="text-[11px] text-gray-400 mt-1">{ar ? 'ضع علامة عند الإنجاز' : 'Cochez une fois fait'}</p>}
                </div>
                {!s.done && s.link && (s.link.startsWith('/coop-creation')
                  ? <a href="#statuts" className="text-xs text-green-700 font-medium hover:underline">{ar ? 'أكمل ←' : 'Compléter →'}</a>
                  : <Link to={s.link} className="text-xs text-green-700 font-medium hover:underline">{ar ? 'أكمل ←' : 'Compléter →'}</Link>)}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <div className="card" id="statuts">
        <h2 className="font-semibold text-gray-900 dark:text-white">{ar ? 'النظام الأساسي (نموذج ODCO)' : 'Statuts (modèle ODCO)'}</h2>
        <p className="text-xs text-gray-500 mb-4">
          {ar ? 'عمّر الفراغات، وأسماء المؤسسين ومجلس الإدارة كتؤخذ أوتوماتيكياً من الأعضاء والمكتب. راجع النظام مع مصالح مكتب تنمية التعاون قبل التوقيع.'
              : 'Remplissez les blancs ; fondateurs et conseil sont repris automatiquement. Faites relire les statuts par l’ODCO avant signature.'}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {field('foundingCity', 'مكان التأسيس (المادة 1)', 'Lieu de constitution (art. 1)')}
          {field('foundingDate', 'تاريخ التأسيس', 'Date de constitution', 'date')}
          {field('nameFr', 'التسمية بالفرنسية', 'Dénomination en français')}
          {field('seat', 'المقر الرسمي (المادة 2)', 'Siège (art. 2)')}
          {field('capital', 'رأس المال المكتتب بالدرهم (المادة 5)', 'Capital souscrit MAD (art. 5)', 'number', '1000 درهم على الأقل', 'Minimum 1000 MAD')}
          {field('partValue', 'قيمة الحصة بالدرهم', 'Valeur de la part MAD', 'number', '100 درهم على الأقل', 'Minimum 100 MAD')}
          {field('paidAmount', 'المبلغ المحرر (المسلم) بالدرهم', 'Montant libéré MAD', 'number', 'الربع على الأقل', 'Au moins le quart')}
          {field('minParts', 'العدد الأدنى من الحصص لكل متعاون', 'Parts minimum par membre', 'number')}
          {field('maxCapital', 'الحد الأقصى لزيادة رأس المال (المادة 8)', 'Plafond d’augmentation du capital (art. 8)', 'number')}
          {field('boardSize', 'عدد أعضاء مجلس الإدارة (المادة 16)', 'Membres du conseil (art. 16)', 'board')}
          {field('liability', 'مسؤولية العضو: كم مرة مبلغ حصصه (المادة 13)', 'Responsabilité : multiple des parts (art. 13)', 'liability', 'من 1 إلى 5 (المادة 32 من القانون)', '1 à 5 (art. 32 de la loi)')}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          {field('purposes', 'غرض التعاونية (المادة 4)', 'Objet (art. 4)')}
          {field('admission', 'شروط الانخراط (المادة 10)', 'Conditions d’adhésion (art. 10)')}
          {field('services', 'الخدمات التي يستفيد منها العضو (المادة 12)', 'Services aux membres (art. 12)')}
          {field('commitments', 'تعهدات العضو (المادة 14)', 'Engagements du membre (art. 14)')}
          {field('sanctions', 'الجزاءات عند الإخلال (المادة 14)', 'Sanctions (art. 14)')}
          {field('proxyCases', 'حالات الإنابة (المادة 17)', 'Cas de procuration (art. 17)')}
        </div>
        <div className="flex flex-wrap gap-2 mt-5">
          <button onClick={() => save()} disabled={saving} className="btn-primary flex items-center gap-1"><Save size={16} />{ar ? 'حفظ' : 'Enregistrer'}{saved && ' ✓'}</button>
          <button onClick={downloadStatuts} disabled={busy === 'pdf'} className="btn-secondary flex items-center gap-1"><Download size={16} />{ar ? 'تحميل النظام الأساسي PDF' : 'Télécharger les statuts PDF'}</button>
        </div>
      </div>
    </div>
  );
};

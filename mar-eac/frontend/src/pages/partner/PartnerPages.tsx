import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Copy, Check, LogOut, Wallet, Clock, Users, TrendingUp, Globe, KeyRound } from 'lucide-react';
import { partnerApi, PARTNER_TOKEN_KEY } from '../../lib/partnerApi';
import { useLanguage } from '../../contexts/LanguageContext';

const fmt = (n: number, ar: boolean) =>
  `${new Intl.NumberFormat(ar ? 'ar-MA' : 'fr-MA', { maximumFractionDigits: 2 }).format(n || 0)} ${ar ? 'د.م' : 'MAD'}`;
const fmtDate = (d: string, ar: boolean) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-MA' : 'fr-FR') : '—');

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { lang, setLang } = useLanguage();
  const ar = lang === 'ar';
  return (
    <div dir={ar ? 'rtl' : 'ltr'} className="min-h-screen bg-gradient-to-br from-primary-50 to-blue-50 dark:from-gray-900 dark:to-gray-800 p-4">
      <div className="flex justify-end max-w-5xl mx-auto mb-2">
        <button onClick={() => setLang(ar ? 'fr' : 'ar')} className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-300">
          <Globe size={14} />{ar ? 'FR' : 'عر'}
        </button>
      </div>
      {children}
    </div>
  );
};

const Brand: React.FC<{ ar: boolean }> = ({ ar }) => (
  <div className="text-center mb-6">
    <div className="text-3xl font-extrabold text-primary-600">Minassatona</div>
    <div className="text-sm text-gray-500 mt-1">{ar ? 'فضاء الشركاء' : 'Espace partenaires'}</div>
  </div>
);

// ── Login ────────────────────────────────────────────────────────────────────
export const PartnerLoginPage: React.FC = () => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const r = await partnerApi.login(email, password);
      localStorage.setItem(PARTNER_TOKEN_KEY, r.data.token);
      navigate('/partner');
    } catch (err: any) {
      setError(err.response?.data?.message || (ar ? 'تعذّر الدخول' : 'Connexion impossible'));
    } finally { setLoading(false); }
  };

  const forgot = async () => {
    setError(''); setInfo('');
    if (!email) { setError(ar ? 'اكتب بريدك أولاً' : 'Saisissez votre email'); return; }
    const r = await partnerApi.forgotPassword(email);
    setInfo(r.data.message);
  };

  return (
    <Shell>
      <div className="max-w-md mx-auto">
        <Brand ar={ar} />
        <form onSubmit={submit} className="card p-6 space-y-4">
          <h2 className="text-lg font-bold text-gray-900 dark:text-white">{ar ? 'دخول الشريك' : 'Connexion partenaire'}</h2>
          {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">{error}</div>}
          {info && <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">{info}</div>}
          <div>
            <label className="label">{ar ? 'البريد الإلكتروني' : 'Email'}</label>
            <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="label">{ar ? 'كلمة المرور' : 'Mot de passe'}</label>
            <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5">
            {loading ? (ar ? 'جاري...' : 'En cours...') : (ar ? 'دخول' : 'Se connecter')}
          </button>
          <button type="button" onClick={forgot} className="w-full text-sm text-primary-600 hover:underline">
            {ar ? 'نسيت كلمة المرور؟' : 'Mot de passe oublié ?'}
          </button>
        </form>
      </div>
    </Shell>
  );
};

// ── Set password (invitation or reset link) ─────────────────────────────────
export const PartnerSetPasswordPage: React.FC = () => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError(ar ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' : 'Au moins 8 caractères');
    if (password !== confirm) return setError(ar ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas');
    try {
      await partnerApi.setPassword(token, password);
      setDone(true);
      setTimeout(() => navigate('/partner/login'), 2000);
    } catch (err: any) {
      setError(err.response?.data?.message || (ar ? 'حدث خطأ' : 'Erreur'));
    }
  };

  return (
    <Shell>
      <div className="max-w-md mx-auto">
        <Brand ar={ar} />
        <div className="card p-6">
          {done ? (
            <p className="text-center text-emerald-700 font-medium">{ar ? 'تم حفظ كلمة المرور، جاري التحويل...' : 'Mot de passe enregistré, redirection...'}</p>
          ) : (
            <form onSubmit={submit} className="space-y-4">
              <div className="flex items-center gap-2">
                <KeyRound size={18} className="text-primary-600" />
                <h2 className="text-lg font-bold text-gray-900 dark:text-white">{ar ? 'اختر كلمة المرور' : 'Choisissez votre mot de passe'}</h2>
              </div>
              {!token && <p className="text-sm text-red-600">{ar ? 'الرابط غير صالح.' : 'Lien invalide.'}</p>}
              {error && <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-600">{error}</div>}
              <input className="input" type="password" placeholder={ar ? 'كلمة المرور (8 أحرف على الأقل)' : 'Mot de passe (8 caractères min.)'} value={password} onChange={(e) => setPassword(e.target.value)} />
              <input className="input" type="password" placeholder={ar ? 'تأكيد كلمة المرور' : 'Confirmer'} value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              <button type="submit" disabled={!token} className="btn-primary w-full justify-center py-2.5">{ar ? 'حفظ' : 'Enregistrer'}</button>
            </form>
          )}
        </div>
      </div>
    </Shell>
  );
};

// ── Dashboard ────────────────────────────────────────────────────────────────
const STATUS: Record<string, { ar: string; fr: string; cls: string }> = {
  TRIAL:     { ar: 'تجربة مجانية', fr: 'Essai',     cls: 'bg-amber-100 text-amber-700' },
  ACTIVE:    { ar: 'مشترك',        fr: 'Abonné',    cls: 'bg-emerald-100 text-emerald-700' },
  EXPIRED:   { ar: 'منتهي',        fr: 'Expiré',    cls: 'bg-gray-100 text-gray-600' },
  CANCELLED: { ar: 'ملغى',         fr: 'Annulé',    cls: 'bg-red-100 text-red-700' },
};

export const PartnerDashboardPage: React.FC = () => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const navigate = useNavigate();
  const [tab, setTab] = useState<'overview' | 'clients' | 'commissions' | 'payouts' | 'profile'>('overview');
  const [me, setMe] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [commissions, setCommissions] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [copied, setCopied] = useState('');
  const [bank, setBank] = useState({ phone: '', bankName: '', bankHolder: '', bankAccount: '' });
  const [saved, setSaved] = useState(false);

  const load = useCallback(async () => {
    if (!localStorage.getItem(PARTNER_TOKEN_KEY)) { navigate('/partner/login'); return; }
    const [m, s, r, c, p] = await Promise.all([partnerApi.me(), partnerApi.summary(), partnerApi.referrals(), partnerApi.commissions(), partnerApi.payouts()]);
    setMe(m.data); setSummary(s.data); setReferrals(r.data); setCommissions(c.data); setPayouts(p.data);
    setBank({ phone: m.data.phone || '', bankName: m.data.bankName || '', bankHolder: m.data.bankHolder || '', bankAccount: m.data.bankAccount || '' });
  }, [navigate]);

  useEffect(() => { load(); }, [load]);

  const copy = (text: string) => { navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(''), 2000); };
  const logout = () => { localStorage.removeItem(PARTNER_TOKEN_KEY); navigate('/partner/login'); };
  const saveBank = async () => { await partnerApi.updateMe(bank); setSaved(true); setTimeout(() => setSaved(false), 2000); };

  if (!me || !summary) return <Shell><p className="text-center text-gray-500 mt-20">{ar ? 'جاري التحميل...' : 'Chargement...'}</p></Shell>;

  const tabs = [
    ['overview', ar ? 'نظرة عامة' : 'Aperçu'],
    ['clients', ar ? 'الجمعيات' : 'Associations'],
    ['commissions', ar ? 'العمولات' : 'Commissions'],
    ['payouts', ar ? 'المدفوعات' : 'Paiements'],
    ['profile', ar ? 'حسابي' : 'Mon compte'],
  ] as const;

  const stats = [
    { icon: Users, label: ar ? 'جمعيات عن طريقك' : 'Associations parrainées', value: String(summary.referrals), sub: `${summary.activeClients} ${ar ? 'مشتركة' : 'abonnées'} · ${summary.inTrial} ${ar ? 'في التجربة' : 'en essai'}` },
    { icon: Clock, label: ar ? 'مستحق لك (لم يُدفع بعد)' : 'À vous verser', value: fmt(summary.earned, ar) },
    { icon: Wallet, label: ar ? 'تم دفعه لك' : 'Déjà versé', value: fmt(summary.paid, ar) },
    { icon: TrendingUp, label: ar ? 'نسبتك' : 'Votre taux', value: `${me.firstRate}% / ${me.renewalRate}%`, sub: ar ? 'أول اشتراك / كل تجديد' : '1er paiement / renouvellements' },
  ];

  return (
    <Shell>
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-2xl font-extrabold text-primary-600">Minassatona</div>
            <div className="text-sm text-gray-600 dark:text-gray-300">{ar ? `مرحباً ${me.name}` : `Bonjour ${me.name}`}</div>
          </div>
          <button onClick={logout} className="flex items-center gap-1.5 text-sm text-gray-600 hover:text-red-600"><LogOut size={15} />{ar ? 'خروج' : 'Déconnexion'}</button>
        </div>

        <div className="flex gap-1 bg-white dark:bg-gray-800 rounded-xl p-1 border border-gray-100 dark:border-gray-700 overflow-x-auto">
          {tabs.map(([k, label]) => (
            <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${tab === k ? 'bg-primary-600 text-white' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-700'}`}>{label}</button>
          ))}
        </div>

        {tab === 'overview' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {stats.map((s, i) => (
                <div key={i} className="card p-4">
                  <s.icon size={18} className="text-primary-600 mb-2" />
                  <div className="text-xs text-gray-500">{s.label}</div>
                  <div className="text-xl font-bold text-gray-900 dark:text-white mt-1">{s.value}</div>
                  {s.sub && <div className="text-xs text-gray-400 mt-0.5">{s.sub}</div>}
                </div>
              ))}
            </div>

            <div className="card p-5 space-y-3">
              <h3 className="font-semibold text-gray-900 dark:text-white">{ar ? 'رابط التسجيل الخاص بك' : "Votre lien d'inscription"}</h3>
              <p className="text-sm text-gray-500">{ar ? 'شارك هذا الرابط: كل جمعية تسجل عبره تُحسب لك تلقائياً.' : 'Partagez ce lien : chaque association inscrite par ce biais vous est attribuée automatiquement.'}</p>
              {me.codes.length === 0 && <p className="text-sm text-amber-600">{ar ? 'لم يُخصص لك كود بعد، تواصل مع الإدارة.' : "Aucun code ne vous est encore attribué, contactez l'administration."}</p>}
              {me.codes.map((c: any) => (
                <div key={c.code} className="flex flex-col sm:flex-row sm:items-center gap-2 p-3 rounded-xl bg-gray-50 dark:bg-gray-700/50">
                  <span className="font-mono font-bold text-primary-700">{c.code}</span>
                  <span className="text-xs text-gray-500">{ar ? `خصم للجمعية: ${c.discountValue}${c.discountType === 'PERCENTAGE' ? '%' : ' د.م'}` : `Remise client : ${c.discountValue}${c.discountType === 'PERCENTAGE' ? '%' : ' MAD'}`}</span>
                  <code dir="ltr" className="flex-1 text-xs text-gray-600 dark:text-gray-300 truncate">{c.signupUrl}</code>
                  <button onClick={() => copy(c.signupUrl)} className="flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg bg-primary-600 text-white">
                    {copied === c.signupUrl ? <Check size={13} /> : <Copy size={13} />}{copied === c.signupUrl ? (ar ? 'تم النسخ' : 'Copié') : (ar ? 'نسخ الرابط' : 'Copier')}
                  </button>
                </div>
              ))}
            </div>

            <div className="card p-5">
              <h3 className="font-semibold text-gray-900 dark:text-white mb-2">{ar ? 'كيف تُحسب عمولتك؟' : 'Comment est calculée votre commission ?'}</h3>
              <ol className="list-decimal list-inside text-sm text-gray-600 dark:text-gray-300 space-y-1">
                <li>{ar ? 'تسجل الجمعية عبر رابطك وتستفيد من 15 يوماً مجاناً.' : "L'association s'inscrit via votre lien et profite de 15 jours gratuits."}</li>
                <li>{ar ? `عند أول دفع لاشتراكها تربح ${me.firstRate}% من المبلغ.` : `À son premier paiement, vous gagnez ${me.firstRate}% du montant.`}</li>
                <li>{ar ? `وعند كل تجديد بعد ذلك تربح ${me.renewalRate}%، ما دامت مشتركة.` : `Puis ${me.renewalRate}% à chaque renouvellement, tant qu'elle reste abonnée.`}</li>
                <li>{ar ? 'تُحوَّل لك المستحقات بتحويل بنكي، ويظهر كل دفع في تبويب "المدفوعات".' : "Vos commissions vous sont versées par virement, visibles dans l'onglet « Paiements »."}</li>
              </ol>
            </div>
          </>
        )}

        {tab === 'clients' && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-gray-500 border-b border-gray-100 dark:border-gray-700">
                <th className="p-3 text-start">{ar ? 'الجمعية' : 'Association'}</th>
                <th className="p-3 text-start">{ar ? 'تاريخ التسجيل' : 'Inscription'}</th>
                <th className="p-3 text-start">{ar ? 'الحالة' : 'Statut'}</th>
                <th className="p-3 text-start">{ar ? 'عمولاتك منها' : 'Vos commissions'}</th>
              </tr></thead>
              <tbody>
                {referrals.map((r) => (
                  <tr key={r.organizationId} className="border-b border-gray-50 dark:border-gray-700/50">
                    <td className="p-3 font-medium text-gray-900 dark:text-white">{r.orgName}</td>
                    <td className="p-3 text-gray-500">{fmtDate(r.signedUpAt, ar)}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-xs ${STATUS[r.status]?.cls || 'bg-gray-100 text-gray-600'}`}>{STATUS[r.status] ? (ar ? STATUS[r.status].ar : STATUS[r.status].fr) : r.status}</span></td>
                    <td className="p-3 font-semibold">{fmt(r.commissionTotal, ar)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {referrals.length === 0 && <p className="p-8 text-center text-gray-400">{ar ? 'لا توجد جمعيات بعد — شارك رابطك للبدء.' : 'Aucune association pour l’instant — partagez votre lien.'}</p>}
          </div>
        )}

        {tab === 'commissions' && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-gray-500 border-b border-gray-100 dark:border-gray-700">
                <th className="p-3 text-start">{ar ? 'التاريخ' : 'Date'}</th>
                <th className="p-3 text-start">{ar ? 'الجمعية' : 'Association'}</th>
                <th className="p-3 text-start">{ar ? 'النوع' : 'Type'}</th>
                <th className="p-3 text-start">{ar ? 'مبلغ الاشتراك' : 'Paiement client'}</th>
                <th className="p-3 text-start">{ar ? 'العمولة' : 'Commission'}</th>
                <th className="p-3 text-start">{ar ? 'الحالة' : 'Statut'}</th>
              </tr></thead>
              <tbody>
                {commissions.map((c) => (
                  <tr key={c.id} className="border-b border-gray-50 dark:border-gray-700/50">
                    <td className="p-3 text-gray-500">{fmtDate(c.createdAt, ar)}</td>
                    <td className="p-3">{c.orgName}</td>
                    <td className="p-3 text-xs">{c.type === 'FIRST' ? (ar ? 'أول اشتراك' : '1er paiement') : (ar ? 'تجديد' : 'Renouvellement')} · {c.rate}%</td>
                    <td className="p-3">{fmt(c.paymentAmount, ar)}</td>
                    <td className="p-3 font-semibold">{fmt(c.amount, ar)}</td>
                    <td className="p-3"><span className={`px-2 py-0.5 rounded-full text-xs ${c.status === 'PAID' ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{c.status === 'PAID' ? (ar ? 'مدفوعة' : 'Versée') : (ar ? 'مستحقة' : 'À verser')}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {commissions.length === 0 && <p className="p-8 text-center text-gray-400">{ar ? 'تظهر العمولات هنا عند أول دفع لجمعية من جمعياتك.' : 'Vos commissions apparaîtront ici au premier paiement d’une de vos associations.'}</p>}
          </div>
        )}

        {tab === 'payouts' && (
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-gray-500 border-b border-gray-100 dark:border-gray-700">
                <th className="p-3 text-start">{ar ? 'التاريخ' : 'Date'}</th>
                <th className="p-3 text-start">{ar ? 'المبلغ' : 'Montant'}</th>
                <th className="p-3 text-start">{ar ? 'عدد العمولات' : 'Commissions'}</th>
                <th className="p-3 text-start">{ar ? 'المرجع' : 'Référence'}</th>
              </tr></thead>
              <tbody>
                {payouts.map((p) => (
                  <tr key={p.id} className="border-b border-gray-50 dark:border-gray-700/50">
                    <td className="p-3 text-gray-500">{fmtDate(p.paidAt, ar)}</td>
                    <td className="p-3 font-semibold">{fmt(p.amount, ar)}</td>
                    <td className="p-3">{p.commissionsCount}</td>
                    <td className="p-3 font-mono text-xs">{p.reference || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {payouts.length === 0 && <p className="p-8 text-center text-gray-400">{ar ? 'لا توجد مدفوعات بعد.' : 'Aucun paiement pour l’instant.'}</p>}
          </div>
        )}

        {tab === 'profile' && (
          <div className="card p-5 space-y-3 max-w-lg">
            <h3 className="font-semibold text-gray-900 dark:text-white">{ar ? 'معلومات التحويل' : 'Coordonnées de versement'}</h3>
            <p className="text-sm text-gray-500">{me.email}</p>
            {([
              ['phone', ar ? 'الهاتف' : 'Téléphone'],
              ['bankName', ar ? 'البنك' : 'Banque'],
              ['bankHolder', ar ? 'اسم صاحب الحساب' : 'Titulaire du compte'],
              ['bankAccount', ar ? 'رقم الحساب (RIB)' : 'RIB'],
            ] as const).map(([k, label]) => (
              <div key={k}>
                <label className="label">{label}</label>
                <input className="input" dir={k === 'bankAccount' || k === 'phone' ? 'ltr' : undefined} value={(bank as any)[k]} onChange={(e) => setBank((b) => ({ ...b, [k]: e.target.value }))} />
              </div>
            ))}
            <button onClick={saveBank} className="btn-primary">{saved ? (ar ? 'تم الحفظ ✓' : 'Enregistré ✓') : (ar ? 'حفظ' : 'Enregistrer')}</button>
          </div>
        )}

        <p className="text-center text-xs text-gray-400"><Link to="/" className="hover:underline">mareac.digima.cloud</Link></p>
      </div>
    </Shell>
  );
};

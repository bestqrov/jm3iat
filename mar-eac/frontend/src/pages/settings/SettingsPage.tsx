import React, { useState, useRef } from 'react';
import { Settings, Building2, User, CreditCard, Sun, Moon, Globe, CalendarDays, Activity, BookOpen, Landmark, Mail, Zap, CheckCircle2, ArrowUpCircle, Camera, Share2, MessageCircle, Wifi, WifiOff, RefreshCw, Unlink, ExternalLink, Palette, Type, Paintbrush } from 'lucide-react';
import { useAppearance, COLORS, type FontFamily, type ThemeColor } from '../../contexts/AppearanceContext';

const MOROCCO_REGIONS = [
  { fr: 'Tanger-Tétouan-Al Hoceïma',       ar: 'طنجة-تطوان-الحسيمة' },
  { fr: 'Oriental',                          ar: 'الشرق' },
  { fr: 'Fès-Meknès',                        ar: 'فاس-مكناس' },
  { fr: 'Rabat-Salé-Kénitra',               ar: 'الرباط-سلا-القنيطرة' },
  { fr: 'Béni Mellal-Khénifra',             ar: 'بني ملال-خنيفرة' },
  { fr: 'Casablanca-Settat',                ar: 'الدار البيضاء-سطات' },
  { fr: 'Marrakech-Safi',                   ar: 'مراكش-آسفي' },
  { fr: 'Drâa-Tafilalet',                   ar: 'درعة-تافيلالت' },
  { fr: 'Souss-Massa',                      ar: 'سوس-ماسة' },
  { fr: 'Guelmim-Oued Noun',                ar: 'كلميم-واد نون' },
  { fr: 'Laâyoune-Sakia El Hamra',          ar: 'العيون-الساقية الحمراء' },
  { fr: 'Dakhla-Oued Ed-Dahab',             ar: 'الداخلة-وادي الذهب' },
];
import { useAuth } from '../../contexts/AuthContext';
import { StaffAccounts } from '../../components/settings/StaffAccounts';
import { Skeleton } from '../../components/ui/Skeleton';
import { useLanguage } from '../../contexts/LanguageContext';
import { usePackPrices } from '../../lib/usePackPrices';
import { useTheme } from '../../contexts/ThemeContext';
import { authApi, whatsappApi, backupApi, publicApi } from '../../lib/api';
import { formatDate, arabicDays } from '../../lib/utils';
import { notifyError } from '../../lib/notify';

const MOROCCAN_BANKS = [
  'Attijariwafa Bank', 'Banque Populaire (BP)', 'BMCE Bank of Africa', 'CIH Bank', 'Crédit Agricole du Maroc',
  'Société Générale Maroc', 'BMCI', 'Crédit du Maroc', 'CDG Capital', 'Al Barid Bank', 'Bank Assafa',
  'Umnia Bank', 'Al Akhdar Bank', 'Bank Al Yousr', 'BTI Bank', 'Dar Al Amane', 'Arreda (BEST)', 'CFG Bank', 'Citibank Maghreb', 'Autre',
];

export const SettingsPage: React.FC = () => {
  const { user, organization, refreshUser, hasModule } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { fontFamily, themeColor, setFont, setColor } = useAppearance();

  const org = organization as any;
  const { priceOf } = usePackPrices();
  const coopSem = priceOf('COOP', 'MONTHLY') ?? 99;
  const coopYear = priceOf('COOP', 'YEARLY') ?? 70;
  // Cooperative settings for activated coops and for those registered as cooperatives
  const isCoop = hasModule('COOP') || (org as any)?.signupAs === 'COOPERATIVE' || (org as any)?.conversionStatus === 'CONVERTED';
  const orgWord = isCoop
    ? { ar: 'التعاونية', fr: 'la coopérative' }
    : { ar: 'الجمعية', fr: "l'association" };

  // Registration fills one language: show it in both profiles when the other is empty
  const hasAr = (v?: string) => /[\u0600-\u06FF]/.test(v || '');
  const regionFr = (v?: string) => MOROCCO_REGIONS.find((r) => r.fr === v || r.ar === v)?.fr || '';
  const regionAr = (v?: string) => MOROCCO_REGIONS.find((r) => r.fr === v || r.ar === v)?.ar || '';

  // French profile
  const [orgFormFr, setOrgFormFr] = useState({
    name: org?.name || '',
    phone: org?.phone || '',
    address: org?.address || org?.addressAr || '',
    city: org?.city || '',
    region: regionFr(org?.region) || regionFr(org?.regionAr) || org?.region || '',
    description: org?.description || '',
  });

  // Arabic profile
  const [orgFormAr, setOrgFormAr] = useState({
    nameAr: org?.nameAr || (hasAr(org?.name) ? org.name : '') || org?.name || '',
    addressAr: org?.addressAr || org?.address || '',
    cityAr: org?.cityAr || org?.city || '',
    regionAr: regionAr(org?.regionAr) || regionAr(org?.region) || '',
    descriptionAr: org?.descriptionAr || '',
  });

  const [infoFormFr, setInfoFormFr] = useState({
    foundingDate: org?.foundingDate ? new Date(org.foundingDate).toISOString().split('T')[0] : '',
    bureauCreationDate: org?.bureauCreationDate ? new Date(org.bureauCreationDate).toISOString().split('T')[0] : '',
    activities: org?.activities || '',
    adminHistory: org?.adminHistory || '',
  });

  const [mandateDuration, setMandateDuration] = useState<number | ''>(org?.mandateDuration || '');

  const [infoFormAr, setInfoFormAr] = useState({
    activitiesAr: org?.activitiesAr || '',
    adminHistoryAr: org?.adminHistoryAr || '',
  });

  const [contactForm, setContactForm] = useState({
    email: org?.email || '',
    bankName: org?.bankName || '',
    bankAccount: org?.bankAccount || '',
    bankRib: org?.bankRib || '',
    membershipFee: org?.membershipFee != null ? String(org.membershipFee) : '',
    ice: (org as any)?.ice || '',
    registreCommerce: (org as any)?.registreCommerce || '',
    identifiantFiscal: (org as any)?.identifiantFiscal || '',
    capitalSocial: (org as any)?.capitalSocial != null ? String((org as any).capitalSocial) : '',
    partsValeur: (org as any)?.partsValeur != null ? String((org as any).partsValeur) : '',
    coopType: (org as any)?.coopType || '',
    ...(['legalForm','opaType','activityType','mainActivity','tribunalRegNumber','groupementType','groupementName',
      'province','cercle','communeRurale','douar','equipmentNeeds','coopTypeOther','secondaryActivity','equipmentAidOrigin','otherNeeds'] as const)
      .reduce((o, k) => ({ ...o, [k]: (org as any)?.[k] || '' }), {} as Record<string, string>),
    equipmentNeeds: (org as any)?.equipmentNeeds || '',
    coopTypeOther: (org as any)?.coopTypeOther || '',
    otherNeeds: (org as any)?.otherNeeds || '',
    coordX: (org as any)?.coordX != null ? String((org as any).coordX) : '',
    coordY: (org as any)?.coordY != null ? String((org as any).coordY) : '',
    law11212Date: (org as any)?.law11212Date ? String((org as any).law11212Date).slice(0, 10) : '',
    onssaAgreement: (org as any)?.onssaAgreement == null ? '' : String((org as any).onssaAgreement),
    equipmentBenefited: (org as any)?.equipmentBenefited == null ? '' : String((org as any).equipmentBenefited),
  });

  const [socialForm, setSocialForm] = useState({
    whatsapp:  org?.whatsapp  || '',
    facebook:  org?.facebook  || '',
    instagram: org?.instagram || '',
    tiktok:    org?.tiktok    || '',
    youtube:   org?.youtube   || '',
  });

  const handleSaveSocial = async () => {
    setSaving('social');
    try {
      await authApi.updateOrganization(socialForm);
      showSuccess('social');
    } catch { setError('social'); } finally { setSaving(null); }
  };

  const [profileForm, setProfileForm] = useState({ name: user?.name || '' });
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState(false);

  const [logoLocalPreview, setLogoLocalPreview] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const logoSrc = logoLocalPreview || org?.logo || null;

  const [saving, setSaving] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [upgradingSub, setUpgradingSub] = useState(false);

  const [supportContact, setSupportContact] = useState<{ email: string; whatsapp: string }>({ email: 'support@mar-eac.ma', whatsapp: '' });
  React.useEffect(() => {
    publicApi.getSupportContact().then(r => setSupportContact(r.data)).catch(() => {});
  }, []);

  const hasMarketing   = ((org as any)?.modules ?? []).includes('MARKETING');
  const hasBackup      = ((org as any)?.modules ?? []).includes('BACKUP');

  // WhatsApp instance
  const [waStatus,       setWaStatus]       = useState<'idle' | 'loading' | 'connected' | 'disconnected'>('idle');
  const [waQr,           setWaQr]           = useState<string | null>(null);
  const [waPolling,      setWaPolling]      = useState(false);
  const [waError,        setWaError]        = useState<string | null>(null);
  const [waDisconnecting,setWaDisconnecting]= useState(false);

  const waConnected    = waStatus === 'connected' || !!org?.evolutionInstance;

  const showSuccess = (key: string) => {
    setSuccess(key);
    setError(null);
    setTimeout(() => setSuccess(null), 2500);
  };

  React.useEffect(() => { loadWaStatus(); }, []);

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoLocalPreview(URL.createObjectURL(file));
    setUploadingLogo(true);
    try {
      await authApi.uploadLogo(file);
      await refreshUser();
      setLogoLocalPreview(null);
    } catch { setLogoLocalPreview(null); }
    finally { setUploadingLogo(false); }
  };

  const handleSaveOrg = async () => {
    setSaving('org');
    try {
      await authApi.updateOrganization(lang === 'ar' ? { ...orgFormAr, phone: orgFormFr.phone } : orgFormFr);
      await refreshUser();
      showSuccess('org');
    } catch { setError('org'); } finally { setSaving(null); }
  };

  const handleSaveInfo = async () => {
    setSaving('info');
    try {
      if (lang === 'ar') {
        await authApi.updateOrganization({
          foundingDate: infoFormFr.foundingDate,
          bureauCreationDate: infoFormFr.bureauCreationDate,
          mandateDuration: mandateDuration !== '' ? mandateDuration : null,
          activitiesAr: infoFormAr.activitiesAr,
          adminHistoryAr: infoFormAr.adminHistoryAr,
        });
      } else {
        await authApi.updateOrganization({ ...infoFormFr, mandateDuration: mandateDuration !== '' ? mandateDuration : null });
      }
      showSuccess('info');
    } catch { setError('info'); } finally { setSaving(null); }
  };

  const PLAN_LEVELS: Record<string, number> = { BASIC: 1, STANDARD: 2, PREMIUM: 3 };

  const handleUpgrade = async (plan: string) => {
    await doUpgrade(plan);
  };

  const doUpgrade = async (plan: string) => {
    setUpgradingSub(true);
    try {
      await authApi.upgradeSubscription(plan);
      await refreshUser();
      showSuccess('sub');
    } catch (e) { notifyError(e); } finally { setUpgradingSub(false); }
  };

  const cancelPendingDowngrade = async () => {
    setUpgradingSub(true);
    try {
      await authApi.cancelDowngrade();
      await refreshUser();
    } catch (e) { notifyError(e); } finally { setUpgradingSub(false); }
  };

  const handleSaveContact = async () => {
    setSaving('contact');
    try {
      await authApi.updateOrganization(contactForm);
      await refreshUser();
      showSuccess('contact');
    } catch (err: any) {
      setError(err.response?.data?.message || 'contact');
    } finally { setSaving(null); }
  };

  const [profileError, setProfileError] = useState('');

  const handleSaveProfile = async () => {
    setProfileError('');
    setSaving('profile');
    try {
      await authApi.updateProfile({ name: profileForm.name });
      await refreshUser();
      showSuccess('profile');
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setProfileError(msg || (lang === 'ar' ? 'حدث خطأ أثناء الحفظ' : 'Erreur lors de la sauvegarde'));
    } finally { setSaving(null); }
  };

  const handleChangePassword = async () => {
    setPwError('');
    setPwSuccess(false);
    const { currentPassword, newPassword, confirmPassword } = pwForm;
    if (!currentPassword) {
      setPwError(lang === 'ar' ? 'يرجى إدخال كلمة المرور الحالية' : 'Veuillez saisir le mot de passe actuel');
      return;
    }
    if (!newPassword) {
      setPwError(lang === 'ar' ? 'يرجى إدخال كلمة المرور الجديدة' : 'Veuillez saisir le nouveau mot de passe');
      return;
    }
    if (newPassword.length < 8) {
      setPwError(lang === 'ar' ? 'كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل' : 'Le nouveau mot de passe doit contenir au moins 8 caractères');
      return;
    }
    if (confirmPassword && confirmPassword !== newPassword) {
      setPwError(lang === 'ar' ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas');
      return;
    }
    setSaving('password');
    try {
      await authApi.updateProfile({ currentPassword, newPassword });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwSuccess(true);
      setTimeout(() => setPwSuccess(false), 4000);
    } catch (err: any) {
      const msg = err?.response?.data?.message;
      setPwError(msg || (lang === 'ar' ? 'حدث خطأ أثناء تغيير كلمة المرور' : 'Erreur lors du changement de mot de passe'));
    } finally { setSaving(null); }
  };

  // WhatsApp connect flow
  const loadWaStatus = async () => {
    setWaStatus('loading'); setWaError(null);
    try {
      const r = await whatsappApi.getStatus();
      setWaStatus(r.data.connected ? 'connected' : 'disconnected');
    } catch { setWaStatus('disconnected'); }
  };

  const handleWaConnect = async () => {
    setWaStatus('loading'); setWaQr(null); setWaError(null);
    try {
      const r = await whatsappApi.getQr();
      if (r.data.base64) {
        setWaQr(r.data.base64);
        setWaStatus('disconnected');
        // Poll for connection every 3s for up to 2 min
        setWaPolling(true);
        let tries = 0;
        const iv = setInterval(async () => {
          tries++;
          if (tries > 40) { clearInterval(iv); setWaPolling(false); return; }
          try {
            const c = await whatsappApi.confirm();
            if (c.data.success) {
              clearInterval(iv);
              setWaPolling(false);
              setWaQr(null);
              setWaStatus('connected');
              await refreshUser();
            }
          } catch { /* still waiting */ }
        }, 3000);
      } else {
        setWaError(lang === 'ar' ? 'لم يتم توليد QR بعد، حاول مجدداً' : 'QR not ready, retry in 2s');
        setWaStatus('disconnected');
      }
    } catch (err: any) {
      setWaError(err?.response?.data?.message || 'Error');
      setWaStatus('disconnected');
    }
  };

  const handleWaDisconnect = async () => {
    setWaDisconnecting(true);
    try {
      await whatsappApi.disconnect();
      setWaStatus('disconnected');
      setWaQr(null);
      await refreshUser();
    } catch (e) { notifyError(e); } finally { setWaDisconnecting(false); }
  };

  const sub = org?.subscription;
  const planBadge: Record<string, string> = { BASIC: 'badge-gray', STANDARD: 'badge-blue', PREMIUM: 'badge-purple' };
  const statusBadge: Record<string, string> = { TRIAL: 'badge-yellow', ACTIVE: 'badge-green', EXPIRED: 'badge-red', CANCELLED: 'badge-red' };

  const SaveButton = ({ key: k, onClick }: { key: string; onClick: () => void }) => (
    <button onClick={onClick} disabled={saving === k} className="btn-primary">
      {saving === k ? t('common.loading') : t('common.save')}
      {success === k && <span className="ms-1 text-emerald-300">✓</span>}
    </button>
  );

  const publicSlug = org?.email?.split('@')[0] || '';
  const publicUrl = `${window.location.origin}/p/${publicSlug}`;

  return (
    <div className="space-y-6 max-w-2xl">
      <h2 className="page-title">{t('settings.title')}</h2>

      {/* ── Public Profile Card ── */}
      {publicSlug && (
        <div className="card p-4 bg-gradient-to-r from-indigo-50 to-purple-50 dark:from-indigo-900/20 dark:to-purple-900/20 border border-indigo-200 dark:border-indigo-700">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-indigo-100 dark:bg-indigo-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
                <Globe size={18} className="text-indigo-600 dark:text-indigo-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{lang === 'ar' ? 'صفحتك العامة' : 'Votre page publique'}</p>
                <p className="text-xs text-gray-500 truncate max-w-xs">{publicUrl}</p>
              </div>
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <button
                onClick={() => { navigator.clipboard.writeText(publicUrl); }}
                className="text-xs px-3 py-1.5 rounded-lg bg-white dark:bg-gray-800 border border-indigo-200 dark:border-indigo-700 text-indigo-600 hover:bg-indigo-50 transition-colors"
              >
                {lang === 'ar' ? 'نسخ' : 'Copier'}
              </button>
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 transition-colors"
              >
                {lang === 'ar' ? 'عرض' : 'Voir'}
              </a>
            </div>
          </div>
        </div>
      )}

      {/* ── 1. Organization Profile ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-blue-100 dark:bg-blue-900/30 rounded-xl flex items-center justify-center">
            <Building2 size={18} className="text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">{isCoop ? (lang === 'ar' ? 'ملف التعاونية' : 'Profil de la coopérative') : t('settings.orgProfile')}</h3>
            <span className="inline-flex items-center gap-1 mt-0.5 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400">
              {lang === 'ar' ? '🇲🇦 الملف الشخصي العربي' : '🇫🇷 Profil Français'}
            </span>
          </div>
        </div>
        <div className="space-y-4">

          {/* ── Logo upload ── */}
          <div className={`flex items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-gray-700/40 border border-gray-200 dark:border-gray-700 ${lang === 'ar' ? 'flex-row-reverse' : ''}`}>
            <button
              type="button"
              onClick={() => logoInputRef.current?.click()}
              className="relative flex-shrink-0 w-16 h-16 rounded-xl border-2 border-dashed border-gray-300 dark:border-gray-500 overflow-hidden bg-white dark:bg-gray-800 flex items-center justify-center group focus:outline-none focus:ring-2 focus:ring-blue-500"
              title={lang === 'ar' ? 'تحميل الشعار' : 'Télécharger le logo'}
            >
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt="logo"
                  className="w-full h-full object-contain p-1"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
              ) : (
                <Building2 size={22} className="text-gray-300 dark:text-gray-600" />
              )}
              <span className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity rounded-xl">
                <Camera size={16} className="text-white" />
              </span>
              {uploadingLogo && (
                <span className="absolute inset-0 bg-white/70 dark:bg-gray-900/70 flex items-center justify-center rounded-xl">
                  <svg className="animate-spin h-5 w-5 text-blue-500" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                  </svg>
                </span>
              )}
            </button>
            <input ref={logoInputRef} type="file" accept="image/png,image/jpeg,image/jpg,image/webp" className="hidden" onChange={handleLogoUpload} />
            <div className={`min-w-0 ${lang === 'ar' ? 'text-right' : ''}`}>
              <p className="text-sm font-medium text-gray-800 dark:text-gray-100">
                {lang === 'ar' ? `شعار ${orgWord.ar}` : `Logo de ${orgWord.fr}`}
              </p>
              <p className="text-xs text-gray-400 mt-0.5">
                {lang === 'ar' ? 'يظهر في التقارير والوثائق — PNG أو JPG' : 'Affiché dans les rapports · PNG ou JPG'}
              </p>
              {!uploadingLogo && (
                <button type="button" onClick={() => logoInputRef.current?.click()} className="mt-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline">
                  {logoSrc ? (lang === 'ar' ? 'تغيير الشعار' : 'Changer le logo') : (lang === 'ar' ? 'إضافة شعار' : 'Ajouter un logo')}
                </button>
              )}
            </div>
          </div>

          {lang === 'ar' ? (
            /* ── Arabic profile fields ── */
            <div className="space-y-4" dir="rtl">
              <div>
                <label className="label text-right">{`اسم ${orgWord.ar} بالعربية`}</label>
                <input className="input text-right" value={orgFormAr.nameAr} onChange={(e) => setOrgFormAr({ ...orgFormAr, nameAr: e.target.value })} placeholder={`اسم ${orgWord.ar}`} />
              </div>
              <div>
                <label className="label text-right">العنوان</label>
                <input data-field="address" className="input text-right" value={orgFormAr.addressAr} onChange={(e) => setOrgFormAr({ ...orgFormAr, addressAr: e.target.value })} placeholder="العنوان الكامل" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label text-right">المدينة</label>
                  <input data-field="city" className="input text-right" value={orgFormAr.cityAr} onChange={(e) => setOrgFormAr({ ...orgFormAr, cityAr: e.target.value })} placeholder="المدينة" />
                </div>
                <div>
                  <label className="label text-right">الجهة</label>
                  <select className="input text-right" dir="rtl" value={orgFormAr.regionAr} onChange={(e) => setOrgFormAr({ ...orgFormAr, regionAr: e.target.value })}>
                    <option value="">— اختر الجهة —</option>
                    {MOROCCO_REGIONS.map((r) => (
                      <option key={r.fr} value={r.ar}>{r.ar}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label text-right">الهاتف</label>
                <input data-field="phone" className="input text-right" type="tel" dir="ltr" value={orgFormFr.phone} onChange={(e) => setOrgFormFr({ ...orgFormFr, phone: e.target.value })} />
              </div>
              <div>
                <label className="label text-right">وصف مختصر</label>
                <textarea className="input text-right" rows={2} value={orgFormAr.descriptionAr} onChange={(e) => setOrgFormAr({ ...orgFormAr, descriptionAr: e.target.value })} placeholder={`وصف ${orgWord.ar}`} />
              </div>
            </div>
          ) : (
            /* ── French profile fields ── */
            <div className="space-y-4">
              <div>
                <label className="label">{isCoop ? 'Dénomination' : t('auth.orgName')}</label>
                <input className="input" value={orgFormFr.name} onChange={(e) => setOrgFormFr({ ...orgFormFr, name: e.target.value })} />
              </div>
              <div>
                <label className="label">{isCoop ? 'Siège' : 'Adresse'}</label>
                <input data-field="address" className="input" value={orgFormFr.address} onChange={(e) => setOrgFormFr({ ...orgFormFr, address: e.target.value })} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">{isCoop ? 'Collectivité territoriale / Ville' : t('auth.orgCity')}</label>
                  <input data-field="city" className="input" value={orgFormFr.city} onChange={(e) => setOrgFormFr({ ...orgFormFr, city: e.target.value })} />
                </div>
                <div>
                  <label className="label">{t('auth.orgRegion')}</label>
                  <select className="input" value={orgFormFr.region} onChange={(e) => setOrgFormFr({ ...orgFormFr, region: e.target.value })}>
                    <option value="">— Choisir la région —</option>
                    {MOROCCO_REGIONS.map((r) => (
                      <option key={r.fr} value={r.fr}>{r.fr}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="label">Téléphone</label>
                <input data-field="phone" className="input" type="tel" value={orgFormFr.phone} onChange={(e) => setOrgFormFr({ ...orgFormFr, phone: e.target.value })} />
              </div>
              <div>
                <label className="label">{isCoop ? 'Objectif / Activité' : 'Description courte'}</label>
                <textarea className="input" rows={2} value={orgFormFr.description} onChange={(e) => setOrgFormFr({ ...orgFormFr, description: e.target.value })} />
              </div>
            </div>
          )}

          <button onClick={handleSaveOrg} disabled={saving === 'org'} className="btn-primary">
            {saving === 'org' ? t('common.loading') : t('common.save')}
            {success === 'org' && <span className="ms-1">✓</span>}
          </button>
        </div>
      </div>

      {/* ── 2. Contact & Bank ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-indigo-100 dark:bg-indigo-900/30 rounded-xl flex items-center justify-center">
            <Landmark size={18} className="text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'البريد الإلكتروني والحساب البنكي' : 'Email et compte bancaire'}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar' ? 'معلومات التواصل والتحويلات المالية' : 'Coordonnées et virements financiers'}
            </p>
          </div>
        </div>
        <div className="space-y-4">

          {/* Association email */}
          <div>
            <label className="label flex items-center gap-1.5">
              <Mail size={13} className="text-indigo-500" />
              {lang === 'ar' ? `البريد الإلكتروني ${isCoop ? 'للتعاونية' : 'للجمعية'}` : `Email de ${orgWord.fr}`}
            </label>
            <input
              className="input"
              type="email"
              value={contactForm.email}
              onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
              placeholder="association@example.ma"
            />
          </div>

          <div className="border-t border-gray-100 dark:border-gray-700 pt-4">
            <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3 flex items-center gap-1.5">
              <Landmark size={12} />
              {lang === 'ar' ? 'معلومات الحساب البنكي' : 'Informations bancaires'}
            </p>
            <div className="space-y-3">
              <div>
                <label className="label">{lang === 'ar' ? 'اسم البنك' : 'Nom de la banque'}</label>
                <select
                  className="input"
                  value={contactForm.bankName}
                  onChange={(e) => setContactForm({ ...contactForm, bankName: e.target.value })}
                >
                  <option value="">{lang === 'ar' ? '— اختر البنك —' : '— Choisir la banque —'}</option>
                  {contactForm.bankName && !MOROCCAN_BANKS.includes(contactForm.bankName) && (
                    <option value={contactForm.bankName}>{contactForm.bankName}</option>
                  )}
                  {MOROCCAN_BANKS.map((b) => <option key={b} value={b}>{b}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="label">{lang === 'ar' ? 'رقم الحساب' : 'Numéro de compte'}</label>
                  <input
                    className="input font-mono"
                    value={contactForm.bankAccount}
                    onChange={(e) => setContactForm({ ...contactForm, bankAccount: e.target.value })}
                    placeholder="00000000000000000000"
                  />
                </div>
                <div>
                  <label className="label">RIB</label>
                  <input
                    className="input font-mono"
                    value={contactForm.bankRib}
                    onChange={(e) => setContactForm({ ...contactForm, bankRib: e.target.value })}
                    placeholder="000 000 0000000000000000 00"
                  />
                </div>
              </div>
              {/* Membership fee — associations only (cooperatives work with share capital) */}
              {!isCoop && <div>
                <label className="label flex items-center gap-1.5">
                  <CreditCard size={13} className="text-emerald-500" />
                  {lang === 'ar' ? 'رسوم الانخراط السنوي (درهم)' : 'Cotisation annuelle d\'adhésion (MAD)'}
                </label>
                <input
                  data-field="membershipFee"
                  className="input"
                  type="number"
                  min="0"
                  step="0.5"
                  value={contactForm.membershipFee}
                  onChange={(e) => setContactForm({ ...contactForm, membershipFee: e.target.value })}
                  placeholder={lang === 'ar' ? 'مثال: 100' : 'Ex : 100'}
                />
                <p className="text-xs text-gray-400 mt-1">
                  {lang === 'ar'
                    ? `ستظهر هذه الرسوم في صفحة الانضمام العامة ${isCoop ? 'للتعاونية' : 'للجمعية'}`
                    : 'Ce montant sera affiché sur la page publique de demande d\'adhésion'}
                </p>
              </div>}
            </div>
          </div>

          {/* Cooperative legal identifiers — only shown for COOP module */}
          {isCoop && (
          <div className="card">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
              {lang === 'ar' ? 'المعرفات القانونية للتعاونية' : 'Identifiants légaux — Coopérative'}
            </h3>
            {/* Coop type */}
            <div className="mb-4">
              <label className="label">{lang === 'ar' ? 'نوع التعاونية' : 'Type de coopérative'}</label>
              <select className="input" value={contactForm.coopType} onChange={e => setContactForm({ ...contactForm, coopType: e.target.value })}>
                <option value="">{lang === 'ar' ? '— اختر النوع —' : '— Choisir le type —'}</option>
                {[
                  { key: 'AGRICULTURAL', ar: 'فلاحية 🌾',        fr: 'Agricole 🌾' },
                  { key: 'CRAFT',        ar: 'صناعة تقليدية 🎨', fr: 'Artisanat 🎨' },
                  { key: 'FOOD',         ar: 'غذائية 🍯',         fr: 'Alimentaire 🍯' },
                  { key: 'SERVICES',     ar: 'خدمات 🛠️',          fr: 'Services 🛠️' },
                  { key: 'HOUSING',      ar: 'سكن 🏠',            fr: 'Habitat 🏠' },
                  { key: 'FISHING',      ar: 'صيد بحري 🎣',       fr: 'Pêche maritime 🎣' },
                  { key: 'ECOMMERCE',    ar: 'تجارة إلكترونية 💻', fr: 'E-commerce 💻' },
                  { key: 'OTHER',        ar: 'أخرى',               fr: 'Autre' },
                ].map(ct => (
                  <option key={ct.key} value={ct.key}>{lang === 'ar' ? ct.ar : ct.fr}</option>
                ))}
              </select>
              {contactForm.coopType === 'OTHER' && (
                <input data-field="coopTypeOther" className="input mt-2" value={contactForm.coopTypeOther}
                  onChange={e => setContactForm({ ...contactForm, coopTypeOther: e.target.value })}
                  placeholder={lang === 'ar' ? 'حدد نوع التعاونية' : 'Précisez le type de coopérative'} />
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="label">ICE</label>
                <input data-field="ice" className="input font-mono" value={contactForm.ice} onChange={e => setContactForm({ ...contactForm, ice: e.target.value })} placeholder="000000000000000" maxLength={15} />
              </div>
              <div>
                <label className="label">{lang === 'ar' ? 'المعرف الجبائي (IF)' : 'Identifiant Fiscal (IF)'}</label>
                <input data-field="identifiantFiscal" className="input font-mono" value={contactForm.identifiantFiscal} onChange={e => setContactForm({ ...contactForm, identifiantFiscal: e.target.value })} placeholder="00000000" />
              </div>
              <div>
                <label className="label">{lang === 'ar' ? 'السجل التجاري (RC)' : 'Registre de Commerce (RC)'}</label>
                <input data-field="registreCommerce" className="input font-mono" value={contactForm.registreCommerce} onChange={e => setContactForm({ ...contactForm, registreCommerce: e.target.value })} placeholder="12345" />
              </div>
              <div>
                <label className="label">{lang === 'ar' ? 'رأس المال الاجتماعي (درهم)' : 'Capital social (MAD)'}</label>
                <input data-field="capitalSocial" className="input" type="number" min="0" value={contactForm.capitalSocial} onChange={e => setContactForm({ ...contactForm, capitalSocial: e.target.value })} placeholder="50000" />
              </div>
              <div>
                <label className="label">{lang === 'ar' ? 'قيمة الحصة الواحدة (درهم)' : 'Valeur d\'une part sociale (MAD)'}</label>
                <input data-field="partsValeur" className="input" type="number" min="0" value={contactForm.partsValeur} onChange={e => setContactForm({ ...contactForm, partsValeur: e.target.value })} placeholder="100" />
              </div>
            </div>
          </div>
          )}

          {/* Fiche OPA — data required by the ministry state export */}
          <div className="card">
            <h3 className="text-sm font-semibold text-gray-700 dark:text-gray-300 mb-3">
              {lang === 'ar' ? 'بطاقة المنظمة المهنية (OPA)' : 'Fiche OPA'}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {([
                ['legalForm', 'الشكل القانوني', 'Forme juridique', 'select', [['COOPERATIVE','Coopérative / تعاونية'],['ASSOCIATION','Association / جمعية'],['GIE','GIE'],['UNION','Union / اتحاد'],['FEDERATION','Fédération / جامعة']]],
                ['opaType', 'نوع المنظمة', "Type de l'OPA"],
                ['mainActivity', 'النشاط الرئيسي', 'Activité principale'],
                ['secondaryActivity', 'النشاط الثانوي أو آخر', 'Activité secondaire ou autre'],
                ['law11212Date', 'تاريخ الملاءمة مع القانون 112.12', "Date d'adaptation loi 112.12", 'date'],
                ['tribunalRegNumber', 'رقم التسجيل بالمحكمة', "N° d'enregistrement au tribunal"],
                ...(!isCoop ? [['identifiantFiscal', 'المعرف الجبائي', 'Identifiant fiscal']] : []),
                ['groupementType', 'الشكل القانوني للتجمع المنتمى إليه', "Forme juridique du groupement d'appartenance"],
                ['groupementName', 'اسم التجمع المنتمى إليه', "Nom du groupement d'appartenance"],
                ['province', 'الإقليم', 'Province'],
                ['cercle', 'الدائرة', 'Cercle'],
                ['communeRurale', 'الجماعة القروية', 'Commune rurale'],
                ['douar', 'الدوار', 'Douar'],
                ['coordX', 'الإحداثية X', 'Coordonnée X', 'number'],
                ['coordY', 'الإحداثية Y', 'Coordonnée Y', 'number'],
                ['onssaAgreement', 'اعتماد ONSSA', 'Agrément ONSSA', 'bool'],
                ['equipmentBenefited', 'سبق الاستفادة من معدات/تهيئة', 'A déjà bénéficié de matériel/aménagement', 'bool'],
                ...(contactForm.equipmentBenefited === 'true' ? [['equipmentAidOrigin', 'مصدر الدعم بالمعدات أو التهيئة', "Origine de l'aide (matériel ou aménagement)"]] : []),
              ] as [string, string, string, string?, string[][]?][]).map(([k, ar, fr, type, opts]) => (
                <div key={k} data-field={k}>
                  <label className="label">{lang === 'ar' ? ar : fr}</label>
                  {type === 'select' || type === 'bool' ? (
                    <select className="input" value={(contactForm as any)[k]} onChange={e => setContactForm({ ...contactForm, [k]: e.target.value })}>
                      <option value="">—</option>
                      {(type === 'bool' ? [['true', lang === 'ar' ? 'نعم' : 'Oui'], ['false', lang === 'ar' ? 'لا' : 'Non']] : opts!).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  ) : (
                    <input className="input" type={type || 'text'} step="any" value={(contactForm as any)[k]} onChange={e => setContactForm({ ...contactForm, [k]: e.target.value })} />
                  )}
                </div>
              ))}
            </div>
            <div className="mt-4">
              <label className="label">{lang === 'ar' ? 'الحاجيات من المعدات وتهيئة المقرات' : 'Besoin en matériels et aménagement des locaux'}</label>
              <textarea className="input" rows={2} value={contactForm.equipmentNeeds} onChange={e => setContactForm({ ...contactForm, equipmentNeeds: e.target.value })} />
            </div>
            <div className="mt-4">
              <label className="label">{lang === 'ar' ? 'حاجيات أخرى' : 'Autre besoin'}</label>
              <textarea className="input" rows={2} value={contactForm.otherNeeds} onChange={e => setContactForm({ ...contactForm, otherNeeds: e.target.value })} />
            </div>
          </div>

          <button onClick={handleSaveContact} disabled={saving === 'contact'} className="btn-primary">
            {saving === 'contact' ? t('common.loading') : t('common.save')}
            {success === 'contact' && <span className="ms-1">✓</span>}
          </button>
          {error === 'contact' && (
            <p className="text-xs text-red-500">{lang === 'ar' ? 'البريد الإلكتروني مستخدم بالفعل' : 'Email déjà utilisé par une autre organisation'}</p>
          )}
        </div>
      </div>

      {/* ── 3. Social Media ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-pink-100 dark:bg-pink-900/30 rounded-xl flex items-center justify-center">
            <Share2 size={18} className="text-pink-600 dark:text-pink-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'وسائل التواصل الاجتماعي' : 'Réseaux sociaux'}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar'
                ? 'تُستخدم في التسويق والأتمتة والوثائق'
                : 'Utilisés dans le marketing, automatisations et documents'}
            </p>
          </div>
        </div>
        <div className="space-y-3" {...(lang === 'ar' ? { dir: 'rtl' } : {})}>
          {([
            { key: 'whatsapp',  label: 'WhatsApp',  labelAr: 'واتساب',   placeholder: '+212600000000',              color: 'text-emerald-500' },
            { key: 'facebook',  label: 'Facebook',  labelAr: 'فيسبوك',   placeholder: 'facebook.com/your-page',     color: 'text-blue-600'   },
            { key: 'instagram', label: 'Instagram', labelAr: 'إنستغرام', placeholder: 'instagram.com/your-handle',  color: 'text-pink-500'   },
            { key: 'tiktok',    label: 'TikTok',    labelAr: 'تيك توك',  placeholder: 'tiktok.com/@your-handle',   color: 'text-gray-800 dark:text-gray-200' },
            { key: 'youtube',   label: 'YouTube',   labelAr: 'يوتيوب',   placeholder: 'youtube.com/@your-channel', color: 'text-red-500'    },
          ] as const).map(({ key, label, labelAr, placeholder, color }) => (
            <div key={key}>
              <label className={`label flex items-center gap-1.5 ${lang === 'ar' ? 'justify-end' : ''}`}>
                <span className={`text-xs font-bold ${color}`}>{lang === 'ar' ? labelAr : label}</span>
              </label>
              <input
                className={`input ${lang === 'ar' ? 'text-right' : ''}`}
                type={key === 'whatsapp' ? 'tel' : 'url'}
                value={socialForm[key]}
                onChange={(e) => setSocialForm({ ...socialForm, [key]: e.target.value })}
                placeholder={placeholder}
              />
            </div>
          ))}
          <button onClick={handleSaveSocial} disabled={saving === 'social'} className="btn-primary mt-2">
            {saving === 'social' ? t('common.loading') : t('common.save')}
            {success === 'social' && <span className="ms-1">✓</span>}
          </button>
        </div>
      </div>

      {/* ── 4. WhatsApp Instance ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl flex items-center justify-center">
            <MessageCircle size={18} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? `ربط واتساب ${orgWord.ar}` : 'Connexion WhatsApp'}
            </h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
              {lang === 'ar'
                ? `ربط رقم ${orgWord.ar} لإرسال الرسائل والمراسلات منها مباشرة`
                : `Connectez le numéro de ${orgWord.fr} pour envoyer directement depuis lui`}
            </p>
          </div>
        </div>

        {waError && (
          <div className="mb-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
            ⚠ {waError}
          </div>
        )}

        {waStatus === 'connected' || org?.evolutionInstance ? (
          <div className="flex items-center justify-between p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700">
            <div className="flex items-center gap-3">
              <Wifi size={20} className="text-emerald-600 dark:text-emerald-400" />
              <div>
                <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">
                  {lang === 'ar' ? 'الواتساب متصل ✓' : 'WhatsApp connecté ✓'}
                </p>
                <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 font-mono">
                  {org?.evolutionInstance || ''}
                </p>
              </div>
            </div>
            <button
              onClick={handleWaDisconnect}
              disabled={waDisconnecting}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
            >
              {waDisconnecting ? <RefreshCw size={14} className="animate-spin" /> : <Unlink size={14} />}
              {lang === 'ar' ? 'قطع الاتصال' : 'Déconnecter'}
            </button>
          </div>
        ) : waQr ? (
          <div className="flex flex-col items-center gap-4 py-4">
            <p className="text-sm text-gray-600 dark:text-gray-400 font-medium">
              {lang === 'ar'
                ? 'افتح واتساب ← المزيد ← الأجهزة المرتبطة ← ربط جهاز ← امسح الكود'
                : 'Ouvrez WhatsApp → Plus → Appareils liés → Lier un appareil → Scannez'}
            </p>
            <img src={waQr} alt="QR Code" className="w-52 h-52 rounded-xl border-4 border-emerald-400 shadow-lg" />
            {waPolling && (
              <div className="flex items-center gap-2 text-sm text-emerald-600 dark:text-emerald-400">
                <RefreshCw size={14} className="animate-spin" />
                {lang === 'ar' ? 'في انتظار المسح...' : 'En attente du scan...'}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-4 py-4">
            <div className="w-16 h-16 rounded-full bg-gray-100 dark:bg-gray-700 flex items-center justify-center">
              <WifiOff size={28} className="text-gray-400" />
            </div>
            <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
              {lang === 'ar'
                ? `الواتساب غير متصل — اضغط لربط رقم ${orgWord.ar}`
                : `WhatsApp non connecté — cliquez pour lier le numéro de ${orgWord.fr}`}
            </p>
            <button
              onClick={handleWaConnect}
              disabled={waStatus === 'loading'}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-medium transition-colors"
            >
              {waStatus === 'loading' ? <RefreshCw size={15} className="animate-spin" /> : <MessageCircle size={15} />}
              {waStatus === 'loading'
                ? (lang === 'ar' ? 'جارٍ التحميل...' : 'Chargement...')
                : (lang === 'ar' ? `ربط واتساب ${orgWord.ar}` : 'Connecter WhatsApp')}
            </button>
          </div>
        )}
      </div>

      {/* ── 5. Association Info ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-teal-100 dark:bg-teal-900/30 rounded-xl flex items-center justify-center">
            <CalendarDays size={18} className="text-teal-600 dark:text-teal-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? `معلومات ${orgWord.ar}` : `Informations de ${orgWord.fr}`}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar' ? 'التأسيس، الأنشطة، التاريخ الإداري' : 'Fondation, activités, historique administratif'}
            </p>
          </div>
        </div>
        <div className="space-y-4">

          {/* Founding date */}
          <div>
            <label className="label flex items-center gap-1.5">
              <CalendarDays size={13} className="text-teal-500" />
              {lang === 'ar' ? `تاريخ تأسيس ${orgWord.ar}` : `Date de création de ${orgWord.fr}`}
            </label>
            <input
              className="input"
              type="date"
              value={infoFormFr.foundingDate}
              onChange={(e) => setInfoFormFr({ ...infoFormFr, foundingDate: e.target.value })}
            />
            {org?.foundingDate && (
              <p className="text-xs text-gray-400 mt-1">
                {lang === 'ar' ? 'الحالي: ' : 'Actuel : '}{formatDate(org.foundingDate, lang)}
              </p>
            )}
          </div>

          {/* Mandate duration */}
          <div>
            <label className="label flex items-center gap-1.5">
              <CalendarDays size={13} className="text-purple-500" />
              {lang === 'ar' ? 'مدة الانتداب' : 'Durée du mandat'}
            </label>
            <div className="flex flex-wrap gap-2 mt-1">
              {[1, 2, 3, 4].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => setMandateDuration(mandateDuration === yr ? '' : yr)}
                  className={`px-4 py-1.5 rounded-lg text-sm font-medium border transition-colors ${
                    mandateDuration === yr
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-white dark:bg-gray-800 text-gray-600 dark:text-gray-300 border-gray-200 dark:border-gray-600 hover:border-purple-400'
                  }`}
                >
                  {yr} {lang === 'ar' ? 'سنة' : yr === 1 ? 'an' : 'ans'}
                </button>
              ))}
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-500">{lang === 'ar' ? 'أخرى:' : 'Autre:'}</span>
                <input
                  type="number"
                  min={1}
                  max={99}
                  placeholder="…"
                  value={![1,2,3,4,''].includes(mandateDuration as any) ? mandateDuration : ''}
                  onChange={(e) => {
                    const v = parseInt(e.target.value);
                    setMandateDuration(isNaN(v) ? '' : v);
                  }}
                  className="input w-20 py-1.5 text-sm"
                />
              </div>
            </div>
            {mandateDuration !== '' && (
              <p className="text-xs text-purple-500 mt-1.5">
                {lang === 'ar'
                  ? `مدة الانتداب: ${mandateDuration} سنة — ستصلك تذكيرات قبل انتهائها`
                  : `Mandat de ${mandateDuration} an(s) — rappels envoyés avant expiration`}
              </p>
            )}
          </div>

          {/* Bureau creation date */}
          <div>
            <label className="label flex items-center gap-1.5">
              <CalendarDays size={13} className="text-orange-500" />
              {lang === 'ar' ? 'تاريخ إنشاء المكتب (للتذكير بالتجديد)' : 'Date de création du bureau (rappel renouvellement)'}
            </label>
            <input
              className="input"
              type="date"
              value={infoFormFr.bureauCreationDate}
              onChange={(e) => setInfoFormFr({ ...infoFormFr, bureauCreationDate: e.target.value })}
            />
            {org?.bureauCreationDate && (() => {
              const termYears = (mandateDuration !== '' ? mandateDuration : org?.mandateDuration || 3) as number;
              const expiry = new Date(org.bureauCreationDate);
              expiry.setFullYear(expiry.getFullYear() + termYears);
              const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
              return (
                <p className={`text-xs mt-1 ${daysLeft <= 30 ? 'text-orange-500 font-medium' : 'text-gray-400'}`}>
                  {lang === 'ar'
                    ? `تنتهي صلاحية المكتب في: ${expiry.toLocaleDateString('ar-MA')} (${daysLeft > 0 ? `${daysLeft} ${arabicDays(daysLeft)} متبقية` : 'منتهية'})`
                    : `Expiration du bureau : ${expiry.toLocaleDateString('fr-FR')} (${daysLeft > 0 ? `${daysLeft} jour(s) restant(s)` : 'expiré'})`}
                </p>
              );
            })()}
            <p className="text-xs text-gray-400 mt-1">
              {lang === 'ar'
                ? 'ستتلقى تذكيرات كل 4 أيام خلال الـ 30 يوماً الأخيرة قبل انتهاء مدة الانتداب'
                : 'Rappels envoyés tous les 4 jours pendant les 30 derniers jours avant la fin du mandat'}
            </p>
          </div>

          {/* Activities */}
          <div {...(lang === 'ar' ? { dir: 'rtl' } : {})}>
            <label className={`label flex items-center gap-1.5 ${lang === 'ar' ? 'justify-end' : ''}`}>
              <Activity size={13} className="text-teal-500" />
              {lang === 'ar' ? `أنشطة ${orgWord.ar}` : `Activités de ${orgWord.fr}`}
            </label>
            {lang === 'ar' ? (
              <textarea
                className="input text-right"
                rows={4}
                placeholder={isCoop ? 'صف الأنشطة الرئيسية للتعاونية: الإنتاج، التسويق، التوزيع...' : 'صف الأنشطة الرئيسية للجمعية: التنمية المحلية، التعليم، الصحة...'}
                value={infoFormAr.activitiesAr}
                onChange={(e) => setInfoFormAr({ ...infoFormAr, activitiesAr: e.target.value })}
              />
            ) : (
              <textarea
                className="input"
                rows={4}
                placeholder="Décrivez les activités principales : développement local, éducation, santé..."
                value={infoFormFr.activities}
                onChange={(e) => setInfoFormFr({ ...infoFormFr, activities: e.target.value })}
              />
            )}
          </div>

          {/* Administrative history */}
          <div {...(lang === 'ar' ? { dir: 'rtl' } : {})}>
            <label className={`label flex items-center gap-1.5 ${lang === 'ar' ? 'justify-end' : ''}`}>
              <BookOpen size={13} className="text-teal-500" />
              {lang === 'ar' ? 'التاريخ الإداري' : 'Historique administratif'}
            </label>
            {lang === 'ar' ? (
              <>
                <textarea
                  className="input text-right"
                  rows={5}
                  placeholder="سجل هنا تاريخ الهيئات الإدارية السابقة، الانتخابات، القرارات المهمة..."
                  value={infoFormAr.adminHistoryAr}
                  onChange={(e) => setInfoFormAr({ ...infoFormAr, adminHistoryAr: e.target.value })}
                />
                <p className="text-xs text-gray-400 mt-1 text-right">مثال: 2020 - رئيس: محمد أمين، الكاتب: فاطمة...</p>
              </>
            ) : (
              <>
                <textarea
                  className="input"
                  rows={5}
                  placeholder="Enregistrez ici l'historique des bureaux passés, élections, décisions importantes..."
                  value={infoFormFr.adminHistory}
                  onChange={(e) => setInfoFormFr({ ...infoFormFr, adminHistory: e.target.value })}
                />
                <p className="text-xs text-gray-400 mt-1">Ex : 2020 – Président : Mohamed Amine, Secrétaire : Fatima...</p>
              </>
            )}
          </div>

          <button onClick={handleSaveInfo} disabled={saving === 'info'} className="btn-primary">
            {saving === 'info' ? t('common.loading') : t('common.save')}
            {success === 'info' && <span className="ms-1">✓</span>}
          </button>
        </div>
      </div>

      {/* ── 4. Account Settings ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-purple-100 dark:bg-purple-900/30 rounded-xl flex items-center justify-center">
            <User size={18} className="text-purple-600 dark:text-purple-400" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white">{t('settings.account')}</h3>
        </div>
        <div className="space-y-4">
          {/* Display name */}
          <div>
            <label className="label">{t('auth.adminName')}</label>
            <input className="input" value={profileForm.name} onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })} />
          </div>

          {/* Error + save for name */}
          {profileError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
              <span className="flex-shrink-0 mt-0.5">⚠</span>
              <span>{profileError}</span>
            </div>
          )}
          <button onClick={handleSaveProfile} disabled={saving === 'profile'} className="btn-primary">
            {saving === 'profile' ? t('common.loading') : t('common.save')}
            {success === 'profile' && <span className="ms-1">✓</span>}
          </button>

          {/* ── Password change (separate section) ── */}
          <div className="border-t border-gray-200 dark:border-gray-700 pt-5 mt-2 space-y-3">
            <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              {lang === 'ar' ? '🔑 تغيير كلمة المرور' : '🔑 Changer le mot de passe'}
            </p>
            <div>
              <label className="label">{lang === 'ar' ? 'كلمة المرور الحالية' : 'Mot de passe actuel'}</label>
              <input
                className="input"
                type="password"
                autoComplete="off"
                placeholder={lang === 'ar' ? 'أدخل كلمة المرور الحالية' : 'Saisir le mot de passe actuel'}
                value={pwForm.currentPassword}
                onChange={(e) => { setPwError(''); setPwForm({ ...pwForm, currentPassword: e.target.value }); }}
              />
            </div>
            <div>
              <label className="label">{lang === 'ar' ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}</label>
              <input
                className="input"
                type="password"
                autoComplete="off"
                placeholder={lang === 'ar' ? '8 أحرف على الأقل' : 'Minimum 8 caractères'}
                value={pwForm.newPassword}
                onChange={(e) => { setPwError(''); setPwForm({ ...pwForm, newPassword: e.target.value }); }}
              />
              {pwForm.newPassword.length > 0 && pwForm.newPassword.length < 8 && (
                <p className="text-xs text-amber-600 mt-1">⚠ {lang === 'ar' ? 'أقل من 8 أحرف' : 'Moins de 8 caractères'}</p>
              )}
            </div>
            <div>
              <label className="label">{lang === 'ar' ? 'تأكيد كلمة المرور الجديدة' : 'Confirmer le nouveau mot de passe'}</label>
              <input
                className="input"
                type="password"
                autoComplete="off"
                placeholder={lang === 'ar' ? 'أعد كتابة كلمة المرور الجديدة' : 'Répéter le nouveau mot de passe'}
                value={pwForm.confirmPassword}
                onChange={(e) => { setPwError(''); setPwForm({ ...pwForm, confirmPassword: e.target.value }); }}
              />
              {pwForm.confirmPassword.length > 0 && pwForm.confirmPassword !== pwForm.newPassword && (
                <p className="text-xs text-red-500 mt-1">⚠ {lang === 'ar' ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas'}</p>
              )}
            </div>

            {pwError && (
              <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400 flex items-start gap-2">
                <span className="flex-shrink-0">⚠</span>
                <span>{pwError}</span>
              </div>
            )}
            {pwSuccess && (
              <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-700 text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-2">
                <span>✓</span>
                <span>{lang === 'ar' ? 'تم تغيير كلمة المرور بنجاح — استخدمها في تسجيل دخولك التالي' : 'Mot de passe changé avec succès — utilisez-le à votre prochaine connexion'}</span>
              </div>
            )}

            <button
              onClick={handleChangePassword}
              disabled={saving === 'password' || !pwForm.currentPassword || !pwForm.newPassword || pwForm.newPassword.length < 8 || (!!pwForm.confirmPassword && pwForm.confirmPassword !== pwForm.newPassword)}
              className="btn-primary"
            >
              {saving === 'password' ? t('common.loading') : (lang === 'ar' ? 'تغيير كلمة المرور' : 'Changer le mot de passe')}
            </button>
          </div>
        </div>
      </div>

      {/* ── 5. Subscription & Upgrade ── */}
      <div className="card p-5 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-emerald-100 dark:bg-emerald-900/30 rounded-xl flex items-center justify-center">
            <Zap size={18} className="text-emerald-600 dark:text-emerald-400" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'الاشتراك' : 'Abonnement'}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar' ? 'باقتك الحالية وخيارات التعديل' : 'Votre abonnement actuel et options de modification'}
            </p>
          </div>
        </div>

        {/* ── Current pack card ── */}
        {sub && (() => {
          const modules: string[] = (org as any)?.modules ?? [];
          const isCoopAccount = isCoop || (org as any)?.conversionStatus === 'CONVERTED';

          const MODULE_LABELS: Record<string, { fr: string; ar: string; icon: string; color: string }> = {
            COOP:             { fr: 'Coopérative',        ar: 'التعاونية',        icon: '🌱', color: 'bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300' },
            FINANCE:          { fr: 'Finance',            ar: 'المالية',          icon: '💰', color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' },
            PROJECTS:         { fr: 'Projets',            ar: 'المشاريع',         icon: '🏗️', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300' },
            WATER:            { fr: 'Eau',                ar: 'الماء',            icon: '💧', color: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/30 dark:text-cyan-300' },
            PRODUCTIVE:       { fr: 'Production',         ar: 'الإنتاج',          icon: '🏭', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300' },
            TRANSPORT:        { fr: 'Transport scolaire', ar: 'النقل المدرسي',    icon: '🚌', color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300' },
            REPORTS:          { fr: 'Rapports',           ar: 'التقارير',         icon: '📊', color: 'bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300' },
            REMINDERS:        { fr: 'Rappels',            ar: 'التذكيرات',        icon: '🔔', color: 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-300' },
          };

          // Type label — coop gets its own identity
          const typeInfo = isCoopAccount
            ? { icon: '🌱', ar: 'تعاونية', fr: 'Coopérative' }
            : modules.includes('TRANSPORT') ? { icon: '🚌', ar: 'النقل المدرسي',   fr: 'Transport scolaire' }
            : modules.includes('WATER') && modules.includes('PRODUCTIVE') ? { icon: '🌿', ar: 'ماء وإنتاج', fr: 'Eau & Production' }
            : modules.includes('WATER')       ? { icon: '💧', ar: 'الماء الشروب',    fr: 'Eau potable' }
            : modules.includes('PRODUCTIVE')  ? { icon: '🏭', ar: 'تعاونية إنتاجية', fr: 'Coopérative' }
            : modules.includes('PROJECTS')    ? { icon: '🏗️', ar: 'مشاريع',          fr: 'Projets' }
            : { icon: '🏛️', ar: 'جمعية عامة', fr: 'Association classique' };

          const borderColor = isCoopAccount ? 'border-teal-400 dark:border-teal-600' : 'border-emerald-400 dark:border-emerald-600';
          const bgColor     = isCoopAccount ? 'bg-teal-50 dark:bg-teal-900/10'       : 'bg-emerald-50 dark:bg-emerald-900/10';

          return (
            <div className={`rounded-xl border-2 ${borderColor} ${bgColor} p-4`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="text-xl">{typeInfo.icon}</span>
                    <span className="font-bold text-gray-900 dark:text-white text-base">
                      {lang === 'ar' ? typeInfo.ar : typeInfo.fr}
                    </span>
                    <span className={planBadge[sub.plan]}>{t(`settings.plans.${sub.plan}`)}</span>
                    <span className={statusBadge[sub.status]}>{t(`subscription.${sub.status.toLowerCase()}`)}</span>
                    {isCoopAccount && (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-teal-100 text-teal-700 dark:bg-teal-900/30 dark:text-teal-300">
                        {lang === 'ar' ? 'وضع التعاونية ✓' : 'Mode coopérative ✓'}
                      </span>
                    )}
                  </div>
                  {sub.expiresAt && (
                    <p className="text-xs text-gray-400 mb-2">
                      {lang === 'ar' ? 'تنتهي: ' : 'Expire le : '}{formatDate(sub.expiresAt, lang)}
                    </p>
                  )}
                  {/* Active modules */}
                  {modules.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {modules.map(m => {
                        const info = MODULE_LABELS[m];
                        if (!info) return null;
                        return (
                          <span key={m} className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${info.color}`}>
                            {info.icon} {lang === 'ar' ? info.ar : info.fr}
                          </span>
                        );
                      })}
                    </div>
                  )}
                  {/* Coop features list */}
                  {isCoopAccount && (
                    <div className="mt-3 grid grid-cols-2 gap-1.5">
                      {[
                        { icon: '📋', ar: 'مجلس الإدارة (CA)',       fr: 'Conseil d\'Admin (CA)' },
                        { icon: '🤝', ar: 'المشاريع والشراكات',       fr: 'Projets & Partenariats' },
                        { icon: '💼', ar: 'الحصص الاجتماعية',         fr: 'Parts sociales' },
                        { icon: '📦', ar: 'إدارة المخزون',             fr: 'Gestion du stock' },
                        { icon: '🧾', ar: 'الفواتير والوثائق',          fr: 'Factures & Documents' },
                        { icon: '📊', ar: 'تقرير محاسبي سنوي',         fr: 'Rapport annuel comptable' },
                      ].map(f => (
                        <div key={f.icon} className="flex items-center gap-1.5 text-xs text-teal-700 dark:text-teal-300">
                          <span>{f.icon}</span>
                          <span>{lang === 'ar' ? f.ar : f.fr}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {success === 'sub' && (
                  <span className="text-xs text-emerald-600 font-medium flex items-center gap-1">
                    <CheckCircle2 size={13} />{lang === 'ar' ? 'تم التحديث' : 'Mis à jour'}
                  </span>
                )}
              </div>
            </div>
          );
        })()}

        {/* ── Pending downgrade banner ── */}
        {sub?.pendingPlan && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-amber-500 text-xl">⏳</span>
              <div>
                <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                  {lang === 'ar'
                    ? `طلب تخفيض الباقة إلى ${sub.pendingPlan} قيد الموافقة`
                    : `Demande de passage au plan ${sub.pendingPlan} en attente d'approbation`}
                </p>
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  {lang === 'ar'
                    ? 'سيتم تطبيق التغيير بعد موافقة المشرف'
                    : 'Le changement sera appliqué après approbation du superadmin'}
                </p>
              </div>
            </div>
            <button
              onClick={cancelPendingDowngrade}
              disabled={upgradingSub}
              className="text-xs px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-600 text-amber-700 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors disabled:opacity-50"
            >
              {lang === 'ar' ? 'إلغاء الطلب' : 'Annuler la demande'}
            </button>
          </div>
        )}

        {/* ── Plan section ── */}
        {(() => {
          const modules: string[] = (org as any)?.modules ?? [];
          const isCoopAccount = isCoop;
          const isRegular = modules.length === 0;

          // Contact buttons reused below
          const contactButtons = (
            <div className="flex flex-wrap gap-2">
              <a href={`mailto:${supportContact.email}`}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors">
                <Mail size={13} /> {supportContact.email}
              </a>
              {supportContact.whatsapp && (
                <a href={`https://wa.me/${supportContact.whatsapp.replace(/\D/g, '')}`}
                  target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium transition-colors">
                  <MessageCircle size={13} /> WhatsApp
                </a>
              )}
            </div>
          );

          // ── Cooperative account — contact banner only ──────────────────
          if (isCoopAccount) {
            return (
              <div className="rounded-xl border border-teal-200 dark:border-teal-700 bg-teal-50 dark:bg-teal-900/20 p-4 flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <span className="text-lg">🌱</span>
                  <div>
                    <p className="text-sm font-semibold text-teal-800 dark:text-teal-200">
                      {lang === 'ar' ? 'باقة التعاونية — وصول كامل' : 'Pack coopérative — accès complet'}
                    </p>
                    <p className="text-xs text-teal-600 dark:text-teal-400 mt-1">
                      {lang === 'ar'
                        ? `${coopSem} د.م/شهر تُؤدّى كل 6 أشهر (${coopSem * 6} د.م)، أو ${coopYear} د.م/شهر عند الأداء السنوي (${coopYear * 12} د.م). للاشتراك أرسل وصل الأداء أو تواصل معنا:`
                        : `${coopSem} MAD/mois payable par semestre (${coopSem * 6} MAD), ou ${coopYear} MAD/mois en paiement annuel (${coopYear * 12} MAD). Pour vous abonner, envoyez le reçu ou contactez-nous :`}
                    </p>
                  </div>
                </div>
                {contactButtons}
              </div>
            );
          }

          // ── Regular / no modules — contact to upgrade ──────────────────
          if (isRegular) {
            return (
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/20 p-5 flex flex-col gap-4">
                <div className="flex items-start gap-3">
                  <span className="text-2xl">🚀</span>
                  <div>
                    <p className="font-semibold text-indigo-800 dark:text-indigo-300 text-sm">
                      {lang === 'ar' ? 'هل تريد الترقية إلى باقة أعلى؟' : 'Vous souhaitez passer à un plan supérieur ?'}
                    </p>
                    <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">
                      {lang === 'ar'
                        ? 'لتفعيل وحدات إضافية (الماء، الإنتاج، النقل المدرسي...)، تواصل معنا عبر البريد الإلكتروني أو واتساب وسنختار معك الباقة المناسبة.'
                        : 'Pour activer des modules supplémentaires (eau, production, transport scolaire...), contactez-nous par e-mail ou WhatsApp et nous choisirons ensemble le plan adapté.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <a href={`mailto:${supportContact.email}`}
                    className="flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium transition-colors">
                    <Mail size={15} />{supportContact.email}
                  </a>
                  {supportContact.whatsapp && (
                    <a href={`https://wa.me/${supportContact.whatsapp.replace(/\D/g, '')}`}
                      target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors">
                      <MessageCircle size={15} />WhatsApp
                    </a>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div className="space-y-3">
              <div className="rounded-xl border border-indigo-200 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-900/20 p-4 flex flex-col gap-3">
                <div className="flex items-start gap-2">
                  <span className="text-lg">🚀</span>
                  <p className="text-xs text-indigo-700 dark:text-indigo-300">
                    {lang === 'ar' ? 'لتغيير نوع الباقة (ماء، إنتاج، نقل...) أو الترقية، تواصل معنا:' : 'Pour changer de type de pack ou upgrader, contactez-nous :'}
                  </p>
                </div>
                {contactButtons}
              </div>
            </div>
          );
        })()}
      </div>

      {/* ── 6. Options extras ── */}
      <div className="card p-5 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-indigo-100 dark:bg-indigo-900/30 rounded-xl flex items-center justify-center">
            <span className="text-lg">⚙️</span>
          </div>
          <div>
            <h3 className="font-semibold text-gray-900 dark:text-white">
              {lang === 'ar' ? 'خيارات إضافية' : 'Options supplémentaires'}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              {lang === 'ar' ? 'خدمات إضافية تُضاف على اشتراكك الحالي' : 'Services additionnels ajoutés à votre abonnement actuel'}
            </p>
          </div>
        </div>

        {/* ── BACKUP extra card ── */}
        <div className={`rounded-xl border-2 p-4 transition-colors ${hasBackup ? 'border-indigo-400 dark:border-indigo-500 bg-indigo-50 dark:bg-indigo-900/10' : 'border-gray-200 dark:border-gray-700'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${hasBackup ? 'bg-indigo-100 dark:bg-indigo-900/40' : 'bg-gray-100 dark:bg-gray-700'}`}>
                <span className="text-xl">💾</span>
              </div>
              <div>
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {lang === 'ar' ? 'الحفظ الاحتياطي التلقائي' : 'Sauvegarde & Backups'}
                  </span>
                  <span className="text-xs bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 px-2 py-0.5 rounded-full font-medium">
                    +29 MAD/mois
                  </span>
                  {hasBackup && (
                    <span className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                      <CheckCircle2 size={11} />{lang === 'ar' ? 'مفعّل' : 'Actif'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
                  {lang === 'ar'
                    ? 'تصدير كامل لبيانات تعاونيتك (أعضاء، مالية، اجتماعات، وثائق…) بصيغة JSON قابلة للاستيراد'
                    : 'Export complet de vos données (membres, finances, réunions, documents…) au format JSON importable'}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {['👥 Membres', '💰 Finances', '📅 Réunions', '📄 Documents', '🚌 Transport'].map(f => (
                    <span key={f} className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{f}</span>
                  ))}
                </div>
              </div>
            </div>
            {hasBackup ? (
              <button
                onClick={() => backupApi.create()}
                className="flex-shrink-0 flex items-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium transition-colors mt-1">
                <ArrowUpCircle size={13} className="rotate-180" />
                {lang === 'ar' ? 'تحميل' : 'Télécharger'}
              </button>
            ) : (
              <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0 mt-1">
                {lang === 'ar' ? 'تواصل للتفعيل' : 'Contacter pour activer'}
              </span>
            )}
          </div>
        </div>

        {/* ── MARKETING addon card ── */}
        <div className={`rounded-xl border-2 p-4 transition-colors ${hasMarketing ? 'border-pink-400 dark:border-pink-500 bg-pink-50 dark:bg-pink-900/10' : 'border-gray-200 dark:border-gray-700'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 text-xl ${hasMarketing ? 'bg-pink-100 dark:bg-pink-900/40' : 'bg-gray-100 dark:bg-gray-700'}`}>
                📣
              </div>
              <div>
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {lang === 'ar' ? 'باقة التسويق الرقمي' : 'Pack Marketing Digital'}
                  </span>
                  <span className="text-xs bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300 px-2 py-0.5 rounded-full font-medium">
                    +59 MAD/mois
                  </span>
                  {hasMarketing ? (
                    <span className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                      <CheckCircle2 size={11} />{lang === 'ar' ? 'مفعّل' : 'Actif'}
                    </span>
                  ) : (
                    <span className="text-xs bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 px-2 py-0.5 rounded-full font-medium">
                      {lang === 'ar' ? 'قريباً' : 'Bientôt'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
                  {lang === 'ar'
                    ? 'أرسل حملات واتساب وبريد إلكتروني لأعضائك، تتبّع الإحصائيات، وأدِر تواصل منظمتك من مكان واحد'
                    : 'Envoyez des campagnes WhatsApp et email à vos membres, suivez les statistiques et gérez la communication depuis un seul endroit'}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {(lang === 'ar'
                    ? ['📱 حملات واتساب', '📧 نشرة بريدية', '📊 إحصائيات', '🎨 قوالب جاهزة', '🎯 استهداف الأعضاء']
                    : ['📱 Campagnes WhatsApp', '📧 Newsletter', '📊 Statistiques', '🎨 Templates', '🎯 Ciblage membres']
                  ).map(f => (
                    <span key={f} className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{f}</span>
                  ))}
                </div>
              </div>
            </div>
            {hasMarketing ? (
              <a href="/marketing"
                className="flex-shrink-0 flex items-center gap-1.5 text-xs bg-pink-600 hover:bg-pink-700 text-white px-3 py-1.5 rounded-lg font-medium transition-colors mt-1">
                <ExternalLink size={13} />
                {lang === 'ar' ? 'فتح' : 'Ouvrir'}
              </a>
            ) : (
              <span className="text-xs text-gray-400 dark:text-gray-500 flex-shrink-0 mt-1">
                {lang === 'ar' ? 'تواصل للتفعيل' : 'Contacter pour activer'}
              </span>
            )}
          </div>
        </div>

        {/* ── REPORTS PRO addon card ── */}
        <div className="rounded-xl border-2 border-purple-300 dark:border-purple-700 bg-purple-50 dark:bg-purple-900/10 p-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-100 dark:bg-purple-900/40 flex items-center justify-center flex-shrink-0 text-xl">
                📊
              </div>
              <div>
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {lang === 'ar' ? 'التقارير المتقدمة' : 'Rapports Avancés'}
                  </span>
                  <span className="text-xs bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 px-2 py-0.5 rounded-full font-medium">
                    +39 MAD/mois
                  </span>
                  <span className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                    <CheckCircle2 size={11} />{lang === 'ar' ? 'مفعّل' : 'Actif'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
                  {lang === 'ar'
                    ? 'لوحات تحليلية مخصصة، مقارنة سنوية بالرسوم البيانية، تصدير Excel/PDF مُنسَّق، وتقارير قابلة للجدولة'
                    : 'Tableaux de bord personnalisés, comparaison annuelle graphique, export Excel/PDF formaté et rapports planifiables'}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {(lang === 'ar'
                    ? ['📈 مقارنة سنوية', '📥 تصدير Excel', '📄 PDF مُنسَّق', '⏰ تقارير مجدولة']
                    : ['📈 Comparaison annuelle', '📥 Export Excel', '📄 PDF formaté', '⏰ Rapports planifiés']
                  ).map(f => (
                    <span key={f} className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{f}</span>
                  ))}
                </div>
              </div>
            </div>
            <a href="/reports"
              className="flex-shrink-0 flex items-center gap-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg font-medium transition-colors mt-1">
              <ExternalLink size={13} />
              {lang === 'ar' ? 'فتح' : 'Ouvrir'}
            </a>
          </div>
        </div>

        {/* ── WHATSAPP NOTIFICATIONS addon card ── */}
        <div className={`rounded-xl border-2 p-4 transition-colors ${waConnected ? 'border-emerald-400 dark:border-emerald-600 bg-emerald-50 dark:bg-emerald-900/10' : 'border-gray-200 dark:border-gray-700'}`}>
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 text-xl ${waConnected ? 'bg-emerald-100 dark:bg-emerald-900/40' : 'bg-gray-100 dark:bg-gray-700'}`}>
                💬
              </div>
              <div>
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white">
                    {lang === 'ar' ? 'إشعارات واتساب التلقائية' : 'Notifications WhatsApp Auto'}
                  </span>
                  <span className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300 px-2 py-0.5 rounded-full font-medium">
                    +29 MAD/mois
                  </span>
                  {waConnected ? (
                    <span className="text-xs bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium flex items-center gap-1">
                      <CheckCircle2 size={11} />{lang === 'ar' ? 'مفعّل' : 'Actif'}
                    </span>
                  ) : (
                    <span className="text-xs bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 px-2 py-0.5 rounded-full font-medium">
                      {lang === 'ar' ? 'يتطلب ربط واتساب' : 'Nécessite WhatsApp'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 max-w-sm">
                  {lang === 'ar'
                    ? 'أرسل إشعارات واتساب تلقائية للأعضاء: تذكير الاجتماعات، تأكيد الدفع، تنبيهات الاشتراك، وإعلانات مهمة'
                    : 'Envoyez des notifications WhatsApp automatiques aux membres : rappels réunions, confirmation paiement, alertes et annonces'}
                </p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {(lang === 'ar'
                    ? ['📅 تذكير الاجتماعات', '✅ تأكيد الدفع', '⚠️ تنبيهات الاشتراك', '📢 إعلانات']
                    : ['📅 Rappels réunions', '✅ Confirmation paiement', '⚠️ Alertes abonnement', '📢 Annonces']
                  ).map(f => (
                    <span key={f} className="text-xs text-gray-500 dark:text-gray-400 bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded-full">{f}</span>
                  ))}
                </div>
              </div>
            </div>
            {waConnected ? (
              <span className="text-xs text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-1 flex items-center gap-1 font-medium">
                <Wifi size={13} />{lang === 'ar' ? 'نشط' : 'Actif'}
              </span>
            ) : (
              <a href="#whatsapp"
                className="flex-shrink-0 flex items-center gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg font-medium transition-colors mt-1">
                <MessageCircle size={13} />
                {lang === 'ar' ? 'ربط واتساب' : 'Connecter'}
              </a>
            )}
          </div>
        </div>
      </div>

      {/* ── 7. Staff Accounts ── */}
      <StaffAccounts />

      {/* ── 8. Font & Color Personalization ── */}
      <div className="space-y-4">
        {/* Section header */}
        <div className="rounded-2xl bg-gradient-to-br from-violet-500 via-purple-500 to-indigo-500 p-5 shadow-lg">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2 drop-shadow">
            <Palette size={24} className="text-violet-200" />
            {lang === 'ar' ? 'المظهر والتخصيص' : 'Apparence & Personnalisation'}
          </h2>
        </div>

        {/* Font selection card */}
        <div className="card p-5 space-y-3">
          <h3 className="font-semibold text-gray-900 dark:text-white text-sm flex items-center gap-2">
            <Type size={16} className="text-purple-500" />
            {lang === 'ar' ? 'خط الواجهة' : "Police d'interface"}
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {(['Cairo', 'Tajawal', 'Noto Sans Arabic', 'Changa'] as FontFamily[]).map(font => (
              <button
                key={font}
                onClick={() => setFont(font)}
                className={`p-3 rounded-xl border-2 text-right transition-all ${
                  fontFamily === font
                    ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300'
                }`}
              >
                <p className="font-semibold text-sm text-gray-900 dark:text-white" style={{ fontFamily: `'${font}', sans-serif` }}>{font}</p>
                <p className="text-xs text-gray-400 mt-0.5" style={{ fontFamily: `'${font}', sans-serif` }}>
                  {lang === 'ar' ? 'مرحباً بكم في المنصة' : 'Bienvenue sur la plateforme'}
                </p>
                {fontFamily === font && <span className="text-[10px] text-purple-600 font-bold">{lang === 'ar' ? '✓ مفعّل' : '✓ Actif'}</span>}
              </button>
            ))}
          </div>
        </div>

        {/* Color theme card */}
        <div className="card p-5 space-y-3">
          <h3 className="font-semibold text-gray-900 dark:text-white text-sm flex items-center gap-2">
            <Paintbrush size={16} className="text-purple-500" />
            {lang === 'ar' ? 'لون الثيم' : 'Couleur du thème'}
          </h3>
          <div className="grid grid-cols-3 gap-3">
            {(Object.entries(COLORS) as [ThemeColor, typeof COLORS[ThemeColor]][]).map(([key, val]) => (
              <button
                key={key}
                onClick={() => setColor(key)}
                className={`flex items-center gap-2.5 p-3 rounded-xl border-2 transition-all ${
                  themeColor === key
                    ? 'border-gray-800 dark:border-white bg-gray-50 dark:bg-gray-800'
                    : 'border-gray-200 dark:border-gray-700 hover:border-gray-300'
                }`}
              >
                <span className="w-6 h-6 rounded-full flex-shrink-0 shadow-sm" style={{ backgroundColor: val.hex }} />
                <span className="text-xs font-medium text-gray-700 dark:text-gray-300">
                  {lang === 'ar' ? val.labelAr : val.label}
                </span>
                {themeColor === key && <span className="ms-auto text-[10px]">✓</span>}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── 9. Appearance (theme + language) ── */}
      <div className="card p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-9 h-9 bg-amber-100 dark:bg-amber-900/30 rounded-xl flex items-center justify-center">
            <Settings size={18} className="text-amber-600 dark:text-amber-400" />
          </div>
          <h3 className="font-semibold text-gray-900 dark:text-white">{lang === 'ar' ? 'المظهر واللغة' : 'Apparence et Langue'}</h3>
        </div>
        <div className="space-y-4">
          <div>
            <label className="label">{t('settings.theme')}</label>
            <div className="flex gap-3">
              {[['light', <Sun size={16} />, t('settings.light')], ['dark', <Moon size={16} />, t('settings.dark')]].map(([val, icon, label]) => (
                <button key={String(val)} onClick={() => theme !== val && toggleTheme()}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors ${theme === val ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
                  {icon as React.ReactNode}{String(label)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="label">{t('settings.language')}</label>
            <div className="flex gap-3">
              {[['ar', t('settings.arabic')], ['fr', t('settings.french')]].map(([val, label]) => (
                <button key={String(val)} onClick={() => setLang(String(val) as any)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-colors ${lang === val ? 'border-primary-500 bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-400' : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400'}`}>
                  <Globe size={16} />{String(label)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

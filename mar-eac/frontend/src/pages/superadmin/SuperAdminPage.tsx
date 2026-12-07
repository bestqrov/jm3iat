import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate, Navigate } from 'react-router-dom';
import {
  Shield, Building2, Users, Pencil, Trash2, ToggleLeft, ToggleRight,
  KeyRound, Copy, Check, Droplets, ShoppingBag, FolderKanban, Layers,
  TrendingUp, DollarSign, AlertTriangle, Search, Plus,
  BarChart2, CreditCard, RefreshCw, Clock,
  ExternalLink, FileText,
  Package, Tag, Mail, Zap, Brain, Settings, Activity,
  ChevronLeft, ChevronRight,
  LogOut, Globe, Sun, Moon, X, Bus,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, PieChart, Pie, Legend,
  AreaChart, Area,
} from 'recharts';
import { superadminApi } from '../../lib/api';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { formatDate } from '../../lib/utils';

// ── New Tab Components ────────────────────────────────────────────────────────
import { PacksTab }        from './tabs/PacksTab';
import { SubscriptionsTab } from './tabs/SubscriptionsTab';
import { AnalyticsTab }    from './tabs/AnalyticsTab';
import { FeatureUsageTab } from './tabs/FeatureUsageTab';
import { MarketingTab }    from './tabs/MarketingTab';
import { AutomationTab }   from './tabs/AutomationTab';
import { PromoCodesTab }   from './tabs/PromoCodesTab';
import { AIInsightsTab }   from './tabs/AIInsightsTab';
import { SettingsTab }     from './tabs/SettingsTab';
import { AssocDashboardTab }  from './tabs/AssocDashboardTab';
import { CoopDashboardTab }   from './tabs/CoopDashboardTab';
import { NewOrgAlerts }       from './tabs/NewOrgAlerts';
import { notifyError } from '../../lib/notify';

// ─── Types ────────────────────────────────────────────────────────────────────

type AssocTypeKey = 'REGULAR' | 'PROJECTS' | 'WATER' | 'PRODUCTIVE' | 'PRODUCTIVE_WATER' | 'TRANSPORT';
type SectionMode = 'assoc' | 'coop';
type ActiveTab =
  | 'dashboard' | 'orgs' | 'subscriptions' | 'payments' | 'users'
  | 'packs' | 'analytics' | 'usage' | 'marketing' | 'automation'
  | 'promos' | 'insights' | 'settings'
  | 'assoc-dashboard' | 'assoc-orgs' | 'assoc-subscriptions' | 'assoc-payments'
  | 'coop-dashboard'  | 'coop-orgs'  | 'coop-subscriptions'  | 'coop-payments';

// ─── Association type config ──────────────────────────────────────────────────

const ASSOC_TYPES: {
  key: AssocTypeKey; labelFr: string; labelAr: string; price: number;
  icon: React.ReactNode; badge: string; dot: string;
}[] = [
  { key: 'REGULAR',          price: 99,  labelFr: 'Association classique',    labelAr: 'جمعية عادية',       icon: <Building2 size={13} />,   badge: 'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-300',            dot: '#6b7280' },
  { key: 'PROJECTS',         price: 149, labelFr: 'Avec projets',             labelAr: 'مع مشاريع',         icon: <FolderKanban size={13} />, badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',          dot: '#2563eb' },
  { key: 'WATER',            price: 199, labelFr: 'Gestion de l\'eau',        labelAr: 'جمعية الماء',       icon: <Droplets size={13} />,    badge: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-300',           dot: '#0891b2' },
  { key: 'PRODUCTIVE',       price: 199, labelFr: 'Association productive',   labelAr: 'جمعية إنتاجية',     icon: <ShoppingBag size={13} />, badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300', dot: '#059669' },
  { key: 'PRODUCTIVE_WATER', price: 299, labelFr: 'Productive + Eau',         labelAr: 'إنتاجية + ماء',     icon: <Layers size={13} />,      badge: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',   dot: '#7c3aed' },
  { key: 'TRANSPORT',        price: 179, labelFr: 'Transport scolaire',        labelAr: 'النقل المدرسي',     icon: <Bus size={13} />,         badge: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',   dot: '#ea580c' },
];

// Returns which type keys are active given current modules
const getSelectedTypes = (modules: string[] = []): AssocTypeKey[] => {
  const types: AssocTypeKey[] = [];
  if (modules.includes('PROJECTS'))   types.push('PROJECTS');
  if (modules.includes('WATER'))      types.push('WATER');
  if (modules.includes('PRODUCTIVE')) types.push('PRODUCTIVE');
  if (modules.includes('TRANSPORT'))  types.push('TRANSPORT');
  if (types.length === 0)             types.push('REGULAR');
  return types;
};

// Kept for backwards compat (used in stats/distribution)
const getAssocType = (modules: string[] = []): AssocTypeKey => {
  const types = getSelectedTypes(modules);
  if (types.includes('PRODUCTIVE') && types.includes('WATER')) return 'PRODUCTIVE_WATER';
  return types[0] ?? 'REGULAR';
};

const AssocTypeBadge: React.FC<{ modules: string[]; isAr: boolean }> = ({ modules, isAr }) => {
  const types = getSelectedTypes(modules);
  return (
    <span className="inline-flex flex-wrap gap-1">
      {types.map(key => {
        const cfg = ASSOC_TYPES.find(t => t.key === key)!;
        return (
          <span key={key} className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium ${cfg.badge}`}>
            {cfg.icon} {isAr ? cfg.labelAr : cfg.labelFr}
          </span>
        );
      })}
    </span>
  );
};

const SubStatusBadge: React.FC<{ status?: string; isAr: boolean }> = ({ status, isAr }) => {
  const cfg: Record<string, { cls: string; fr: string; ar: string }> = {
    TRIAL:     { cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400',     fr: 'Essai',   ar: 'تجريبي' },
    ACTIVE:    { cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400', fr: 'Actif',   ar: 'نشط' },
    EXPIRED:   { cls: 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400',             fr: 'Expiré',  ar: 'منتهي' },
    CANCELLED: { cls: 'bg-gray-100 text-gray-600 dark:bg-gray-700 dark:text-gray-400',             fr: 'Annulé',  ar: 'ملغي' },
  };
  const s = cfg[status || ''] || cfg['EXPIRED'];
  return <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>{isAr ? s.ar : s.fr}</span>;
};

// ─── Tab navigation config ────────────────────────────────────────────────────

const SECTION_TAB_GROUPS_CONFIG = {
  assoc: [
    {
      labelFr: 'Vue d\'ensemble', labelAr: 'نظرة عامة',
      tabs: [
        { key: 'assoc-dashboard', iconEl: <BarChart2 size={15} />,  labelFr: 'Tableau de bord', labelAr: 'لوحة التحكم' },
        { key: 'analytics',       iconEl: <TrendingUp size={15} />, labelFr: 'Analytics',        labelAr: 'التحليلات' },
        { key: 'insights',        iconEl: <Brain size={15} />,      labelFr: 'IA Insights',      labelAr: 'رؤى الذكاء' },
        { key: 'usage',           iconEl: <Activity size={15} />,   labelFr: 'Utilisation',      labelAr: 'الاستخدام' },
      ],
    },
    {
      labelFr: 'Gestion', labelAr: 'الإدارة',
      tabs: [
        { key: 'assoc-orgs',          iconEl: <Building2 size={15} />,  labelFr: 'Associations',  labelAr: 'الجمعيات' },
        { key: 'assoc-subscriptions', iconEl: <RefreshCw size={15} />,  labelFr: 'Abonnements',   labelAr: 'الاشتراكات' },
        { key: 'assoc-payments',      iconEl: <CreditCard size={15} />, labelFr: 'Paiements',     labelAr: 'المدفوعات' },
        { key: 'users',               iconEl: <Users size={15} />,      labelFr: 'Utilisateurs',  labelAr: 'المستخدمون' },
      ],
    },
    {
      labelFr: 'Offres & Marketing', labelAr: 'الباقات والتسويق',
      tabs: [
        { key: 'packs',      iconEl: <Package size={15} />, labelFr: 'Offres & Tarifs', labelAr: 'الباقات والأسعار' },
        { key: 'promos',     iconEl: <Tag size={15} />,     labelFr: 'Codes Promo',     labelAr: 'أكواد الخصم' },
        { key: 'marketing',  iconEl: <Mail size={15} />,    labelFr: 'Marketing',       labelAr: 'التسويق' },
        { key: 'automation', iconEl: <Zap size={15} />,     labelFr: 'Automatisation',  labelAr: 'الأتمتة' },
      ],
    },
    {
      labelFr: 'Configuration', labelAr: 'الإعدادات',
      tabs: [{ key: 'settings', iconEl: <Settings size={15} />, labelFr: 'Paramètres', labelAr: 'الإعدادات' }],
    },
  ],
  coop: [
    {
      labelFr: 'Vue d\'ensemble', labelAr: 'نظرة عامة',
      tabs: [
        { key: 'coop-dashboard', iconEl: <BarChart2 size={15} />,  labelFr: 'Tableau de bord', labelAr: 'لوحة التحكم' },
        { key: 'analytics',      iconEl: <TrendingUp size={15} />, labelFr: 'Analytics',        labelAr: 'التحليلات' },
      ],
    },
    {
      labelFr: 'Gestion', labelAr: 'الإدارة',
      tabs: [
        { key: 'coop-orgs',          iconEl: <Building2 size={15} />,  labelFr: 'Coopératives', labelAr: 'التعاونيات' },
        { key: 'coop-subscriptions', iconEl: <RefreshCw size={15} />,  labelFr: 'Abonnements',  labelAr: 'الاشتراكات' },
        { key: 'coop-payments',      iconEl: <CreditCard size={15} />, labelFr: 'Paiements',    labelAr: 'المدفوعات' },
        { key: 'users',              iconEl: <Users size={15} />,      labelFr: 'Utilisateurs', labelAr: 'المستخدمون' },
      ],
    },
    {
      labelFr: 'Offres & Marketing', labelAr: 'الباقات والتسويق',
      tabs: [
        { key: 'packs',      iconEl: <Package size={15} />, labelFr: 'Offres & Tarifs', labelAr: 'الباقات والأسعار' },
        { key: 'promos',     iconEl: <Tag size={15} />,     labelFr: 'Codes Promo',     labelAr: 'أكواد الخصم' },
        { key: 'marketing',  iconEl: <Mail size={15} />,    labelFr: 'Marketing',       labelAr: 'التسويق' },
        { key: 'automation', iconEl: <Zap size={15} />,     labelFr: 'Automatisation',  labelAr: 'الأتمتة' },
      ],
    },
    {
      labelFr: 'Configuration', labelAr: 'الإعدادات',
      tabs: [{ key: 'settings', iconEl: <Settings size={15} />, labelFr: 'Paramètres', labelAr: 'الإعدادات' }],
    },
  ],
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const SuperAdminPage: React.FC = () => {
  const { lang, setLang } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const { user, logout, isAuthenticated, isSuperAdmin, isLoading } = useAuth();
  const navigate = useNavigate();
  const isAr = lang === 'ar';

  // ─── States (must be before early returns) ─────────────────────────────────
  const [sectionMode, setSectionMode] = useState<SectionMode>('assoc');
  const [orgConversionFilter, setOrgConversionFilter] = useState<'assoc' | 'coop' | ''>('');
  const [coopState, setCoopState] = useState<'' | 'active' | 'pending'>('');

  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = useMemo<ActiveTab>(() => {
    const t = searchParams.get('tab') as ActiveTab;
    const valid: ActiveTab[] = [
      'orgs','subscriptions','payments','users','packs','analytics','usage','marketing','automation','promos','insights','settings',
      'assoc-dashboard','assoc-orgs','assoc-subscriptions','assoc-payments',
      'coop-dashboard','coop-orgs','coop-subscriptions','coop-payments',
    ];
    return valid.includes(t) ? t : 'assoc-dashboard';
  }, [searchParams]);

  const TAB_GROUPS = SECTION_TAB_GROUPS_CONFIG[sectionMode];

  // Auth guard — redirect to login if not authenticated
  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
      <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600" />
    </div>
  );
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (!isSuperAdmin)    return <Navigate to="/dashboard" replace />;

  const setTab = (tab: ActiveTab) => setSearchParams({ tab });

  const handleLogout = () => { logout(); navigate('/login'); };

  const handleSectionNavigate = (tab: string) => {
    if (tab === 'assoc-orgs' || tab === 'coop-orgs') {
      setTab(tab as ActiveTab); // filter follows the tab (see isOrgsTab)
    } else if (tab === 'assoc-subscriptions' || tab === 'coop-subscriptions') {
      setTab('subscriptions' as ActiveTab);
    } else if (tab === 'assoc-payments' || tab === 'coop-payments') {
      setTab('payments' as ActiveTab);
    } else {
      setTab(tab as ActiveTab);
    }
  };

  const [downgradeCount, setDowngradeCount] = useState(0);
  const [conversionRequests, setConversionRequests] = useState<any[]>([]);
  const [conversionLoading, setConversionLoading] = useState(false);
  const [stats, setStats] = useState<any>(null);
  const [statsLoading, setStatsLoading] = useState(true);

  // Orgs state
  const [orgs, setOrgs] = useState<any[]>([]);
  const [orgsTotal, setOrgsTotal] = useState(0);
  const [orgsPage, setOrgsPage] = useState(1);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [orgSearch, setOrgSearch] = useState('');
  const [orgTypeFilter, setOrgTypeFilter] = useState('');
  const [orgStatusFilter, setOrgStatusFilter] = useState('');
  const [viewingOrg, setViewingOrg] = useState<any>(null);
  const [editingOrg, setEditingOrg] = useState<any>(null);
  const [deletingOrgId, setDeletingOrgId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [editForm, setEditForm] = useState({ assocTypes: ['REGULAR'] as string[], status: '', expiresAt: '' });
  const [editSaving, setEditSaving] = useState(false);

  // Payments state
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentsTotal, setPaymentsTotal] = useState(0);
  const [paymentsPage, setPaymentsPage] = useState(1);
  const [paymentsLoading, setPaymentsLoading] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentForm, setPaymentForm] = useState({ organizationId: '', amount: '', method: 'CASH', reference: '', note: '', paidAt: '' });
  // Payment form: pick the organization by name, then a billing option fills the amount
  const [payOrgQuery, setPayOrgQuery] = useState('');
  const [payOrgOptions, setPayOrgOptions] = useState<any[]>([]);
  const [payOrg, setPayOrg] = useState<any>(null);
  const [packs, setPacks] = useState<any[]>([]);
  useEffect(() => {
    if (!payOrgQuery.trim() || payOrg) { setPayOrgOptions([]); return; }
    const t = setTimeout(async () => {
      try { setPayOrgOptions((await superadminApi.getOrganizations({ search: payOrgQuery, limit: 8 })).data.data); } catch { setPayOrgOptions([]); }
    }, 300);
    return () => clearTimeout(t);
  }, [payOrgQuery, payOrg]);
  useEffect(() => { superadminApi.getPacks().then((r) => setPacks(r.data)).catch(() => {}); }, []);
  const billingOptions = (org: any): { label: string; amount: number }[] => {
    if (!org) return [];
    const isCoopOrg = org.conversionStatus === 'CONVERTED' || org.signupAs === 'COOPERATIVE';
    if (isCoopOrg) {
      const sem = packs.find((p) => p.isActive && p.assocType === 'COOP' && p.billingCycle === 'MONTHLY')?.price ?? 99;
      const yr = packs.find((p) => p.isActive && p.assocType === 'COOP' && p.billingCycle === 'YEARLY')?.price ?? 70;
      return [
        { label: isAr ? `تعاونية — 6 أشهر (${sem} × 6)` : `Coopérative — 6 mois (${sem} × 6)`, amount: sem * 6 },
        { label: isAr ? `تعاونية — سنة (${yr} × 12)` : `Coopérative — 1 an (${yr} × 12)`, amount: yr * 12 },
      ];
    }
    const active = packs.filter((p) => p.isActive);
    const pack = active.find((p) => p.assocType === org.assocType) || active.find((p) => p.assocType === 'REGULAR');
    if (!pack) return [];
    const name = isAr ? pack.nameAr || pack.name : pack.name;
    return [
      { label: `${name} — ${isAr ? `6 أشهر (${pack.price} × 6)` : `6 mois (${pack.price} × 6)`}`, amount: pack.price * 6 },
      { label: `${name} — ${isAr ? 'سنة (−20%)' : '1 an (−20 %)'}`, amount: Math.round(pack.price * 0.8) * 12 },
    ];
  };
  const [paymentFile, setPaymentFile] = useState<File | null>(null);
  const [paymentSaving, setPaymentSaving] = useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = useState<string | null>(null);

  // Users state
  const [users, setUsers] = useState<any[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userSearch, setUserSearch] = useState('');
  const [resetResult, setResetResult] = useState<{ tempPassword: string; name: string; email: string } | null>(null);
  const [copiedPw, setCopiedPw] = useState(false);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [createUserForm, setCreateUserForm] = useState({ name: '', email: '', password: '', role: 'ADMIN' });
  const [createUserSaving, setCreateUserSaving] = useState(false);
  const [createUserError, setCreateUserError] = useState('');

  const ORGS_LIMIT = 15;
  const PAYMENTS_LIMIT = 20;
  const USERS_LIMIT = 20;

  // ─── Loaders ───────────────────────────────────────────────────────────────
  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try { const r = await superadminApi.getStats(); setStats(r.data); }
    finally { setStatsLoading(false); }
  }, []);

  const loadOrgs = useCallback(async () => {
    setOrgsLoading(true);
    try {
      const params: any = {
        page: orgsPage, limit: ORGS_LIMIT,
        search: orgSearch || undefined,
        type: orgTypeFilter || undefined,
        status: orgStatusFilter || undefined,
      };
      // Cooperatives = activated ones + those that registered as cooperatives (activation stays manual)
      if (orgConversionFilter === 'coop')  { params.kind = 'coop'; if (coopState) params.coopState = coopState; }
      if (orgConversionFilter === 'assoc') params.kind = 'assoc';
      const r = await superadminApi.getOrganizations(params);
      setOrgs(r.data.data);
      setOrgsTotal(r.data.total);
    } finally { setOrgsLoading(false); }
  }, [orgsPage, orgSearch, orgTypeFilter, orgStatusFilter, orgConversionFilter, coopState]);

  const loadPayments = useCallback(async () => {
    setPaymentsLoading(true);
    try {
      const r = await superadminApi.getPayments({ page: paymentsPage, limit: PAYMENTS_LIMIT });
      setPayments(r.data.data);
      setPaymentsTotal(r.data.total);
    } finally { setPaymentsLoading(false); }
  }, [paymentsPage]);

  const loadUsers = useCallback(async () => {
    setUsersLoading(true);
    try {
      const r = await superadminApi.getUsers({ search: userSearch || undefined, limit: USERS_LIMIT, section: sectionMode });
      setUsers(r.data.data);
      setUsersTotal(r.data.total);
    } finally { setUsersLoading(false); }
  }, [userSearch, sectionMode]);

  const loadDowngradeCount = useCallback(async () => {
    try {
      const r = await superadminApi.getDowngradeRequests();
      setDowngradeCount(r.data.length);
    } catch (e) { notifyError(e); }
  }, []);

  const loadConversionRequests = useCallback(async () => {
    try {
      const r = await superadminApi.getConversionRequests();
      setConversionRequests(r.data);
    } catch (e) { notifyError(e); }
  }, []);

  const handleApproveConversion = async (orgId: string) => {
    setConversionLoading(true);
    try {
      await superadminApi.approveConversion(orgId);
      await loadConversionRequests();
    } catch (e) { notifyError(e); } finally { setConversionLoading(false); }
  };

  const handleRejectConversion = async (orgId: string) => {
    setConversionLoading(true);
    try {
      await superadminApi.rejectConversion(orgId);
      await loadConversionRequests();
    } catch (e) { notifyError(e); } finally { setConversionLoading(false); }
  };

  useEffect(() => { loadStats(); loadDowngradeCount(); loadConversionRequests(); }, []);
  // The menu opens associations and cooperatives as two separate lists
  const isOrgsTab = activeTab === 'orgs' || activeTab === 'assoc-orgs' || activeTab === 'coop-orgs';
  useEffect(() => {
    if (activeTab === 'assoc-orgs') setOrgConversionFilter('assoc');
    else if (activeTab === 'coop-orgs') setOrgConversionFilter('coop');
  }, [activeTab]);
  useEffect(() => { if (isOrgsTab) loadOrgs(); }, [isOrgsTab, loadOrgs]);
  useEffect(() => { if (activeTab === 'payments') loadPayments(); }, [activeTab, loadPayments]);
  useEffect(() => { if (activeTab === 'users') loadUsers(); }, [activeTab, loadUsers, sectionMode]);

  // ─── Org actions ───────────────────────────────────────────────────────────
  const openViewOrg = async (id: string) => {
    const r = await superadminApi.getOrganization(id);
    setViewingOrg(r.data);
  };

  const openEditOrg = (org: any) => {
    setEditingOrg(org);
    setEditForm({
      assocTypes: getSelectedTypes(org.modules),
      status: org.subscription?.status || 'TRIAL',
      expiresAt: org.subscription?.expiresAt ? org.subscription.expiresAt.slice(0, 10) : '',
    });
  };

  const toggleAssocType = (key: string) => {
    setEditForm(f => {
      if (key === 'REGULAR') return { ...f, assocTypes: ['REGULAR'] };
      const without = f.assocTypes.filter(t => t !== 'REGULAR');
      const has = without.includes(key);
      const next = has ? without.filter(t => t !== key) : [...without, key];
      return { ...f, assocTypes: next.length === 0 ? ['REGULAR'] : next };
    });
  };

  const saveEditOrg = async () => {
    if (!editingOrg) return;
    setEditSaving(true);
    try {
      await superadminApi.updateSubscription(editingOrg.id, {
        assocTypes: editForm.assocTypes,
        status: editForm.status,
        expiresAt: editForm.expiresAt,
      });
      setEditingOrg(null);
      await loadOrgs();
      await loadStats();
    } finally { setEditSaving(false); }
  };

  const handleActivateCoop = async (orgId: string) => {
    await superadminApi.activateAsCoop(orgId);
    setEditingOrg(null);
    await loadOrgs();
  };

  const handleDeactivateCoop = async (orgId: string) => {
    if (!confirm(isAr ? 'إلغاء وضع التعاونية لهذا الحساب؟' : 'Désactiver le mode coopérative ?')) return;
    await superadminApi.deactivateAsCoop(orgId);
    setEditingOrg(null);
    await loadOrgs();
  };

  const deleteOrg = async () => {
    if (!deletingOrgId) return;
    setDeleteLoading(true);
    setDeleteError('');
    try {
      await superadminApi.deleteOrganization(deletingOrgId);
      setDeletingOrgId(null);
      await loadOrgs();
      await loadStats();
    } catch (err: any) {
      setDeleteError(err.response?.data?.message || 'Erreur lors de la suppression');
    } finally {
      setDeleteLoading(false);
    }
  };

  // ─── Payment actions ───────────────────────────────────────────────────────
  const submitPayment = async () => {
    setPaymentSaving(true);
    try {
      const fd = new FormData();
      Object.entries(paymentForm).forEach(([k, v]) => v && fd.append(k, v));
      if (paymentFile) fd.append('receipt', paymentFile);
      await superadminApi.createPayment(fd);
      setShowPaymentForm(false);
      setPaymentForm({ organizationId: '', amount: '', method: 'CASH', reference: '', note: '', paidAt: '' });
      setPayOrg(null); setPayOrgQuery('');
      setPaymentFile(null);
      await loadPayments();
    } finally { setPaymentSaving(false); }
  };

  const deletePayment = async () => {
    if (!deletingPaymentId) return;
    await superadminApi.deletePayment(deletingPaymentId);
    setDeletingPaymentId(null);
    await loadPayments();
  };

  // ─── User actions ──────────────────────────────────────────────────────────
  const toggleUserActive = async (userId: string) => {
    await superadminApi.toggleUser(userId);
    await loadUsers();
  };

  const resetPassword = async (userId: string) => {
    const r = await superadminApi.resetUserPassword(userId);
    setResetResult(r.data);
    setCopiedPw(false);
  };

  const copyPw = () => {
    if (resetResult) {
      navigator.clipboard.writeText(resetResult.tempPassword);
      setCopiedPw(true);
      setTimeout(() => setCopiedPw(false), 2000);
    }
  };

  const handleCreateUser = async () => {
    setCreateUserError('');
    setCreateUserSaving(true);
    try {
      await superadminApi.createUser(createUserForm);
      setShowCreateUser(false);
      setCreateUserForm({ name: '', email: '', password: '', role: 'ADMIN' });
      await loadUsers();
    } catch (err: any) {
      setCreateUserError(err.response?.data?.message || 'Erreur');
    } finally {
      setCreateUserSaving(false);
    }
  };

  // ─── Shared helpers ────────────────────────────────────────────────────────
  const inp = 'w-full px-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 text-sm focus:ring-2 focus:ring-indigo-500 outline-none';
  const lbl = 'block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1';
  const orgPages = Math.ceil(orgsTotal / ORGS_LIMIT);
  const payPages = Math.ceil(paymentsTotal / PAYMENTS_LIMIT);

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className={`flex h-screen overflow-hidden bg-gray-50 dark:bg-gray-900 ${isAr ? 'rtl' : 'ltr'}`}>

      {/* ════════════ SINGLE SIDEBAR ════════════ */}
      <aside className={`
        w-60 flex-shrink-0 flex flex-col h-full overflow-hidden
        bg-white dark:bg-gray-800
        border-gray-200 dark:border-gray-700
        ${isAr ? 'border-s' : 'border-e'}
      `}>
        {/* Colored top stripe */}
        <div className="h-1 w-full bg-gradient-to-r from-indigo-600 via-purple-500 to-indigo-400 flex-shrink-0" />

        {/* Logo + Title */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-gray-200 dark:border-gray-700 flex-shrink-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center shadow-sm flex-shrink-0">
            <Shield size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <div className="font-bold text-gray-900 dark:text-white text-sm leading-tight">Mar E-A.C</div>
            <div className="text-xs text-indigo-500 dark:text-indigo-400 font-medium">
              {isAr ? 'مدير النظام' : 'Super Admin'}
            </div>
          </div>
        </div>

        {/* Section switcher */}
        <div className="flex gap-1 px-3 py-2 border-b border-gray-100 dark:border-gray-700 flex-shrink-0">
          {([
            { mode: 'assoc' as SectionMode, icon: '🏛️', labelFr: 'Assoc',  labelAr: 'جمعيات',   defaultTab: 'assoc-dashboard', color: 'bg-indigo-600' },
            { mode: 'coop'  as SectionMode, icon: '🤝', labelFr: 'Coop',   labelAr: 'تعاونيات', defaultTab: 'coop-dashboard',  color: 'bg-teal-600' },
          ]).map(s => (
            <button
              key={s.mode}
              onClick={() => { setSectionMode(s.mode); setTab(s.defaultTab as ActiveTab); }}
              className={`flex-1 flex flex-col items-center gap-0.5 py-2 rounded-xl text-xs font-medium transition-all ${
                sectionMode === s.mode
                  ? `${s.color} text-white shadow-sm`
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}>
              <span className="text-base leading-none">{s.icon}</span>
              <span>{isAr ? s.labelAr : s.labelFr}</span>
            </button>
          ))}
        </div>

        {/* Stats quick pills */}
        {!statsLoading && stats && (
          <div className="flex flex-col gap-1.5 px-3 py-2 border-b border-gray-100 dark:border-gray-700 flex-shrink-0">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-gray-500 dark:text-gray-400">
                <Building2 size={11} /> {isAr ? 'منظمة' : 'Orgs'}
              </span>
              <span className="font-bold text-gray-900 dark:text-white">{stats.totalOrgs}</span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                <TrendingUp size={11} /> MRR
              </span>
              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                {(stats.mrrEstimate || 0).toLocaleString()} MAD
              </span>
            </div>
          </div>
        )}

        {/* Navigation — scrollable */}
        <nav className="flex-1 overflow-y-auto p-3 space-y-4">
          {TAB_GROUPS.map(group => (
            <div key={group.labelFr}>
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 dark:text-gray-500 px-2 mb-1">
                {isAr ? group.labelAr : group.labelFr}
              </p>
              <div className="space-y-0.5">
                {group.tabs.map(tab => (
                  <button
                    key={tab.key}
                    onClick={() => handleSectionNavigate(tab.key)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-all text-start ${
                      activeTab === tab.key
                        ? 'bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                        : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-gray-100'
                    }`}
                    style={activeTab === tab.key
                      ? { borderInlineEnd: '3px solid #4f46e5' }
                      : {}}
                  >
                    <span className={activeTab === tab.key ? 'text-indigo-500' : 'text-gray-400'}>
                      {tab.iconEl}
                    </span>
                    {isAr ? tab.labelAr : tab.labelFr}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>

        {/* Footer controls — language, theme, user, logout */}
        <div className="border-t border-gray-200 dark:border-gray-700 p-3 space-y-2 flex-shrink-0">
          {/* Lang + Theme toggles */}
          <div className="flex gap-2">
            <button
              onClick={() => setLang(lang === 'ar' ? 'fr' : 'ar')}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
            >
              <Globe size={13} />
              {lang === 'ar' ? 'FR' : 'عر'}
            </button>
            <button
              onClick={toggleTheme}
              className="flex-1 flex items-center justify-center gap-1.5 py-1.5 text-xs rounded-lg bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
            >
              {theme === 'dark' ? <Sun size={13} /> : <Moon size={13} />}
              {theme === 'dark' ? (isAr ? 'فاتح' : 'Clair') : (isAr ? 'داكن' : 'Sombre')}
            </button>
          </div>

          {/* User info + logout */}
          <div className="flex items-center gap-2 p-2 rounded-xl hover:bg-gray-50 dark:hover:bg-gray-700/50 transition-colors">
            <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center flex-shrink-0 shadow-sm">
              <span className="text-xs font-bold text-white">
                {user?.name?.charAt(0).toUpperCase() ?? 'A'}
              </span>
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-gray-900 dark:text-white truncate">{user?.name}</div>
              <div className="text-xs text-gray-400 truncate">{user?.email}</div>
            </div>
            <button
              onClick={handleLogout}
              className="p-1.5 rounded-lg text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors flex-shrink-0"
              title={isAr ? 'تسجيل الخروج' : 'Déconnexion'}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* ════════════ MAIN CONTENT AREA ════════════ */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top bar */}
        <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-6 py-3 flex items-center justify-between gap-3 flex-shrink-0">
          <div>
            <h1 className="text-base font-bold text-gray-900 dark:text-white leading-tight">
              {TAB_GROUPS.flatMap(g => g.tabs).find(t => t.key === activeTab)?.[isAr ? 'labelAr' : 'labelFr'] ?? ''}
            </h1>
            <p className="text-xs text-gray-400">Mar E-A.C · SaaS Management Platform</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={async () => {
              try {
                const r = await superadminApi.exportOpaState(sectionMode);
                const url = URL.createObjectURL(r.data);
                const a = document.createElement('a');
                a.href = url; a.download = `etat-opa-${sectionMode}-${new Date().toISOString().slice(0, 10)}.xlsx`; a.click();
                URL.revokeObjectURL(url);
              } catch { alert(isAr ? 'تعذر تحميل الحالة' : "Échec de l'export"); }
            }}
            className="flex items-center gap-2 px-3 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl transition-colors text-sm font-medium"
            title={isAr ? 'تحميل حالة المنظمات (Excel)' : 'Télécharger l\'état des OPA (Excel)'}
          >
            📊 {isAr ? 'الحالة (État)' : 'État OPA'}
          </button>
          {downgradeCount > 0 && (
            <button
              onClick={() => setTab('subscriptions')}
              className="relative flex items-center gap-2 px-3 py-2 bg-emerald-50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-emerald-700 dark:text-emerald-400 rounded-xl transition-colors text-sm font-medium"
              title={isAr ? 'طلبات تخفيض الباقة' : 'Demandes de rétrogradation'}
            >
              <Mail size={16} />
              {isAr ? `${downgradeCount} طلب تخفيض` : `${downgradeCount} demande${downgradeCount > 1 ? 's' : ''} de rétrogradation`}
              <span className="absolute -top-1.5 -end-1.5 w-4 h-4 bg-emerald-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {downgradeCount}
              </span>
            </button>
          )}
          {conversionRequests.length > 0 && (
            <button
              onClick={() => setTab('orgs')}
              className="relative flex items-center gap-2 px-3 py-2 bg-teal-50 dark:bg-teal-900/20 hover:bg-teal-100 dark:hover:bg-teal-900/40 text-teal-700 dark:text-teal-400 rounded-xl transition-colors text-sm font-medium"
            >
              <span>🔄</span>
              {isAr ? `${conversionRequests.length} طلب تحويل تعاونية` : `${conversionRequests.length} demande${conversionRequests.length > 1 ? 's' : ''} de conversion`}
              <span className="absolute -top-1.5 -end-1.5 w-4 h-4 bg-teal-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                {conversionRequests.length}
              </span>
            </button>
          )}
          </div>
        </div>

        {/* Scrollable page content */}
        <main className="flex-1 overflow-y-auto p-6">

          {/* ════════════ DASHBOARD TABS ════════════ */}
          {activeTab === 'assoc-dashboard' && <><NewOrgAlerts isAr={isAr} kind="ASSOC" /><AssocDashboardTab onNavigate={handleSectionNavigate} /></>}
          {activeTab === 'coop-dashboard'  && <><NewOrgAlerts isAr={isAr} kind="COOP" variant="help" /><NewOrgAlerts isAr={isAr} kind="COOP" /><CoopDashboardTab  onNavigate={handleSectionNavigate} /></>}

          {/* ════════════ ORGS TAB ════════════ */}
          {isOrgsTab && (
            <div className="space-y-4">

              {/* ── Conversion requests panel ── */}
              {conversionRequests.length > 0 && (
                <div className="rounded-2xl border-2 border-teal-300 dark:border-teal-700 bg-teal-50 dark:bg-teal-900/10 p-4 space-y-3">
                  <h3 className="font-bold text-teal-800 dark:text-teal-200 flex items-center gap-2">
                    <span>🔄</span>
                    {isAr ? 'طلبات تحويل الجمعية إلى تعاونية' : "Demandes de conversion association → coopérative"}
                    <span className="text-xs bg-teal-600 text-white px-2 py-0.5 rounded-full">{conversionRequests.length}</span>
                  </h3>
                  <div className="space-y-2">
                    {conversionRequests.map((req: any) => (
                      <div key={req.id} className="bg-white dark:bg-gray-800 rounded-xl p-4 border border-teal-200 dark:border-teal-700 flex items-center gap-4 flex-wrap">
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold text-gray-900 dark:text-white text-sm">{req.nameAr || req.name}</p>
                          <p className="text-xs text-gray-500">{req.email} {req.city ? `· ${req.city}` : ''}</p>
                          {req.coopType && (
                            <p className="text-xs text-teal-600 dark:text-teal-400 mt-0.5">
                              {isAr ? `نوع التعاونية: ${req.coopType}` : `Type: ${req.coopType}`}
                            </p>
                          )}
                          <p className="text-xs text-gray-400 mt-0.5">
                            {isAr ? 'طلب في: ' : 'Demandé le : '}
                            {req.conversionRequestedAt ? new Date(req.conversionRequestedAt).toLocaleDateString(isAr ? 'ar-MA' : 'fr-FR') : '—'}
                          </p>
                        </div>
                        <div className="flex gap-2 flex-shrink-0">
                          <button
                            onClick={() => handleApproveConversion(req.id)}
                            disabled={conversionLoading}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
                          >
                            ✓ {isAr ? 'موافقة' : 'Approuver'}
                          </button>
                          <button
                            onClick={() => handleRejectConversion(req.id)}
                            disabled={conversionLoading}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-red-100 hover:bg-red-200 dark:bg-red-900/30 dark:hover:bg-red-900/50 text-red-700 dark:text-red-400 text-xs font-semibold rounded-lg transition-colors"
                          >
                            ✕ {isAr ? 'رفض' : 'Rejeter'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                  {orgConversionFilter === 'coop' ? (isAr ? 'التعاونيات' : 'Coopératives') : orgConversionFilter === 'assoc' ? (isAr ? 'الجمعيات' : 'Associations') : (isAr ? 'المنظمات' : 'Organisations')} <span className="text-sm font-normal text-gray-400">({orgsTotal})</span>
                </h2>
                {orgConversionFilter === 'coop' && (
                  <div className="flex gap-1 bg-gray-100 dark:bg-gray-800 rounded-lg p-1">
                    {([['', isAr ? 'الكل' : 'Toutes'], ['active', isAr ? 'مفعّلة' : 'Activées'], ['pending', isAr ? 'في انتظار التفعيل' : 'En attente d’activation']] as const).map(([k, label]) => (
                      <button key={k} onClick={() => { setCoopState(k); setOrgsPage(1); }}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium ${coopState === k ? 'bg-white dark:bg-gray-700 shadow-sm text-teal-700' : 'text-gray-500'}`}>{label}</button>
                    ))}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  {/* Search */}
                  <div className="relative">
                    <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={orgSearch}
                      onChange={e => { setOrgSearch(e.target.value); setOrgsPage(1); }}
                      placeholder={isAr ? 'بحث...' : 'Rechercher...'}
                      className="ps-8 pe-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 w-48 focus:ring-2 focus:ring-indigo-500 outline-none"
                    />
                  </div>
                  {/* Type filter */}
                  <select
                    value={orgTypeFilter}
                    onChange={e => { setOrgTypeFilter(e.target.value); setOrgsPage(1); }}
                    className="py-2 ps-3 pe-8 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="">{isAr ? 'جميع الأنواع' : 'Tous les types'}</option>
                    {ASSOC_TYPES.map(t => <option key={t.key} value={t.key}>{isAr ? t.labelAr : t.labelFr}</option>)}
                  </select>
                  {/* Status filter */}
                  <select
                    value={orgStatusFilter}
                    onChange={e => { setOrgStatusFilter(e.target.value); setOrgsPage(1); }}
                    className="py-2 ps-3 pe-8 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-300 focus:ring-2 focus:ring-indigo-500 outline-none"
                  >
                    <option value="">{isAr ? 'جميع الحالات' : 'Tous les statuts'}</option>
                    {['TRIAL','ACTIVE','EXPIRED','CANCELLED'].map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>

              <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                      <tr>
                        {[
                          isAr ? 'المنظمة' : 'Organisation',
                          isAr ? 'النوع' : 'Type',
                          isAr ? 'الحالة' : 'Statut',
                          isAr ? 'الأعضاء' : 'Membres',
                          isAr ? 'الاشتراك' : 'Abonnement',
                          isAr ? 'الإجراءات' : 'Actions',
                        ].map(h => (
                          <th key={h} className="px-4 py-3 text-start text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                      {orgsLoading ? (
                        <tr><td colSpan={6} className="text-center py-10 text-gray-400">{isAr ? 'جار التحميل...' : 'Chargement...'}</td></tr>
                      ) : orgs.length === 0 ? (
                        <tr><td colSpan={6} className="text-center py-10 text-gray-400">{isAr ? 'لا توجد منظمات' : 'Aucune organisation'}</td></tr>
                      ) : orgs.map(org => (
                        <tr key={org.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-medium text-gray-900 dark:text-white">{org.name}</div>
                            <div className="text-xs text-gray-400">{org.email}</div>
                          </td>
                          <td className="px-4 py-3">
                            <AssocTypeBadge modules={org.modules} isAr={isAr} />
                            {orgConversionFilter === 'coop' && (
                              org.conversionStatus === 'CONVERTED'
                                ? <div className="mt-1 text-[11px] text-teal-700 font-medium">{isAr ? '✓ تعاونية مفعّلة' : '✓ Coopérative activée'}</div>
                                : <div className="mt-1 text-[11px] text-amber-600 font-medium">{isAr ? 'سجّلت كتعاونية — في انتظار التفعيل' : 'Inscrite comme coopérative — à activer'}</div>
                            )}
                          </td>
                          <td className="px-4 py-3"><SubStatusBadge status={org.subscription?.status} isAr={isAr} /></td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{org._count?.members ?? '—'}</td>
                          <td className="px-4 py-3">
                            {org.subscription?.expiresAt
                              ? <span className="text-xs text-gray-400">{formatDate(org.subscription.expiresAt)}</span>
                              : <span className="text-xs text-gray-300">{isAr ? 'لا شيء' : 'Aucun'}</span>
                            }
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button onClick={() => openViewOrg(org.id)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-indigo-600 transition-colors" title={isAr ? 'عرض' : 'Voir'}>
                                <ExternalLink size={14} />
                              </button>
                              <button onClick={() => openEditOrg(org)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-emerald-600 transition-colors" title={isAr ? 'تعديل' : 'Modifier'}>
                                <Pencil size={14} />
                              </button>
                              <button onClick={() => setDeletingOrgId(org.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-600 transition-colors" title={isAr ? 'حذف' : 'Supprimer'}>
                                <Trash2 size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {orgPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-gray-700">
                    <span className="text-xs text-gray-500">{isAr ? 'صفحة' : 'Page'} {orgsPage} {isAr ? 'من' : 'sur'} {orgPages}</span>
                    <div className="flex gap-2">
                      <button onClick={() => setOrgsPage(p => Math.max(1, p - 1))} disabled={orgsPage === 1} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30">
                        {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                      </button>
                      <button onClick={() => setOrgsPage(p => Math.min(orgPages, p + 1))} disabled={orgsPage === orgPages} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30">
                        {isAr ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════════ SUBSCRIPTIONS TAB ════════════ */}
          {activeTab === 'subscriptions' && <SubscriptionsTab section={sectionMode} />}

          {/* ════════════ PAYMENTS TAB ════════════ */}
          {activeTab === 'payments' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                  {isAr ? 'المدفوعات' : 'Paiements'} <span className="text-sm font-normal text-gray-400">({paymentsTotal})</span>
                </h2>
                <button onClick={() => setShowPaymentForm(true)} className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition-colors">
                  <Plus size={15} /> {isAr ? 'تسجيل دفعة' : 'Enregistrer un paiement'}
                </button>
              </div>

              <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                      <tr>
                        {[isAr?'المنظمة':'Organisation', isAr?'المبلغ':'Montant', isAr?'طريقة الدفع':'Méthode', isAr?'المرجع':'Référence', isAr?'التاريخ':'Date', isAr?'الوصل':'Reçu', ''].map(h => (
                          <th key={h} className="px-4 py-3 text-start text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                      {paymentsLoading ? (
                        <tr><td colSpan={7} className="text-center py-10 text-gray-400">{isAr ? 'جار التحميل...' : 'Chargement...'}</td></tr>
                      ) : payments.length === 0 ? (
                        <tr><td colSpan={7} className="text-center py-10 text-gray-400">{isAr ? 'لا توجد مدفوعات' : 'Aucun paiement'}</td></tr>
                      ) : payments.map(p => (
                        <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                          <td className="px-4 py-3 font-medium text-gray-900 dark:text-white">{p.organization?.name}</td>
                          <td className="px-4 py-3 text-emerald-600 dark:text-emerald-400 font-semibold">+{p.amount.toLocaleString()} MAD</td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300">{p.method}</td>
                          <td className="px-4 py-3 text-gray-400 font-mono text-xs">{p.reference || '—'}</td>
                          <td className="px-4 py-3 text-gray-400 text-xs">{formatDate(p.paidAt)}</td>
                          <td className="px-4 py-3">
                            {p.receiptUrl
                              ? <a href={p.receiptUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-indigo-600 dark:text-indigo-400 hover:underline"><FileText size={12} /> {isAr ? 'عرض' : 'Voir'}</a>
                              : <span className="text-xs text-gray-300">—</span>
                            }
                          </td>
                          <td className="px-4 py-3">
                            <button onClick={() => setDeletingPaymentId(p.id)} className="p-1.5 rounded-lg hover:bg-red-50 dark:hover:bg-red-900/20 text-gray-400 hover:text-red-600 transition-colors">
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {payPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200 dark:border-gray-700">
                    <span className="text-xs text-gray-500">{isAr ? 'صفحة' : 'Page'} {paymentsPage} {isAr ? 'من' : 'sur'} {payPages}</span>
                    <div className="flex gap-2">
                      <button onClick={() => setPaymentsPage(p => Math.max(1, p - 1))} disabled={paymentsPage === 1} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30">
                        {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
                      </button>
                      <button onClick={() => setPaymentsPage(p => Math.min(payPages, p + 1))} disabled={paymentsPage === payPages} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-30">
                        {isAr ? <ChevronLeft size={16} /> : <ChevronRight size={16} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════════════ USERS TAB ════════════ */}
          {activeTab === 'users' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">
                  {sectionMode === 'coop'
                    ? (isAr ? 'مستخدمو التعاونيات' : 'Utilisateurs Coopératives')
                    : (isAr ? 'مستخدمو الجمعيات' : 'Utilisateurs Associations')}
                  {' '}<span className="text-sm font-normal text-gray-400">({usersTotal})</span>
                </h2>
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <Search size={14} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input value={userSearch} onChange={e => setUserSearch(e.target.value)} placeholder={isAr ? 'بحث...' : 'Rechercher...'} className="ps-8 pe-3 py-2 text-sm rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-gray-900 dark:text-gray-100 w-48 focus:ring-2 focus:ring-indigo-500 outline-none" />
                  </div>
                  <button onClick={() => { setShowCreateUser(true); setCreateUserError(''); }}
                    className="flex items-center gap-1.5 px-3 py-2 bg-indigo-600 text-white text-sm font-semibold rounded-lg hover:bg-indigo-700 transition-colors">
                    <Plus size={14} /> {isAr ? 'مستخدم جديد' : 'Nouvel utilisateur'}
                  </button>
                </div>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 shadow-sm overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 dark:bg-gray-900/50 border-b border-gray-200 dark:border-gray-700">
                      <tr>
                        {[isAr?'المستخدم':'Utilisateur', isAr?'المنظمة':'Organisation', isAr?'الدور':'Rôle', isAr?'الحالة':'Statut', isAr?'الإجراءات':'Actions'].map(h => (
                          <th key={h} className="px-4 py-3 text-start text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 dark:divide-gray-700">
                      {usersLoading ? (
                        <tr><td colSpan={5} className="text-center py-10 text-gray-400">{isAr ? 'جار التحميل...' : 'Chargement...'}</td></tr>
                      ) : users.map(user => (
                        <tr key={user.id} className="hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors">
                          <td className="px-4 py-3">
                            <div className="font-medium text-gray-900 dark:text-white">{user.name}</div>
                            <div className="text-xs text-gray-400">{user.email}</div>
                          </td>
                          <td className="px-4 py-3 text-gray-600 dark:text-gray-300 text-sm">{user.organization?.name || '—'}</td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-700 dark:bg-indigo-900/30 dark:text-indigo-400">{user.role}</span>
                          </td>
                          <td className="px-4 py-3">
                            <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${user.isActive ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' : 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'}`}>
                              {user.isActive ? (isAr ? 'نشط' : 'Actif') : (isAr ? 'غير نشط' : 'Inactif')}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5">
                              <button onClick={() => toggleUserActive(user.id)} className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-400 hover:text-emerald-600 transition-colors">
                                {user.isActive ? <ToggleRight size={16} className="text-emerald-500" /> : <ToggleLeft size={16} />}
                              </button>
                              <button onClick={() => resetPassword(user.id)} className="p-1.5 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-900/20 text-gray-400 hover:text-amber-600 transition-colors">
                                <KeyRound size={14} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ════════════ NEW FEATURE TABS ════════════ */}
          {activeTab === 'packs'        && <PacksTab section={sectionMode} />}
          {activeTab === 'analytics'    && <AnalyticsTab />}
          {activeTab === 'usage'        && <FeatureUsageTab />}
          {activeTab === 'marketing'    && <MarketingTab />}
          {activeTab === 'automation'   && <AutomationTab />}
          {activeTab === 'promos'       && <PromoCodesTab />}
          {activeTab === 'insights'     && <AIInsightsTab />}
          {activeTab === 'settings'     && <SettingsTab />}

        </main>
      </div>

      {/* ════════════ MODALS ════════════ */}

      {/* Create User Modal */}
      {showCreateUser && (
        <Modal isOpen onClose={() => setShowCreateUser(false)} title={isAr ? '+ مستخدم جديد' : 'Nouvel utilisateur'}>
          <div className="space-y-3">
            <div>
              <label className={lbl}>{isAr ? 'الاسم الكامل' : 'Nom complet'}</label>
              <input value={createUserForm.name} onChange={e => setCreateUserForm(f => ({ ...f, name: e.target.value }))} className={inp} />
            </div>
            <div>
              <label className={lbl}>Email</label>
              <input type="email" value={createUserForm.email} onChange={e => setCreateUserForm(f => ({ ...f, email: e.target.value }))} className={inp} />
            </div>
            <div>
              <label className={lbl}>{isAr ? 'كلمة السر الأولية' : 'Mot de passe initial'}</label>
              <input type="text" value={createUserForm.password} onChange={e => setCreateUserForm(f => ({ ...f, password: e.target.value }))} className={inp} placeholder="Min. 8 caractères" />
            </div>
            <div>
              <label className={lbl}>{isAr ? 'الدور' : 'Rôle'}</label>
              <select value={createUserForm.role} onChange={e => setCreateUserForm(f => ({ ...f, role: e.target.value }))} className={inp}>
                <option value="ADMIN">Admin</option>
              </select>
            </div>
            {createUserError && <p className="text-xs text-red-500 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">{createUserError}</p>}
            <div className="flex gap-2 pt-2">
              <button onClick={() => setShowCreateUser(false)} className="flex-1 py-2 border border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300 rounded-lg text-sm font-medium hover:bg-gray-50 dark:hover:bg-gray-700">
                {isAr ? 'إلغاء' : 'Annuler'}
              </button>
              <button onClick={handleCreateUser} disabled={createUserSaving || !createUserForm.name || !createUserForm.email || !createUserForm.password}
                className="flex-1 py-2 bg-indigo-600 text-white rounded-lg text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50 transition-colors">
                {createUserSaving ? '...' : (isAr ? 'إنشاء الحساب' : 'Créer le compte')}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* View Org Modal */}
      {viewingOrg && (
        <Modal isOpen={!!viewingOrg} onClose={() => setViewingOrg(null)} title={viewingOrg.name} size="lg">
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-4">
              <div><span className="text-gray-400">{isAr ? 'البريد' : 'Email'}</span><p className="font-medium text-gray-900 dark:text-white mt-0.5">{viewingOrg.email}</p></div>
              <div><span className="text-gray-400">{isAr ? 'الهاتف' : 'Tél.'}</span><p className="font-medium text-gray-900 dark:text-white mt-0.5">{viewingOrg.phone || '—'}</p></div>
              <div><span className="text-gray-400">{isAr ? 'المدينة' : 'Ville'}</span><p className="font-medium text-gray-900 dark:text-white mt-0.5">{viewingOrg.city || '—'}</p></div>
              <div><span className="text-gray-400">{isAr ? 'الجهة' : 'Région'}</span><p className="font-medium text-gray-900 dark:text-white mt-0.5">{viewingOrg.region || '—'}</p></div>
              <div><span className="text-gray-400">{isAr ? 'النوع' : 'Type'}</span><div className="mt-0.5"><AssocTypeBadge modules={viewingOrg.modules} isAr={isAr} /></div></div>
              <div><span className="text-gray-400">{isAr ? 'الاشتراك' : 'Abonnement'}</span><div className="mt-0.5"><SubStatusBadge status={viewingOrg.subscription?.status} isAr={isAr} /></div></div>
            </div>
            <div className="grid grid-cols-4 gap-3 pt-2 border-t border-gray-100 dark:border-gray-700">
              {[
                { label: isAr ? 'أعضاء' : 'Membres', val: viewingOrg._count?.members },
                { label: isAr ? 'اجتماعات' : 'Réunions', val: viewingOrg._count?.meetings },
                { label: isAr ? 'مشاريع' : 'Projets', val: viewingOrg._count?.projects },
                { label: isAr ? 'معاملات' : 'Transactions', val: viewingOrg._count?.transactions },
              ].map(s => (
                <div key={s.label} className="text-center p-3 bg-gray-50 dark:bg-gray-700/30 rounded-xl">
                  <div className="text-xl font-bold text-gray-900 dark:text-white">{s.val ?? 0}</div>
                  <div className="text-xs text-gray-400">{s.label}</div>
                </div>
              ))}
            </div>
            {viewingOrg.payments?.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">{isAr ? 'آخر المدفوعات' : 'Derniers paiements'}</p>
                <div className="space-y-1">
                  {viewingOrg.payments.slice(0, 3).map((p: any) => (
                    <div key={p.id} className="flex justify-between text-xs py-1 border-b border-gray-100 dark:border-gray-700">
                      <span className="text-gray-500">{formatDate(p.paidAt)}</span>
                      <span className="font-semibold text-emerald-600">+{p.amount} MAD</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}

      {/* Edit Subscription Modal */}
      {editingOrg && (
        <Modal isOpen={!!editingOrg} onClose={() => setEditingOrg(null)} title={isAr ? `تعديل اشتراك: ${editingOrg.name}` : `Modifier abonnement : ${editingOrg.name}`}>
          <div className="space-y-4">
            <div>
              <label className={lbl}>{isAr ? 'نوع الجمعية (اختيار متعدد)' : 'Type d\'association (multi-sélection)'}</label>
              <div className="grid grid-cols-2 gap-2 mt-1">
                {ASSOC_TYPES.filter(t => t.key !== 'PRODUCTIVE_WATER').map(t => {
                  const active = editForm.assocTypes.includes(t.key);
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => toggleAssocType(t.key)}
                      className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border-2 text-sm font-medium transition-all text-right ${
                        active
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300'
                          : 'border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-gray-300 dark:hover:border-gray-600'
                      }`}
                    >
                      <span className={`w-4 h-4 rounded border-2 flex-shrink-0 flex items-center justify-center text-xs ${
                        active ? 'bg-indigo-500 border-indigo-500 text-white' : 'border-gray-300 dark:border-gray-600'
                      }`}>
                        {active && '✓'}
                      </span>
                      <span className="flex items-center gap-1.5">{t.icon} {isAr ? t.labelAr : t.labelFr}</span>
                    </button>
                  );
                })}
              </div>
              {editForm.assocTypes.length > 1 && (
                <p className="text-xs text-indigo-600 dark:text-indigo-400 mt-2 flex items-center gap-1">
                  ✓ {editForm.assocTypes.filter(t => t !== 'REGULAR').join(' + ')}
                </p>
              )}
            </div>
            <div>
              <label className={lbl}>{isAr ? 'الحالة' : 'Statut'}</label>
              <select className={inp} value={editForm.status} onChange={e => setEditForm(f => ({ ...f, status: e.target.value }))}>
                {['TRIAL','ACTIVE','EXPIRED','CANCELLED'].map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
            <div>
              <label className={lbl}>{isAr ? 'تاريخ الانتهاء' : 'Date d\'expiration'}</label>
              <input type="date" className={inp} value={editForm.expiresAt} onChange={e => setEditForm(f => ({ ...f, expiresAt: e.target.value }))} />
            </div>
          </div>

          {/* Cooperative toggle */}
          <div className="mt-4 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-900/10 p-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-teal-800 dark:text-teal-200">🌱 {isAr ? 'وضع التعاونية' : 'Mode Coopérative'}</p>
                <p className="text-xs text-teal-600 dark:text-teal-400 mt-0.5">
                  {editingOrg?.conversionStatus === 'CONVERTED'
                    ? (isAr ? 'هذا الحساب مُفعَّل كتعاونية ✓' : 'Ce compte est activé en coopérative ✓')
                    : (isAr ? 'تفعيل الحساب كتعاونية مباشرة' : 'Activer ce compte comme coopérative')}
                </p>
              </div>
              {editingOrg?.conversionStatus === 'CONVERTED' ? (
                <button
                  onClick={() => handleDeactivateCoop(editingOrg.id)}
                  className="px-3 py-1.5 text-xs font-medium bg-red-100 text-red-700 hover:bg-red-200 rounded-lg transition-colors"
                >
                  {isAr ? 'إلغاء التفعيل' : 'Désactiver'}
                </button>
              ) : (
                <button
                  onClick={() => handleActivateCoop(editingOrg.id)}
                  className="px-3 py-1.5 text-xs font-medium bg-teal-600 text-white hover:bg-teal-700 rounded-lg transition-colors"
                >
                  {isAr ? '🌱 تفعيل كتعاونية' : '🌱 Activer coop'}
                </button>
              )}
            </div>
          </div>

          <div className="flex justify-end gap-3 mt-6">
            <button onClick={() => setEditingOrg(null)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors">{isAr ? 'إلغاء' : 'Annuler'}</button>
            <button onClick={saveEditOrg} disabled={editSaving} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors">
              {editSaving ? (isAr ? 'جار الحفظ...' : 'Enregistrement...') : (isAr ? 'حفظ' : 'Enregistrer')}
            </button>
          </div>
        </Modal>
      )}

      {/* Create Payment Modal */}
      <Modal isOpen={showPaymentForm} onClose={() => setShowPaymentForm(false)} title={isAr ? 'تسجيل دفعة' : 'Enregistrer un paiement'}>
        <div className="space-y-4">
          <div>
            <label className={lbl}>{isAr ? 'المنظمة' : 'Organisation'} *</label>
            {payOrg ? (
              <div className="flex items-center justify-between rounded-lg border border-indigo-200 bg-indigo-50 dark:bg-indigo-900/20 px-3 py-2 text-sm">
                <span className="font-medium text-gray-900 dark:text-white">{payOrg.name} <span className="text-xs text-gray-500">{payOrg.email}</span></span>
                <button onClick={() => { setPayOrg(null); setPayOrgQuery(''); setPaymentForm(f => ({ ...f, organizationId: '', amount: '' })); }} className="text-xs text-indigo-600 hover:underline">{isAr ? 'تغيير' : 'Changer'}</button>
              </div>
            ) : (
              <div className="relative">
                <input className={inp} value={payOrgQuery} onChange={e => setPayOrgQuery(e.target.value)} placeholder={isAr ? 'ابحث بالاسم أو البريد...' : 'Rechercher par nom ou email...'} />
                {payOrgOptions.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-lg max-h-60 overflow-auto">
                    {payOrgOptions.map((o) => (
                      <button key={o.id} onClick={() => { setPayOrg(o); setPaymentForm(f => ({ ...f, organizationId: o.id })); }}
                        className="block w-full text-start px-3 py-2 text-sm hover:bg-gray-50 dark:hover:bg-gray-700">
                        <span className="font-medium text-gray-900 dark:text-white">{o.name}</span> <span className="text-xs text-gray-500">{o.email}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {payOrg && billingOptions(payOrg).length > 0 && (
            <div>
              <label className={lbl}>{isAr ? 'الصيغة' : 'Formule'}</label>
              <div className="grid grid-cols-2 gap-2">
                {billingOptions(payOrg).map((b) => (
                  <button key={b.label} type="button" onClick={() => setPaymentForm(f => ({ ...f, amount: String(b.amount), note: f.note || b.label }))}
                    className={`rounded-lg border px-3 py-2 text-start text-xs ${String(b.amount) === paymentForm.amount ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30' : 'border-gray-200 dark:border-gray-700'}`}>
                    <div className="text-gray-600 dark:text-gray-300">{b.label}</div>
                    <div className="font-bold text-gray-900 dark:text-white">{b.amount} MAD</div>
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-gray-400 mt-1">{isAr ? 'يمكن تعديل المبلغ يدوياً إن كان هناك تخفيض. عمولة الشريك تُحسب على المبلغ المسجل.' : 'Le montant reste modifiable (remise). La commission partenaire est calculée sur le montant enregistré.'}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={lbl}>{isAr ? 'المبلغ (MAD)' : 'Montant (MAD)'} *</label>
              <input type="number" className={inp} value={paymentForm.amount} onChange={e => setPaymentForm(f => ({ ...f, amount: e.target.value }))} />
            </div>
            <div>
              <label className={lbl}>{isAr ? 'الطريقة' : 'Méthode'}</label>
              <select className={inp} value={paymentForm.method} onChange={e => setPaymentForm(f => ({ ...f, method: e.target.value }))}>
                {['CASH','BANK_TRANSFER','CHEQUE','CARD'].map(m => <option key={m} value={m}>{m}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className={lbl}>{isAr ? 'المرجع' : 'Référence'}</label>
            <input className={inp} value={paymentForm.reference} onChange={e => setPaymentForm(f => ({ ...f, reference: e.target.value }))} />
          </div>
          <div>
            <label className={lbl}>{isAr ? 'ملاحظة' : 'Note'}</label>
            <input className={inp} value={paymentForm.note} onChange={e => setPaymentForm(f => ({ ...f, note: e.target.value }))} />
          </div>
          <div>
            <label className={lbl}>{isAr ? 'التاريخ' : 'Date'}</label>
            <input type="date" className={inp} value={paymentForm.paidAt} onChange={e => setPaymentForm(f => ({ ...f, paidAt: e.target.value }))} />
          </div>
          <div>
            <label className={lbl}>{isAr ? 'الوصل (اختياري)' : 'Reçu (optionnel)'}</label>
            <input type="file" accept="image/*,application/pdf" onChange={e => setPaymentFile(e.target.files?.[0] || null)} className="text-sm text-gray-600 dark:text-gray-300" />
          </div>
        </div>
        <div className="flex justify-end gap-3 mt-6">
          <button onClick={() => setShowPaymentForm(false)} className="px-4 py-2 text-sm text-gray-500 hover:text-gray-900 dark:hover:text-white transition-colors">{isAr ? 'إلغاء' : 'Annuler'}</button>
          <button onClick={submitPayment} disabled={paymentSaving || !paymentForm.organizationId || !paymentForm.amount} className="px-6 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium transition-colors">
            {paymentSaving ? '...' : (isAr ? 'تسجيل' : 'Enregistrer')}
          </button>
        </div>
      </Modal>

      {/* Reset Password Result */}
      {resetResult && (
        <Modal isOpen={!!resetResult} onClose={() => setResetResult(null)} title={isAr ? 'كلمة المرور المؤقتة' : 'Mot de passe temporaire'}>
          <div className="space-y-3 text-center">
            <p className="text-sm text-gray-500">{resetResult.name} — {resetResult.email}</p>
            <div className="flex items-center justify-center gap-3 bg-gray-50 dark:bg-gray-900/50 rounded-xl px-6 py-4">
              <span className="font-mono text-xl font-bold text-indigo-600 dark:text-indigo-400 tracking-widest">{resetResult.tempPassword}</span>
              <button onClick={copyPw} className="p-2 rounded-lg hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors">
                {copiedPw ? <Check size={16} className="text-emerald-500" /> : <Copy size={16} className="text-gray-400" />}
              </button>
            </div>
            <p className="text-xs text-amber-600 dark:text-amber-400">{isAr ? 'احتفظ بهذه الكلمة. لن تظهر مرة أخرى.' : 'Conservez ce mot de passe. Il ne sera plus affiché.'}</p>
          </div>
        </Modal>
      )}

      {/* Confirm Dialogs */}
      <ConfirmDialog
        isOpen={!!deletingOrgId}
        onClose={() => { setDeletingOrgId(null); setDeleteError(''); }}
        onConfirm={deleteOrg}
        title={isAr ? 'حذف المنظمة؟' : 'Supprimer l\'organisation ?'}
        message={deleteError || (isAr ? 'ستُحذف جميع البيانات المرتبطة. هذا الإجراء لا يمكن التراجع عنه.' : 'Toutes les données associées seront supprimées. Cette action est irréversible.')}
        variant="danger"
        loading={deleteLoading}
      />
      <ConfirmDialog isOpen={!!deletingPaymentId} onClose={() => setDeletingPaymentId(null)} onConfirm={deletePayment} title={isAr ? 'حذف هذه الدفعة؟' : 'Supprimer ce paiement ?'} message={isAr ? 'هذا الإجراء لا يمكن التراجع عنه.' : 'Cette action est irréversible.'} variant="danger" />
    </div>
  );
};

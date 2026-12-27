import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft, Plus, Trash2, MapPin, Calendar, CheckCircle2,
  Clock, AlertCircle, Circle, Pencil, Sparkles, FileDown, ChevronRight,
  FileText, Save, Loader2,
} from 'lucide-react';
import { projectsApi, fundingApi, requestsApi, documentsApi, milestonesApi, technicalCardApi, coopApi, coopProjectTools } from '../../lib/api';
import { useLanguage } from '../../contexts/LanguageContext';
import { useToast } from '../../hooks/useToast';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { formatCurrency, formatDate, downloadBlob } from '../../lib/utils';
import { notifyError } from '../../lib/notify';

const FUNDING_SOURCES = ['COMMUNE', 'DONOR', 'INTERNAL', 'GRANT', 'OTHER'];

const MS_STATUS_CONFIG: Record<string, { color: string; bg: string; icon: React.ReactNode; label: { fr: string; ar: string } }> = {
  PENDING:     { color: 'text-gray-400',    bg: 'bg-gray-100 dark:bg-gray-800',      icon: <Circle size={14} />,       label: { fr: 'En attente', ar: 'قيد الانتظار' } },
  IN_PROGRESS: { color: 'text-blue-500',    bg: 'bg-blue-50 dark:bg-blue-900/20',    icon: <Clock size={14} />,        label: { fr: 'En cours',   ar: 'جاري' } },
  COMPLETED:   { color: 'text-emerald-500', bg: 'bg-emerald-50 dark:bg-emerald-900/20', icon: <CheckCircle2 size={14} />, label: { fr: 'Réalisé',   ar: 'منجز' } },
  DELAYED:     { color: 'text-red-500',     bg: 'bg-red-50 dark:bg-red-900/20',      icon: <AlertCircle size={14} />,  label: { fr: 'Retardé',   ar: 'متأخر' } },
};

// The cooperative project page reuses this one with its own header, details and technical card.
interface CoopParts { header: React.ReactNode; details: React.ReactNode; technicalCard: React.ReactNode; version: number; onChange: () => void; }

export const ProjectDetailPage: React.FC<{ coop?: CoopParts }> = ({ coop }) => {
  const { id } = useParams<{ id: string }>();
  const { t, lang } = useLanguage();
  const { toast } = useToast();

  const msApi = coop ? coopProjectTools.milestones : milestonesApi;
  const moneyApi = coop ? coopProjectTools.funding : { ...fundingApi, deleteEntry: (_projectId: string, entryId: string) => fundingApi.deleteEntry(entryId) };

  const [project, setProject] = useState<any>(null);
  const [funding, setFunding] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [milestones, setMilestones] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState('avancement');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Modal states
  const [showFundingModal, setShowFundingModal] = useState(false);
  const [showBudgetModal, setShowBudgetModal] = useState(false);
  const [showMilestoneModal, setShowMilestoneModal] = useState(false);
  const [editingMilestone, setEditingMilestone] = useState<any>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'funding' | 'milestone'; id: string } | null>(null);

  // Forms
  const [fundingForm, setFundingForm] = useState({ source: 'COMMUNE', amount: '', donor: '', notes: '' });
  const [budgetForm, setBudgetForm] = useState({ totalBudget: '' });
  const [msForm, setMsForm] = useState({ title: '', description: '', plannedDate: '', actualDate: '', status: 'PENDING' });

  // Technical card
  const [tc, setTc] = useState<any>({});
  const [tcSaving, setTcSaving]         = useState(false);
  const [tcExporting, setTcExporting]   = useState(false);
  const [tcSaved, setTcSaved]           = useState(false);

  const load = async () => {
    if (!id) return;
    try {
      const [p, f, r, d, m, tcRes] = await Promise.allSettled([
        coop ? coopApi.getCoopProject(id) : projectsApi.getById(id),
        moneyApi.get(id),
        requestsApi.getAll(),
        documentsApi.getAll({ projectId: id }),
        msApi.getAll(id),
        coop ? Promise.reject() : technicalCardApi.get(id), // the cooperative page loads its own card
      ]);
      if (p.status === 'fulfilled') setProject(p.value.data);
      if (f.status === 'fulfilled') setFunding(f.value.data);
      if (r.status === 'fulfilled') setRequests(r.value.data.filter((req: any) => req.projectId === id));
      if (d.status === 'fulfilled') setDocuments(d.value.data);
      if (m.status === 'fulfilled') setMilestones(m.value.data);
      if (tcRes.status === 'fulfilled') setTc(tcRes.value.data.technicalCard || {});
    } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [id, coop?.version]);

  // ── Funding handlers ─────────────────────────────────────────────────────
  const handleAddFunding = async () => {
    if (!id || !fundingForm.amount) return;
    setSaving(true); setSaveError(null);
    try {
      await moneyApi.addEntry(id, fundingForm);
      setShowFundingModal(false);
      setFundingForm({ source: 'COMMUNE', amount: '', donor: '', notes: '' });
      load();
    } catch (err: any) { setSaveError(err?.response?.data?.message || 'Erreur'); }
    finally { setSaving(false); }
  };

  const handleUpdateBudget = async () => {
    if (!id || !budgetForm.totalBudget) return;
    setSaving(true); setSaveError(null);
    try {
      await moneyApi.updateBudget(id, parseFloat(budgetForm.totalBudget));
      setShowBudgetModal(false); load(); coop?.onChange();
    } catch (err: any) { setSaveError(err?.response?.data?.message || 'Erreur'); }
    finally { setSaving(false); }
  };

  // ── Requests and documents (cooperatives) ────────────────────────────────
  const [requestForm, setRequestForm] = useState({ title: '', type: 'COMMUNE' });
  const attach = async (action: () => Promise<unknown>) => {
    setSaving(true);
    try { await action(); await load(); return true; }
    catch (e) { notifyError(e); return false; }
    finally { setSaving(false); }
  };
  const handleAddRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await attach(() => requestsApi.create({ ...requestForm, projectId: id }))) setRequestForm({ title: '', type: 'COMMUNE' });
  };
  const handleRequestStatus = (requestId: string, status: string) => attach(() => requestsApi.update(requestId, { status }));
  const handleAddDocument = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) attach(() => documentsApi.upload(file, { title: file.name, projectId: id }));
  };
  const handleDownload = async (doc: any) => {
    try { downloadBlob(new Blob([(await documentsApi.download(doc.id)).data]), doc.filename || doc.title); }
    catch (e) { notifyError(e); }
  };

  // ── Milestone handlers ────────────────────────────────────────────────────
  const openMilestoneModal = (ms?: any) => {
    if (ms) {
      setEditingMilestone(ms);
      setMsForm({
        title: ms.title,
        description: ms.description || '',
        plannedDate: ms.plannedDate ? ms.plannedDate.split('T')[0] : '',
        actualDate: ms.actualDate ? ms.actualDate.split('T')[0] : '',
        status: ms.status,
      });
    } else {
      setEditingMilestone(null);
      setMsForm({ title: '', description: '', plannedDate: '', actualDate: '', status: 'PENDING' });
    }
    setShowMilestoneModal(true);
  };

  const handleSaveMilestone = async () => {
    if (!id || !msForm.title) return;
    setSaving(true);
    try {
      if (editingMilestone) {
        await msApi.update(id, editingMilestone.id, msForm);
      } else {
        await msApi.create(id, msForm);
      }
      setShowMilestoneModal(false);
      load();
    } catch (err: any) { toast({ type: 'error', message: err?.response?.data?.message || 'Erreur' }); }
    finally { setSaving(false); }
  };

  const handleGeneratePlan = async () => {
    if (!id) return;
    const confirmed = window.confirm(
      lang === 'ar'
        ? 'سيتم حذف المراحل الحالية وإنشاء خطة جديدة تلقائياً. هل تريد المتابعة؟'
        : 'Cela va remplacer les jalons existants par un plan généré automatiquement. Continuer ?'
    );
    if (!confirmed) return;
    setGenerating(true);
    try {
      const res = await msApi.generatePlan(id);
      setMilestones(res.data);
    } catch { toast({ type: 'error', message: lang === 'ar' ? 'خطأ في توليد الخطة' : 'Erreur lors de la génération' }); }
    finally { setGenerating(false); }
  };

  const handleExportReport = async () => {
    if (!id) return;
    setExporting(true);
    try {
      const res = await msApi.exportReport(id, lang);
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `rapport-projet-${id}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { toast({ type: 'error', message: lang === 'ar' ? 'خطأ في تصدير التقرير' : 'Erreur export PDF' }); }
    finally { setExporting(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !id) return;
    setDeleting(true);
    try {
      if (deleteTarget.type === 'funding') await moneyApi.deleteEntry(id, deleteTarget.id);
      else await msApi.delete(id, deleteTarget.id);
      setDeleteTarget(null);
      load();
    } catch (e) { notifyError(e); } finally { setDeleting(false); }
  };

  const handleStatusChange = async (status: string) => {
    if (!id) return;
    try {
      await (coop ? coopApi.updateCoopProject(id, { status }) : projectsApi.update(id, { status }));
      load(); coop?.onChange();
    } catch (e) { notifyError(e); }
  };

  const handleMilestoneStatusCycle = async (ms: any) => {
    if (!id) return;
    const next: Record<string, string> = { PENDING: 'IN_PROGRESS', IN_PROGRESS: 'COMPLETED', COMPLETED: 'PENDING', DELAYED: 'IN_PROGRESS' };
    const actualDate = next[ms.status] === 'COMPLETED' ? new Date().toISOString().split('T')[0] : ms.actualDate?.split('T')[0] || '';
    await msApi.update(id, ms.id, { status: next[ms.status], actualDate });
    load();
  };

  if (loading) return <div className="flex justify-center py-16"><div className="w-10 h-10 border-4 border-primary-600 border-t-transparent rounded-full animate-spin" /></div>;
  if (!project) return <div className="text-center py-16 text-gray-500">{t('common.noData')}</div>;

  const funded = funding?.fundedAmount || 0;
  const total = funding?.totalBudget || (coop && project.budget) || 0;
  const pct = total > 0 ? Math.min(100, (funded / total) * 100) : 0;
  const completedMs = milestones.filter((m) => m.status === 'COMPLETED').length;
  const msPct = milestones.length > 0 ? Math.round((completedMs / milestones.length) * 100) : 0;

  const statusBadge: Record<string, string> = { PLANNED: 'badge-blue', IN_PROGRESS: 'badge-yellow', COMPLETED: 'badge-green', CANCELLED: 'badge-red' };

  const handleSaveTc = async () => {
    if (!id) return;
    setTcSaving(true);
    try {
      await technicalCardApi.save(id, tc);
      setTcSaved(true);
      setTimeout(() => setTcSaved(false), 2000);
    } catch (e) { notifyError(e); }
    setTcSaving(false);
  };

  const handleExportTcPdf = async () => {
    if (!id) return;
    setTcExporting(true);
    try {
      const res = await technicalCardApi.exportPdf(id);
      downloadBlob(new Blob([res.data], { type: 'application/pdf' }), `bataqa-taniya-${project.title}.pdf`);
    } catch (e) { notifyError(e); }
    setTcExporting(false);
  };

  const handleEtatLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !id) return;
    try {
      const res = await technicalCardApi.uploadLogo(id, file);
      setTc((p: any) => ({ ...p, etatLogoUrl: res.data.url }));
    } catch { toast({ type: 'error', message: lang === 'ar' ? 'فشل رفع الشعار' : 'Échec de l\'upload' }); }
  };

  const TABS = [
    { key: 'avancement',     label: lang === 'ar' ? 'التقدم والمراحل' : 'Avancement' },
    { key: 'details',        label: t('projects.tabs.details') },
    { key: 'funding',        label: t('projects.tabs.funding') },
    { key: 'requests',       label: t('projects.tabs.requests') },
    { key: 'documents',      label: t('projects.tabs.documents') },
    { key: 'technicalCard',  label: lang === 'ar' ? 'البطاقة التقنية' : 'Fiche Technique' },
  ];

  return (
    <div className="space-y-6">
      {coop?.header}
      {/* Back + header */}
      <div>
        {!coop && <Link to="/projects" className="flex items-center gap-2 text-sm text-gray-500 hover:text-primary-600 mb-4">
          <ArrowLeft size={16} />{t('common.back')}
        </Link>}
        <div className={`flex items-start flex-wrap gap-3 ${coop ? 'justify-end' : 'justify-between'}`}>
          {!coop && <div>
            <h2 className="page-title">{project.title}</h2>
            <div className="flex items-center gap-3 mt-1 flex-wrap">
              <span className="badge badge-blue">{t(`projects.types.${project.type}`)}</span>
              <span className={statusBadge[project.status]}>{t(`projects.statuses.${project.status}`)}</span>
              {project.location && <span className="flex items-center gap-1 text-sm text-gray-500"><MapPin size={13} />{project.location}</span>}
              {project.startDate && <span className="flex items-center gap-1 text-sm text-gray-500"><Calendar size={13} />{formatDate(project.startDate, lang)}</span>}
              {project.endDate && <span className="flex items-center gap-1 text-sm text-gray-500"><ChevronRight size={13} />{formatDate(project.endDate, lang)}</span>}
            </div>
          </div>}
          <div className="flex gap-2 flex-wrap">
            <button onClick={handleExportReport} disabled={exporting}
              className="btn-secondary text-sm">
              <FileDown size={15} />{exporting ? '...' : (lang === 'ar' ? 'تصدير التقرير' : 'Rapport PDF')}
            </button>
            {project.status === 'PLANNED' && <button onClick={() => handleStatusChange('IN_PROGRESS')} className="btn-primary text-sm">{lang === 'ar' ? 'بدء المشروع' : 'Démarrer'}</button>}
            {project.status === 'IN_PROGRESS' && <button onClick={() => handleStatusChange('COMPLETED')} className="btn-success text-sm">{lang === 'ar' ? 'إتمام المشروع' : 'Terminer'}</button>}
          </div>
        </div>
      </div>

      {/* Progress overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Milestones progress */}
        <div className="card p-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
              {lang === 'ar' ? 'تقدم المراحل' : 'Avancement des jalons'}
            </span>
            <span className="text-lg font-bold text-primary-600">{msPct}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 mb-2">
            <div className="bg-primary-500 h-3 rounded-full transition-all duration-500" style={{ width: `${msPct}%` }} />
          </div>
          <p className="text-xs text-gray-400">{completedMs} / {milestones.length} {lang === 'ar' ? 'مرحلة منجزة' : 'jalons réalisés'}</p>
        </div>
        {/* Funding progress */}
        <div className="card p-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('projects.funding')}</span>
            <span className="text-lg font-bold text-emerald-600">{pct.toFixed(0)}%</span>
          </div>
          <div className="w-full bg-gray-200 dark:bg-gray-700 rounded-full h-3 mb-2">
            <div className="bg-emerald-500 h-3 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex justify-between text-xs text-gray-400">
            <span>{formatCurrency(funded, lang)}</span>
            <span>{lang === 'ar' ? 'من ' : 'sur '}{formatCurrency(total, lang)}</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700 overflow-x-auto">
        {TABS.map((tab) => (
          <button key={tab.key} onClick={() => setActiveTab(tab.key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors -mb-px whitespace-nowrap ${activeTab === tab.key ? 'border-primary-600 text-primary-600' : 'border-transparent text-gray-500'}`}>
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── AVANCEMENT TAB ────────────────────────────────────────────────── */}
      {activeTab === 'avancement' && (
        <div className="space-y-4">
          {/* Actions */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {lang === 'ar'
                ? 'أضف مراحل يدوياً أو اترك النظام يولّد خطة متكاملة حسب نوع المشروع'
                : 'Ajoutez des jalons manuellement ou laissez le système générer un plan complet selon le type de projet'}
            </p>
            <div className="flex gap-2">
              <button onClick={handleGeneratePlan} disabled={generating}
                className="flex items-center gap-1.5 px-3 py-2 text-sm rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-medium transition-colors disabled:opacity-60">
                <Sparkles size={15} />
                {generating
                  ? (lang === 'ar' ? 'جاري التوليد...' : 'Génération...')
                  : (lang === 'ar' ? 'توليد خطة تلقائية' : 'Générer un plan')}
              </button>
              <button onClick={() => openMilestoneModal()} className="btn-primary text-sm">
                <Plus size={15} />{lang === 'ar' ? 'مرحلة جديدة' : 'Nouveau jalon'}
              </button>
            </div>
          </div>

          {milestones.length === 0 ? (
            <div className="card p-12 text-center">
              <Sparkles size={36} className="text-violet-400 mx-auto mb-3" />
              <p className="font-semibold text-gray-700 dark:text-gray-300 text-lg mb-1">
                {lang === 'ar' ? 'لا توجد مراحل بعد' : 'Aucun jalon défini'}
              </p>
              <p className="text-sm text-gray-400 mb-4">
                {lang === 'ar'
                  ? 'انقر على "توليد خطة تلقائية" لإنشاء مراحل المشروع حسب نوعه ومدته'
                  : 'Cliquez sur "Générer un plan" pour créer automatiquement les jalons selon le type et la durée du projet'}
              </p>
              <div className="flex justify-center gap-3">
                <button onClick={handleGeneratePlan} disabled={generating}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-medium text-sm">
                  <Sparkles size={16} />{lang === 'ar' ? 'توليد خطة تلقائية' : 'Générer un plan automatique'}
                </button>
                <button onClick={() => openMilestoneModal()} className="btn-secondary text-sm">
                  <Plus size={15} />{lang === 'ar' ? 'إضافة يدوية' : 'Ajouter manuellement'}
                </button>
              </div>
            </div>
          ) : (
            <div className="relative">
              {/* Timeline line */}
              <div className="absolute start-[22px] top-0 bottom-0 w-0.5 bg-gradient-to-b from-primary-300 via-primary-200 to-gray-200 dark:from-primary-700 dark:via-primary-800 dark:to-gray-700" />

              <div className="space-y-3">
                {milestones.map((ms, idx) => {
                  const cfg = MS_STATUS_CONFIG[ms.status] || MS_STATUS_CONFIG.PENDING;
                  const isLast = idx === milestones.length - 1;
                  const isOverdue = ms.status !== 'COMPLETED' && ms.plannedDate && new Date(ms.plannedDate) < new Date();
                  return (
                    <div key={ms.id} className="flex gap-4 ps-0">
                      {/* Timeline dot */}
                      <div className="relative z-10 flex-shrink-0">
                        <button
                          onClick={() => handleMilestoneStatusCycle(ms)}
                          title={lang === 'ar' ? 'انقر لتغيير الحالة' : 'Cliquer pour changer le statut'}
                          className={`w-11 h-11 rounded-full border-2 flex items-center justify-center transition-all hover:scale-110 ${
                            ms.status === 'COMPLETED' ? 'bg-emerald-500 border-emerald-600 text-white' :
                            ms.status === 'IN_PROGRESS' ? 'bg-blue-500 border-blue-600 text-white' :
                            ms.status === 'DELAYED' ? 'bg-red-500 border-red-600 text-white' :
                            'bg-white dark:bg-gray-800 border-gray-300 dark:border-gray-600 text-gray-400'
                          }`}>
                          {cfg.icon}
                        </button>
                        <span className="absolute -bottom-1 -end-1 w-4 h-4 rounded-full bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 flex items-center justify-center text-[9px] font-bold text-gray-500">
                          {idx + 1}
                        </span>
                      </div>

                      {/* Card */}
                      <div className={`flex-1 mb-2 rounded-xl border p-4 transition-all ${cfg.bg} ${isOverdue ? 'border-red-300 dark:border-red-700' : 'border-gray-200 dark:border-gray-700'}`}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h4 className="font-semibold text-gray-900 dark:text-white text-sm">{ms.title}</h4>
                              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${cfg.color} bg-white dark:bg-gray-900 border border-current`}>
                                {cfg.label[lang as 'fr' | 'ar'] || cfg.label.fr}
                              </span>
                              {isOverdue && ms.status !== 'COMPLETED' && (
                                <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 font-medium">
                                  {lang === 'ar' ? 'متأخر' : 'En retard'}
                                </span>
                              )}
                            </div>
                            {ms.description && <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{ms.description}</p>}
                            <div className="flex flex-wrap gap-3 mt-2 text-xs text-gray-400">
                              {ms.plannedDate && (
                                <span className="flex items-center gap-1">
                                  <Calendar size={10} className="text-gray-400" />
                                  {lang === 'ar' ? 'مخطط: ' : 'Prévu : '}{formatDate(ms.plannedDate, lang)}
                                </span>
                              )}
                              {ms.actualDate && (
                                <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <CheckCircle2 size={10} />
                                  {lang === 'ar' ? 'فعلي: ' : 'Réalisé : '}{formatDate(ms.actualDate, lang)}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="flex gap-1 flex-shrink-0">
                            <button onClick={() => openMilestoneModal(ms)} className="p-1.5 rounded-lg text-gray-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/20">
                              <Pencil size={13} />
                            </button>
                            <button onClick={() => setDeleteTarget({ type: 'milestone', id: ms.id })} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20">
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Progress summary at bottom */}
              <div className="mt-4 p-4 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center gap-4 flex-wrap">
                {Object.entries(MS_STATUS_CONFIG).map(([status, cfg]) => {
                  const count = milestones.filter((m) => m.status === status).length;
                  return (
                    <div key={status} className="flex items-center gap-1.5 text-sm">
                      <span className={cfg.color}>{cfg.icon}</span>
                      <span className="font-semibold text-gray-900 dark:text-white">{count}</span>
                      <span className="text-gray-500">{cfg.label[lang as 'fr' | 'ar'] || cfg.label.fr}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── DETAILS TAB ───────────────────────────────────────────────────── */}
      {coop && activeTab === 'details' && coop.details}
      {!coop && activeTab === 'details' && (
        <div className="card p-5 space-y-4">
          {project.description && (
            <div>
              <label className="label">{t('projects.description')}</label>
              <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{project.description}</p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div><span className="text-gray-500">{t('projects.type')}:</span> <strong>{t(`projects.types.${project.type}`)}</strong></div>
            <div><span className="text-gray-500">{t('projects.status')}:</span> <strong>{t(`projects.statuses.${project.status}`)}</strong></div>
            {project.manager && <div><span className="text-gray-500">{lang === 'ar' ? 'المسؤول:' : 'Responsable:'}</span> <strong>{project.manager}</strong></div>}
            {project.startDate && <div><span className="text-gray-500">{t('projects.startDate')}:</span> <strong>{formatDate(project.startDate, lang)}</strong></div>}
            {project.endDate && <div><span className="text-gray-500">{t('projects.endDate')}:</span> <strong>{formatDate(project.endDate, lang)}</strong></div>}
            {project.budget && <div><span className="text-gray-500">{lang === 'ar' ? 'الميزانية:' : 'Budget:'}</span> <strong>{formatCurrency(project.budget, lang)}</strong></div>}
            {project.beneficiaries && <div className="col-span-2"><span className="text-gray-500">{lang === 'ar' ? 'المستفيدون:' : 'Bénéficiaires:'}</span> <strong>{project.beneficiaries}</strong></div>}
          </div>
          {project.generalGoal && (
            <div>
              <label className="label">{lang === 'ar' ? 'الهدف العام' : 'But général'}</label>
              <p className="text-sm text-gray-700 dark:text-gray-300">{project.generalGoal}</p>
            </div>
          )}
          {project.specificGoals && (
            <div>
              <label className="label">{lang === 'ar' ? 'الأهداف الخاصة' : 'Buts spécifiques'}</label>
              <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{project.specificGoals}</p>
            </div>
          )}
        </div>
      )}

      {/* ── FUNDING TAB ───────────────────────────────────────────────────── */}
      {activeTab === 'funding' && (
        <div className="space-y-4">
          <div className="flex justify-end gap-2">
            <button onClick={() => { setBudgetForm({ totalBudget: total.toString() }); setShowBudgetModal(true); }} className="btn-secondary text-sm">{t('funding.updateBudget')}</button>
            <button onClick={() => setShowFundingModal(true)} className="btn-primary text-sm"><Plus size={14} />{t('funding.addEntry')}</button>
          </div>
          {!funding?.entries?.length ? (
            <div className="card p-8 text-center text-gray-400 text-sm">{t('common.noData')}</div>
          ) : (
            <div className="card">
              <div className="table-wrap">
                <table className="table">
                  <thead><tr>
                    <th>{t('funding.source')}</th><th>{t('funding.donor')}</th>
                    <th>{t('common.date')}</th><th>{lang === 'ar' ? 'المبلغ' : 'Montant'}</th>
                    <th>{t('common.actions')}</th>
                  </tr></thead>
                  <tbody>
                    {funding.entries.map((entry: any) => (
                      <tr key={entry.id}>
                        <td><span className="badge badge-blue">{t(`funding.sources.${entry.source}`)}</span></td>
                        <td>{entry.donor || '-'}</td>
                        <td>{formatDate(entry.date, lang)}</td>
                        <td className="font-semibold text-emerald-600">{formatCurrency(entry.amount, lang)}</td>
                        <td><button onClick={() => setDeleteTarget({ type: 'funding', id: entry.id })} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"><Trash2 size={14} /></button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── REQUESTS TAB ──────────────────────────────────────────────────── */}
      {activeTab === 'requests' && (
        <div className="card p-4">
          {/* Cooperatives have no separate Requests and Documents menus: they add them here */}
          {coop && (
            <form onSubmit={handleAddRequest} className="flex flex-wrap gap-2 mb-4">
              <input className="input flex-1 min-w-[180px]" aria-label={t('requests.requestTitle')} placeholder={t('requests.requestTitle')} value={requestForm.title} onChange={(e) => setRequestForm({ ...requestForm, title: e.target.value })} />
              <select className="input !w-auto" aria-label={t('requests.type')} value={requestForm.type} onChange={(e) => setRequestForm({ ...requestForm, type: e.target.value })}>
                {['COMMUNE', 'DONOR', 'MINISTRY', 'OTHER'].map((r) => <option key={r} value={r}>{t(`requests.types.${r}`)}</option>)}
              </select>
              <button type="submit" disabled={saving || !requestForm.title.trim()} className="btn-primary text-sm"><Plus size={14} />{t('requests.createRequest')}</button>
            </form>
          )}
          {requests.length === 0 ? (
            <p className="text-center text-gray-400 text-sm py-8">{lang === 'ar' ? 'لا توجد طلبات مرتبطة' : 'Aucune demande liée'}</p>
          ) : (
            <div className="space-y-3">
              {requests.map((req) => (
                <div key={req.id} className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg flex items-center justify-between">
                  <div>
                    <div className="font-medium text-gray-900 dark:text-white text-sm">{req.title}</div>
                    <div className="text-xs text-gray-500">{t(`requests.types.${req.type}`)} • {formatDate(req.createdAt, lang)}</div>
                  </div>
                  {coop ? (
                    <select className="input !w-auto text-xs" aria-label={t('requests.status')} value={req.status} onChange={(e) => handleRequestStatus(req.id, e.target.value)}>
                      {['PENDING', 'APPROVED', 'REJECTED'].map((s) => <option key={s} value={s}>{t(`requests.statuses.${s}`)}</option>)}
                    </select>
                  ) : <span className={`badge ${req.status === 'APPROVED' ? 'badge-green' : req.status === 'REJECTED' ? 'badge-red' : 'badge-yellow'}`}>
                    {t(`requests.statuses.${req.status}`)}
                  </span>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── DOCUMENTS TAB ─────────────────────────────────────────────────── */}
      {activeTab === 'documents' && (
        <div className="card p-4">
          {coop && (
            <label className={`btn-primary text-sm w-fit mb-4 cursor-pointer ${saving ? 'opacity-60 pointer-events-none' : ''}`}>
              <Plus size={14} />{lang === 'ar' ? 'إضافة وثيقة' : 'Ajouter un document'}
              <input type="file" className="sr-only" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.xlsx,.xls,.txt" onChange={handleAddDocument} />
            </label>
          )}
          {documents.length === 0 ? (
            <p className="text-center text-gray-400 text-sm py-8">{lang === 'ar' ? 'لا توجد وثائق مرتبطة' : 'Aucun document lié'}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {documents.map((doc) => (
                <div key={doc.id} className="p-3 border border-gray-200 dark:border-gray-700 rounded-lg">
                  <div className="text-sm font-medium text-gray-900 dark:text-white">{doc.title}</div>
                  <div className="text-xs text-gray-500">{formatDate(doc.createdAt, lang)}</div>
                  {coop && <button onClick={() => handleDownload(doc)} className="flex items-center gap-1 mt-1 text-xs text-primary-600 hover:underline"><FileDown size={12} />{lang === 'ar' ? 'تحميل' : 'Télécharger'}</button>}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── TECHNICAL CARD TAB ───────────────────────────────────────────── */}
      {coop && activeTab === 'technicalCard' && coop.technicalCard}
      {!coop && activeTab === 'technicalCard' && (
        <div className="space-y-5" dir="rtl">
          {/* Actions bar */}
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2">
              <FileText size={20} className="text-primary-600" />
              <h3 className="font-bold text-gray-900 dark:text-white text-lg">
                {lang === 'ar' ? 'البطاقة التقنية للمشروع' : 'Fiche Technique du Projet'}
              </h3>
            </div>
            <div className="flex gap-2">
              <button onClick={handleExportTcPdf} disabled={tcExporting} className="btn-secondary flex items-center gap-2 text-sm">
                {tcExporting ? <Loader2 size={14} className="animate-spin" /> : <FileDown size={14} />}
                {lang === 'ar' ? 'تصدير PDF' : 'Exporter PDF'}
              </button>
              <button onClick={handleSaveTc} disabled={tcSaving} className="btn-primary flex items-center gap-2 text-sm">
                {tcSaving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                {tcSaved ? (lang === 'ar' ? 'تم الحفظ ✓' : 'Enregistré ✓') : (lang === 'ar' ? 'حفظ' : 'Enregistrer')}
              </button>
            </div>
          </div>

          {/* ── SECTION 1: معلومات الجمعية (auto from profile + overrides) ── */}
          <div className="card p-5 space-y-4" dir="rtl">
            <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 border-b pb-2 border-gray-200 dark:border-gray-700 text-right">
              📋 معلومات خاصة {coop ? 'بالتعاونية' : 'بالجمعية'}
            </h4>
            <p className="text-xs text-gray-500 text-right">البيانات التالية تُجلب تلقائياً من ملف {coop ? 'التعاونية' : 'الجمعية'}. يمكنك تجاوز بعضها هنا إن لزم.</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 text-right">الحي / الدوار (ب)</label>
                <input value={tc.neighborhood || ''} onChange={e => setTc((p: any) => ({ ...p, neighborhood: e.target.value }))}
                  placeholder="اسم الحي أو الدوار" className="input w-full text-right" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 text-right">الجماعة (يُجلب من الملف)</label>
                <input value={tc.commune || ''} onChange={e => setTc((p: any) => ({ ...p, commune: e.target.value }))}
                  placeholder="تجاوز اسم الجماعة..." className="input w-full text-right" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 text-right">الإقليم (يُجلب من الملف)</label>
                <input value={tc.province || ''} onChange={e => setTc((p: any) => ({ ...p, province: e.target.value }))}
                  placeholder="تجاوز اسم الإقليم..." className="input w-full text-right" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 dark:text-gray-400 mb-1 text-right">اسم رئيس(ة) {coop ? 'التعاونية' : 'الجمعية'}</label>
                <input value={tc.presidentName || ''} onChange={e => setTc((p: any) => ({ ...p, presidentName: e.target.value }))}
                  placeholder="اسم الرئيس/ة..." className="input w-full text-right" />
              </div>
            </div>
          </div>

          {/* ── SECTION 2: مكونات المشروع ── */}
          <div className="card p-5 space-y-3" dir="rtl">
            <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 border-b pb-2 border-gray-200 dark:border-gray-700 text-right">
              🔧 مكونات المشروع
            </h4>
            <p className="text-xs text-gray-400 text-right">أدخل كل مكوّن في سطر منفصل — سيظهر في PDF كقائمة نقاط.</p>
            <textarea
              value={tc.components || ''}
              onChange={e => setTc((p: any) => ({ ...p, components: e.target.value }))}
              rows={4}
              placeholder={'مكوّن 1\nمكوّن 2\nمكوّن 3'}
              className="input w-full resize-none text-right"
            />
          </div>

          {/* ── SECTION 3: مساهمة الشركاء ── */}
          <div className="card p-5 space-y-3" dir="rtl">
            <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 border-b pb-2 border-gray-200 dark:border-gray-700 text-right">
              🤝 مساهمة الشركاء في المشروع
            </h4>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-green-800 text-white">
                    <th className="border border-gray-400 px-3 py-2 text-right">الشريك</th>
                    <th className="border border-gray-400 px-3 py-2 text-center">المساهمة (د.م)</th>
                    <th className="border border-gray-400 px-3 py-2 text-center">النسبة %</th>
                    <th className="border border-gray-400 px-2 py-2 w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {((tc.partners as any[]) || [{ name: '', amount: '', percentage: '' }]).map((p: any, i: number) => (
                    <tr key={i} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                      <td className="border border-gray-300 px-2 py-1">
                        <input value={p.name || ''} onChange={e => {
                          const arr = [...((tc.partners as any[]) || [])];
                          arr[i] = { ...arr[i], name: e.target.value };
                          setTc((prev: any) => ({ ...prev, partners: arr }));
                        }} className="w-full bg-transparent outline-none text-right text-sm" placeholder="اسم الشريك" />
                      </td>
                      <td className="border border-gray-300 px-2 py-1">
                        <input type="number" value={p.amount || ''} onChange={e => {
                          const arr = [...((tc.partners as any[]) || [])];
                          arr[i] = { ...arr[i], amount: e.target.value };
                          setTc((prev: any) => ({ ...prev, partners: arr }));
                        }} className="w-full bg-transparent outline-none text-center text-sm" placeholder="0" />
                      </td>
                      <td className="border border-gray-300 px-2 py-1">
                        <input type="number" value={p.percentage || ''} onChange={e => {
                          const arr = [...((tc.partners as any[]) || [])];
                          arr[i] = { ...arr[i], percentage: e.target.value };
                          setTc((prev: any) => ({ ...prev, partners: arr }));
                        }} className="w-full bg-transparent outline-none text-center text-sm" placeholder="0" />
                      </td>
                      <td className="border border-gray-300 px-1 py-1 text-center">
                        <button onClick={() => {
                          const arr = ((tc.partners as any[]) || []).filter((_: any, idx: number) => idx !== i);
                          setTc((prev: any) => ({ ...prev, partners: arr.length ? arr : [{ name: '', amount: '', percentage: '' }] }));
                        }} className="text-red-400 hover:text-red-600 text-xs">✕</button>
                      </td>
                    </tr>
                  ))}
                  {/* Total row */}
                  <tr className="bg-green-100 dark:bg-green-900/20 font-semibold">
                    <td className="border border-gray-300 px-3 py-1.5 text-right text-sm">المجمـوع</td>
                    <td className="border border-gray-300 px-3 py-1.5 text-center text-sm">
                      {((tc.partners as any[]) || []).reduce((s: number, p: any) => s + (parseFloat(p.amount) || 0), 0).toLocaleString('ar-MA')}
                    </td>
                    <td className="border border-gray-300 px-3 py-1.5 text-center text-sm">
                      {((tc.partners as any[]) || []).reduce((s: number, p: any) => s + (parseFloat(p.percentage) || 0), 0)}%
                    </td>
                    <td className="border border-gray-300"></td>
                  </tr>
                </tbody>
              </table>
            </div>
            <button
              onClick={() => setTc((prev: any) => ({ ...prev, partners: [...((prev.partners as any[]) || []), { name: '', amount: '', percentage: '' }] }))}
              className="text-sm text-green-700 hover:text-green-900 flex items-center gap-1"
            >
              + إضافة شريك
            </button>
          </div>

          {/* ── SECTION 4: التكلفة الإجمالية ── */}
          <div className="card p-5 space-y-3" dir="rtl">
            <h4 className="font-bold text-sm text-gray-700 dark:text-gray-300 border-b pb-2 border-gray-200 dark:border-gray-700 text-right">
              💰 التكلفة الإجمالية للمشروع
            </h4>
            <div className="flex items-center gap-3">
              <input
                type="number"
                value={tc.totalCost || project?.budget || ''}
                onChange={e => setTc((p: any) => ({ ...p, totalCost: e.target.value }))}
                placeholder="0.00"
                className="input flex-1 text-right"
              />
              <span className="text-sm text-gray-500">درهم مغربي</span>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODALS ───────────────────────────────────────────────────────── */}

      {/* Milestone Modal */}
      <Modal isOpen={showMilestoneModal} onClose={() => setShowMilestoneModal(false)}
        title={editingMilestone ? (lang === 'ar' ? 'تعديل المرحلة' : 'Modifier le jalon') : (lang === 'ar' ? 'مرحلة جديدة' : 'Nouveau jalon')}
        footer={<><button onClick={() => setShowMilestoneModal(false)} className="btn-secondary">{t('common.cancel')}</button><button onClick={handleSaveMilestone} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.save')}</button></>}
      >
        <div className="space-y-4">
          <div>
            <label className="label">{lang === 'ar' ? 'عنوان المرحلة' : 'Titre du jalon'} *</label>
            <input className="input" value={msForm.title} onChange={(e) => setMsForm({ ...msForm, title: e.target.value })} />
          </div>
          <div>
            <label className="label">{lang === 'ar' ? 'وصف' : 'Description'}</label>
            <textarea className="input" rows={2} value={msForm.description} onChange={(e) => setMsForm({ ...msForm, description: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{lang === 'ar' ? 'التاريخ المخطط' : 'Date prévue'}</label>
              <input className="input" type="date" value={msForm.plannedDate} onChange={(e) => setMsForm({ ...msForm, plannedDate: e.target.value })} />
            </div>
            <div>
              <label className="label">{lang === 'ar' ? 'التاريخ الفعلي' : 'Date réelle'}</label>
              <input className="input" type="date" value={msForm.actualDate} onChange={(e) => setMsForm({ ...msForm, actualDate: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">{lang === 'ar' ? 'الحالة' : 'Statut'}</label>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(MS_STATUS_CONFIG).map(([status, cfg]) => (
                <label key={status} className={`flex items-center gap-2 p-2.5 rounded-xl border-2 cursor-pointer text-sm font-medium transition-colors ${msForm.status === status ? `border-current ${cfg.color} bg-white dark:bg-gray-900` : 'border-gray-200 dark:border-gray-700 text-gray-500'}`}>
                  <input type="radio" name="msStatus" value={status} checked={msForm.status === status}
                    onChange={() => setMsForm({ ...msForm, status })} className="hidden" />
                  <span className={msForm.status === status ? cfg.color : ''}>{cfg.icon}</span>
                  {cfg.label[lang as 'fr' | 'ar'] || cfg.label.fr}
                </label>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* Funding Entry Modal */}
      <Modal isOpen={showFundingModal} onClose={() => { setShowFundingModal(false); setSaveError(null); }} title={t('funding.addEntry')}
        footer={<><button onClick={() => { setShowFundingModal(false); setSaveError(null); }} className="btn-secondary">{t('common.cancel')}</button><button onClick={handleAddFunding} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.save')}</button></>}
      >
        <div className="space-y-4">
          {saveError && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">{saveError}</div>}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('funding.source')} *</label>
              <select className="input" value={fundingForm.source} onChange={(e) => setFundingForm({ ...fundingForm, source: e.target.value })}>
                {FUNDING_SOURCES.map((s) => <option key={s} value={s}>{t(`funding.sources.${s}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="label">{lang === 'ar' ? 'المبلغ' : 'Montant'} *</label>
              <input className="input" type="number" step="0.01" value={fundingForm.amount} onChange={(e) => setFundingForm({ ...fundingForm, amount: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">{t('funding.donor')}</label>
            <input className="input" value={fundingForm.donor} onChange={(e) => setFundingForm({ ...fundingForm, donor: e.target.value })} />
          </div>
          <div>
            <label className="label">{t('funding.notes')}</label>
            <textarea className="input" rows={2} value={fundingForm.notes} onChange={(e) => setFundingForm({ ...fundingForm, notes: e.target.value })} />
          </div>
        </div>
      </Modal>

      {/* Budget Modal */}
      <Modal isOpen={showBudgetModal} onClose={() => { setShowBudgetModal(false); setSaveError(null); }} title={t('funding.updateBudget')}
        footer={<><button onClick={() => { setShowBudgetModal(false); setSaveError(null); }} className="btn-secondary">{t('common.cancel')}</button><button onClick={handleUpdateBudget} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.save')}</button></>}
      >
        <div>
          {saveError && <div className="p-3 mb-4 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">{saveError}</div>}
          <label className="label">{t('projects.totalBudget')} (MAD) *</label>
          <input className="input" type="number" step="0.01" value={budgetForm.totalBudget} onChange={(e) => setBudgetForm({ totalBudget: e.target.value })} />
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} onConfirm={handleDelete}
        title={lang === 'ar' ? 'تأكيد الحذف' : 'Confirmer la suppression'}
        message={t('common.confirmDelete')} loading={deleting}
      />
    </div>
  );
};

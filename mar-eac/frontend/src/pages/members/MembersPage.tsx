import { MemberOpaFields, EMPTY_OPA, opaFromMember } from '../../components/members/MemberOpaFields';
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Plus, Search, Pencil, Trash2, Users, UserCheck, FileSpreadsheet, Clock, CheckCircle2, Receipt, Loader2, ExternalLink, CreditCard, RefreshCw, AlertCircle } from 'lucide-react';
import { membersApi, exportApi } from '../../lib/api';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../hooks/useToast';
import { Modal } from '../../components/ui/Modal';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { StatCard } from '../../components/ui/StatCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonStats, SkeletonTable } from '../../components/ui/Skeleton';
import { Card } from '../../components/ui/Card';
import { formatDate } from '../../lib/utils';

export const MembersPage: React.FC = () => {
  const { t, lang } = useLanguage();
  const location = useLocation();
  const { hasModule } = useAuth();
  const { toast } = useToast();
  const isCoop = hasModule('COOP');
  const [members, setMembers]   = useState<any[]>([]);
  const [pending, setPending]   = useState<any[]>([]);
  const [stats, setStats]       = useState<any>({});
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [showModal, setShowModal]   = useState(false);
  const [editMember, setEditMember] = useState<any>(null);
  const [deleteId, setDeleteId]     = useState<string | null>(null);
  const [saving, setSaving]     = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [downloadingCardId, setDownloadingCardId] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', phone: '', email: '', role: 'MEMBER', joinDate: '', ...EMPTY_OPA });
  const [formError, setFormError] = useState('');

  const load = async () => {
    try {
      const [ms, st] = await Promise.all([membersApi.getAll(), membersApi.getStats()]);
      const all = ms.data.filter((m: any) => m.role === 'MEMBER');
      setMembers(all.filter((m: any) => m.isActive));
      setPending(all.filter((m: any) => !m.isActive));
      setStats(st.data);
    } finally { setLoading(false); }
  };

  const handleApprove = async (id: string) => {
    setApprovingId(id);
    try {
      await membersApi.approve(id);
      load();
    } catch (err: any) {
      toast({ type: 'error', message: err?.response?.data?.message || 'Error' });
    } finally { setApprovingId(null); }
  };

  const currentYear = new Date().getFullYear();
  const isRenewedThisYear = (m: any) => m.lastRenewalYear === currentYear;

  const handleRenew = async (m: any) => {
    setRenewingId(m.id);
    try {
      await membersApi.renew(m.id);
      load();
    } catch (err: any) {
      toast({ type: 'error', message: err?.response?.data?.message || 'Error' });
    } finally { setRenewingId(null); }
  };

  const handleDownloadCard = async (member: any) => {
    setDownloadingCardId(member.id);
    try {
      const res = await membersApi.downloadCard(member.id, lang);
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `carte-${member.name.replace(/\s+/g, '-')}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { /* silent */ } finally { setDownloadingCardId(null); }
  };

  useEffect(() => { load(); }, []);

  const filtered = members.filter((m) => {
    const q = search.toLowerCase();
    return !q || m.name.toLowerCase().includes(q) || m.phone?.includes(q) || m.email?.toLowerCase().includes(q);
  });

  const openAdd = () => {
    setEditMember(null);
    setForm({ name: '', phone: '', email: '', role: 'MEMBER', joinDate: '', ...EMPTY_OPA });
    setFormError('');
    setShowModal(true);
  };

  const openEdit = (m: any) => {
    setEditMember(m);
    setForm({ name: m.name, phone: m.phone || '', email: m.email || '', role: m.role, joinDate: m.joinDate?.split('T')[0] || '', ...opaFromMember(m) });
    setFormError('');
    setShowModal(true);
  };

  // Opened from a "complete" button: ?add=1 or ?edit=<member id>
  useEffect(() => {
    if (loading) return;
    const params = new URLSearchParams(location.search);
    const member = members.find((m) => m.id === params.get('edit'));
    if (member) openEdit(member);
    else if (params.get('add')) openAdd();
  }, [location.key, loading]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSave = async () => {
    if (!form.name.trim()) { setFormError(t('common.required')); return; }
    setSaving(true);
    setFormError('');
    try {
      if (editMember) {
        await membersApi.update(editMember.id, form);
      } else {
        await membersApi.create({ ...form, role: 'MEMBER' });
      }
      setShowModal(false);
      load();
    } catch (err: any) {
      setFormError(err.response?.data?.message || t('common.error'));
    } finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try {
      await membersApi.delete(deleteId);
      setDeleteId(null);
      load();
    } finally { setDeleting(false); }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl bg-gradient-to-br from-violet-600 via-purple-600 to-indigo-500 p-5 shadow-lg">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div>
            <h2 className="text-2xl font-bold text-white flex items-center gap-2 drop-shadow">
              <Users size={24} className="text-purple-200" />
              {t('members.title')}
            </h2>
            <p className="text-purple-100 text-sm mt-0.5 opacity-90">
              {lang === 'ar' ? (isCoop ? 'قائمة أعضاء التعاونية' : 'قائمة منخرطي الجمعية') : (isCoop ? 'Liste des membres de la coopérative' : "Liste des adhérents de l'association")}
            </p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => exportApi.members()} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-sm font-medium transition-colors backdrop-blur-sm border border-white/30">
              <FileSpreadsheet size={15} />Excel
            </button>
            <button onClick={openAdd} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-violet-700 hover:bg-violet-50 text-sm font-semibold transition-colors shadow">
              <Plus size={15} />{t('members.addMember')}
            </button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <StatCard
          title={lang === 'ar' ? 'المنخرطون النشطون' : 'Adhérents actifs'}
          value={members.length}
          icon={<UserCheck size={20} />}
          iconBg="bg-emerald-100 dark:bg-emerald-900/30"
          iconColor="text-emerald-600 dark:text-emerald-400"
        />
        <StatCard
          title={lang === 'ar' ? 'طلبات في الانتظار' : 'En attente'}
          value={pending.length}
          icon={<Clock size={20} />}
          iconBg="bg-amber-100 dark:bg-amber-900/30"
          iconColor="text-amber-600 dark:text-amber-400"
        />
        <StatCard
          title={lang === 'ar' ? `مجددون ${currentYear}` : `Renouvelés ${currentYear}`}
          value={members.filter(isRenewedThisYear).length}
          icon={<RefreshCw size={20} />}
          iconBg="bg-blue-100 dark:bg-blue-900/30"
          iconColor="text-blue-600 dark:text-blue-400"
        />
        <StatCard
          title={lang === 'ar' ? 'لم يجددوا بعد' : 'Non renouvelés'}
          value={members.filter(m => !isRenewedThisYear(m)).length}
          icon={<AlertCircle size={20} />}
          iconBg="bg-red-100 dark:bg-red-900/30"
          iconColor="text-red-600 dark:text-red-400"
        />
      </div>

      {/* Pending join requests */}
      {pending.length > 0 && (
        <Card>
          <div className="flex items-center gap-2 mb-4">
            <div className="w-7 h-7 rounded-lg bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
              <Clock size={14} className="text-amber-600 dark:text-amber-400" />
            </div>
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">
              {lang === 'ar' ? `طلبات الانضمام المعلقة (${pending.length})` : `Demandes en attente (${pending.length})`}
            </h3>
          </div>
          <div className="space-y-2">
            {pending.map((m) => (
              <div key={m.id} className="flex items-center gap-3 p-3 bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-800/30 rounded-xl">
                <div className="w-9 h-9 rounded-full bg-amber-200 dark:bg-amber-800/50 flex items-center justify-center flex-shrink-0">
                  <span className="text-amber-800 dark:text-amber-200 font-bold text-sm">{m.name.charAt(0)}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-gray-900 dark:text-white text-sm truncate">{m.name}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400" dir="ltr">{m.phone}{m.email ? ` · ${m.email}` : ''}</p>
                  <div className="flex items-center gap-2 mt-0.5">
                    {m.notifyChannel && (
                      <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                        m.notifyChannel === 'whatsapp'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-blue-100 text-blue-700'
                      }`}>
                        {m.notifyChannel === 'whatsapp' ? '📱 واتساب' : '📧 بريد'}
                      </span>
                    )}
                    {m.paymentReceiptUrl && (
                      <a
                        href={m.paymentReceiptUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700 flex items-center gap-0.5 hover:bg-indigo-200 transition-colors"
                      >
                        <Receipt size={9} />
                        {lang === 'ar' ? 'وصل الدفع' : 'Reçu'}
                        <ExternalLink size={8} />
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    onClick={() => handleApprove(m.id)}
                    disabled={approvingId === m.id}
                    className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold rounded-lg transition-colors"
                  >
                    {approvingId === m.id
                      ? <Loader2 size={13} className="animate-spin" />
                      : <CheckCircle2 size={13} />}
                    {lang === 'ar' ? 'قبول' : 'Approuver'}
                  </button>
                  <button
                    onClick={() => setDeleteId(m.id)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Active members search + table */}
      <Card>
        <div className="relative mb-4">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            className="input ps-9"
            placeholder={t('members.search')}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {loading ? (
          <div className="space-y-6"><SkeletonStats count={3} /><SkeletonTable rows={5} cols={5} /></div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Users size={28} />}
            title={t('members.noMembers')}
            action={<button onClick={openAdd} className="btn-primary"><Plus size={16} />{t('members.addMember')}</button>}
          />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr>
                <th>{t('members.memberName')}</th>
                <th>{t('members.phone')}</th>
                <th>{t('members.joinDate')}</th>
                <th>{lang === 'ar' ? `اشتراك ${currentYear}` : `Cotisation ${currentYear}`}</th>
                <th>{t('common.actions')}</th>
              </tr></thead>
              <tbody>
                {filtered.map((m) => {
                  const renewed = isRenewedThisYear(m);
                  return (
                    <tr key={m.id}>
                      <td>
                        <div className="flex items-center gap-2">
                          <div className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${renewed ? 'bg-emerald-100 dark:bg-emerald-900/30' : 'bg-amber-100 dark:bg-amber-900/30'}`}>
                            <span className={`font-semibold text-xs ${renewed ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>{m.name.charAt(0)}</span>
                          </div>
                          <div className="font-medium text-gray-900 dark:text-white">{m.name}</div>
                        </div>
                      </td>
                      <td>{m.phone || '-'}</td>
                      <td>{formatDate(m.joinDate, lang)}</td>
                      <td>
                        {renewed ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 size={11} />
                            {lang === 'ar' ? `مجدد ${currentYear}` : `Renouvelé ${currentYear}`}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 dark:bg-red-900/30 text-red-600 dark:text-red-400">
                            <AlertCircle size={11} />
                            {lang === 'ar' ? 'لم يجدد' : 'Non renouvelé'}
                          </span>
                        )}
                        {m.lastRenewalDate && (
                          <div className="text-[10px] text-gray-400 mt-0.5">{formatDate(m.lastRenewalDate, lang)}</div>
                        )}
                      </td>
                      <td>
                        <div className="flex items-center gap-1">
                          {!renewed && (
                            <button
                              onClick={() => handleRenew(m)}
                              disabled={renewingId === m.id}
                              title={lang === 'ar' ? 'تجديد الانخراط' : 'Renouveler'}
                              className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 border border-emerald-200 dark:border-emerald-700 transition-colors disabled:opacity-50"
                            >
                              {renewingId === m.id ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
                              {lang === 'ar' ? 'تجديد' : 'Renouveler'}
                            </button>
                          )}
                          <button
                            onClick={() => handleDownloadCard(m)}
                            disabled={downloadingCardId === m.id}
                            title={lang === 'ar' ? 'تحميل البطاقة' : 'Télécharger la carte'}
                            className="p-1.5 rounded-lg text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-900/20 transition-colors disabled:opacity-50"
                          >
                            {downloadingCardId === m.id ? <Loader2 size={15} className="animate-spin" /> : <CreditCard size={15} />}
                          </button>
                          <button onClick={() => openEdit(m)} className="p-1.5 rounded-lg text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors"><Pencil size={15} /></button>
                          <button onClick={() => setDeleteId(m.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"><Trash2 size={15} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Add/Edit Modal */}
      <Modal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editMember ? t('members.editMember') : t('members.addMember')}
        footer={
          <>
            <button onClick={() => setShowModal(false)} className="btn-secondary">{t('common.cancel')}</button>
            <button onClick={handleSave} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.save')}</button>
          </>
        }
      >
        <div className="space-y-4">
          {formError && (
            <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-600 dark:text-red-400">
              {formError}
            </div>
          )}
          <div>
            <label className="label">{t('members.memberName')} *</label>
            <input data-field="memberName" className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">{t('members.phone')}</label>
              <input className="input" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div>
              <label className="label">{t('members.email')}</label>
              <input className="input" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
          </div>
          <div>
            <label className="label">{t('members.joinDate')}</label>
            <input className="input" type="date" value={form.joinDate} onChange={(e) => setForm({ ...form, joinDate: e.target.value })} />
          </div>
          <MemberOpaFields form={form} setForm={setForm} isAr={lang === 'ar'} />
        </div>
      </Modal>

      {/* Delete confirm */}
      <ConfirmDialog
        isOpen={!!deleteId}
        onClose={() => setDeleteId(null)}
        onConfirm={handleDelete}
        title={t('members.deleteMember')}
        message={t('members.deleteConfirm')}
        loading={deleting}
      />
    </div>
  );
};

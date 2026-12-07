import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck, Trash2, Plus, Check } from 'lucide-react';
import { remindersApi } from '../../lib/api';
import { useLanguage } from '../../contexts/LanguageContext';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/EmptyState';
import { SkeletonList } from '../../components/ui/Skeleton';
import { formatDate } from '../../lib/utils';

const typeIcons: Record<string, string> = {
  FUNDING_REQUEST: '💰', PROJECT_UPDATE: '🏗️', FINANCE_RECORD: '📊',
  WATER_READING: '💧', MEETING: '📅', CUSTOM: '🔔',
};

export const RemindersPage: React.FC = () => {
  const { t, lang } = useLanguage();
  const [reminders, setReminders] = useState<any[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [form, setForm] = useState({ title: '', message: '', type: 'CUSTOM' });

  const load = async () => {
    try {
      const res = await remindersApi.getAll(filter === 'unread' ? { unread: true } : {});
      setReminders(res.data);
    } finally { setLoading(false); }
  };

  useEffect(() => { setLoading(true); load(); }, [filter]);

  const handleMarkRead = async (id: string) => {
    await remindersApi.markRead(id);
    load();
  };

  const handleMarkAllRead = async () => {
    await remindersApi.markAllRead();
    load();
  };

  const handleClearAll = async () => {
    if (!confirm(lang === 'ar' ? 'تعيين كل التذكيرات كمقروءة وحذفها من اللائحة؟' : 'Marquer tous les rappels comme lus et les supprimer de la liste ?')) return;
    await remindersApi.clearAll();
    load();
  };

  const handleDelete = async (id: string) => {
    if (!confirm(lang === 'ar' ? 'حذف هذا التذكير؟' : 'Supprimer ce rappel ?')) return;
    await remindersApi.delete(id);
    load();
  };

  const handleCreate = async () => {
    if (!form.title) return;
    setSaving(true);
    setSaveError(null);
    try {
      await remindersApi.create({ ...form, scheduledFor: new Date().toISOString() });
      setShowModal(false);
      setForm({ title: '', message: '', type: 'CUSTOM' });
      load();
    } catch (err: any) {
      setSaveError(err?.response?.data?.message || 'Erreur lors de la sauvegarde');
    } finally { setSaving(false); }
  };

  const unreadCount = reminders.filter((r) => !r.isRead).length;

  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-gradient-to-br from-yellow-500 via-amber-500 to-orange-400 p-5 shadow-lg">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-2xl font-bold text-white flex items-center gap-2 drop-shadow">
            <Bell size={24} className="text-yellow-200" />
            {t('reminders.title')}
            {unreadCount > 0 && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-500 text-white">{unreadCount}</span>}
          </h2>
          <div className="flex gap-2">
            {unreadCount > 0 && (
              <button onClick={handleMarkAllRead} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-sm font-medium transition-colors backdrop-blur-sm border border-white/30"><CheckCheck size={15} />{t('reminders.markAllRead')}</button>
            )}
            {reminders.length > 0 && (
              <button onClick={handleClearAll} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white text-sm font-medium transition-colors backdrop-blur-sm border border-white/30"><Trash2 size={15} />{lang === 'ar' ? 'قراءة الكل وحذفها' : 'Tout lire et supprimer'}</button>
            )}
            <button onClick={() => setShowModal(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white text-amber-700 hover:bg-amber-50 text-sm font-semibold transition-colors shadow"><Plus size={15} />{t('reminders.createReminder')}</button>
          </div>
        </div>
      </div>

      {/* Filter */}
      <div className="flex gap-2">
        {[['all', t('reminders.all')], ['unread', t('reminders.unread')]].map(([v, label]) => (
          <button key={v} onClick={() => setFilter(v as any)}
            className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors ${filter === v ? 'bg-primary-600 text-white' : 'bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-400'}`}>
            {label}
          </button>
        ))}
      </div>

      {loading ? (
        <SkeletonList rows={4} />
      ) : reminders.length === 0 ? (
        <EmptyState icon={<Bell size={28} />} title={t('reminders.noReminders')} />
      ) : (
        <div className="space-y-3">
          {reminders.map((r) => (
            <div key={r.id} className={`card p-4 flex items-start gap-4 transition-all ${!r.isRead ? 'border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-900/10' : ''}`}>
              <div className="text-2xl flex-shrink-0 mt-0.5">{typeIcons[r.type] || '🔔'}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-start gap-2 flex-wrap">
                  <span className="font-semibold text-gray-900 dark:text-white text-sm">{r.title}</span>
                  <span className="badge badge-blue text-xs">{t(`reminders.types.${r.type}`)}</span>
                  {!r.isRead && <span className="badge badge-red text-xs">{lang === 'ar' ? 'جديد' : 'Nouveau'}</span>}
                </div>
                {r.message && <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">{r.message}</p>}
                <p className="text-xs text-gray-400 mt-1">{formatDate(r.createdAt, lang)}</p>
              </div>
              <div className="flex items-center gap-1 flex-shrink-0">
                {!r.isRead && (
                  <button onClick={() => handleMarkRead(r.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors" title={t('reminders.markRead')}>
                    <Check size={15} />
                  </button>
                )}
                <button onClick={() => handleDelete(r.id)} className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={showModal} onClose={() => { setShowModal(false); setSaveError(null); }} title={t('reminders.createReminder')}
        footer={<><button onClick={() => { setShowModal(false); setSaveError(null); }} className="btn-secondary">{t('common.cancel')}</button><button onClick={handleCreate} disabled={saving} className="btn-primary">{saving ? t('common.loading') : t('common.save')}</button></>}
      >
        <div className="space-y-4">
          {saveError && <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">{saveError}</div>}
          <div>
            <label className="label">{lang === 'ar' ? 'العنوان' : 'Titre'} *</label>
            <input className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </div>
          <div>
            <label className="label">{lang === 'ar' ? 'الرسالة' : 'Message'}</label>
            <textarea className="input" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} />
          </div>
        </div>
      </Modal>
    </div>
  );
};

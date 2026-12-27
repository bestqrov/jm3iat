import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowDownUp, Clock, Edit2, Package, Plus, Search, Trash2, Warehouse, X } from 'lucide-react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useAuth } from '../../contexts/AuthContext';
import { coopApi } from '../../lib/api';
import { SkeletonList } from '../../components/ui/Skeleton';
import { Card } from '../../components/ui/Card';

// ── Types ─────────────────────────────────────────────────────────────────────

export interface StockAlert { type: 'EXPIRED' | 'STORAGE_EXCEEDED' | 'EXPIRING' | 'STORAGE_ENDING'; days: number; quantity: number; }
export interface StorageSummary {
  storageConditions?: string; storageTreatment?: string;
  lastDepositAt?: string; lastWithdrawalAt?: string; daysStored?: number | null; nextExpiryAt?: string;
  alerts?: StockAlert[];
}
interface Lot { date: string; quantity: number; expiryDate?: string; daysStored: number; }
interface Product extends StorageSummary {
  id: string; name: string; nameAr?: string; unit: string; category?: string; description?: string;
  shelfLifeDays?: number; maxStorageDays?: number; currentStock: number; lots?: Lot[];
}
interface Movement {
  id: string; productId: string; type: 'IN' | 'OUT' | 'ADJUST'; quantity: number; unitPrice?: number; date: string; expiryDate?: string;
  reference?: string; notes?: string; supplierId?: string; product?: { name: string; unit: string };
}
interface Contact { id: string; name: string; kind?: string; }

const LOW_STOCK = 5; // same threshold as the dashboard

// ── Alerts (also used by the dashboard) ───────────────────────────────────────

export const isUrgent = (alerts?: StockAlert[]) => !!alerts?.some(a => a.type === 'EXPIRED' || a.type === 'STORAGE_EXCEEDED');

const alertText = (a: StockAlert, unit: string, ar: boolean) => {
  const n = Math.abs(a.days);
  const qty = `${new Intl.NumberFormat(ar ? 'ar-MA' : 'fr-MA', { maximumFractionDigits: 2 }).format(a.quantity)} ${unit}`;
  switch (a.type) {
    case 'EXPIRED':          return ar ? `منتهي الصلاحية (${n} يوم): ${qty}` : `Périmé depuis ${n} j : ${qty}`;
    case 'STORAGE_EXCEEDED': return ar ? `تجاوز مدة التخزين (${n} يوم): ${qty}` : `Durée de stockage dépassée de ${n} j : ${qty}`;
    case 'EXPIRING':         return n === 0 ? (ar ? `تنتهي صلاحيته اليوم: ${qty}` : `Périme aujourd'hui : ${qty}`)
                                            : (ar ? `تنتهي صلاحيته قريباً (باقي ${n} يوم): ${qty}` : `Périme dans ${n} j : ${qty}`);
    case 'STORAGE_ENDING':   return n === 0 ? (ar ? `آخر يوم من مدة التخزين: ${qty}` : `Dernier jour de stockage : ${qty}`)
                                            : (ar ? `مدة التخزين تقترب من نهايتها (باقي ${n} يوم): ${qty}` : `Fin de la durée de stockage dans ${n} j : ${qty}`);
  }
};

export const StockAlerts: React.FC<{ alerts?: StockAlert[]; unit: string; ar: boolean }> = ({ alerts, unit, ar }) => (
  <>
    {(alerts || []).map(a => (
      <div key={a.type} className={`text-xs font-medium ${isUrgent([a]) ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>
        {alertText(a, unit, ar)}
      </div>
    ))}
  </>
);

// ── Page ──────────────────────────────────────────────────────────────────────

const Modal: React.FC<{ title: string; onClose: () => void; children: React.ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
    <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
      <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-gray-700">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white">{title}</h2>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500"><X size={18} /></button>
      </div>
      <div className="p-5 space-y-3">{children}</div>
    </div>
  </div>
);

const field = 'w-full border border-gray-300 dark:border-gray-600 rounded-xl px-3 py-2 bg-white dark:bg-gray-700 text-gray-900 dark:text-white text-sm';
const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
  <label className="block">
    <span className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-xs text-gray-400 mt-0.5">{hint}</span>}
  </label>
);

const today = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const emptyProduct = () => ({ name: '', nameAr: '', unit: 'kg', category: '', description: '', shelfLifeDays: '', maxStorageDays: '', storageConditions: '', storageTreatment: '' });
const emptyMovement = (productId = '', type = 'IN') => ({ productId, type, quantity: '', unitPrice: '', date: today(), expiryDate: '', reference: '', notes: '', supplierId: '' });

interface Props {
  embedded?: boolean;               // inside the cooperative dashboard: no page header
  open?: 'product' | 'movement';    // form to show on arrival
  onChange?: () => void;
}

export const CoopStockPage: React.FC<Props> = ({ embedded, open, onChange }) => {
  const { lang } = useLanguage();
  const { organization } = useAuth();
  const ar = lang === 'ar';
  const fmt = (n: number) => new Intl.NumberFormat(ar ? 'ar-MA' : 'fr-MA', { maximumFractionDigits: 2 }).format(n);
  const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-MA' : 'fr-FR') : '—');
  const days = (n?: number | null) => (n == null ? '—' : `${fmt(n)} ${ar ? 'يوم' : 'j'}`);

  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [suppliers, setSuppliers] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [filter, setFilter] = useState('');
  const [modal, setModal] = useState<'product' | 'movement' | null>(open || null);
  const [editId, setEditId] = useState<string | null>(null);
  const [productForm, setProductForm] = useState(emptyProduct);
  const [movementForm, setMovementForm] = useState(() => emptyMovement());

  const apiError = (e: any) => (ar && e?.response?.data?.messageAr) || e?.response?.data?.message || (ar ? 'حدث خطأ' : 'Une erreur est survenue');

  const load = useCallback(async () => {
    try {
      const [p, m, c] = await Promise.all([coopApi.getProducts(), coopApi.getMovements(), coopApi.getClients()]);
      setProducts(p.data); setMovements(m.data);
      setSuppliers(c.data.filter((x: Contact) => x.kind === 'SUPPLIER' || x.kind === 'BOTH'));
    } catch (e) { setError(apiError(e)); }
    setLoading(false);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const openProduct = (p?: Product) => {
    setError(''); setEditId(p?.id || null);
    setProductForm(p ? {
      name: p.name, nameAr: p.nameAr || '', unit: p.unit, category: p.category || '', description: p.description || '',
      shelfLifeDays: String(p.shelfLifeDays ?? ''), maxStorageDays: String(p.maxStorageDays ?? ''),
      storageConditions: p.storageConditions || '', storageTreatment: p.storageTreatment || '',
    } : emptyProduct());
    setModal('product');
  };
  const openMovement = (productId?: string, type?: string) => { setError(''); setMovementForm(emptyMovement(productId, type)); setModal('movement'); };

  const run = async (action: () => Promise<unknown>) => {
    if (saving) return;
    setSaving(true); setError('');
    try { await action(); setModal(null); await load(); onChange?.(); }
    catch (e) { setError(apiError(e)); }
    setSaving(false);
  };
  const saveProduct = () => run(() => (editId ? coopApi.updateProduct(editId, productForm) : coopApi.createProduct(productForm)));
  // Today is left to the server, so the movement keeps its time and stays after earlier ones of the day
  const saveMovement = () => run(() => coopApi.createMovement({ ...movementForm, date: movementForm.date === today() ? undefined : movementForm.date }));
  const removeProduct = (p: Product) => { if (confirm(ar ? `حذف «${p.name}»؟` : `Supprimer « ${p.name} » ?`)) run(() => coopApi.deleteProduct(p.id)); };
  const removeMovement = (id: string) => { if (confirm(ar ? 'حذف هذه الحركة؟' : 'Supprimer ce mouvement ?')) run(() => coopApi.deleteMovement(id)); };

  const set = (k: keyof ReturnType<typeof emptyProduct>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setProductForm(f => ({ ...f, [k]: e.target.value }));
  const setM = (k: keyof ReturnType<typeof emptyMovement>) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setMovementForm(f => ({ ...f, [k]: e.target.value }));

  const withAlerts = products.filter(p => p.alerts?.length);
  const shown = (onlyAlerts ? withAlerts : products).filter(p => `${p.name} ${p.nameAr || ''} ${p.category || ''}`.toLowerCase().includes(search.trim().toLowerCase()));
  const history = movements.filter(m => !filter || m.productId === filter);
  const selected = products.find(p => p.id === movementForm.productId);
  const quantity = parseFloat(movementForm.quantity);
  const movementReady = !!movementForm.productId && (movementForm.type === 'ADJUST' ? quantity >= 0 : quantity > 0);
  const TYPES = { IN: ar ? 'إيداع' : 'Dépôt', OUT: ar ? 'سحب' : 'Prélèvement', ADJUST: ar ? 'جرد' : 'Inventaire' };
  const dateLabel = { IN: ar ? 'تاريخ الإيداع' : 'Date du dépôt', OUT: ar ? 'تاريخ السحب' : 'Date du prélèvement', ADJUST: ar ? 'تاريخ الجرد' : "Date de l'inventaire" }[movementForm.type as Movement['type']];
  const errorBox = error && <div role="alert" className="flex items-center gap-2 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl p-3 text-red-700 dark:text-red-400 text-sm"><AlertCircle size={16} className="flex-shrink-0" />{error}</div>;
  const th = 'text-start px-4 py-2.5 text-xs font-semibold text-gray-500 dark:text-gray-400 whitespace-nowrap';
  const detail = (label: string, value: React.ReactNode) => (
    <div><dt className="text-xs text-gray-400">{label}</dt><dd className="text-gray-800 dark:text-gray-200">{value}</dd></div>
  );

  return (
    <div className={embedded ? 'space-y-4' : 'p-4 space-y-5'} dir={ar ? 'rtl' : 'ltr'}>
      {!embedded && (
        <div className="rounded-2xl p-5 flex items-center gap-4" style={{ background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 60%, #14b8a6 100%)' }}>
          <div className="w-12 h-12 rounded-xl bg-white/20 flex items-center justify-center flex-shrink-0"><Warehouse size={26} className="text-white" /></div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-white">{ar ? 'المخزون' : 'Stock'}</h1>
            <p className="text-sm text-teal-100 mt-0.5">{organization?.name}</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search size={15} className="absolute top-1/2 -translate-y-1/2 start-3 text-gray-400" />
          <input value={search} onChange={e => setSearch(e.target.value)} aria-label={ar ? 'بحث' : 'Rechercher'} placeholder={ar ? 'ابحث عن منتج' : 'Rechercher un produit'} className={`${field} !ps-9`} />
        </div>
        <button onClick={() => openProduct()} className="flex items-center gap-2 px-4 py-2 border border-teal-600 text-teal-700 dark:text-teal-300 rounded-xl text-sm font-medium hover:bg-teal-50 dark:hover:bg-teal-900/20"><Plus size={16} />{ar ? 'منتج جديد' : 'Nouveau produit'}</button>
        <button onClick={() => openMovement()} className="flex items-center gap-2 px-4 py-2 bg-teal-600 text-white rounded-xl text-sm font-medium hover:bg-teal-700"><ArrowDownUp size={16} />{ar ? 'إيداع / سحب' : 'Dépôt / prélèvement'}</button>
      </div>

      {!modal && errorBox}

      {withAlerts.length > 0 && (
        <button onClick={() => setOnlyAlerts(v => !v)} aria-pressed={onlyAlerts}
          className={`w-full flex items-center gap-3 rounded-xl border p-3 text-start text-sm font-medium ${withAlerts.some(p => isUrgent(p.alerts)) ? 'bg-red-50 dark:bg-red-900/20 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300' : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300'}`}>
          <Clock size={18} className="flex-shrink-0" />
          <span className="flex-1">{ar ? `منتجات تحتاج إلى انتباه: ${withAlerts.length}` : `Produits à surveiller : ${withAlerts.length}`}</span>
          <span className="text-xs underline">{onlyAlerts ? (ar ? 'عرض الكل' : 'Tout afficher') : (ar ? 'عرضها فقط' : 'Les afficher')}</span>
        </button>
      )}

      {/* Products */}
      {loading ? <SkeletonList rows={4} /> : shown.length === 0 ? (
        <Card className="text-center py-12 text-gray-400">
          <Package size={40} className="mx-auto mb-3 opacity-30" />
          <p className="text-sm">{products.length ? (ar ? 'لا توجد نتائج' : 'Aucun résultat') : (ar ? 'لا توجد منتجات بعد' : 'Aucun produit pour le moment')}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {shown.map(p => (
            <Card key={p.id} className="p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-gray-900 dark:text-white truncate">{p.name}</div>
                  {p.category && <div className="text-xs text-gray-400">{p.category}</div>}
                </div>
                <div className={`text-lg font-bold whitespace-nowrap ${p.currentStock <= 0 ? 'text-red-600' : p.currentStock <= LOW_STOCK ? 'text-amber-600' : 'text-teal-600'}`}>{fmt(p.currentStock)} <span className="text-xs font-normal text-gray-400">{p.unit}</span></div>
              </div>

              <StockAlerts alerts={p.alerts} unit={p.unit} ar={ar} />

              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                {detail(ar ? 'آخر إيداع' : 'Dernier dépôt', fmtDate(p.lastDepositAt))}
                {detail(ar ? 'آخر سحب' : 'Dernier prélèvement', fmtDate(p.lastWithdrawalAt))}
                {detail(ar ? 'أقرب انتهاء صلاحية' : 'Prochaine péremption', fmtDate(p.nextExpiryAt))}
                {detail(ar ? 'مدة التخزين الحالية' : 'Durée en stock', days(p.daysStored))}
                {detail(ar ? 'أقصى مدة تخزين' : 'Durée maximale', days(p.maxStorageDays))}
                {detail(ar ? 'مدة الصلاحية' : 'Durée de péremption', days(p.shelfLifeDays))}
              </dl>
              {(p.storageConditions || p.storageTreatment) && (
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                  {p.storageConditions && detail(ar ? 'ظروف التخزين' : 'Conditions de stockage', p.storageConditions)}
                  {p.storageTreatment && detail(ar ? 'المعالجة' : 'Traitement', p.storageTreatment)}
                </dl>
              )}
              {(p.lots?.length || 0) > 1 && (
                <details className="text-xs text-gray-500 dark:text-gray-400">
                  <summary className="cursor-pointer">{ar ? `الدفعات المتبقية (${p.lots!.length})` : `Dépôts restants (${p.lots!.length})`}</summary>
                  <ul className="mt-1.5 space-y-1">
                    {p.lots!.map((l, i) => <li key={i}>{fmtDate(l.date)}: {fmt(l.quantity)} {p.unit}, {days(l.daysStored)}{l.expiryDate ? `, ${ar ? 'الصلاحية' : 'péremption'} ${fmtDate(l.expiryDate)}` : ''}</li>)}
                  </ul>
                </details>
              )}

              <div className="flex items-center gap-2 pt-2 border-t border-gray-100 dark:border-gray-700 text-xs font-medium">
                <button onClick={() => openMovement(p.id, 'IN')} className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/20 dark:text-emerald-300">{TYPES.IN}</button>
                <button onClick={() => openMovement(p.id, 'OUT')} disabled={p.currentStock <= 0} className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 dark:bg-red-900/20 dark:text-red-300 disabled:opacity-40">{TYPES.OUT}</button>
                <button onClick={() => openProduct(p)} title={ar ? 'تعديل' : 'Modifier'} aria-label={ar ? 'تعديل' : 'Modifier'} className="ms-auto p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-500"><Edit2 size={15} /></button>
                <button onClick={() => removeProduct(p)} title={ar ? 'حذف' : 'Supprimer'} aria-label={ar ? 'حذف' : 'Supprimer'} className="p-1.5 rounded-lg hover:bg-red-100 dark:hover:bg-red-900/20 text-red-500"><Trash2 size={15} /></button>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Movements */}
      <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
          <h2 className="font-semibold text-gray-900 dark:text-white text-sm">{ar ? 'سجل الإيداع والسحب' : 'Historique des dépôts et prélèvements'}</h2>
          <select value={filter} onChange={e => setFilter(e.target.value)} aria-label={ar ? 'المنتج' : 'Produit'} className={`${field} !w-auto !py-1`}>
            <option value="">{ar ? 'كل المنتجات' : 'Tous les produits'}</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        {history.length === 0 ? <p className="text-center py-10 text-gray-400 text-sm">{ar ? 'لا توجد حركات بعد' : 'Aucun mouvement pour le moment'}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-900/50"><tr>
                <th className={th}>{ar ? 'التاريخ' : 'Date'}</th><th className={th}>{ar ? 'المنتج' : 'Produit'}</th><th className={th}>{ar ? 'النوع' : 'Type'}</th>
                <th className={th}>{ar ? 'الكمية' : 'Quantité'}</th><th className={th}>{ar ? 'انتهاء الصلاحية' : 'Péremption'}</th><th className={th}>{ar ? 'المرجع / ملاحظة' : 'Référence / note'}</th><th className={th} />
              </tr></thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-700 text-gray-600 dark:text-gray-300">
                {history.map(m => (
                  <tr key={m.id}>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(m.date)}</td>
                    <td className="px-4 py-2.5 font-medium text-gray-900 dark:text-white">{m.product?.name || '—'}</td>
                    <td className={`px-4 py-2.5 font-medium ${m.type === 'IN' ? 'text-emerald-600' : m.type === 'OUT' ? 'text-red-600' : 'text-blue-600'}`}>{TYPES[m.type]}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmt(m.quantity)} {m.product?.unit}</td>
                    <td className="px-4 py-2.5 whitespace-nowrap">{fmtDate(m.expiryDate)}</td>
                    <td className="px-4 py-2.5">{[m.reference, suppliers.find(s => s.id === m.supplierId)?.name, m.notes].filter(Boolean).join(ar ? '، ' : ', ') || '—'}</td>
                    <td className="px-4 py-2.5"><button onClick={() => removeMovement(m.id)} aria-label={ar ? 'حذف' : 'Supprimer'} className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/20 text-red-500"><Trash2 size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal === 'product' && (
        <Modal title={editId ? (ar ? 'تعديل المنتج' : 'Modifier le produit') : (ar ? 'منتج جديد' : 'Nouveau produit')} onClose={() => setModal(null)}>
          <Field label={ar ? 'البيان *' : 'Désignation *'}><input value={productForm.name} onChange={set('name')} className={field} /></Field>
          <Field label={ar ? 'الاسم بالعربية' : 'Nom en arabe'}><input value={productForm.nameAr} onChange={set('nameAr')} dir="rtl" className={field} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={ar ? 'الوحدة' : 'Unité'}><input value={productForm.unit} onChange={set('unit')} className={field} /></Field>
            <Field label={ar ? 'الفئة' : 'Catégorie'}><input value={productForm.category} onChange={set('category')} className={field} /></Field>
            <Field label={ar ? 'مدة الصلاحية (أيام)' : 'Durée de péremption (jours)'} hint={ar ? 'ابتداءً من تاريخ الإيداع' : 'À partir de la date du dépôt'}><input type="number" min="1" step="1" value={productForm.shelfLifeDays} onChange={set('shelfLifeDays')} className={field} /></Field>
            <Field label={ar ? 'أقصى مدة تخزين (أيام)' : 'Durée maximale de stockage (jours)'} hint={ar ? 'تنبيه قبل بلوغها وبعد تجاوزها' : 'Alerte à l’approche, puis au dépassement'}><input type="number" min="1" step="1" value={productForm.maxStorageDays} onChange={set('maxStorageDays')} className={field} /></Field>
          </div>
          <Field label={ar ? 'ظروف التخزين' : 'Conditions de stockage'}><textarea rows={2} value={productForm.storageConditions} onChange={set('storageConditions')} placeholder={ar ? 'الحرارة، الرطوبة، الضوء...' : 'Température, humidité, lumière…'} className={field} /></Field>
          <Field label={ar ? 'المعالجة (عند الضرورة)' : 'Traitement (si nécessaire)'}><textarea rows={2} value={productForm.storageTreatment} onChange={set('storageTreatment')} className={field} /></Field>
          <Field label={ar ? 'ملاحظات' : 'Notes'}><textarea rows={2} value={productForm.description} onChange={set('description')} className={field} /></Field>
          {errorBox}
          <button onClick={saveProduct} disabled={saving || !productForm.name.trim()} className="w-full py-2.5 bg-teal-600 text-white rounded-xl font-medium text-sm hover:bg-teal-700 disabled:opacity-40">{ar ? 'حفظ' : 'Enregistrer'}</button>
        </Modal>
      )}

      {modal === 'movement' && (
        <Modal title={ar ? 'إيداع أو سحب من المخزون' : 'Dépôt ou prélèvement'} onClose={() => setModal(null)}>
          <Field label={ar ? 'المنتج *' : 'Produit *'}>
            <select value={movementForm.productId} onChange={setM('productId')} className={field}>
              <option value="">{ar ? '-- اختر منتجاً --' : '-- Choisir un produit --'}</option>
              {products.map(p => <option key={p.id} value={p.id}>{p.name} ({ar ? 'المتوفر' : 'disponible'}: {fmt(p.currentStock)} {p.unit})</option>)}
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={ar ? 'النوع' : 'Type'}>
              <select value={movementForm.type} onChange={setM('type')} className={field}>{(['IN', 'OUT', 'ADJUST'] as const).map(k => <option key={k} value={k}>{TYPES[k]}</option>)}</select>
            </Field>
            <Field label={`${movementForm.type === 'ADJUST' ? (ar ? 'الكمية المحسوبة' : 'Quantité comptée') : (ar ? 'الكمية' : 'Quantité')}${selected ? ` (${selected.unit})` : ''} *`}><input type="number" min="0" step="any" value={movementForm.quantity} onChange={setM('quantity')} className={field} /></Field>
            <Field label={dateLabel}><input type="date" value={movementForm.date} onChange={setM('date')} className={field} /></Field>
            {movementForm.type === 'IN' && (
              <Field label={ar ? 'تاريخ انتهاء الصلاحية' : 'Date de péremption'} hint={selected?.shelfLifeDays ? (ar ? `فارغ: ${selected.shelfLifeDays} يوم بعد الإيداع` : `Vide : ${selected.shelfLifeDays} j après le dépôt`) : undefined}>
                <input type="date" min={movementForm.date} value={movementForm.expiryDate} onChange={setM('expiryDate')} className={field} />
              </Field>
            )}
            <Field label={ar ? 'ثمن الوحدة (MAD)' : 'Prix unitaire (MAD)'}><input type="number" min="0" step="any" value={movementForm.unitPrice} onChange={setM('unitPrice')} className={field} /></Field>
            <Field label={ar ? 'المرجع' : 'Référence'}><input value={movementForm.reference} onChange={setM('reference')} className={field} /></Field>
          </div>
          {movementForm.type === 'IN' && (
            <div>
              <Field label={ar ? 'المورد' : 'Fournisseur'}>
                <select value={movementForm.supplierId} onChange={setM('supplierId')} className={field}>
                  <option value="">{ar ? '-- بدون مورد --' : '-- Aucun --'}</option>
                  {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </Field>
              <Link to="/coop?tab=contacts" className="text-xs text-teal-600 hover:underline">{ar ? 'إدارة الموردين' : 'Gérer les fournisseurs'}</Link>
            </div>
          )}
          <Field label={ar ? 'ملاحظات' : 'Notes'}><textarea rows={2} value={movementForm.notes} onChange={setM('notes')} className={field} /></Field>
          {errorBox}
          <button onClick={saveMovement} disabled={saving || !movementReady} className="w-full py-2.5 bg-teal-600 text-white rounded-xl font-medium text-sm hover:bg-teal-700 disabled:opacity-40">{ar ? 'حفظ' : 'Enregistrer'}</button>
        </Modal>
      )}
    </div>
  );
};

import React, { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { KeyRound, Check } from 'lucide-react';
import { authApi } from '../../lib/api';
import { useLanguage } from '../../contexts/LanguageContext';

export const ResetPasswordPage: React.FC = () => {
  const { lang } = useLanguage();
  const ar = lang === 'ar';
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') || '';

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (password.length < 8) return setError(ar ? 'يجب أن تتكون كلمة المرور من 8 أحرف على الأقل' : 'Au moins 8 caractères');
    if (password !== confirm) return setError(ar ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas');
    setLoading(true);
    try {
      await authApi.resetPassword(token, password);
      setDone(true);
      setTimeout(() => navigate('/login'), 2500);
    } catch (err: any) {
      const d = err.response?.data;
      setError((ar ? d?.messageAr : d?.message) || (ar ? 'حدث خطأ' : 'Une erreur est survenue'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 to-blue-100 dark:from-gray-900 dark:to-gray-800 flex items-center justify-center p-4" dir={ar ? 'rtl' : 'ltr'}>
      <div className="w-full max-w-md card p-6">
        {!token ? (
          <p className="text-sm text-red-600">{ar ? 'الرابط غير صالح.' : 'Lien invalide.'} <Link to="/forgot-password" className="underline">{ar ? 'اطلب رابطاً جديداً' : 'Demander un nouveau lien'}</Link></p>
        ) : done ? (
          <div className="text-center">
            <div className="w-14 h-14 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-3"><Check size={28} className="text-emerald-600" /></div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">{ar ? 'تم تغيير كلمة المرور' : 'Mot de passe modifié'}</h2>
            <p className="text-sm text-gray-500 mt-1">{ar ? 'جاري التحويل إلى صفحة الدخول...' : 'Redirection vers la connexion...'}</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="flex items-center gap-3 mb-2">
              <div className="w-10 h-10 bg-primary-100 dark:bg-primary-900/30 rounded-xl flex items-center justify-center"><KeyRound size={20} className="text-primary-600" /></div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-white">{ar ? 'كلمة مرور جديدة' : 'Nouveau mot de passe'}</h2>
            </div>
            {error && <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 rounded-lg text-sm text-red-600">{error}</div>}
            <div>
              <label className="label">{ar ? 'كلمة المرور الجديدة' : 'Nouveau mot de passe'}</label>
              <input type="password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </div>
            <div>
              <label className="label">{ar ? 'تأكيد كلمة المرور' : 'Confirmer le mot de passe'}</label>
              <input type="password" className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </div>
            <button type="submit" disabled={loading} className="btn-primary w-full justify-center py-2.5">
              {loading ? (ar ? 'جاري...' : 'En cours...') : (ar ? 'حفظ' : 'Enregistrer')}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

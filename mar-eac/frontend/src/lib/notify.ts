// App-wide error notification, usable outside React components.
// The ToastProvider listens for this event and shows a red toast.
export const API_ERROR_EVENT = 'app:error';

const fallback = () =>
  (localStorage.getItem('lang') || 'ar') === 'ar' ? 'حدث خطأ، حاول مرة أخرى' : 'Une erreur est survenue, réessayez';

export function errorMessage(err: any): string {
  return err?.response?.data?.message || (err?.message && !String(err.message).startsWith('Request failed') ? err.message : '') || fallback();
}

export function notifyError(err: any) {
  window.dispatchEvent(new CustomEvent(API_ERROR_EVENT, { detail: errorMessage(err) }));
}

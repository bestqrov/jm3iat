import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const CONTROLS = 'input, select, textarea';
const WAIT_MS = 10000; // the page, its data or its form may still be loading

const controlOf = (name: string): HTMLInputElement | null => {
  const el = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(name)}"]`);
  if (!el) return null;
  return (el.matches(CONTROLS) ? el : el.querySelector(CONTROLS)) as HTMLInputElement | null;
};

// Links such as /settings?focus=phone,city take the user to the exact field to fill:
// the first empty one of the list (or the first one), scrolled to, highlighted and focused.
// Pages mark their fields with data-field="name"; `add`, `edit`, `role` and `type` are read by
// the pages that must first open a form.
export const useFocusField = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const names = (params.get('focus') || '').split(',').filter(Boolean);
    if (!names.length) return;
    const start = Date.now();

    const timer = setInterval(() => {
      const found = names.map(controlOf).filter((c): c is HTMLInputElement => !!c);
      if (!found.length) {
        if (Date.now() - start > WAIT_MS) clearInterval(timer);
        return;
      }
      clearInterval(timer);
      const target = found.find((c) => !c.value.trim()) || found[0];
      target.focus({ preventScroll: true });
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      target.classList.add('field-highlight');
      // Content loading above the field may have moved it meanwhile
      setTimeout(() => {
        const r = target.getBoundingClientRect();
        if (r.top < 0 || r.bottom > window.innerHeight) target.scrollIntoView({ block: 'center' });
      }, 1200);
      setTimeout(() => target.classList.remove('field-highlight'), 4000);
      // Clean the address so that a refresh does not open the form again
      ['focus', 'add', 'edit', 'role', 'type'].forEach((k) => params.delete(k));
      navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash }, { replace: true });
    }, 100);
    return () => clearInterval(timer);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps
};

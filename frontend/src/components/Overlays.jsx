import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

export function Modal({ open, onClose, title, children, footer, wide = false }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-band/40" onClick={onClose} />
      <div className={`card float-shadow relative max-h-[88vh] w-full overflow-auto rounded-xl bg-card ${wide ? 'max-w-2xl' : 'max-w-md'}`}>
        <div className="hairline-b flex items-center justify-between px-5 py-4">
          <h3 className="h5">{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.close')}><X size={18} /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer ? <div className="hairline-t flex justify-end gap-2 px-5 py-4">{footer}</div> : null}
      </div>
    </div>
  );
}

export function Drawer({ open, onClose, title, children, side = 'right' }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-band/40" onClick={onClose} />
      <div className={`float-shadow absolute top-0 h-full w-full max-w-[400px] overflow-auto bg-card ${side === 'right' ? 'right-0 rounded-l-xxl' : 'left-0 rounded-r-xxl'}`}>
        <div className="hairline-b sticky top-0 flex items-center justify-between bg-card px-5 py-4">
          <h3 className="h5">{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.close')}><X size={18} /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function Sheet({ open, onClose, title, children }) {
  const { t } = useTranslation();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-band/40" onClick={onClose} />
      <div className="float-shadow relative max-h-[88vh] w-full max-w-lg overflow-auto rounded-t-xxl bg-card">
        <div className="hairline-b flex items-center justify-between px-5 py-4">
          <h3 className="h5">{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={t('ui.close')}><X size={18} /></button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

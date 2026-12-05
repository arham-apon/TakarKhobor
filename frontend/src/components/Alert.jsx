import { Info, CheckCircle2, AlertTriangle, XCircle, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

const ICONS = { info: Info, success: CheckCircle2, warning: AlertTriangle, danger: XCircle };

export function Alert({ tone = 'info', onDismiss, className = '', children }) {
  const { t } = useTranslation();
  const Icon = ICONS[tone] || Info;
  return (
    <div className={`alert alert-${tone} ${className}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={16} className="mt-0.5 shrink-0" />
      <div className="flex-1">{children}</div>
      {onDismiss ? (
        <button type="button" className="icon-btn" style={{ width: 24, height: 24 }} onClick={onDismiss} aria-label={t('ui.close')}>
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
}

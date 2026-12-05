import { Check, RefreshCw, AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Four-state sync light + the final discarded display (plan 5.3). Always labelled. */
export function SyncLight({ state, withLabel = true, className = '' }) {
  const { t } = useTranslation();
  const label = {
    saved: t('common.saved'),
    syncing: t('common.syncing'),
    synced: t('common.synced'),
    conflict: t('common.conflict'),
    discarded: t('common.discarded'),
  }[state] || state;
  return (
    <span className={`inline-flex items-center gap-1.5 xs ${className}`} title={label}>
      {state === 'saved' ? <span className="inline-block h-3 w-3 rounded-full border-2 border-muted" aria-hidden="true" /> : null}
      {state === 'syncing' ? <RefreshCw size={14} className="animate-spin text-teal" aria-hidden="true" /> : null}
      {state === 'synced' ? <Check size={14} className="text-success-strong" aria-hidden="true" /> : null}
      {state === 'conflict' ? <AlertCircle size={14} className="text-danger-strong" aria-hidden="true" /> : null}
      {state === 'discarded' ? <span className="inline-block h-3 w-3 rounded-full border-2 border-hairline line-through" aria-hidden="true" /> : null}
      {withLabel ? <span className={state === 'discarded' ? 'text-muted line-through' : 'text-muted'}>{label}</span> : null}
    </span>
  );
}

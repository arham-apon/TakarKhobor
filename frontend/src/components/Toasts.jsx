import { useEffect } from 'react';
import { useToasts } from '@/data/hooks';
import { useStore } from '@/store';
import { Alert } from '@/components/Alert';

function Toast({ toast }) {
  const dismiss = useStore((s) => s.dismissToast);
  useEffect(() => {
    const id = setTimeout(() => dismiss(toast.id), toast.ms || 4000);
    return () => clearTimeout(id);
  }, [toast.id, toast.ms, dismiss]);
  return (
    <Alert tone={toast.kind || 'info'} onDismiss={() => dismiss(toast.id)} className="float-shadow pointer-events-auto">
      {toast.textBn}
      {toast.action ? (
        <button type="button" className="btn-link ml-2 font-medium" onClick={toast.action.onClick}>{toast.action.label}</button>
      ) : null}
    </Alert>
  );
}

export function Toasts() {
  const toasts = useToasts();
  if (!toasts.length) return null;
  return (
    <div className="no-print pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4">
      {toasts.map((t) => <Toast key={t.id} toast={t} />)}
    </div>
  );
}

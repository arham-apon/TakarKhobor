import { useTranslation } from 'react-i18next';

export function Field({ label, error, hint, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      {label ? <span className="sm mb-1 block font-medium text-ink">{label}</span> : null}
      {children}
      {error ? <span className="xs mt-1 block text-danger-strong">{error}</span> : null}
      {!error && hint ? <span className="xs mt-1 block text-muted">{hint}</span> : null}
    </label>
  );
}

export function Input({ error, className = '', ...rest }) {
  return <input className={`field ${error ? 'field-error' : ''} ${className}`} {...rest} />;
}

export function Select({ className = '', children, ...rest }) {
  return <select className={`field ${className}`} {...rest}>{children}</select>;
}

export function Textarea({ className = '', ...rest }) {
  return <textarea className={`field ${className}`} rows={3} {...rest} />;
}

export function Stepper({ value, onChange, min = 0, max = 999 }) {
  const { t } = useTranslation();
  const set = (v) => onChange(Math.max(min, Math.min(max, v)));
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded-md border border-hairline bg-card">
      <button type="button" className="px-3 text-body hover:bg-control" onClick={() => set(value - 1)} aria-label={t('ui.stepperDecrease')}>−</button>
      <input
        className="w-14 border-x border-hairline bg-control text-center sm text-ink outline-none"
        value={value}
        inputMode="numeric"
        onChange={(e) => set(Number(e.target.value.replace(/\D/g, '')) || 0)}
        aria-label={t('ui.stepperValue')}
      />
      <button type="button" className="px-3 text-body hover:bg-control" onClick={() => set(value + 1)} aria-label={t('ui.stepperIncrease')}>+</button>
    </span>
  );
}

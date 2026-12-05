export function Tabs({ tabs, active, onChange, pill = false, className = '' }) {
  return (
    <div className={`flex gap-1 ${pill ? '' : 'hairline-b'} ${className}`} role="tablist">
      {tabs.map((tb) => (
        <button
          key={tb.id}
          type="button"
          role="tab"
          aria-selected={active === tb.id}
          className={pill ? `tab tab-pill ${active === tb.id ? 'tab-pill-active' : ''}` : `tab ${active === tb.id ? 'tab-active' : ''}`}
          onClick={() => onChange(tb.id)}
        >
          {tb.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled = false }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full transition-colors"
        style={{ background: checked ? 'var(--color-brand-strong)' : 'var(--color-card-soft)' }}
      >
        <span
          className="absolute top-0.5 h-5 w-5 rounded-full bg-card transition-all"
          style={{ left: checked ? '22px' : '2px' }}
        />
      </button>
      <span>
        <span className="sm block font-medium text-ink">{label}</span>
        {description ? <span className="xs block text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

export function Checkbox({ checked, onChange, label, disabled = false }) {
  return (
    <label className={`flex items-center gap-2 sm ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="h-4 w-4 rounded-xs accent-[#8e5e1f]"
      />
      <span className="text-body">{label}</span>
    </label>
  );
}

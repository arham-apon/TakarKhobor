import { Link } from 'react-router-dom';

export function ProgressBar({ value, max = 100, tone = 'brand', className = '' }) {
  const pct = max ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  const color = { brand: 'var(--color-brand-medium)', success: 'var(--color-success-strong)', warning: 'var(--color-warning)', danger: 'var(--color-danger-strong)', teal: 'var(--color-teal)' }[tone] || 'var(--color-brand-medium)';
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-control ${className}`} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
    </div>
  );
}

export function StatCard({ label, value, sub, to, tone = 'ink' }) {
  const color = { ink: 'text-ink', success: 'text-success-strong', warning: 'text-warning-strong', danger: 'text-danger-strong', teal: 'text-teal' }[tone];
  const body = (
    <>
      <p className="xs text-muted">{label}</p>
      <p className={`h3 mt-1 ${color}`}>{value}</p>
      {sub ? <p className="xs mt-1 text-muted">{sub}</p> : null}
    </>
  );
  if (to) return <Link to={to} className="card block p-4 hover:bg-brand-softer">{body}</Link>;
  return <div className="card p-4">{body}</div>;
}

export function EmptyState({ title, body, action }) {
  return (
    <div className="card flex flex-col items-center gap-2 px-6 py-10 text-center">
      <p className="h5">{title}</p>
      {body ? <p className="sm max-w-sm text-muted">{body}</p> : null}
      {action}
    </div>
  );
}

export function PageHeader({ title, sub, actions, tag }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="h3">{title}</h1>
          {tag}
        </div>
        {sub ? <p className="sm mt-1 text-muted">{sub}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Avatar({ name, size = 36 }) {
  const initials = (name || '?').trim().slice(0, 1);
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-brand-soft font-serif font-medium text-brand-strong"
      style={{ width: size, height: size, fontSize: size * 0.45 }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function StatusChip({ status, label }) {
  const tone = { paid: 'success', partial: 'warning', missed: 'danger', pending: 'neutral', paused: 'teal', upcoming: 'neutral' }[status] || 'neutral';
  return <span className={`badge badge-${tone}`}>{label}</span>;
}

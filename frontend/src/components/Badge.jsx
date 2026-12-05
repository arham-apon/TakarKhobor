export function Badge({ tone = 'neutral', className = '', children }) {
  return <span className={`badge badge-${tone} ${className}`}>{children}</span>;
}

export function Chip({ active = false, className = '', children, ...rest }) {
  return (
    <button type="button" className={`chip ${active ? 'chip-active' : ''} ${className}`} {...rest}>
      {children}
    </button>
  );
}

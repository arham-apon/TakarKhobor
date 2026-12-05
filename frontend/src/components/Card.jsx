export function Card({ className = '', children, ...rest }) {
  return <div className={`card ${className}`} {...rest}>{children}</div>;
}

export function Panel({ className = '', children, ...rest }) {
  return <div className={`panel ${className}`} {...rest}>{children}</div>;
}

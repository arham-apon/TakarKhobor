export function Button({ variant = 'primary', size = '', block = false, className = '', type = 'button', ...rest }) {
  const cls = ['btn', `btn-${variant}`, size ? `btn-${size}` : '', block ? 'btn-block' : '', className].filter(Boolean).join(' ');
  return <button type={type} className={cls} {...rest} />;
}

export function IconButton({ className = '', ...rest }) {
  return <button type="button" className={`icon-btn ${className}`} {...rest} />;
}

import { QRCodeSVG } from 'qrcode.react';

export function QrCode({ value, size = 148 }) {
  return (
    <span className="inline-block rounded-md bg-card p-2" style={{ border: '1px solid var(--color-hairline)' }}>
      <QRCodeSVG value={value} size={size} bgColor="#FFFFFF" fgColor="#2E2E2E" level="M" />
    </span>
  );
}

/** Pre-recorded demo clip player; the honesty label is always visible (plan 6.3). */
export function AudioPlayer({ src, label, note }) {
  return (
    <div className="card bg-brand-softer p-3">
      <audio controls src={src} className="w-full" preload="none" />
      <p className="xs mt-2 text-brand-strong">{label}</p>
      {note ? <p className="xs mt-1 text-muted">{note}</p> : null}
    </div>
  );
}

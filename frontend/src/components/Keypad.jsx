import { Delete, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toBnDigits } from '@/lib/bn';

/** Bangla-digit keypad (plan 5.1). Value is kept as ASCII digits internally. */
export function Keypad({ value, onChange }) {
  const { t } = useTranslation();
  const press = (d) => onChange(String(value || '') + d);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0'];
  return (
    <div>
      <div className="field mb-3 flex items-center justify-end font-medium" style={{ fontSize: 24 }} aria-live="polite">
        {value ? toBnDigits(value) : '০'}
      </div>
      <div className="grid grid-cols-3 gap-2">
        {keys.map((k) => (
          <button key={k} type="button" className="kbd-key" onClick={() => press(k)}>{toBnDigits(k)}</button>
        ))}
        <button type="button" className="kbd-key flex items-center justify-center" onClick={() => onChange(String(value || '').slice(0, -1))} aria-label={t('ui.keypadDelete')}>
          <Delete size={20} />
        </button>
        <button type="button" className="kbd-key flex items-center justify-center" onClick={() => onChange('')} aria-label={t('ui.keypadClear')}>
          <RotateCcw size={18} />
        </button>
      </div>
    </div>
  );
}

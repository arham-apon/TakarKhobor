import { FlaskConical, Sparkles } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Mandatory honesty tags (plan appendix). */
export function SampleTag({ className = '' }) {
  const { t } = useTranslation();
  return (
    <span className={`badge badge-outline ${className}`}>
      <FlaskConical size={12} /> {t('common.sampleTag')}
    </span>
  );
}

export function DemoLabel({ text, className = '' }) {
  return (
    <span className={`badge badge-brand ${className}`}>
      <Sparkles size={12} /> {text}
    </span>
  );
}

import { Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Permanent global mockup banner (plan rule 3). */
export function Banner() {
  const { t } = useTranslation();
  return (
    <div className="no-print bg-teal px-4 py-2 text-cream">
      <p className="xs mx-auto flex max-w-6xl items-start gap-2">
        <Info size={14} className="mt-0.5 shrink-0 text-brand" />
        <span>{t('common.banner')}</span>
      </p>
    </div>
  );
}

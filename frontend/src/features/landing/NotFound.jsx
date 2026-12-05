import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useLang } from '@/data/hooks';
import { formatNumber } from '@/lib/bn';

export function NotFound() {
  const { t } = useTranslation();
  const lang = useLang();
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="h1 text-brand-medium">{formatNumber(404, lang)}</p>
      <h1 className="h3 mt-2">{t('common.notFound')}</h1>
      <p className="sm mt-2 text-muted">{t('common.notFoundBody')}</p>
      <Link to="/" className="btn btn-primary mt-6">{t('common.goHome')}</Link>
    </div>
  );
}

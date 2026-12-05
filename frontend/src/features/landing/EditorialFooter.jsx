import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { SampleTag } from '@/components/Labels';

const ANCHORS = [
  ['home', 'landing.edNavHome'],
  ['problem', 'landing.edNavProblem'],
  ['features', 'landing.edNavFeatures'],
  ['how', 'landing.edNavHow'],
  ['personas', 'landing.edNavPersonas'],
];

/** Editorial multi-column footer with an oversized clipped watermark. */
export function EditorialFooter() {
  const { t } = useTranslation();
  const go = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <footer className="relative mt-10 overflow-hidden bg-card">
      <div className="hairline-t mx-auto grid max-w-[1400px] gap-10 px-4 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="h6">{t('landing.edFootPersonas')}</p>
          <ul className="sm mt-3 space-y-2">
            <li><Link className="link" to="/officer">{t('landing.edP1Title')}</Link></li>
            <li><Link className="link" to="/sim/phone">{t('landing.edP2Title')}</Link></li>
            <li><Link className="link" to="/manager">{t('landing.edP3Title')}</Link></li>
            <li><Link className="link" to="/p">{t('nav.passbook')}</Link></li>
          </ul>
        </div>
        <div>
          <p className="h6">{t('landing.edFootSections')}</p>
          <ul className="sm mt-3 space-y-2">
            {ANCHORS.map(([id, key]) => (
              <li key={id}>
                <button type="button" className="link" onClick={() => go(id)}>{t(key)}</button>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="h6">{t('landing.edFootLearn')}</p>
          <ul className="sm mt-3 space-y-2">
            <li><Link className="link" to="/about-mockup">{t('nav.about')}</Link></li>
            <li><Link className="link" to="/p/T0103K7Q2M9X4T10">{t('landing.edFootSamplePassbook')}</Link></li>
          </ul>
        </div>
        <div>
          <SampleTag />
          <p className="xs mt-3 text-muted">{t('landing.edFootDisclosure')}</p>
        </div>
      </div>
      <div className="hairline-t mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-4">
        <p className="xs text-muted">© ২০২৬ টাকার খবর · MIT · frontend-only mockup</p>
        <p className="xs text-muted">{t('landing.edFootCredit')}</p>
      </div>
      {/* Oversized low-opacity wordmark clipped along the bottom edge */}
      <div aria-hidden="true" className="pointer-events-none relative h-[16vw] max-h-56 overflow-hidden">
        <p className="absolute inset-x-0 top-0 translate-y-[18%] whitespace-nowrap text-center font-serif text-[17vw] font-medium leading-none text-ink opacity-[0.06]">
          টাকার খবর
        </p>
      </div>
    </footer>
  );
}

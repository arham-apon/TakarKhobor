import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { useStore } from '@/store';
import { PillNavbar } from '@/features/landing/PillNavbar';
import { AmbientLineArt } from '@/features/landing/AmbientLineArt';
import { ExpandingHeroShowcase } from '@/features/landing/ExpandingHeroShowcase';
import { EditorialPhotoBand } from '@/features/landing/EditorialPhotoBand';
import { StickyRealitySplit } from '@/features/landing/StickyRealitySplit';
import { AgenticProofBento } from '@/features/landing/AgenticProofBento';
import { WorkflowSteps } from '@/features/landing/WorkflowSteps';
import { PersonaSpotlightGrid } from '@/features/landing/PersonaSpotlightGrid';
import { EditorialFooter } from '@/features/landing/EditorialFooter';

/**
 * Warm-editorial minimalist landing with scroll-driven scrollytelling.
 * All surfaces map to the existing Organic / forest-green theme tokens.
 */
export function Landing() {
  const { t } = useTranslation();
  const setPersona = useStore((s) => s.setPersona);
  return (
    <div className="relative">
      <PillNavbar />

      {/* ---- Hero ---- */}
      <section id="home" className="relative scroll-mt-24 overflow-hidden bg-page">
        <AmbientLineArt />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-10 pt-16 text-center">
          <span className="badge badge-brand">{t('landing.edHeroBadge')}</span>
          <h1 className="h1 mx-auto mt-6 max-w-4xl" style={{ fontSize: 56, lineHeight: 1.15 }}>
            {t('landing.edHeroLine1')}<br />{t('landing.edHeroLine2')}
          </h1>
          <p className="body-lg mx-auto mt-6 max-w-2xl text-body">{t('landing.edHeroSub')}</p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
            <Link to="/officer" onClick={() => setPersona('officer')} className="btn btn-primary rounded-full">
              {t('landing.edActOfficer')} <ArrowRight size={16} />
            </Link>
            <Link to="/manager" onClick={() => setPersona('manager')} className="btn btn-outline rounded-full">
              {t('landing.edActManager')}
            </Link>
            <Link to="/sim/phone" onClick={() => setPersona('borrower')} className="btn btn-outline rounded-full">
              {t('landing.edActBorrower')}
            </Link>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-5">
            <Link to="/p/T0103K7Q2M9X4T10" className="sm link">{t('landing.edActPassbook')}</Link>
            <Link to="/about-mockup" className="sm font-medium text-ink underline decoration-brand-medium decoration-2 underline-offset-4 hover:text-brand-strong">
              {t('landing.edActAbout')}
            </Link>
          </div>
        </div>

        {/* scroll-linked expanding showcase peeking above the fold */}
        <div className="relative pb-2">
          <ExpandingHeroShowcase />
        </div>
      </section>

      <EditorialPhotoBand />
      <StickyRealitySplit />
      <AgenticProofBento />
      <WorkflowSteps />
      <PersonaSpotlightGrid />
      <EditorialFooter />
    </div>
  );
}

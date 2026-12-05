import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Smartphone, Briefcase, BookOpen, WifiOff, RefreshCw, Receipt, LayoutDashboard, Check } from 'lucide-react';
import { SampleTag } from '@/components/Labels';
import { useStore } from '@/store';
import { useLang } from '@/data/hooks';
import { formatNumber } from '@/lib/bn';

/**
 * Landing in the AristaTerra editorial style (light canvas, giant centered serif
 * headline, centered pill nav, full-bleed photo fading into the page) rendered
 * with the TypeUI Organic token set. Photos are self-hosted static assets.
 * All copy follows the header language via t('landing.*').
 */
export function Landing() {
  const { t } = useTranslation();
  const lang = useLang();
  const setPersona = useStore((s) => s.setPersona);
  const personas = [
    { id: 'officer', to: '/officer', Icon: Smartphone, title: t('common.personaOfficer'), body: t('landing.personaOfficerBody'), card: 'bg-brand text-ink', border: '2px solid var(--color-brand-medium)' },
    { id: 'manager', to: '/manager', Icon: Briefcase, title: t('common.personaManager'), body: t('landing.personaManagerBody'), card: 'bg-card text-ink', border: '1px solid var(--color-hairline)' },
    { id: 'borrower', to: '/p', Icon: BookOpen, title: t('common.personaBorrower'), body: t('landing.personaBorrowerBody'), card: 'bg-band text-cream', border: '1px solid #3a3a3a' },
  ];
  const steps = [
    { Icon: WifiOff, title: t('landing.step1Title'), body: t('landing.step1Body') },
    { Icon: RefreshCw, title: t('landing.step2Title'), body: t('landing.step2Body') },
    { Icon: Receipt, title: t('landing.step3Title'), body: t('landing.step3Body') },
    { Icon: LayoutDashboard, title: t('landing.step4Title'), body: t('landing.step4Body') },
  ];
  const promises = [
    t('landing.promise1'),
    t('landing.promise2'),
    t('landing.promise3'),
    t('landing.promise4'),
  ];
  return (
    <div className="relative">
      {/* ---- Hero: light canvas + faint column guides + centered editorial type ---- */}
      <section className="relative overflow-hidden bg-page">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{ backgroundImage: 'linear-gradient(to right, var(--color-hairline) 1px, transparent 1px)', backgroundSize: '25% 100%' }}
        />
        <div className="relative mx-auto max-w-[1400px] px-4 pb-12 pt-16 text-center">
          <span className="badge badge-brand">{t('landing.heroBadge')}</span>
          <h1 className="h1 mx-auto mt-6 max-w-4xl" style={{ fontSize: 62, lineHeight: 1.12 }}>
            {t('landing.heroLine1')}<br />{t('landing.heroLine2')}
          </h1>
          <p className="body-lg mx-auto mt-6 max-w-2xl text-body">
            {t('landing.heroSub')}
          </p>
          <p className="sm mx-auto mt-3 max-w-xl text-muted">
            {t('landing.heroNote')}
          </p>
          <div className="mt-9 flex flex-wrap items-center justify-center gap-6">
            <Link
              to="/officer"
              onClick={() => setPersona('officer')}
              className="btn btn-lg rounded-full bg-teal text-cream"
              style={{ border: '1px solid var(--color-teal)' }}
            >
              {t('landing.startDemo')} <ArrowRight size={18} />
            </Link>
            <Link to="/about-mockup" className="sm font-medium text-ink underline decoration-brand-medium decoration-2 underline-offset-4 hover:text-brand-strong">
              {t('landing.realVsSimulated')}
            </Link>
          </div>
        </div>

        {/* ---- Full-bleed photo fading up into the canvas ---- */}
        <div className="relative h-[420px] sm:h-[620px]">
          <img
            src="/img/hero-group.jpg"
            alt={t('landing.heroAlt')}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ filter: 'saturate(0.95)', objectPosition: 'center 40%' }}
          />
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(to bottom, var(--color-page) 0%, rgba(245,245,245,0.6) 14%, rgba(245,245,245,0) 44%)' }}
          />
          <div className="absolute inset-0 bg-teal/10" />
          <span className="xs absolute bottom-2 right-3 rounded-full bg-band/60 px-3 py-1 text-cream">
            {t('landing.heroCredit')}
          </span>
        </div>
      </section>

      {/* ---- Persona cards: sharp rectangles overlapping the photo ---- */}
      <section className="relative mx-auto -mt-24 max-w-[1400px] px-4">
        <div className="grid gap-4 md:grid-cols-3">
          {personas.map(({ id, to, Icon, title, body, card, border }) => (
            <Link key={id} to={to} onClick={() => setPersona(id)} className={`rounded-none p-6 ${card}`} style={{ border }}>
              <Icon size={24} />
              <p className="h4 mt-3" style={{ color: 'inherit' }}>{title}</p>
              <p className="sm mt-2 opacity-80">{body}</p>
              <span className="sm mt-4 inline-flex items-center gap-1 font-medium">{t('landing.open')} <ArrowRight size={14} /></span>
            </Link>
          ))}
        </div>
      </section>

      {/* ---- Story: copy + second photo ---- */}
      <section className="mx-auto grid max-w-[1400px] items-center gap-10 px-4 py-16 lg:grid-cols-2">
        <div>
          <h2 className="h2">{t('landing.storyTitle')}</h2>
          <p className="body-lg mt-4 text-body">
            {t('landing.storyBody')}
          </p>
          <ul className="mt-6 space-y-3">
            {promises.map((p) => (
              <li key={p} className="sm flex items-start gap-2 text-body">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-strong"><Check size={12} /></span>
                {p}
              </li>
            ))}
          </ul>
          <Link to="/about-mockup" className="btn btn-primary mt-7">{t('landing.featureListCta')} <ArrowRight size={16} /></Link>
        </div>
        <figure className="overflow-hidden rounded-xxl" style={{ border: '1px solid var(--color-hairline)' }}>
          <img src="/img/loan-handover-hd.jpg" alt={t('landing.storyAlt')} className="h-[320px] w-full object-cover" />
          <figcaption className="xs bg-card px-4 py-2 text-muted">{t('landing.storyCaption')}</figcaption>
        </figure>
      </section>

      {/* ---- Four steps ---- */}
      <section className="mx-auto max-w-[1400px] px-4 pb-16">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(({ Icon, title, body }, i) => (
            <div key={title} className="text-center">
              <span className="badge badge-brand">{t('landing.stepBadge', { n: formatNumber(i + 1, lang) })}</span>
              <div className="mx-auto mt-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-soft text-brand-strong"><Icon size={19} /></div>
              <p className="h5 mt-3">{title}</p>
              <p className="sm mt-2 text-muted">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---- Dark feature band ---- */}
      <section className="band-dark mx-4 py-14 text-cream">
        <div className="mx-auto max-w-5xl px-4 text-center">
          <h2 className="h2" style={{ color: 'var(--color-cream)' }}>{t('landing.honestTitle')}</h2>
          <p className="sm mx-auto mt-3 max-w-2xl text-cream/70">
            {t('landing.honestBody')}
          </p>
          <div className="mt-8 grid gap-4 text-left sm:grid-cols-3">
            {[
              [t('landing.bandOfflineTitle'), t('landing.bandOfflineBody')],
              [t('landing.bandTamperTitle'), t('landing.bandTamperBody')],
              [t('landing.bandDisasterTitle'), t('landing.bandDisasterBody')],
            ].map(([title, body]) => (
              <div key={title} className="rounded-none bg-teal p-4">
                <p className="h6" style={{ color: 'var(--color-cream)' }}>{title}</p>
                <p className="sm mt-2 text-cream/80">{body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-[1400px] px-4 py-10">
        <div className="hairline-t flex flex-wrap items-center justify-between gap-3 pt-6">
          <SampleTag />
          <p className="xs text-muted">{t('landing.footer')}</p>
        </div>
      </footer>
    </div>
  );
}

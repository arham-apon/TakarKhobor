import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Smartphone, BookOpen, Briefcase, ArrowRight, ShieldCheck } from 'lucide-react';
import { Card } from '@/components/Card';
import { useStore } from '@/store';

const PERSONAS = [
  { id: 'officer', to: '/officer', Icon: Smartphone, n: '1' },
  { id: 'borrower', to: '/sim/phone', Icon: BookOpen, n: '2' },
  { id: 'manager', to: '/manager', Icon: Briefcase, n: '3' },
];
const FEATURES = ['1', '2', '3'];

/** Three persona entry cards + spotlight inverted ledger card + 3 feature cards. */
export function PersonaSpotlightGrid() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const setPersona = useStore((s) => s.setPersona);
  const rise = (i) => ({
    initial: reduce ? false : { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { amount: 0.25, once: true },
    transition: { duration: 0.5, delay: reduce ? 0 : i * 0.07 },
  });
  return (
    <section id="personas" className="mx-auto max-w-[1400px] scroll-mt-24 px-4 py-16">
      <p className="badge badge-brand">{t('landing.edPersonaEyebrow')}</p>
      <h2 className="h2 mt-4">{t('landing.edPersonaTitle')}</h2>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        {PERSONAS.map(({ id, to, Icon, n }, i) => (
          <motion.div key={id} {...rise(i)}>
            <Card className="flex h-full flex-col p-6">
              <Icon size={24} className="text-brand-strong" />
              <p className="h5 mt-3">{t(`landing.edP${n}Title`)}</p>
              <p className="sm mt-2 flex-1 text-body">{t(`landing.edP${n}Body`)}</p>
              <Link to={to} onClick={() => setPersona(id)} className="btn btn-primary mt-4 self-start">
                {t(`landing.edP${n}Cta`)} <ArrowRight size={15} />
              </Link>
            </Card>
          </motion.div>
        ))}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-4">
        <motion.div {...rise(0)}>
          <div className="h-full rounded-xl bg-band p-6 text-cream">
            <span className="badge badge-brand"><ShieldCheck size={12} /> {t('landing.edSpotBadge')}</span>
            <p className="h5 mt-3" style={{ color: 'var(--color-cream)' }}>{t('landing.edSpotTitle')}</p>
            <p className="sm mt-2 text-cream/80">{t('landing.edSpotBody')}</p>
          </div>
        </motion.div>
        {FEATURES.map((n, i) => (
          <motion.div key={n} {...rise(i + 1)}>
            <Card className="h-full p-6">
              <p className="h6">{t(`landing.edF${n}Title`)}</p>
              <p className="sm mt-2 text-body">{t(`landing.edF${n}Body`)}</p>
            </Card>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

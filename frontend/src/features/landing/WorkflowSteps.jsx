import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

const STEPS = ['1', '2', '3', '4'];

/** Numbered 4-step workflow with staggered fade-up on view. */
export function WorkflowSteps() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  return (
    <section id="how" className="mx-auto max-w-[1400px] scroll-mt-24 px-4 py-16">
      <p className="badge badge-brand">{t('landing.edHowEyebrow')}</p>
      <h2 className="h2 mt-4">{t('landing.edHowTitle')}</h2>
      <div className="mt-10 grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((n, i) => (
          <motion.div
            key={n}
            initial={reduce ? false : { opacity: 0, y: 24 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ amount: 0.3, once: true }}
            transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.1 }}
          >
            <p className="font-serif text-5xl font-medium tabular-nums text-brand-medium">{t(`landing.edStep${n}Num`)}</p>
            <p className="h5 mt-3">{t(`landing.edStep${n}Title`)}</p>
            <p className="sm mt-2 text-muted">{t(`landing.edStep${n}Body`)}</p>
          </motion.div>
        ))}
      </div>
    </section>
  );
}

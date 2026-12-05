import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Card } from '@/components/Card';

const STATS = ['1', '2', '3', '4'];

/** Contrast-illumination statement + 40/60 sticky split with scrolling stat cards. */
export function StickyRealitySplit() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  return (
    <section id="problem" className="mx-auto max-w-[1400px] scroll-mt-24 px-4 py-20">
      <motion.p
        initial={reduce ? false : { opacity: 0.25 }}
        whileInView={{ opacity: 1 }}
        viewport={{ amount: 0.6, once: true }}
        transition={{ duration: 0.9, ease: 'easeOut' }}
        className="h2 mx-auto max-w-4xl text-center"
      >
        {t('landing.edIllum')}
      </motion.p>

      <div className="mt-16 grid gap-10 lg:grid-cols-[2fr_3fr]">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <p className="badge badge-brand">{t('landing.edRealityEyebrow')}</p>
          <h2 className="h2 mt-4">{t('landing.edRealityHeadline')}</h2>
          <p className="sm mt-4 text-body">{t('landing.edSdgNote')}</p>
        </div>
        <div className="space-y-4">
          {STATS.map((n, i) => (
            <motion.div
              key={n}
              initial={reduce ? false : { opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ amount: 0.4, once: true }}
              transition={{ duration: 0.5, delay: reduce ? 0 : i * 0.05 }}
            >
              <Card className="p-6">
                <p className="h3 text-teal">{t(`landing.edStat${n}Num`)}</p>
                <p className="sm mt-2 text-body">{t(`landing.edStat${n}Body`)}</p>
              </Card>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

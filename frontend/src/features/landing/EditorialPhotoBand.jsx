import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';

/** Full-bleed editorial photo band (the high-res borrower group photo). */
export function EditorialPhotoBand() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  return (
    <motion.section
      initial={reduce ? false : { opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ amount: 0.2, once: true }}
      transition={{ duration: 0.8 }}
      className="relative h-[380px] overflow-hidden sm:h-[540px]"
    >
      <img
        src="/img/hero-group.jpg"
        alt={t('landing.edFootCredit')}
        className="absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: 'center 32%', filter: 'saturate(0.95)' }}
      />
      <div
        className="absolute inset-0"
        style={{ background: 'linear-gradient(to bottom, var(--color-page) 0%, rgba(245,245,245,0) 22%, rgba(245,245,245,0) 78%, var(--color-page) 100%)' }}
      />
      <div className="absolute inset-0 bg-teal/10" />
      <span className="xs absolute bottom-3 right-4 rounded-full bg-band/60 px-3 py-1 text-cream">
        {t('landing.edFootCredit')}
      </span>
    </motion.section>
  );
}

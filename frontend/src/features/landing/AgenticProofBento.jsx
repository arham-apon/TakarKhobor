import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Check, Mic } from 'lucide-react';
import { Card } from '@/components/Card';

const LOG = [
  ['parse_bangla_voice', '140ms', 'landing.edLog1'],
  ['check_entry_guard', '12ms', 'landing.edLog2'],
  ['compute_risk_radar', '38ms', 'landing.edLog3'],
  ['verify_brief_numbers', '9ms', 'landing.edLog4'],
];

/** Two-column proof bento: light voice/validation card vs dark agentic execution log. */
export function AgenticProofBento() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const rise = (i) => ({
    initial: reduce ? false : { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { amount: 0.3, once: true },
    transition: { duration: 0.5, delay: reduce ? 0 : i * 0.08 },
  });
  return (
    <section id="features" className="mx-auto max-w-[1400px] scroll-mt-24 px-4 py-16">
      <p className="badge badge-brand">{t('landing.edBentoEyebrow')}</p>
      <h2 className="h2 mt-4">{t('landing.edBentoTitle')}</h2>
      <div className="mt-8 grid gap-4 lg:grid-cols-2">
        <motion.div {...rise(0)}>
          <Card className="h-full p-6">
            <p className="h5">{t('landing.edVoiceTitle')}</p>
            <p className="body-lg mt-4 flex items-start gap-2 rounded-md bg-control px-4 py-3 italic text-ink">
              <Mic size={18} className="mt-1 shrink-0 text-brand-strong" />
              {t('landing.edVoiceLine')}
            </p>
            <ul className="mt-4 space-y-2">
              {['1', '2', '3'].map((n) => (
                <li key={n} className="sm flex items-start gap-2 text-body">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success-soft text-success-strong"><Check size={12} /></span>
                  {t(`landing.edCheck${n}`)}
                </li>
              ))}
            </ul>
          </Card>
        </motion.div>
        <motion.div {...rise(1)}>
          <div className="h-full rounded-xl bg-teal p-6 text-cream">
            <p className="h5" style={{ color: 'var(--color-cream)' }}>{t('landing.edPipelineTitle')}</p>
            <div className="mt-4 space-y-3 font-mono text-[13px]">
              {LOG.map(([tool, ms, key]) => (
                <div key={tool} className="rounded-md bg-teal-deep/60 px-3 py-2">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="rounded-xs bg-brand px-1.5 py-0.5 text-ink">{tool}</span>
                    <span className="rounded-full bg-cream/15 px-2 py-0.5 text-cream/80">{ms}</span>
                  </span>
                  <span className="mt-1 block text-cream/90">→ {t(key)}</span>
                </div>
              ))}
            </div>
            <p className="xs mt-4 text-cream/70">{t('landing.edBentoTag')}</p>
          </div>
        </motion.div>
      </div>
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { RefreshCw, RotateCcw } from 'lucide-react';
import { SyncLight } from '@/components/SyncLight';
import { Button } from '@/components/Button';
import { Avatar } from '@/components/Display';
import { useLang } from '@/data/hooks';
import { formatMoney } from '@/lib/bn';

const SAMPLE = [
  { id: 'rahima', name: 'রহিমা খাতুন', nameEn: 'Rahima Khatun', amount: 500, kind: 'full' },
  { id: 'korima', name: 'করিমা আক্তার', nameEn: 'Korima Akter', amount: 300, kind: 'partial' },
  { id: 'amena', name: 'আমেনা খাতুন', nameEn: 'Amena Khatun', amount: 0, kind: 'missed' },
];
const ORDER = ['saved', 'syncing', 'synced'];

/**
 * Signature scroll-linked showcase: a cropped rounded preview that expands to
 * full-bleed as the hero scrolls, with inner parallax. Inside: a live mini
 * collection grid with the 4-state sync lights (in-memory, sample data).
 */
export function ExpandingHeroShowcase() {
  const { t } = useTranslation();
  const lang = useLang();
  const reduce = useReducedMotion();
  const ref = useRef(null);
  const [vw, setVw] = useState(() => (typeof window === 'undefined' ? 1024 : window.innerWidth));
  const [states, setStates] = useState({ rahima: 'saved', korima: 'saved', amena: 'saved' });
  const timers = useRef([]);

  useEffect(() => {
    const onResize = () => setVw(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); timers.current.forEach(clearTimeout); };
  }, []);

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const start = Math.min(1024, vw);
  const width = useTransform(scrollYProgress, [0, 1], [start, vw]);
  const radius = useTransform(scrollYProgress, [0, 1], [24, 12]);
  const innerScale = useTransform(scrollYProgress, [0, 1], [1.04, 1]);

  const cycle = (id) => setStates((s) => ({ ...s, [id]: ORDER[(ORDER.indexOf(s[id]) + 1) % ORDER.length] }));
  const syncAll = () => {
    setStates({ rahima: 'syncing', korima: 'syncing', amena: 'syncing' });
    timers.current.push(setTimeout(() => setStates({ rahima: 'synced', korima: 'synced', amena: 'conflict' }), reduce ? 0 : 900));
  };
  const reset = () => setStates({ rahima: 'saved', korima: 'saved', amena: 'saved' });

  const kindLabel = { full: t('landing.edFull'), partial: t('landing.edPartial'), missed: t('landing.edMissed') };

  return (
    <motion.div
      ref={ref}
      style={reduce ? undefined : { width, borderRadius: radius }}
      className={`relative mx-auto overflow-hidden bg-card ${reduce ? 'max-w-5xl rounded-3xl' : ''}`}
    >
      <motion.div style={reduce ? undefined : { scale: innerScale }} className="p-5 sm:p-8" >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="h5">{t('landing.edShowcaseTitle')}</p>
            <p className="xs text-muted">{t('landing.edTapHint')}</p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={syncAll}><RefreshCw size={14} /> {t('landing.edSyncAll')}</Button>
            <Button size="sm" variant="secondary" onClick={reset}><RotateCcw size={14} /> {t('landing.edReset')}</Button>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {SAMPLE.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => cycle(b.id)}
              className="card flex flex-col gap-2 p-4 text-left hover:bg-brand-softer"
            >
              <span className="flex items-center gap-2">
                <Avatar name={lang === 'bn' ? b.name : b.nameEn} size={32} />
                <span className="sm font-medium text-ink">{lang === 'bn' ? b.name : b.nameEn}</span>
              </span>
              <span className="xs text-muted">
                {b.kind === 'missed' ? kindLabel.missed : `${kindLabel[b.kind]} · ${formatMoney(b.amount, lang)}`}
              </span>
              <SyncLight state={states[b.id]} />
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-4 rounded-md bg-control px-4 py-3">
          {['saved', 'syncing', 'synced', 'conflict'].map((s) => <SyncLight key={s} state={s} />)}
        </div>
      </motion.div>
    </motion.div>
  );
}

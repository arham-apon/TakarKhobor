import { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { Logo, LangToggle } from '@/components/Chrome';
import { Button } from '@/components/Button';

const SECTIONS = [
  ['home', 'landing.edNavHome'],
  ['problem', 'landing.edNavProblem'],
  ['features', 'landing.edNavFeatures'],
  ['how', 'landing.edNavHow'],
  ['personas', 'landing.edNavPersonas'],
];

/** Floating sticky pill navigation with a sliding active indicator (layoutId). */
export function PillNavbar() {
  const { t } = useTranslation();
  const reduce = useReducedMotion();
  const [active, setActive] = useState('home');

  useEffect(() => {
    const onScroll = () => {
      let current = 'home';
      for (const [id] of SECTIONS) {
        const el = document.getElementById(id);
        if (el && el.offsetTop <= window.scrollY + 160) current = id;
      }
      setActive(current);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const go = (id) => {
    document.getElementById(id)?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <header className="no-print sticky top-0 z-40 bg-page/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-3 px-4 py-3">
        <Logo to="/" />
        <nav className="hidden items-center rounded-full bg-teal p-1 md:flex" aria-label="sections">
          {SECTIONS.map(([id, key]) => (
            <button
              key={id}
              type="button"
              onClick={() => go(id)}
              className={`relative rounded-full px-4 py-1.5 sm transition-colors ${active === id ? 'text-ink' : 'text-cream/80 hover:text-cream'}`}
            >
              {active === id ? (
                <motion.span
                  layoutId="nav-pill"
                  className="absolute inset-0 rounded-full bg-brand"
                  transition={reduce ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 32 }}
                />
              ) : null}
              <span className="relative z-10">{t(key)}</span>
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LangToggle />
          <Button className="rounded-full" onClick={() => go('personas')}>{t('landing.edNavCta')}</Button>
        </div>
      </div>
    </header>
  );
}

import { motion, useReducedMotion } from 'framer-motion';

/**
 * Peripheral ambient line-art (plan: hero margins). Thin 1.5px stroke inline SVGs
 * with a continuous low-amplitude float. Static when prefers-reduced-motion.
 */
function Float({ children, className, duration = 5.5, delay = 0 }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={`pointer-events-none absolute hidden text-teal/50 lg:block ${className}`}
      animate={reduce ? undefined : { y: [-6, 6, -6] }}
      transition={reduce ? undefined : { duration, delay, repeat: Infinity, ease: 'easeInOut' }}
      aria-hidden="true"
    >
      {children}
    </motion.div>
  );
}

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' };

export function AmbientLineArt() {
  return (
    <>
      {/* passbook / ledger */}
      <Float className="left-3 top-28" duration={5.2}>
        <svg width="86" height="86" viewBox="0 0 86 86" {...S}>
          <rect x="18" y="14" width="50" height="60" rx="6" />
          <path d="M26 14v60" />
          <path d="M34 28h26M34 40h26M34 52h18" />
          <circle cx="22" cy="24" r="1.6" /><circle cx="22" cy="40" r="1.6" /><circle cx="22" cy="56" r="1.6" />
        </svg>
      </Float>
      {/* Taka coin + seedling */}
      <Float className="bottom-16 left-8" duration={6} delay={0.6}>
        <svg width="80" height="80" viewBox="0 0 80 80" {...S}>
          <circle cx="34" cy="50" r="20" />
          <path d="M28 44h12M34 44v14M28 50h8" />
          <path d="M52 34c0-10 8-16 16-16 0 10-8 16-16 16z" />
          <path d="M52 34v10" />
        </svg>
      </Float>
      {/* feature phone */}
      <Float className="right-3 top-32" duration={5.6} delay={0.3}>
        <svg width="76" height="86" viewBox="0 0 76 86" {...S}>
          <rect x="22" y="12" width="32" height="62" rx="7" />
          <rect x="28" y="20" width="20" height="14" rx="2" />
          <circle cx="30" cy="44" r="1.6" /><circle cx="38" cy="44" r="1.6" /><circle cx="46" cy="44" r="1.6" />
          <circle cx="30" cy="52" r="1.6" /><circle cx="38" cy="52" r="1.6" /><circle cx="46" cy="52" r="1.6" />
          <circle cx="30" cy="60" r="1.6" /><circle cx="38" cy="60" r="1.6" /><circle cx="46" cy="60" r="1.6" />
          <path d="M38 12V6" />
        </svg>
      </Float>
      {/* river / flood resilience */}
      <Float className="bottom-20 right-8" duration={6.4} delay={0.9}>
        <svg width="92" height="70" viewBox="0 0 92 70" {...S}>
          <path d="M8 26c8-6 16-6 24 0s16 6 24 0 16-6 24 0" />
          <path d="M8 40c8-6 16-6 24 0s16 6 24 0 16-6 24 0" />
          <path d="M8 54c8-6 16-6 24 0s16 6 24 0 16-6 24 0" />
        </svg>
      </Float>
    </>
  );
}

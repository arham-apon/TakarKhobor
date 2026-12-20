import { useRef } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useStore } from '@/store';
import { usePersona, useLang } from '@/data/hooks';
import { Search } from 'lucide-react';
import { SessionChip } from '@/app/LiveGate';

/** App logo; a 3-second press opens the hidden Demo Director (plan 4.4). */
export function Logo({ to = '/' }) {
  const { t } = useTranslation();
  const timer = useRef(null);
  const setDirectorOpen = useStore((s) => s.setDirectorOpen);
  const start = () => {
    timer.current = setTimeout(() => setDirectorOpen(true), 3000);
  };
  const stop = () => {
    if (timer.current) clearTimeout(timer.current);
  };
  return (
    <Link
      to={to}
      className="flex items-center gap-2"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      aria-label={t('ui.appName')}
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand font-serif text-ink">{t('ui.logoInitial')}</span>
      <span className="font-serif text-lg font-medium text-ink">{t('ui.appName')}</span>
    </Link>
  );
}

export function PersonaSwitcher() {
  const { t } = useTranslation();
  const persona = usePersona();
  const setPersona = useStore((s) => s.setPersona);
  const navigate = useNavigate();
  const options = [
    { id: 'officer', label: t('common.personaOfficer'), to: '/officer' },
    { id: 'manager', label: t('common.personaManager'), to: '/manager' },
    { id: 'borrower', label: t('common.personaBorrower'), to: '/p' },
  ];
  return (
    <select
      className="field sm"
      style={{ height: 36, width: 'auto', paddingTop: 0, paddingBottom: 0 }}
      value={persona || ''}
      aria-label="persona"
      onChange={(e) => {
        const opt = options.find((o) => o.id === e.target.value);
        if (opt) {
          setPersona(opt.id);
          navigate(opt.to);
        }
      }}
    >
      <option value="" disabled>persona</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
    </select>
  );
}

export function LangToggle() {
  const { t, i18n } = useTranslation();
  const lang = useLang();
  const setLang = useStore((s) => s.setLang);
  return (
    <button
      type="button"
      className="btn btn-outline btn-sm"
      onClick={() => {
        const next = lang === 'bn' ? 'en' : 'bn';
        setLang(next);
        i18n.changeLanguage(next);
      }}
    >
      {t('common.language')}
    </button>
  );
}

/** Global top navigation present on every page, with a direct Home link. */
export function TopNav() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const links = [
    { to: '/', label: t('nav.home'), end: true },
    { to: '/officer', label: t('common.personaOfficer') },
    { to: '/manager', label: t('common.personaManager') },
    { to: '/p', label: t('nav.passbook') },
    { to: '/sim/phone', label: t('nav.phone') },
    { to: '/about-mockup', label: t('nav.about') },
  ];
  return (
    <header className="no-print sticky top-0 z-40 hairline-b bg-card/95 backdrop-blur">
      <div className="mx-auto grid max-w-[1400px] grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-2.5">
        <div className="flex items-center gap-4 justify-self-start">
          <Logo to="/" />
        </div>
        <div className="justify-self-center">
          <nav className="hidden items-center gap-1 rounded-full bg-card p-1 lg:flex" style={{ border: '1px solid var(--color-hairline)' }} aria-label="primary">
            {links.map(({ to, label, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => `rounded-full px-4 py-1.5 sm ${isActive ? 'bg-brand font-medium text-ink' : 'text-body hover:bg-control'}`}
              >
                {label}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-2 justify-self-end">
          <select
            className="field sm lg:hidden"
            style={{ height: 38, width: 'auto', paddingTop: 0, paddingBottom: 0 }}
            aria-label="navigate"
            value=""
            onChange={(e) => { if (e.target.value) navigate(e.target.value); }}
          >
            <option value="" disabled>{t('nav.home')}…</option>
            {links.map(({ to, label }) => <option key={to} value={to}>{label}</option>)}
          </select>
          <SessionChip />
          <PersonaSwitcher />
          <LangToggle />
        </div>
      </div>
    </header>
  );
}

export function SearchInput({ value, onChange, placeholder }) {
  const { t } = useTranslation();
  return (
    <span className="relative block">
      <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
      <input className="field" style={{ paddingLeft: 36 }} value={value} placeholder={placeholder || t('common.search')} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import bn from '@/lib/i18n/bn';
import en from '@/lib/i18n/en';
import officer from '@/lib/i18n/officer';
import manager from '@/lib/i18n/manager';
import borrower from '@/lib/i18n/borrower';
import landing from '@/lib/i18n/landing';
import ui from '@/lib/i18n/ui';
import replan from '@/lib/i18n/replan';
import live, { liveOverrides } from '@/lib/i18n/live';
import { LIVE } from '@/data/live/config';

// Two-level deep merge so each screen family can own its own dictionary file
// without touching the shared base dictionaries.
function merge(base, add) {
  const out = { ...base };
  for (const [ns, keys] of Object.entries(add)) {
    out[ns] = { ...(base[ns] || {}), ...keys };
  }
  return out;
}

const families = [officer, manager, borrower, landing, ui, replan, live, ...(LIVE ? [liveOverrides] : [])];
const bnAll = families.reduce((acc, f) => merge(acc, f.bn), bn);
const enAll = families.reduce((acc, f) => merge(acc, f.en), en);

i18n.use(initReactI18next).init({
  resources: { bn: { translation: bnAll }, en: { translation: enAll } },
  lng: 'bn',
  fallbackLng: 'bn',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;

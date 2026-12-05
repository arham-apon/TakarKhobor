import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import bn from '@/lib/i18n/bn';
import en from '@/lib/i18n/en';

// Bangla default (plan 3.4 step 6). Borrower-facing strings stay Bangla always:
// screens render those literals directly, never through t().
i18n.use(initReactI18next).init({
  resources: { bn: { translation: bn }, en: { translation: en } },
  lng: 'bn',
  fallbackLng: 'bn',
  interpolation: { escapeValue: false },
  returnNull: false,
});

export default i18n;

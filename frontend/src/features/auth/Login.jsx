import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LogIn, UserRound, Building2 } from 'lucide-react';
import { useRepo, useLang } from '@/data/hooks';
import { errorText } from '@/data/live/api';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Field, Input } from '@/components/Fields';
import { Alert } from '@/components/Alert';
import { Badge } from '@/components/Badge';
import { SampleTag } from '@/components/Labels';

/** Seeded demo accounts (backend `npm run seed`); all share the demo PIN. */
const DEMO_PIN = '123456';
const ACCOUNTS = [
  { branch: 'branchSirajganj', login: 'fo-sirajganj-1', role: 'officer', bn: 'রিনা আক্তার', en: 'Rina Akter' },
  { branch: 'branchSirajganj', login: 'fo-sirajganj-2', role: 'officer', bn: 'শাপলা বেগম', en: 'Shapla Begum' },
  { branch: 'branchSirajganj', login: 'bm-sirajganj', role: 'manager', bn: 'আব্দুল হাই', en: 'Abdul Hai' },
  { branch: 'branchSunamganj', login: 'fo-sunamganj-1', role: 'officer', bn: 'মাহমুদা আক্তার', en: 'Mahmuda Akter' },
  { branch: 'branchSunamganj', login: 'bm-sunamganj', role: 'manager', bn: 'নুরুল ইসলাম', en: 'Nurul Islam' },
];

const homeFor = (role) => (role === 'manager' ? '/manager' : '/officer');

/** Sign-in for staff (live mode). Also rendered inline by LiveGate. */
export function Login({ role: wantedRole = null, next = null }) {
  const { t } = useTranslation();
  const lang = useLang();
  const repo = useRepo();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const target = next || params.get('next');
  const [loginId, setLoginId] = useState(wantedRole === 'manager' ? 'bm-sirajganj' : 'fo-sirajganj-1');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (id = loginId, code = pin) => {
    setBusy(true);
    setError('');
    try {
      const user = await repo.login(id.trim().toLowerCase(), code.trim());
      const dest = target && (target.startsWith(homeFor(user.role)) || target.startsWith('/sim')) ? target : homeFor(user.role);
      navigate(dest, { replace: true });
    } catch (err) {
      setError(errorText(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const accounts = wantedRole ? ACCOUNTS.filter((a) => a.role === wantedRole) : ACCOUNTS;

  return (
    <div className="mx-auto grid max-w-4xl gap-5 px-4 py-10 md:grid-cols-[1fr_1.1fr]">
      <Card className="p-6">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h1 className="h3">{t('live.signInTitle')}</h1>
          <SampleTag />
        </div>
        <p className="sm mb-5 text-muted">{wantedRole ? t('live.needsRole', { role: t(wantedRole === 'manager' ? 'live.roleManager' : 'live.roleOfficer') }) : t('live.signInSub')}</p>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Field label={t('live.loginId')}>
            <Input value={loginId} onChange={(e) => setLoginId(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} />
          </Field>
          <Field label={t('live.pin')}>
            <Input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/[^\d০-৯]/g, '').slice(0, 6))}
              inputMode="numeric"
              type="password"
              autoComplete="current-password"
              placeholder="••••••"
            />
          </Field>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" block disabled={busy || pin.length !== 6 || !loginId.trim()}>
            <LogIn size={16} /> {busy ? t('live.signingIn') : t('live.signIn')}
          </Button>
        </form>
      </Card>

      <Card className="p-6">
        <h2 className="h5">{t('live.demoAccounts')}</h2>
        <p className="xs mb-4 mt-1 text-muted">{t('live.demoAccountsSub')}</p>
        <div className="space-y-2">
          {accounts.map((a) => (
            <button
              key={a.login}
              type="button"
              disabled={busy}
              onClick={() => {
                setLoginId(a.login);
                setPin(DEMO_PIN);
                submit(a.login, DEMO_PIN);
              }}
              className="flex w-full items-center justify-between gap-3 rounded-lg border border-hairline bg-card px-4 py-3 text-left hover:bg-control disabled:opacity-60"
            >
              <span className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand text-ink">
                  {a.role === 'manager' ? <Building2 size={16} /> : <UserRound size={16} />}
                </span>
                <span>
                  <span className="sm block font-medium text-ink">{lang === 'bn' ? a.bn : a.en}</span>
                  <span className="xs block text-muted">{a.login} · {t(`live.${a.branch}`)}</span>
                </span>
              </span>
              <Badge tone={a.role === 'manager' ? 'teal' : 'brand'}>{t(a.role === 'manager' ? 'live.roleManager' : 'live.roleOfficer')}</Badge>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

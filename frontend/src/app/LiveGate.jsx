import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation } from 'react-router-dom';
import { LogOut, RefreshCw } from 'lucide-react';
import { LIVE } from '@/data/live/config';
import { useSession } from '@/data/live/session';
import { useRepo, useLang } from '@/data/hooks';
import { useStore } from '@/store';
import { Login } from '@/features/auth/Login';
import { Card } from '@/components/Card';
import { Button } from '@/components/Button';
import { Alert } from '@/components/Alert';

/**
 * Live mode only: the officer and manager areas need a signed-in user with the
 * right role and a loaded offline pack. In demo mode it renders children as-is.
 */
export function LiveGate({ role, children }) {
  if (!LIVE) return children;
  return <Gate role={role}>{children}</Gate>;
}

function Gate({ role, children }) {
  const { t } = useTranslation();
  const session = useSession();
  const repo = useRepo();
  const { pathname } = useLocation();
  const lang = useLang();
  const status = useStore((s) => s.live.status);
  const error = useStore((s) => s.live.error);

  useEffect(() => {
    if (session && (role === 'any' || session.user.role === role)) repo.startLive?.();
  }, [session, role, repo]);

  if (!session) return <Login role={role === 'any' ? null : role} next={pathname} />;

  if (role !== 'any' && session.user.role !== role) {
    const roleName = (r) => t(r === 'manager' ? 'live.roleManager' : 'live.roleOfficer');
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Card className="p-6 text-center">
          <p className="body">{t('live.signedInAs', { name: lang === 'en' ? session.user.name_en : session.user.name_bn, role: roleName(session.user.role) })}</p>
          <p className="sm mt-1 text-muted">{t('live.needsRole', { role: roleName(role) })}</p>
          <Button className="mt-5" variant="secondary" onClick={() => repo.logout()}>
            <LogOut size={16} /> {t('live.switchAccount')}
          </Button>
        </Card>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <Alert tone="danger">
          <p className="font-medium">{t('live.loadFailed')}</p>
          {error ? <p className="xs mt-1">{error}</p> : null}
        </Alert>
        <Button className="mt-4" onClick={() => repo.refreshAll()}>
          <RefreshCw size={16} /> {t('live.retry')}
        </Button>
      </div>
    );
  }

  if (status !== 'ready') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center" role="status">
        <span className="mx-auto mb-4 block h-10 w-10 animate-spin rounded-full border-4 border-hairline border-t-brand" aria-hidden="true" />
        <p className="h5">{t('live.loading')}</p>
        <p className="sm mt-1 text-muted">{t('live.loadingSub')}</p>
      </div>
    );
  }

  return children;
}

/** Signed-in chip for the top bar (live mode): name, role and sign out. */
export function SessionChip() {
  const { t } = useTranslation();
  const session = useSession();
  const repo = useRepo();
  const lang = useLang();
  if (!LIVE || !session) return null;
  return (
    <span className="hidden items-center gap-2 md:flex">
      <span className="xs text-body">{lang === 'en' ? session.user.name_en : session.user.name_bn}</span>
      <button type="button" className="icon-btn" title={t('live.signOut')} aria-label={t('live.signOut')} onClick={() => repo.logout()}>
        <LogOut size={16} />
      </button>
    </span>
  );
}

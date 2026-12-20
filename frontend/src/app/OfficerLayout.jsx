import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, RefreshCw, Wallet, Map } from 'lucide-react';
import { NetworkChip } from '@/components/NetworkChip';
import { useUnsyncedCount } from '@/data/hooks';
import { useStore } from '@/store';
import { toBnDigits } from '@/lib/bn';
import { LiveGate } from '@/app/LiveGate';

export function OfficerLayout() {
  const { t } = useTranslation();
  const count = useUnsyncedCount();
  const pushToast = useStore((s) => s.pushToast);
  const tabs = [
    { to: '/officer', label: t('nav.today'), Icon: CalendarDays, end: true },
    { to: '/officer/sync', label: t('nav.sync'), Icon: RefreshCw, badge: count },
    { to: '/officer/cash', label: t('nav.cash'), Icon: Wallet },
    { to: '/officer/plan', label: t('nav.plan'), Icon: Map },
  ];
  return (
    <LiveGate role="officer">
    <div className="pb-20">
      <div className="no-print hairline-b bg-card">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-2 px-4 py-2">
          <span className="sm font-medium text-ink">{t('common.personaOfficer')}</span>
          <div className="flex items-center gap-2">
            <NetworkChip onClick={() => pushToast({ kind: 'info', textBn: t('officer.networkExplain') })} />
            <span className="badge badge-brand" title={t('common.unsynced')}>{t('common.unsynced')} {toBnDigits(count)}</span>
          </div>
        </div>
      </div>
      <main className="mx-auto max-w-[1400px] px-4 py-6">
        <Outlet />
      </main>
      <nav className="no-print fixed inset-x-0 bottom-0 z-30 hairline-t bg-card">
        <div className="mx-auto grid max-w-[1400px] grid-cols-4">
          {tabs.map(({ to, label, Icon, badge, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `relative flex flex-col items-center gap-1 py-2 xs ${isActive ? 'font-medium text-brand-strong' : 'text-muted'}`}
            >
              <Icon size={20} />
              {label}
              {badge ? <span className="absolute right-1/4 top-1 badge badge-danger" style={{ padding: '2px 6px' }}>{toBnDigits(badge)}</span> : null}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
    </LiveGate>
  );
}

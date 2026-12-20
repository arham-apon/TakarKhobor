import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LiveGate } from '@/app/LiveGate';
import { LayoutDashboard, Radar, ShieldCheck, GitCompare, FileText, CloudRain, MessageSquare, Download, HeartHandshake } from 'lucide-react';


export function ManagerLayout() {
  const { t } = useTranslation();
  const nav = [
    { to: '/manager', label: t('nav.dashboard'), Icon: LayoutDashboard, end: true },
    { to: '/manager/risk', label: t('nav.risk'), Icon: Radar },
    { to: '/manager/guard', label: t('nav.guard'), Icon: ShieldCheck },
    { to: '/manager/conflicts', label: t('nav.conflicts'), Icon: GitCompare },
    { to: '/manager/brief', label: t('nav.brief'), Icon: FileText },
    { to: '/manager/disaster', label: t('nav.disaster'), Icon: CloudRain },
    { to: '/manager/messages', label: t('nav.messages'), Icon: MessageSquare },
    { to: '/manager/reports', label: t('nav.reports'), Icon: Download },
    { to: '/manager/replan', label: t('replan.title'), Icon: HeartHandshake },
  ];
  return (
    <LiveGate role="manager">
    <div>
      <div className="mx-auto flex max-w-[1400px] gap-6 px-4 py-6">
        <aside className="no-print hidden w-56 shrink-0 md:block">
          <nav className="card sticky top-24 flex flex-col p-2">
            {nav.map(({ to, label, Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) => `flex items-center gap-2 rounded-md px-3 py-2 sm ${isActive ? 'bg-brand font-medium text-ink' : 'text-body hover:bg-control'}`}
              >
                <Icon size={16} /> {label}
              </NavLink>
            ))}
          </nav>
        </aside>
        <main className="min-w-0 flex-1">
          <nav className="no-print mb-4 flex gap-1 overflow-x-auto md:hidden">
            {nav.map(({ to, label, end }) => (
              <NavLink key={to} to={to} end={end} className={({ isActive }) => `chip whitespace-nowrap ${isActive ? 'chip-active' : ''}`}>
                {label}
              </NavLink>
            ))}
          </nav>
          <Outlet />
        </main>
      </div>
    </div>
    </LiveGate>
  );
}

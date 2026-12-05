import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Banner } from '@/components/Banner';
import { TopNav } from '@/components/Chrome';
import { Toasts } from '@/components/Toasts';
import { DirectorDrawer } from '@/features/director/DirectorDrawer';
import { useStore } from '@/store';

/** Global shell: permanent mockup banner, toasts, hidden Director. */
export function RootShell() {
  const { pathname } = useLocation();
  const setPersona = useStore((s) => s.setPersona);
  useEffect(() => {
    if (pathname.startsWith('/officer')) setPersona('officer');
    else if (pathname.startsWith('/manager')) setPersona('manager');
    else if (pathname.startsWith('/p') || pathname.startsWith('/sim')) setPersona('borrower');
  }, [pathname, setPersona]);
  return (
    <div className="min-h-screen bg-page">
      <Banner />
      {pathname !== '/' && <TopNav />}
      <Outlet />
      <Toasts />
      <DirectorDrawer />
    </div>
  );
}

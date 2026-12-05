import { describe, it, expect } from 'vitest';
import '@/lib/i18n';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AppRoutes } from '@/app/App';

/**
 * SSR smoke test: every route renders without throwing (catches import/render
 * errors across the whole screen tree). Effects do not run server-side.
 */
const ROUTES = [
  '/', '/about-mockup', '/officer', '/officer/centre/c-01', '/officer/centre/c-02',
  '/officer/sync', '/officer/cash', '/officer/plan', '/p', '/p/T0103K7Q2M9X4T10',
  '/p/T0103K7Q2M9X4T10/print', '/p/T0103K7Q2M9X4T10#s=v1.b-01-03.0940.14S300',
  '/sim/phone', '/manager', '/manager/risk', '/manager/guard',
  '/manager/conflicts', '/manager/brief', '/manager/disaster', '/manager/messages',
  '/manager/reports', '/definitely-not-a-route',
];

describe('all routes render (SSR smoke)', () => {
  for (const route of ROUTES) {
    it(`renders ${route}`, () => {
      const html = renderToString(
        <MemoryRouter initialEntries={[route]}>
          <AppRoutes />
        </MemoryRouter>,
      );
      expect(html.length).toBeGreaterThan(50);
    });
  }
});

describe('English mode: no untranslated i18n keys leak into any route', () => {
  it('renders every route in en without raw key paths', async () => {
    const i18n = (await import('@/lib/i18n')).default;
    await i18n.changeLanguage('en');
    const leak = /\b(officer|manager|borrower|landing|ui|director|common|nav)\.[A-Za-z0-9_]+/;
    for (const route of ROUTES) {
      const html = renderToString(
        <MemoryRouter initialEntries={[route]}>
          <AppRoutes />
        </MemoryRouter>,
      );
      expect(leak.test(html), `untranslated key on ${route}: ${html.match(leak)?.[0]}`).toBe(false);
    }
    await i18n.changeLanguage('bn');
  });
});

import { Navigate, useLocation } from 'react-router-dom';
import { MoonHealthPage } from '@/pages/MoonHealthPage';

/** Legacy MoonHealth deep-link compatibility shim.
 *  Body records keep their canonical Health owner; the remaining legacy
 *  Health surfaces still forward to their current Calendar owners. */
export function HealthHubRedirect() {
  const { pathname } = useLocation();
  if (pathname === '/health/body') return <MoonHealthPage />;
  const mapped: Record<string, string> = {
    '/health': '/calendar?view=overview',
    '/health/period': '/calendar?view=overview',
    '/health/cycle': '/calendar?view=overview',
    '/health/diet': '/calendar',
  };
  const target = mapped[pathname] ?? '/calendar?view=overview';
  return <Navigate to={target} replace />;
}

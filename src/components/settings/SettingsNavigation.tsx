import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SETTINGS_GROUPS, getSettingsCategoryRoute } from '@/features/settings/settingsRegistry';

const RETURN_ROUTE_KEY = 'lunartide_settings_return_route_v1';

function isSettingsReturnRoute(pathname: string) {
  // Old materials links now redirect into Settings, so they cannot be its back destination.
  return pathname.startsWith('/') && !pathname.startsWith('/settings')
    && !/^\/(?:stash|chat\/theme-studio)\/?$/i.test(pathname)
    && !/^\/(?:moonread|reading)(?:\/|$)/i.test(pathname);
}

export function rememberSettingsReturnRoute(pathname: string) {
  const route = pathname || '/';
  if (!isSettingsReturnRoute(route)) return;
  try { sessionStorage.setItem(RETURN_ROUTE_KEY, route); } catch { /* session-only navigation hint */ }
}

export function getSettingsParentRoute(pathname: string): string {
  if (pathname === '/settings') {
    try {
      const saved = sessionStorage.getItem(RETURN_ROUTE_KEY);
      return saved && isSettingsReturnRoute(saved) ? saved : '/';
    } catch { return '/'; }
  }
  if (SETTINGS_GROUPS.some(group => getSettingsCategoryRoute(group.key) === pathname)) return '/settings';
  const group = SETTINGS_GROUPS.find(group => group.rows.some(row => row.route === pathname));
  if (group) return getSettingsCategoryRoute(group.key);
  if (pathname === '/settings/us/rune' || pathname === '/settings/companion'
    || pathname === '/settings/advanced/providers' || pathname === '/settings/advanced/models') {
    return '/settings/chat';
  }
  if (pathname === '/settings/us/user') return '/settings';
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length <= 2) return '/settings';
  return `/${segments.slice(0, -1).join('/')}`;
}

export function SettingsBreadcrumb({ pathname, label }: { pathname: string; label?: string }) {
  if (pathname === '/settings') return null;
  const labels: Record<string, string> = { profile: '個人檔案', appearance: '外觀', chat: '聊天與陪伴', lunaris: '智能體', 'desktop-pet': '桌寵', advanced: '進階', data: '資料與儲存空間', about: '關於 Rune', modules: '應用管理' };
  const parent = pathname.split('/').filter(Boolean)[1];
  return <nav className="settings-breadcrumb" aria-label="設定路徑"><span>{label || labels[parent] || '設定'}</span></nav>;
}

export function SettingsPageHeader({ title, subtitle, parentLabel }: { title: string; subtitle?: string; parentLabel?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const goBack = useCallback(() => navigate(getSettingsParentRoute(location.pathname)), [location.pathname, navigate]);
  return <header className="settings-shared-header">
    <button type="button" className="settings-back-button" onClick={goBack} aria-label="返回" title="返回" data-pet-safe-region="settings-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg></button>
    <div className="settings-shared-header-copy">
      <SettingsBreadcrumb pathname={location.pathname} label={parentLabel} />
      <h1>{title}</h1>
      {subtitle && <p>{subtitle}</p>}
    </div>
  </header>;
}

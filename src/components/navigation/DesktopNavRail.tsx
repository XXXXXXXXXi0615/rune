import { useMemo } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { AppIcon } from '@/components/icons/AppIcon';
import { useModulePreferencesStore } from '@/features/navigation/modulePreferences';
import {
  buildDesktopRailModel,
  resolveDesktopRailActiveId,
  type DesktopRailItem,
} from '@/features/navigation/desktopNav';
import './DesktopNavRail.css';

/**
 * Global left icon rail for the desktop tier (>= 1024px). Replaces the mobile
 * Dock there; content comes only from the App Module Registry.
 */
export function DesktopNavRail() {
  const { pathname } = useLocation();
  const hiddenIds = useModulePreferencesStore((state) => state.hiddenIds);
  const visibleOverrides = useModulePreferencesStore((state) => state.visibleOverrides);
  const model = useMemo(() => buildDesktopRailModel(hiddenIds, visibleOverrides), [hiddenIds, visibleOverrides]);
  const activeId = resolveDesktopRailActiveId(model, pathname);

  const renderItem = (item: DesktopRailItem) => {
    const active = item.id === activeId;
    return (
      <li key={item.id}>
        <NavLink
          to={item.route}
          end={item.route === '/'}
          className={`desktop-nav-rail__item${active ? ' is-active' : ''}`}
          aria-label={item.label}
          aria-current={active ? 'page' : undefined}
          data-label={item.label}
          data-testid={`desktop-nav-rail-${item.id}`}
        >
          <AppIcon name={item.icon} size={21} />
        </NavLink>
      </li>
    );
  };

  return (
    <nav className="desktop-nav-rail" aria-label="主導覽" data-testid="desktop-nav-rail">
      <ul className="desktop-nav-rail__group">{model.primary.map(renderItem)}</ul>
      {model.secondary.length > 0 && <span className="desktop-nav-rail__divider" aria-hidden="true" />}
      <ul className="desktop-nav-rail__group desktop-nav-rail__group--secondary">{model.secondary.map(renderItem)}</ul>
      <ul className="desktop-nav-rail__group desktop-nav-rail__group--footer">{model.footer.map(renderItem)}</ul>
    </nav>
  );
}

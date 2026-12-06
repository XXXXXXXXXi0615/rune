import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { RuneBrandLogo } from '@/components/branding/RuneBrandLogo';
import { AppIcon } from '@/components/icons/AppIcon';
import { RecentPagesSwitcher } from '@/components/navigation/RecentPagesSwitcher';
import { RuneGlassSurface } from '@/components/ui/rune/RuneGlassSurface';
import { getModuleById } from '@/features/navigation/appModuleRegistry';
import { resolveAppModuleIconName } from '@/features/navigation/appModuleIcon';
import { eligibleRecentPage, projectRecentPages, recentPageSafetyReason, type RecentPageId } from '@/features/navigation/recentPages';
import { RUNE_ORBIT_PRIMARY_MODULE_IDS, RUNE_ORBIT_SECONDARY_MODULE_IDS, RUNE_ORBIT_SLOTS } from '@/features/navigation/runeOrbitMenu';
import type { AppModuleDefinition } from '@/features/navigation/types';
import { usePetRecede } from '@/hooks/usePetRecede';
import { useAppStore } from '@/store/useAppStore';
import { useDrawerStore } from '@/store/useDrawerStore';
import { useModalStore } from '@/store/useModalStore';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';
import './RuneUtilityHost.css';

const PANEL_ID = 'rune-launcher-panel';
const RAIL_TRIGGER = '[data-testid="chat-icon-rail-launcher"]';
const BAR_TRIGGER = '[data-testid="route-status-island"]';
function findLauncherTrigger(): HTMLElement | null {
  return document.querySelector<HTMLElement>(RAIL_TRIGGER) ?? document.querySelector<HTMLElement>(BAR_TRIGGER);
}

const MODULE_IDS: readonly AppModuleDefinition['id'][] = [...RUNE_ORBIT_PRIMARY_MODULE_IDS, ...RUNE_ORBIT_SECONDARY_MODULE_IDS];

const unsubscribeAuth = useAppStore.subscribe((next, previous) => {
  if ((previous.auth.isUnlocked && !next.auth.isUnlocked) || next.auth.localIdentity?.profileId !== previous.auth.localIdentity?.profileId) useRuneUtilityStore.getState().resetSession();
});
if (import.meta.hot) import.meta.hot.dispose(unsubscribeAuth);

function focusTrigger() { findLauncherTrigger()?.focus(); }

export function RuneUtilityHost() {
  const navigate = useNavigate();
  const location = useLocation();
  const open = useRuneUtilityStore(state => state.open);
  const switcherOpen = useRuneUtilityStore(state => state.switcherOpen);
  const records = useRuneUtilityStore(state => state.recentPages);
  const closeLauncher = useRuneUtilityStore(state => state.closeLauncher);
  const activeModal = useModalStore(state => state.activeModal);
  const activeSheet = useModalStore(state => state.activeSheet);
  const activeDrawer = useDrawerStore(state => state.activeDrawer);
  const [domBlocked, setDomBlocked] = useState(false);
  const [safetyReason, setSafetyReason] = useState<string | null>(null);
  const [anchor, setAnchor] = useState({ left: 8, top: 76, maxHeight: 520, width: 304 });
  const panelRef = useRef<HTMLDivElement>(null);
  const routeRef = useRef<string | null>(null);
  const selecting = useRef(false);
  const modules = useMemo(() => RUNE_ORBIT_SLOTS.flatMap(slot => {
    const module = getModuleById(MODULE_IDS[slot.index]);
    const mapModule = module?.id === 'calendar' ? getModuleById('runeMap') : undefined;
    return module ? (mapModule?.enabled ? [module, mapModule] : [module]) : [];
  }), []);
  const immersive = location.pathname === '/gacha' || location.pathname === '/call';
  const blocked = Boolean(activeModal || activeSheet || activeDrawer || domBlocked || immersive);
  const visible = (open || switcherOpen) && !blocked;
  usePetRecede(visible);

  const safety = useCallback(() => recentPageSafetyReason(location.pathname, Boolean(
    useModalStore.getState().activeModal || useModalStore.getState().activeSheet || useDrawerStore.getState().activeDrawer,
  )), [location.pathname]);
  const closeRecent = useCallback(() => useRuneUtilityStore.getState().closeSwitcher(), []);
  const dismiss = useCallback((returnFocus = true) => {
    closeLauncher();
    closeRecent();
    if (returnFocus) requestAnimationFrame(focusTrigger);
  }, [closeLauncher, closeRecent]);

  useEffect(() => {
    selecting.current = false;
    if (routeRef.current !== location.pathname) {
      routeRef.current = location.pathname;
      const id = eligibleRecentPage(location.pathname);
      if (id) useRuneUtilityStore.getState().rememberPage(id);
    }
    closeRecent();
  }, [location.key, location.pathname, closeRecent]);

  useEffect(() => {
    const update = () => {
      const reason = safety();
      setSafetyReason(reason);
      if (reason) closeRecent();
    };
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'hidden', 'aria-hidden', 'data-home-edit-mode', 'class', 'style'] });
    return () => observer.disconnect();
  }, [safety, activeModal, activeSheet, activeDrawer, closeRecent]);

  useEffect(() => {
    const update = () => setDomBlocked(Boolean(document.querySelector('[role="dialog"][aria-modal="true"]:not(.rune-navigation-panel), .msg-popover-overlay, [data-testid="active-call-view"]')));
    update();
    const observer = new MutationObserver(update);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'aria-hidden'] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (blocked && (open || switcherOpen)) dismiss(false);
  }, [blocked, open, switcherOpen, dismiss]);

  useEffect(() => {
    if (!visible) return;
    const frame = document.querySelector<HTMLElement>('#app');
    const update = () => {
      const frameRect = frame?.getBoundingClientRect();
      const triggerRect = findLauncherTrigger()?.getBoundingClientRect();
      if (!frameRect || !triggerRect) return;
      const viewport = window.visualViewport;
      const viewportLeft = viewport?.offsetLeft ?? 0;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
      const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
      // Desktop tier: the global rail occupies the frame's left edge; open under the trigger, right of it.
      const railRight = document.documentElement.dataset.layout === 'desktop'
        ? document.querySelector<HTMLElement>('[data-testid="desktop-nav-rail"]')?.getBoundingClientRect().right ?? 0
        : 0;
      const shellLeft = Math.max(frameRect.left, viewportLeft, railRight);
      const shellRight = Math.min(frameRect.right, viewportRight);
      const dock = document.querySelector<HTMLElement>('.mobile-tab-bar, .mobile-dock-reveal')?.getBoundingClientRect();
      const top = Math.max(triggerRect.bottom + 8, viewportTop + 8);
      const bottom = Math.min(viewportBottom - 8, dock && dock.height > 0 ? dock.top - 12 : Infinity);
      const width = Math.max(240, Math.min(312, shellRight - shellLeft - 16));
      setAnchor({ left: railRight > 0 ? Math.max(shellLeft + 8, Math.min(triggerRect.left, shellRight - width - 8)) : shellLeft + 8, top, width, maxHeight: Math.max(160, bottom - top) });
    };
    update();
    const observer = new ResizeObserver(update);
    if (frame) observer.observe(frame);
    if (panelRef.current) observer.observe(panelRef.current);
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    window.visualViewport?.addEventListener('scroll', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('scroll', update);
    };
  }, [visible, switcherOpen, location.pathname]);

  useEffect(() => {
    if (!visible) return;
    requestAnimationFrame(() => panelRef.current?.querySelector<HTMLButtonElement>('.rune-launcher-action')?.focus());
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); dismiss(); return; }
      if (!event.key.startsWith('Arrow')) return;
      const actions = [...(panelRef.current?.querySelectorAll<HTMLButtonElement>('.rune-launcher-action') ?? [])];
      const index = actions.indexOf(document.activeElement as HTMLButtonElement);
      if (index < 0) return;
      event.preventDefault();
      actions[(index + (event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1) + actions.length) % actions.length]?.focus();
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (panelRef.current?.contains(target) || findLauncherTrigger()?.contains(target))) return;
      dismiss();
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [visible, dismiss]);

  useEffect(() => { closeLauncher(); closeRecent(); }, [location.pathname, closeLauncher, closeRecent]);

  const selectModule = (module: AppModuleDefinition) => { dismiss(false); navigate(module.route); };
  const toggleRecent = () => {
    if (switcherOpen) { closeRecent(); useRuneUtilityStore.getState().openLauncher(); return; }
    const reason = safety();
    setSafetyReason(reason);
    if (!reason) useRuneUtilityStore.getState().openSwitcher();
  };
  const selectRecent = (id: RecentPageId) => {
    if (selecting.current) return;
    const reason = safety();
    if (reason) { setSafetyReason(reason); return; }
    const card = projectRecentPages(useRuneUtilityStore.getState().recentPages, location.pathname).find(item => item.routeIdentity === id);
    if (!card) return;
    selecting.current = true;
    if (card.isCurrent) dismiss();
    else { dismiss(false); navigate(card.to); }
  };

  return <>
  {visible && <RuneGlassSurface ref={panelRef} id={PANEL_ID} variant="moon" scrim="local" className="rune-launcher-popover rune-navigation-panel rune-utility-sheet" role="dialog" aria-modal="false" aria-label="Rune 快捷工具" data-testid="rune-launcher-popover" style={{ left: anchor.left, top: anchor.top, width: anchor.width, maxHeight: anchor.maxHeight }}>
    <header className="rune-navigation-panel__header">
      <span><RuneBrandLogo decorative />快捷導航</span>
      <button type="button" className="rune-navigation-panel__close" aria-label="關閉 Rune 快捷工具" onClick={() => dismiss()}><span aria-hidden="true">×</span></button>
    </header>
    <nav className="rune-launcher-actions" aria-label="Rune 快捷工具">
      {modules.map(module => <button key={module.id} type="button" className="rune-launcher-action" aria-label={`打開${module.label}`} aria-current={module.route === location.pathname ? 'page' : undefined} onClick={() => selectModule(module)}>
        <span className="rune-launcher-action__icon" aria-hidden="true"><AppIcon name={resolveAppModuleIconName(module.id)} size={20} /></span>
        <span className="rune-launcher-action__label">{module.label}</span>
      </button>)}
    </nav>
    <section className="rune-launcher-recent">
      <button type="button" className="rune-launcher-recent__toggle" aria-expanded={switcherOpen} aria-controls="rune-recent-pages" aria-disabled={Boolean(safetyReason)} onClick={toggleRecent}>
        <span><AppIcon name="moreHorizontal" size={18} />最近頁面</span><span className="rune-launcher-recent__chevron" aria-hidden="true">⌄</span>
      </button>
      {safetyReason && <span className="rune-launcher-recent__reason" role="status">{safetyReason}</span>}
      {switcherOpen && <div id="rune-recent-pages"><RecentPagesSwitcher cards={projectRecentPages(records, location.pathname)} onSelect={selectRecent} onDismiss={useRuneUtilityStore.getState().dismissPage} /></div>}
    </section>
  </RuneGlassSurface>}
  </>;
}

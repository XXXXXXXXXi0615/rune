import { RuneBrandLogo } from '@/components/branding/RuneBrandLogo';
import { useRuneUtilityStore } from '@/store/useRuneUtilityStore';

/**
 * Launcher anchor in the system top bar (non-Home routes).
 *
 * The focus capsule lives in its own global component (`FocusCapsule`) mounted by
 * SystemTopBar outside the Home / non-Home switch, so a running session stays
 * visible on every AppShell route. This component only owns the Rune launcher.
 */
export function RouteStatusIsland({ showLauncher = true }: { showLauncher?: boolean }) {
  const launcherOpen = useRuneUtilityStore((state) => state.open || state.switcherOpen);
  const toggleLauncher = useRuneUtilityStore((state) => state.toggleLauncher);
  if (!showLauncher) return null;
  return <button type="button" className="route-status-island" data-testid="route-status-island" data-pet-safe-region="interactive" onClick={toggleLauncher} aria-label="開啟 Rune 功能選單" aria-haspopup="dialog" aria-expanded={launcherOpen} aria-controls="rune-launcher-panel">
    <RuneBrandLogo mood="neutral" decorative />
  </button>;
}

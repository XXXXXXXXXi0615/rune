import { useEffect } from 'react';
import { dismissBackdrop, findOpenDesktopBackdrops } from '@/features/navigation/desktopDialogs';

/**
 * Desktop-tier only (mounted by AppShell when the viewport tier is desktop).
 *
 * Many phone sheets only close by tapping their backdrop. At the desktop tier Escape should do the
 * same. Sheets that already handle Escape call preventDefault or unmount first, so this runs after
 * them (next task) and only acts when the topmost registered backdrop is still on screen.
 */
export function DesktopDialogHost() {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      const before = findOpenDesktopBackdrops()[0];
      if (!before) return;
      window.setTimeout(() => {
        // Still mounted after the sheet's own Escape handler ran: close it like a backdrop tap.
        if (before.isConnected && findOpenDesktopBackdrops()[0] === before) dismissBackdrop(before);
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  return null;
}

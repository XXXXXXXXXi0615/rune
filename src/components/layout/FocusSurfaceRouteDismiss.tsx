import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useFocusIslandStore } from '@/store/useFocusIslandStore';
import { useFocusWindowStore } from '@/store/useFocusWindowStore';

/** Navigation dismisses focus surfaces, never the global session or its clock. */
export function FocusSurfaceRouteDismiss() {
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);

  useLayoutEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const island = useFocusIslandStore.getState();
    const focusWindow = useFocusWindowStore.getState();
    if (focusWindow.isOpen || island.state === 'window' || island.state === 'expanded') {
      focusWindow.closeWindow();
    }
  }, [pathname]);

  return null;
}

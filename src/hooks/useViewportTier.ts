import { useLayoutEffect, useState } from 'react';
import { DESKTOP_MEDIA_QUERY, resolveViewportTier, type ViewportTier } from '@/features/navigation/desktopNav';

function readTier(): ViewportTier {
  if (typeof window === 'undefined') return 'phone';
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(DESKTOP_MEDIA_QUERY).matches ? 'desktop' : 'phone';
  }
  return resolveViewportTier(window.innerWidth);
}

/**
 * Viewport tier (phone < 1024px <= desktop). Publishes `data-layout` on <html>
 * so CSS and JS agree on one breakpoint.
 */
export function useViewportTier(): ViewportTier {
  const [tier, setTier] = useState<ViewportTier>(readTier);

  useLayoutEffect(() => {
    const apply = () => setTier(readTier());
    apply();
    const query = typeof window.matchMedia === 'function' ? window.matchMedia(DESKTOP_MEDIA_QUERY) : null;
    if (query) {
      query.addEventListener?.('change', apply);
      return () => query.removeEventListener?.('change', apply);
    }
    window.addEventListener('resize', apply);
    return () => window.removeEventListener('resize', apply);
  }, []);

  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-layout', tier);
  }, [tier]);

  return tier;
}

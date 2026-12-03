import { useLayoutEffect, useState, type RefObject } from 'react';

const GAP = 8;
const PREFERRED_WIDTH = 380;

type Position = { left: number; top: number; width: number; maxHeight: number };

export function resolveCycleAnchor(opener?: HTMLButtonElement | null, fallback?: HTMLButtonElement | null) {
  return opener?.isConnected && opener.getClientRects().length > 0 ? opener : fallback;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

function measureCyclePopover(layer: HTMLElement, dock?: HTMLElement | null): Position {
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft ?? 0;
  const viewportTop = viewport?.offsetTop ?? 0;
  const viewportWidth = viewport?.width ?? window.innerWidth;
  const viewportHeight = viewport?.height ?? window.innerHeight;
  const insets = getComputedStyle(layer);
  const pad = (value: string) => {
    const size = parseFloat(value);
    return Number.isFinite(size) ? size : 0;
  };
  const left = viewportLeft + pad(insets.paddingLeft);
  const right = viewportLeft + viewportWidth - pad(insets.paddingRight);
  const top = viewportTop + pad(insets.paddingTop);
  const bottom = viewportTop + viewportHeight - pad(insets.paddingBottom);
  const width = Math.min(PREFERRED_WIDTH, Math.max(0, right - left));
  const cap = Math.min(480, Math.round(viewportHeight * 0.58), Math.max(0, bottom - top));
  const dockRect = dock?.getBoundingClientRect();
  const safeBottom = dockRect?.height && dockRect.top - GAP - top >= Math.min(160, cap)
    ? Math.min(bottom, dockRect.top - GAP)
    : bottom;
  const maxHeight = Math.min(cap, safeBottom - top);

  return {
    left: clamp(viewportLeft + viewportWidth / 2, left + width / 2, right - width / 2),
    top: clamp(viewportTop + viewportHeight / 2, top + maxHeight / 2, safeBottom - maxHeight / 2),
    width,
    maxHeight,
  };
}

export function useCyclePopoverPosition(layerRef: RefObject<HTMLDivElement | null>, enabled: boolean) {
  const [position, setPosition] = useState<Position | null>(null);

  useLayoutEffect(() => {
    const layer = layerRef.current;
    if (!layer || !enabled) return;
    const dock = document.querySelector<HTMLElement>('#app .mobile-dock-host :is(.mobile-tab-bar, .mobile-dock-reveal)');
    const viewport = window.visualViewport;

    const place = () => {
      const next = measureCyclePopover(layer, dock);
      setPosition(previous => previous?.left === next.left && previous.top === next.top
        && previous.width === next.width && previous.maxHeight === next.maxHeight ? previous : next);
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(layer);
    if (dock) observer.observe(dock);
    window.addEventListener('resize', place);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [enabled, layerRef]);

  return position;
}

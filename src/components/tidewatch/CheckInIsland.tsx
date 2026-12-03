import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, usePresence, useReducedMotion } from 'framer-motion';
import { CheckInTabContent } from '@/components/home/DailyTideFloatingWindow';
import type { MoodLeaveGuard } from '@/components/home/DailyMoodBar';
import { useCheckInStore } from '@/features/tideclock/useCheckInStore';
import { deriveCheckInDayPresentation } from '@/features/tideclock/checkInDayPresentation';
import { useNow } from '@/hooks/useNow';
import './CheckInIsland.css';

/** Today-only presentation. Native top-layer focus/dismissal and canonical
 * check-in/mood content are retained; no geometry or new preference is stored. */
export function CheckInIsland({ onClose, leaveGuard }: {
  onClose: () => void;
  leaveGuard: MoodLeaveGuard;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const pressedOutside = useRef(false);
  const [collapsed, setCollapsed] = useState(false);
  const [details, setDetails] = useState(false);
  const reduced = useReducedMotion();
  const [isPresent, safeToRemove] = usePresence();
  const now = useNow('minute');
  const records = useCheckInStore(state => state.records);
  const getStreak = useCheckInStore(state => state.getCurrentPerfectStreak);
  const today = deriveCheckInDayPresentation(records, now);

  // URL-backed dismissal may replace the route during an in-flight entrance.
  // Never leave the native modal/focus lock waiting indefinitely on animation.
  useEffect(() => {
    if (isPresent) return;
    const duration = dialogRef.current ? parseFloat(getComputedStyle(dialogRef.current).animationDuration) * 1000 : 0;
    const timer = window.setTimeout(() => safeToRemove?.(), reduced ? 0 : duration);
    return () => window.clearTimeout(timer);
  }, [isPresent, safeToRemove, reduced]);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    opener.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : document.querySelector<HTMLElement>('[aria-controls="terminal-checkin-dialog"]');
    const returnTo = opener.current;
    dialog.showModal();
    return () => {
      dialog.close();
      if (returnTo?.isConnected) returnTo.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const viewport = window.visualViewport;
    const dock = document.querySelector<HTMLElement>('#app .mobile-dock-host :is(.mobile-tab-bar, .mobile-dock-reveal)');
    const anchor = opener.current?.closest<HTMLElement>('.terminal-metric')
      ?? document.querySelector<HTMLElement>('.terminal-metric-action:has([aria-controls="terminal-checkin-dialog"])');
    const place = () => {
      const style = getComputedStyle(dialog);
      const vx = viewport?.offsetLeft ?? 0, vy = viewport?.offsetTop ?? 0;
      const vw = viewport?.width ?? innerWidth, vh = viewport?.height ?? innerHeight;
      const left = vx + parseFloat(style.scrollMarginLeft);
      const right = vx + vw - parseFloat(style.scrollMarginRight);
      const top = vy + parseFloat(style.scrollMarginTop);
      let bottom = vy + vh - parseFloat(style.scrollMarginBottom);
      const dockBox = dock?.getBoundingClientRect();
      if (dockBox && dockBox.height > 0 && dockBox.top - top > 160) bottom = Math.min(bottom, dockBox.top - 8);
      const width = Math.min(details && !collapsed ? 460 : collapsed ? 320 : 380, right - left);
      dialog.style.width = `${Math.max(0, width)}px`;
      dialog.style.maxHeight = `${Math.max(80, bottom - top)}px`;
      const height = dialog.offsetHeight;
      const box = anchor?.getBoundingClientRect();
      const visibleAnchor = box && box.bottom > top && box.top < bottom;
      const desiredX = visibleAnchor ? box.left + box.width / 2 - width / 2 : vx + (vw - width) / 2;
      const desiredY = visibleAnchor
        ? (box.bottom + 8 + height <= bottom ? box.bottom + 8 : box.top - 8 - height)
        : vy + (vh - height) / 2;
      dialog.style.left = `${Math.max(left, Math.min(desiredX, right - width))}px`;
      dialog.style.top = `${Math.max(top, Math.min(desiredY, bottom - height))}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(dialog);
    if (dock) observer.observe(dock);
    if (anchor) observer.observe(anchor);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    viewport?.addEventListener('resize', place);
    viewport?.addEventListener('scroll', place);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
      viewport?.removeEventListener('resize', place);
      viewport?.removeEventListener('scroll', place);
    };
  }, [collapsed, details]);

  const outside = (x: number, y: number) => {
    const rect = dialogRef.current?.getBoundingClientRect();
    return !!rect && (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom);
  };

  return <dialog ref={dialogRef} id="terminal-checkin-dialog"
    className="checkin-island rp-surface dt-crystal-checkin"
    aria-labelledby="checkin-island-title" data-collapsed={collapsed} data-detail={details} data-closing={!isPresent}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onKeyDown={event => {
      if (event.key !== 'Tab') return;
      const nodes = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')]
        .filter(node => !node.closest('[inert]') && node.getClientRects().length > 0 && getComputedStyle(node).visibility !== 'hidden');
      const first = nodes[0], last = nodes.at(-1);
      if (first && last && (event.shiftKey ? document.activeElement === first : document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }}
    onPointerDown={event => { pressedOutside.current = outside(event.clientX, event.clientY); }}
    onClick={event => {
      if (pressedOutside.current && outside(event.clientX, event.clientY)) onClose();
      pressedOutside.current = false;
    }}>
    <header className="checkin-island-heading">
      <div><h2 id="checkin-island-title">{details && !collapsed ? '簽到紀錄' : '簽到'}</h2>
        {collapsed && <p aria-live="polite">{today.statusLabel} · 連續 {getStreak()} 天</p>}
      </div>
      <button type="button" autoFocus aria-label={collapsed ? '展開簽到浮窗' : '收合簽到浮窗'}
        aria-expanded={!collapsed} aria-controls="checkin-island-content" onClick={() => {
          if (!collapsed && leaveGuard.current?.() === false) return;
          setCollapsed(value => !value);
        }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d={collapsed ? 'm6 9 6 6 6-6' : 'm6 15 6-6 6 6'} /></svg>
      </button>
      <button type="button" aria-label="關閉簽到浮窗" onClick={onClose}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </header>
    <motion.div id="checkin-island-content" className="checkin-island-reveal"
      aria-hidden={collapsed} inert={collapsed} initial={false}
      animate={{ height: collapsed ? 0 : 'auto', opacity: collapsed ? 0 : 1 }}
      transition={{ duration: reduced ? 0 : .22 }}>
      <div className="dt-dock-body">
        <CheckInTabContent leaveGuard={leaveGuard} compact onDetailsChange={setDetails} />
      </div>
    </motion.div>
  </dialog>;
}

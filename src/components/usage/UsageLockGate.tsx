import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUsageStore } from '@/store/useUsageStore';
import { installBoundaryInteractionFence } from '@/features/usage/boundaryInteraction';
import { BoundaryExtension, boundaryLabels } from './BoundaryContent';
import { ChevronDownIcon } from '@/components/icons/LunartideIcons';
import './UsageLockGate.css';
import { requestRuneExit } from '@/features/auth/runeExitNavigation';
const reasons: Record<string, string> = {
  breakRequired: '連續使用已達上限，請完成休息。', dailyLimitReached: '今日使用已達上限。',
  lateNightRestricted: '目前處於已設定的夜間休息時段。', durabilityUnavailable: 'Boundary 儲存不可用，無法保證限制可靠執行。',
  integrityUnavailable: '時間完整性不可確認，無法保證限制可靠執行。',
};
/** Functional safe-stop surface only; editors remain mounted and submitted operations are not cancelled. */
export function UsageLockGate() {
  useUsageStore();
  const [, tick] = useState(0);
  const state = useUsageStore.getState();
  const snapshot = state.getEnforcement();
  const now = Date.now();
  const [dismissed, setDismissed] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [closing, setClosing] = useState(false);
  const surface = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const disclosure = useRef<HTMLButtonElement>(null);
  const animation = useRef<Animation | null>(null);
  const fromGeometry = useRef<{ height: number; radius: string; opacity: number } | null>(null);
  const captureGeometry = () => { const node = surface.current; if (node) { const css = getComputedStyle(node); fromGeometry.current = { height: node.getBoundingClientRect().height, radius: css.borderRadius, opacity: Number(css.opacity) }; } };
  const detailsId = useId();
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stopMotion = () => { if (media.matches) { animation.current?.cancel(); if (closing) setDismissed(true); } };
    media.addEventListener('change', stopMotion);
    return () => media.removeEventListener('change', stopMotion);
  }, [closing]);
  const [placement, setPlacement] = useState({ left: 0, top: 0, width: 0, maxHeight: 0, covered: false });
  useEffect(() => { if (!snapshot.blocked) { setDismissed(false); setClosing(false); setExpanded(false); } }, [snapshot.blocked]);
  useLayoutEffect(() => {
    const node = surface.current;
    const inner = content.current;
    if (!node || !inner) return;
    const start = fromGeometry.current ?? { height: node.getBoundingClientRect().height, radius: getComputedStyle(node).borderRadius, opacity: Number(getComputedStyle(node).opacity) };
    fromGeometry.current = null;
    animation.current?.cancel();
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      if (closing) setDismissed(true);
      return;
    }
    const target = closing ? 0 : Math.min(inner.scrollHeight + 2, placement.maxHeight);
    const motion = node.animate([
      { height: `${start.height}px`, borderRadius: start.radius, opacity: start.opacity },
      { height: `${target}px`, borderRadius: '26px', opacity: closing ? 0 : 1 },
    ], { duration: closing ? 180 : expanded ? 320 : 260, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'none' });
    animation.current = motion;
    motion.onfinish = () => { if (animation.current === motion && closing) setDismissed(true); };
    return () => { if (motion.playState === 'running') captureGeometry(); motion.onfinish = null; motion.cancel(); };
  }, [expanded, closing, placement.covered, placement.width, placement.maxHeight, snapshot.blocked, dismissed]);
  useEffect(() => {
    const frame = document.getElementById('app');
    if (!frame) return;
    let pending = 0;
    const measure = () => {
      pending = 0;
      const rect = frame.getBoundingClientRect();
      const header = frame.querySelector('.system-top-bar')?.getBoundingClientRect();
      const viewport = window.visualViewport;
      const top = Math.max(rect.top, viewport?.offsetTop ?? 0, header?.bottom ?? rect.top) + 12;
      const bottom = Math.min(rect.bottom, (viewport?.offsetTop ?? 0) + (viewport?.height ?? innerHeight)) - 112;
      const covered = [...document.querySelectorAll('[role="dialog"], [aria-modal="true"], .sidebar-overlay')]
        .some(el => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden');
      const next = { left: rect.left + 12, top, width: Math.max(0, rect.width - 24), maxHeight: Math.max(0, bottom - top), covered };
      setPlacement(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    const schedule = () => { if (!pending) pending = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(schedule);
    resize.observe(frame);
    const mutations = new MutationObserver(schedule);
    mutations.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-modal'] });
    window.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    measure();
    return () => { cancelAnimationFrame(pending); resize.disconnect(); mutations.disconnect(); window.removeEventListener('resize', schedule); window.visualViewport?.removeEventListener('resize', schedule); window.visualViewport?.removeEventListener('scroll', schedule); };
  }, []);
  const closeNotice = () => {
    captureGeometry();
    setClosing(true);
    document.querySelector<HTMLButtonElement>('[data-testid="top-utility-main"]')?.focus();
  };
  useEffect(() => installBoundaryInteractionFence(), []);
  useEffect(() => { const id = window.setInterval(() => tick(n => n + 1), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    const sync = (event: StorageEvent) => { if (event.key === 'lunartide-usage') void useUsageStore.persist.rehydrate(); };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, []);
  if (!snapshot.blocked || dismissed || placement.covered || !placement.width) return null;
  return createPortal(<section ref={surface} className="usage-boundary-stop" data-presentation={closing ? 'dismissed' : expanded ? 'expanded' : 'compact'} role="region" aria-label="Boundary 安全停止" data-testid="usage-safe-stop" data-state={snapshot.state}
    style={{ left: placement.left, top: placement.top, width: placement.width, maxHeight: placement.maxHeight }}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); closeNotice(); } }}>
    <div ref={content} className="night-watch-content">
    <div className="night-watch-heading"><span>RUNE NIGHT WATCH</span><button type="button" data-boundary-action="close" aria-label="關閉界限通知" onClick={closeNotice}>×</button></div>
    <strong>{snapshot.reason === 'lateNightRestricted' ? '深夜封控' : boundaryLabels[snapshot.reason]}</strong>
    <p role="status" className="night-watch-summary">{snapshot.reliable ? <>新工作不予批准。<br/>現有工作請安全收尾。</> : <>限制可靠性尚未確認。<br/>新工作不予批准；請保存既有工作。</>}</p>
    <button ref={disclosure} type="button" className="night-watch-disclosure" aria-label={expanded ? '收起詳情' : '查看詳情'} aria-expanded={expanded} aria-controls={detailsId} data-boundary-action="inspect"
      onClick={() => { captureGeometry(); setExpanded(value => !value); }}><span>查看詳情</span><ChevronDownIcon size={18} className="night-watch-chevron" /></button>
    <div id={detailsId} className="night-watch-details" hidden={!expanded} inert={!expanded ? true : undefined}>
    <p>{reasons[snapshot.reason]}既有工作不會被移除；新的工作暫不接受。</p>
    {snapshot.reason === 'breakRequired' && state.boundary.breakState.until && <p>休息剩餘 {Math.max(0, Math.ceil((state.boundary.breakState.until - now) / 60000))} 分鐘</p>}
    <p>{snapshot.reason==='dailyLimitReached'?'下一個本地日期恢復每日額度。':snapshot.reason==='breakRequired'?'完成休息後，可繼續剩餘每日額度。':snapshot.reason==='lateNightRestricted'?'深夜時段結束後重新確認界限。':'可靠性恢復後重新確認界限；仍可保存已支援的既有工作。'}</p>
    <BoundaryExtension now={now}/>
    <small>關閉通知不會解除限制。安全收尾請使用既有工作的儲存控制；取消工作請使用該工作的取消控制。</small>
    <p className="night-watch-exit-note">離開會結束目前工作階段並返回 Rune 登入入口；未儲存內容可能遺失。</p>
    <button type="button" className="night-watch-exit" data-boundary-action="exit" onClick={requestRuneExit}>離開 Rune</button>
    </div>
    </div>
  </section>,document.body);
}

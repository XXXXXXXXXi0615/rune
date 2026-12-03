import { useLayoutEffect, useRef, useState } from 'react';
import { MobileShellOverlay } from '@/components/layout/MobileShellOverlay';
import './MomentImageViewer.css';

type ViewerProps = { urls: string[]; index: number; onIndex: (index: number) => void; onClose: () => void };
type Mode = 'contain' | 'fit-width';
const focusable = 'button:not(:disabled),[href],[tabindex]:not([tabindex="-1"])';

function available(element: HTMLElement | null): element is HTMLElement {
  return !!element?.isConnected && !element.closest('[inert],[hidden],[aria-hidden="true"]') && element.getClientRects().length > 0;
}

function openerFor(url: string) {
  const active = document.activeElement;
  // Safari pointer activation need not focus a button. Prefer the matching
  // thumbnail even if a previously used toolbar control still has focus.
  const thumbnails = [...document.querySelectorAll<HTMLImageElement>('.moment-media-cell img')]
    .filter(img => img.src === url).map(img => img.closest<HTMLButtonElement>('button'));
  if (active instanceof HTMLElement && thumbnails.includes(active as HTMLButtonElement)) return active;
  return thumbnails[0] ?? (active instanceof HTMLElement && active !== document.body && active !== document.documentElement ? active : null);
}

export function MomentImageViewer(props: ViewerProps) {
  const { urls, index, onClose } = props;
  const dialog = useRef<HTMLElement>(null);
  const [opener] = useState(() => openerFor(urls[index]));
  const callbacks = useRef(props);
  useLayoutEffect(() => { callbacks.current = props; });

  useLayoutEffect(() => {
    const node = dialog.current;
    if (!node) return;
    const main = document.querySelector<HTMLElement>('#app .app-main');
    const elements = new Set<HTMLElement>([document.documentElement, document.body]);
    // Lock each potential background scroll ancestor, with exact inline restoration.
    for (let parent = main; parent; parent = parent.parentElement) elements.add(parent);
    const locked = ['overflow', 'overflow-x', 'overflow-y', 'overscroll-behavior', 'overscroll-behavior-x', 'overscroll-behavior-y'];
    const prior = [...elements].map(element => ({
      element, hadStyle: element.hasAttribute('style'), x: element.scrollLeft, y: element.scrollTop,
      properties: Array.from(element.style).filter(name => locked.includes(name))
        .map(name => ({ name, value: element.style.getPropertyValue(name), priority: element.style.getPropertyPriority(name) })),
    }));
    for (const { element } of prior) {
      element.style.setProperty('overflow', 'hidden', 'important');
      element.style.setProperty('overscroll-behavior', 'none', 'important');
    }
    const close = node.querySelector<HTMLButtonElement>('.moment-viewer-close');
    close?.focus({ preventScroll: true });
    const keydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); callbacks.current.onClose(); }
      else if (event.key === 'Tab') {
        const nodes = [...node.querySelectorAll<HTMLElement>(focusable)].filter(available);
        const at = nodes.indexOf(document.activeElement as HTMLElement);
        event.preventDefault();
        const next = at < 0 ? (event.shiftKey ? nodes.length - 1 : 0) : (at + (event.shiftKey ? -1 : 1) + nodes.length) % nodes.length;
        nodes[next]?.focus({ preventScroll: true });
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
        event.preventDefault();
        const current = callbacks.current;
        if (current.urls.length > 1) current.onIndex((current.index + (event.key === 'ArrowLeft' ? -1 : 1) + current.urls.length) % current.urls.length);
      }
    };
    const focusin = (event: FocusEvent) => { if (!node.contains(event.target as Node)) close?.focus({ preventScroll: true }); };
    const touchmove = (event: TouchEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.moment-viewer-reader')) event.preventDefault();
    };
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('focusin', focusin);
    document.addEventListener('touchmove', touchmove, { passive: false });
    return () => {
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('focusin', focusin);
      document.removeEventListener('touchmove', touchmove);
      for (const { element, properties, hadStyle, x, y } of prior) {
        for (const name of locked) element.style.removeProperty(name);
        for (const { name, value, priority } of properties) element.style.setProperty(name, value, priority);
        if (!hadStyle && !element.style.length) element.removeAttribute('style');
        element.scrollLeft = x; element.scrollTop = y;
      }
      // Wait for the child Overlay to remove inert; skip StrictMode's rehearsal
      // and competing overlays, which have their own initial-focus contract.
      queueMicrotask(() => {
        if (node.isConnected || document.querySelector('.mobile-shell-overlay')) return;
        const target = available(opener) ? opener : [...document.querySelectorAll<HTMLElement>('.moment-media-cell,[data-chat-menu-trigger],.chat-section-tab')].find(available);
        target?.focus({ preventScroll: true });
      });
    };
  }, [opener]);

  return <MobileShellOverlay variant="fullscreen" dismissOnBackdrop={false} onClose={onClose} className="moment-viewer-overlay">
    <section ref={dialog} className="moment-image-viewer" role="dialog" aria-modal="true" aria-label="圖片檢視器">
      <ImageReader key={`${index}:${urls[index]}`} {...props} />
    </section>
  </MobileShellOverlay>;
}

function ImageReader({ urls, index, onIndex, onClose }: ViewerProps) {
  const reader = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number; id: number } | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<Mode | null>(null);
  const mode: Mode = chosen ?? (natural && size.height > 0 && natural.height / natural.width * size.width > size.height * 1.5 ? 'fit-width' : 'contain');
  // P1B: in fit-width mode a short image must sit centred in the available reader area;
  // a long image keeps a top-aligned, scrollable flow so no content is clipped.
  const shortFitWidth = mode === 'fit-width' && !!natural && size.width > 0 && size.height > 0
    && natural.height / natural.width * size.width < size.height - 1;
  const previous = () => onIndex((index - 1 + urls.length) % urls.length);
  const next = () => onIndex((index + 1) % urls.length);
  useLayoutEffect(() => {
    const node = reader.current;
    if (!node) return;
    const measure = () => setSize({ width: node.clientWidth, height: node.clientHeight });
    measure(); const observer = new ResizeObserver(measure); observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useLayoutEffect(() => {
    const node = reader.current;
    if (!node) return;
    node.scrollTop = 0; node.scrollLeft = 0;
    node.closest('.moment-image-viewer')?.setAttribute('data-mode', mode);
  }, [mode]);
  // Changing images remounts this reader; retain focus within the dialog if the
  // previously focused mode/navigation button was replaced.
  useLayoutEffect(() => {
    const node = reader.current?.closest('.moment-image-viewer');
    if (node && !node.contains(document.activeElement)) node.querySelector<HTMLButtonElement>('.moment-viewer-close')?.focus({ preventScroll: true });
  }, []);
  return <>
    <header className="moment-viewer-toolbar">
      <div className="moment-viewer-modes" role="group" aria-label="圖片顯示模式">
        <button type="button" aria-pressed={mode === 'contain'} disabled={!natural || failed} onClick={() => setChosen('contain')}>適合畫面</button>
        <button type="button" aria-pressed={mode === 'fit-width'} disabled={!natural || failed} onClick={() => setChosen('fit-width')}>適合寬度</button>
      </div>
      <button type="button" className="moment-viewer-close" onClick={onClose} aria-label="關閉圖片檢視器"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
    </header>
    <div ref={reader} className="moment-viewer-reader" data-mode={mode} data-center={shortFitWidth ? 'true' : undefined} role="region" aria-label="原圖閱讀區" tabIndex={0}
      onKeyDown={event => {
        const node = event.currentTarget;
        if (event.target !== node || !['Home', 'End', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
        event.preventDefault();
        node.scrollTop = event.key === 'Home' ? 0 : event.key === 'End' ? node.scrollHeight : node.scrollTop + (event.key === 'PageUp' || event.key === 'ArrowUp' ? -1 : 1) * (event.key.startsWith('Page') ? node.clientHeight * .9 : 40);
      }}
      onTouchStart={event => {
        const first = event.touches[0];
        touch.current = event.touches.length === 1 && first ? { x: first.clientX, y: first.clientY, id: first.identifier } : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={event => {
        const start = touch.current; touch.current = null;
        if (mode !== 'contain' || urls.length < 2 || !start || event.touches.length) return;
        const end = Array.from(event.changedTouches).find(t => t.identifier === start.id);
        if (!end) return;
        const dx = end.clientX - start.x, dy = end.clientY - start.y;
        if (Math.abs(dx) >= 42 && Math.abs(dx) > Math.abs(dy) * 1.5) { if (dx < 0) next(); else previous(); }
      }}>
      {!natural && !failed && <span className="moment-viewer-message" role="status">圖片載入中</span>}
      {failed && <span className="moment-viewer-message" role="status">圖片無法載入</span>}
      {urls[index] && <img src={urls[index]} hidden={failed} alt={`原圖 ${index + 1}，共 ${urls.length} 張`} draggable={false}
        onLoad={event => { const img = event.currentTarget; if (img.naturalWidth && img.naturalHeight) setNatural({ width: img.naturalWidth, height: img.naturalHeight }); }}
        onError={() => setFailed(true)} />}
    </div>
    <footer className="moment-viewer-footer">
      {urls.length > 1 && <button type="button" className="moment-viewer-prev" onClick={previous} aria-label="上一張圖片">‹</button>}
      <span className="moment-viewer-count" aria-live="polite">{index + 1} / {urls.length}</span>
      {urls.length > 1 && <button type="button" className="moment-viewer-next" onClick={next} aria-label="下一張圖片">›</button>}
    </footer>
  </>;
}

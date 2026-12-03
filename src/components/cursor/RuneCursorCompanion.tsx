import { useEffect, useRef, useState } from 'react';
import { useRuneCursorCompanionStore } from '@/features/cursor/useRuneCursorCompanionStore';
import {
  DEFAULT_RUNE_COMPANION_HEIGHT,
  RUNE_COMPANION_FRAME,
  RUNE_COMPANION_SMOOTHING_MS,
  RUNE_COMPANION_SPRITE_SRCSET,
  RUNE_COMPANION_SPRITE_URL,
  companionRenderedSize,
  companionTarget,
  isPointerWithinBounds,
  isTextEntryElement,
  supportsRuneCursorCompanion,
  type CompanionBounds,
  type CompanionPoint,
} from '@/features/cursor/runeCursorCompanionGeometry';
import './RuneCursorCompanion.css';

/**
 * 陪伴游標 V1 — 跟在滑鼠旁邊的小 Rune。
 *
 * 這一層**不是**替換系統游標。系統指針與 `RuneCursorHost` 的指針 pack 都不受影響；
 * 本元件只畫一個 `pointer-events: none` 的靜態精靈，所以永遠不攔截任何互動。
 * V1 只使用業主提供的 `RuneCursorCompanionIdle.png` 可見範圍派生圖，不做 blink／walk／
 * click／hover／sleep／sprite-sheet 動畫；那些保留給 V1.1。
 */
export interface RuneCursorCompanionProps { height?: number }

function measureAppBounds(): CompanionBounds {
  const app = document.getElementById('app');
  const rect = app?.getBoundingClientRect();
  if (rect && rect.width > 0 && rect.height > 0) {
    return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  }
  // #app 尚未掛載時退回視窗範圍；companion 仍不會跑出瀏覽器。
  return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
}

export function RuneCursorCompanion({ height = DEFAULT_RUNE_COMPANION_HEIGHT }: RuneCursorCompanionProps = {}) {
  const enabled = useRuneCursorCompanionStore((state) => state.enabled);
  const [supported] = useState(supportsRuneCursorCompanion);
  const active = enabled && supported;
  const rootRef = useRef<HTMLDivElement>(null);
  const { width, height: renderedHeight } = companionRenderedSize(height);

  // 對外宣告「陪伴已啟用」，鏡射 `data-rune-cursor-enabled` 的既有慣例。
  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-rune-cursor-companion-enabled', active);
    return () => root.removeAttribute('data-rune-cursor-companion-enabled');
  }, [active]);

  useEffect(() => {
    const node = rootRef.current;
    if (!active || !node) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const size = { width, height: renderedHeight };
    const pointer: CompanionPoint = { x: 0, y: 0 };
    const current: CompanionPoint = { x: 0, y: 0 };
    let bounds = measureAppBounds();
    let lastTarget: Element | null = null;
    let hasPointer = false;
    let visible = false;
    let frame = 0;
    let lastFrame = 0;

    const show = (next: boolean) => {
      if (visible === next) return;
      visible = next;
      if (next) {
        const target = companionTarget(pointer, size, bounds);
        current.x = target.x;
        current.y = target.y;
        node.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
      }
      node.dataset.companionVisible = String(next);
    };

    // 以下任一情況都讓位：文件不可見、滑鼠不在 app frame 內、指標在文字輸入上、
    // 或目前焦點在文字輸入上（例如用 Tab 進入輸入框但滑鼠停在別處）。
    const sync = () => {
      const blocked = document.visibilityState === 'hidden'
        || !hasPointer
        || !isPointerWithinBounds(pointer, bounds)
        || isTextEntryElement(lastTarget)
        || isTextEntryElement(document.activeElement);
      show(!blocked);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') {
        hasPointer = false;
        show(false);
        return;
      }
      hasPointer = true;
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      lastTarget = event.target instanceof Element ? event.target : null;
      sync();
    };

    const hide = () => {
      hasPointer = false;
      show(false);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') hide();
    };
    const onFocusChange = () => sync();
    const remeasure = () => {
      bounds = measureAppBounds();
      sync();
    };

    // Reduced Motion = 直接貼齊，不做補間；陪伴本身仍正常跟隨。
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const delta = lastFrame ? Math.min(now - lastFrame, 64) : 16;
      lastFrame = now;
      const target = companionTarget(pointer, size, bounds);
      if (!visible) { current.x = target.x; current.y = target.y; return; }
      const k = reducedMotion.matches ? 1 : 1 - Math.exp(-delta / RUNE_COMPANION_SMOOTHING_MS);
      current.x += (target.x - current.x) * k;
      current.y += (target.y - current.y) * k;
      node.style.transform = `translate3d(${current.x}px, ${current.y}px, 0)`;
    };

    const app = document.getElementById('app');
    const observer = typeof ResizeObserver === 'function' && app
      ? new ResizeObserver(remeasure)
      : null;
    observer?.observe(app!);

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', hide);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('blur', hide);
    window.addEventListener('resize', remeasure);
    document.addEventListener('focusin', onFocusChange);
    document.addEventListener('focusout', onFocusChange);
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', hide);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', remeasure);
      document.removeEventListener('focusin', onFocusChange);
      document.removeEventListener('focusout', onFocusChange);
    };
  }, [active, width, renderedHeight]);

  if (!active) return null;

  return (
    <div
      ref={rootRef}
      className="rune-cursor-companion"
      data-testid="rune-cursor-companion"
      data-companion-visible="false"
      data-companion-frame={RUNE_COMPANION_FRAME.id}
      aria-hidden="true"
      style={{ width, height: renderedHeight }}
    >
      <img
        alt=""
        className="rune-cursor-companion__sprite"
        data-testid="rune-cursor-companion-sprite"
        draggable={false}
        src={RUNE_COMPANION_SPRITE_URL}
        srcSet={RUNE_COMPANION_SPRITE_SRCSET}
      />
    </div>
  );
}

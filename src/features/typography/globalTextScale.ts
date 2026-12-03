/**
 * globalTextScale — Runtime typography adapter.
 *
 * STATUS: temporary, bounded, and scheduled for retirement.
 *
 * WHY IT EXISTS
 * The canonical typography tokens (`--fs-*` / `--type-*`, tokens.css:272-288) are
 * correct, but only ~4% of the 4058 `font-size` declarations consume them. Until
 * those are migrated surface-by-surface, this adapter bridges the gap by writing a
 * scale-invariant baseline (`--rune-text-base-size`) onto elements that carry their
 * own visible text, and letting one CSS rule multiply it by `--font-scale`.
 *
 * HARD BOUNDARIES (do not relax without a new contract)
 *  - Never touches geometry: no zoom, no transform, no width/height/padding.
 *  - Never touches form fields (`input`, `textarea`, `select`, `[contenteditable]`).
 *    Those keep their authored size; iOS auto-zoom is handled by the >=16px floor
 *    in global.css under `pointer: coarse`.
 *  - Only elements with their own direct text node are considered, so containers
 *    are not double-scaled.
 *  - `aria-hidden` wrappers ARE scaled when they carry real words or numbers
 *    (干支, 头像缩写, 会话计数); pure decorative glyphs (✓ › × ⌄ ○) are not.
 *  - Baselines are always measured with `--font-scale` temporarily forced to 1, so
 *    an element mounted while the user is at 1.25 still records its authored size.
 *    (The previous `computed / scale` math under-scaled every route mounted at a
 *    non-default scale — the cause of "switching route loses my text size".)
 *
 * RETIREMENT
 * Delete this module together with the `[data-rune-scaled-text]` rule in
 * `styles/global.css` once the priority surfaces (Settings → Home/Chat/Stash/
 * Calendar → Top Bar/Dock/Music Island → modal/portal) consume `--type-*`.
 */

const SCALE_ATTR = 'data-rune-scaled-text';
const BASE_PROPERTY = '--rune-text-base-size';

/** Never text: icons, media, and explicit opt-outs. */
const NON_TEXT_SELECTOR = [
  'svg', 'svg *', 'img', 'canvas', 'video', 'audio', 'script', 'style', 'br', 'font',
  '[data-font-scale-exempt]', '[data-font-scale-exempt] *',
].join(',');

/** Form controls own their font size (iOS >=16px contract). */
const FORM_SELECTOR = 'input, textarea, select, [contenteditable="true"]';

/** A real word or number, as opposed to a decorative glyph. */
const REAL_TEXT_PATTERN = /[\p{L}\p{N}]/u;

let observer: MutationObserver | null = null;
let resizeHandler: (() => void) | null = null;
let animationFrame = 0;
let consumers = 0;

function currentScale(): number {
  const raw = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--font-scale'));
  return Number.isFinite(raw) && raw > 0 ? raw : 1;
}

function ownText(element: HTMLElement): string {
  let text = '';
  element.childNodes.forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) text += node.textContent ?? '';
  });
  return text.trim();
}

function carriesVisibleText(element: HTMLElement): boolean {
  if (element.matches(NON_TEXT_SELECTOR)) return false;
  if (element.closest(FORM_SELECTOR)) return false;
  const text = ownText(element);
  if (!text) return false;
  if (element.closest('[aria-hidden="true"]')) return REAL_TEXT_PATTERN.test(text);
  return true;
}

function collectTextElements(root: ParentNode): HTMLElement[] {
  const elements: HTMLElement[] = [];
  if (root instanceof HTMLElement && carriesVisibleText(root)) elements.push(root);
  root.querySelectorAll<HTMLElement>('*').forEach((element) => {
    if (carriesVisibleText(element)) elements.push(element);
  });
  return elements;
}

/**
 * Record each element's authored font size, measured with the scale neutralised,
 * then hand the scaling back to CSS. Two synchronous reads per batch — bounded,
 * and never repeated for elements that are already tagged.
 */
function applyMeasuredScale(elements: HTMLElement[]) {
  if (!elements.length) return;
  const root = document.documentElement;
  const scale = currentScale();

  elements.forEach((element) => {
    element.removeAttribute(SCALE_ATTR);
    element.style.removeProperty(BASE_PROPERTY);
  });

  const previousInlineScale = scale === 1 ? null : root.style.getPropertyValue('--font-scale');
  if (previousInlineScale !== null) root.style.setProperty('--font-scale', '1');

  const baselines = elements.map((element) => Number.parseFloat(getComputedStyle(element).fontSize));

  if (previousInlineScale !== null) {
    if (previousInlineScale) root.style.setProperty('--font-scale', previousInlineScale);
    else root.style.removeProperty('--font-scale');
  }

  elements.forEach((element, index) => {
    const baseline = baselines[index];
    if (!Number.isFinite(baseline) || baseline <= 0) return;
    element.style.setProperty(BASE_PROPERTY, `${baseline}px`);
    element.setAttribute(SCALE_ATTR, '');
  });
}

function scheduleFullMeasure() {
  window.cancelAnimationFrame(animationFrame);
  animationFrame = window.requestAnimationFrame(() => applyMeasuredScale(collectTextElements(document.body)));
}

export function installGlobalTextScale(): () => void {
  consumers += 1;
  if (consumers > 1) return () => { consumers = Math.max(0, consumers - 1); };

  // Measure synchronously — the caller installs this from a layout effect, so the
  // first painted frame already carries the scaled sizes instead of snapping one
  // or two frames after mount on a cold load.
  applyMeasuredScale(collectTextElements(document.body));
  observer = new MutationObserver((records) => {
    const pending = new Set<HTMLElement>();
    records.forEach((record) => {
      if (record.type === 'characterData') {
        const parent = record.target.parentElement;
        if (parent && carriesVisibleText(parent)) pending.add(parent);
        return;
      }
      record.addedNodes.forEach((node) => {
        if (node instanceof HTMLElement) collectTextElements(node).forEach((element) => pending.add(element));
        else if (node.parentElement && carriesVisibleText(node.parentElement)) pending.add(node.parentElement);
      });
    });
    if (pending.size) applyMeasuredScale(Array.from(pending));
  });
  observer.observe(document.body, { childList: true, characterData: true, subtree: true });
  resizeHandler = scheduleFullMeasure;
  window.addEventListener('resize', resizeHandler);

  return () => {
    consumers = Math.max(0, consumers - 1);
    if (consumers > 0) return;
    observer?.disconnect();
    observer = null;
    if (resizeHandler) window.removeEventListener('resize', resizeHandler);
    resizeHandler = null;
    window.cancelAnimationFrame(animationFrame);
    document.querySelectorAll<HTMLElement>(`[${SCALE_ATTR}]`).forEach((element) => {
      element.removeAttribute(SCALE_ATTR);
      element.style.removeProperty(BASE_PROPERTY);
    });
  };
}

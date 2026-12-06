/**
 * Desktop (>= 1024px) dialog registry.
 *
 * Phone bottom sheets become centered glass dialogs at the desktop tier. The visual rules live in
 * styles/desktop-dialogs.css and are scoped to html[data-layout='desktop'], so the phone frame is
 * untouched by construction. This registry names every sheet pattern the rules cover and drives the
 * shared Escape handling in DesktopDialogHost. A test keeps the two in sync.
 *
 * `backdrop` is the dim layer whose tap closes the sheet on phone; `sheet` is the panel it holds
 * (or sits next to). `size` picks the dialog width: compact 420px, default 560px, wide 720px.
 */
export type DesktopDialogSize = 'compact' | 'default' | 'wide';

export interface DesktopDialogSpec {
  backdrop: string;
  sheet: string;
  size: DesktopDialogSize;
}

const spec = (backdrop: string, sheet: string, size: DesktopDialogSize = 'default'): DesktopDialogSpec => ({
  backdrop,
  sheet,
  size,
});

export const DESKTOP_SHEET_DIALOGS: readonly DesktopDialogSpec[] = [
  // Shared stores and primitives
  spec('modal-overlay', 'modal-sheet', 'compact'),
  spec('menu-modal-overlay', 'menu-modal-card', 'compact'),
  spec('drawer-backdrop', 'bottom-drawer'),
  spec('calendar-event-backdrop', 'calendar-event-sheet'),
  spec('rune-sheet-backdrop', 'rune-sheet'),
  spec('confirm-sheet-overlay', 'confirm-sheet', 'compact'),
  spec('quick-sheet-overlay', 'quick-sheet'),
  spec('wheel-sheet-overlay', 'wheel-sheet', 'compact'),
  spec('cal-picker-overlay', 'cal-picker-sheet', 'compact'),
  spec('dt-sheet-overlay', 'dt-sheet'),
  spec('dt-sheet-backdrop', 'dt-sheet'),
  // Calendar
  spec('ct-panel-overlay', 'ct-utility-sheet', 'compact'),
  spec('cde-backdrop', 'cde-sheet', 'wide'),
  // Home, health, sleep, focus
  spec('hyd-sheet-backdrop', 'hyd-sheet'),
  spec('hcap-sheet-backdrop', 'hcap-sheet'),
  spec('sleep-sheet-overlay', 'sleep-sheet'),
  spec('sleep-picker-overlay', 'sleep-picker-sheet', 'compact'),
  spec('health-import-overlay', 'health-import-sheet'),
  spec('focus-settlement-backdrop', 'focus-settlement-sheet'),
  spec('ah-day-overlay', 'ah-day-sheet'),
  // Archive, inspiration, stash
  spec('archive-sheet-backdrop', 'archive-sheet', 'wide'),
  spec('receipt-backdrop', 'receipt-sheet', 'wide'),
  spec('trash-sheet-backdrop', 'trash-sheet'),
  spec('quick-record-backdrop', 'quick-record'),
  spec('insp-sheet-backdrop', 'insp-sheet', 'wide'),
  spec('stash-dialog-backdrop', 'stash-dialog'),
  spec('po-backdrop', 'po-dialog'),
  spec('bookshelf-context-backdrop', 'bookshelf-context-sheet', 'compact'),
  // Chat, moments, settings sheets
  spec('mv-sheet-backdrop', 'mv-sheet'),
  spec('moment-adjust-overlay', 'moment-adjust-sheet'),
  spec('cps-overlay', 'cps-sheet', 'compact'),
  spec('gc-chip-sheet-overlay', 'gc-chip-sheet', 'compact'),
  spec('gc-sheet-overlay', 'gc-sheet'),
  spec('mc-overlay', 'mc-sheet'),
  spec('msg-delete-overlay', 'msg-delete-dialog', 'compact'),
  spec('prompt-studio-overlay', 'prompt-studio-sheet', 'wide'),
  spec('profile-edit-overlay', 'profile-edit-sheet'),
  spec('mcp-edit-overlay', 'mcp-edit-sheet', 'wide'),
  spec('liquid-modal-overlay', 'liquid-sheet'),
  spec('usage-lock-settings-backdrop', 'usage-lock-settings-sheet'),
  spec('scripted-voice-backdrop', 'scripted-voice-editor'),
  spec('tw-review-scrim', 'tw-review-sheet'),
];

/** Shell overlays (MobileShellOverlay): variant classes the desktop rules also cover. */
export const DESKTOP_SHELL_OVERLAY_VARIANTS = ['mobile-shell-overlay--sheet', 'mobile-shell-overlay--dialog'] as const;

/**
 * Selector for every dismissable backdrop, in DOM order of the registry. `.modal-overlay` and
 * `.drawer-backdrop` are only dialogs while active.
 */
export const DESKTOP_DIALOG_BACKDROP_SELECTOR = [
  ...DESKTOP_SHEET_DIALOGS.map(({ backdrop }) =>
    backdrop === 'drawer-backdrop' ? '.drawer-backdrop.active' : `.${backdrop}`,
  ),
  ...DESKTOP_SHELL_OVERLAY_VARIANTS.map((variant) => `.mobile-shell-overlay.${variant}`),
].join(',');

const TOPMOST_Z_FALLBACK = 0;

function zIndexOf(element: Element): number {
  const z = Number.parseInt(getComputedStyle(element).zIndex, 10);
  return Number.isFinite(z) ? z : TOPMOST_Z_FALLBACK;
}

/** Visible backdrops, topmost first (z-index, then later in the DOM). */
export function findOpenDesktopBackdrops(root: ParentNode = document): HTMLElement[] {
  const found = Array.from(root.querySelectorAll<HTMLElement>(DESKTOP_DIALOG_BACKDROP_SELECTOR)).filter(
    (el) => el.isConnected && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden',
  );
  return found
    .map((el, order) => ({ el, order, z: zIndexOf(el) }))
    .sort((a, b) => b.z - a.z || b.order - a.order)
    .map(({ el }) => el);
}

/**
 * Same gesture as tapping the backdrop on phone: pointerdown, mousedown, click on the backdrop
 * element itself. Dialogs whose backdrop tap does not close them ignore it, as intended.
 */
export function dismissBackdrop(backdrop: HTMLElement): void {
  const init = { bubbles: true, cancelable: true, composed: true, button: 0 } as const;
  const pointer = (type: string) =>
    typeof PointerEvent === 'function'
      ? new PointerEvent(type, { ...init, pointerType: 'mouse' })
      : new MouseEvent(type, init);
  backdrop.dispatchEvent(pointer('pointerdown'));
  backdrop.dispatchEvent(new MouseEvent('mousedown', init));
  backdrop.dispatchEvent(pointer('pointerup'));
  backdrop.dispatchEvent(new MouseEvent('mouseup', init));
  backdrop.dispatchEvent(new MouseEvent('click', init));
}

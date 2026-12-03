# Rune Interaction Contract

## Principles

Interaction is direct, immediate and predictable. Pointer-down feedback begins visually without waiting for the business action. Hover may preview affordance on precise pointers, but press, keyboard and focus behavior carry the contract everywhere.

## State contract

Every shared interactive primitive implements idle, hover, pressed, focus-visible and disabled. Loading is required for actions that await work. Disabled and loading controls remain legible, expose native/ARIA state and cannot fire actions. Focus is never removed without a visible replacement.

## Touch contract

The intended interactive hit area is at least 44×44 CSS px on touch layouts. A glyph may be smaller. Expand the button/wrapper, not the type. Verify 390px and 430px with no horizontal overflow or collision with safe areas.

## Control behavior

- Button/IconButton/Orb: immediate press transform; one accessible name; loading blocks repeat activation.
- Segmented control: `tablist`/`tab`, one roving tab stop, Arrow Left/Right plus Home/End, visible selected state.
- Switch: native button semantics with `role="switch"` and `aria-checked`; the label describes the setting, not “on/off”.
- Slider: an accessible label, keyboard operation and visible current value nearby when meaning is not obvious.
- Popover/menu: anchor relationship, Escape close, outside dismissal where safe, and focus return.
- Sheet/dialog: modal semantics, initial focus, contained Tab order, Escape close unless a destructive confirmation is armed, focus return and safe-area padding.
- Context menu: keyboard-operable menu items; destructive items are visually and semantically distinct.

## Direct manipulation

Drag, scrub and resize must update the manipulated object continuously or show an honest preview. Preserve a keyboard alternative. Cancellation restores the prior committed state; persistence occurs only at the canonical commit seam.

## Feedback hierarchy

- L0 passive: persistent status or ambient change; no interruption.
- L1 press/select: pressed state, selection indicator or inline copy confirmation.
- L2 completion: compact local confirmation near the initiating control.
- L3 important success/warning: bounded banner, sheet message or toast only when attention may move away.
- L4 destructive: explicit confirmation with concrete object and consequence.

Trivial actions do not earn a global toast. Copy uses local inline feedback; selection changes immediately; save gets compact confirmation; delete prefers an inline armed state where appropriate; critical destruction uses a dialog.

## Haptics boundary

The repository has Capacitor Android/iOS packages and a native shell bridge, but no `@capacitor/haptics` dependency or canonical haptics bridge. `src/utils/haptics.ts` and a Chat call use `navigator.vibrate`; that is fragmented web vibration, not an approved native contract. Do not expand it in this phase.

Future mapping after a canonical bridge exists: selection → selection feedback; ordinary press → light impact; committed manipulation → medium impact; completion → success; risk → warning. Web behavior must remain complete with no haptics.

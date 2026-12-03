# Rune Component Contract

## Foundation status

New, opt-in primitives live in `src/components/ui/rune/`. They are not globally mounted and do not change existing screens. Adopt them only during an explicitly scoped surface migration.

## Tokens

The canonical foundation is in `src/styles/tokens.css`: hit target, press scale/offset, hover lift, focus ring, disabled opacity, four motion intents, control/surface springs, control/content/elevated surfaces, two blur roles, border and shadow roles.

## Primitives

- `RuneButton`: primary, secondary, ghost, danger; native disabled and loading state.
- `RuneIconButton`: circular 44px hit target; caller must provide an accessible name.
- `RuneOrbButton`: circular action with restrained celestial highlight; not a navigation owner.
- `RuneSegmentedControl`: roving tab stop and Arrow/Home/End keyboard behavior.
- `RuneSwitch`: `role=switch`, `aria-checked`, 44px height.
- `RuneSlider`: labeled range input with native keyboard behavior.
- `RunePopoverSurface`: focus-managed functional-glass surface.
- `RuneSheet`: portal, modal semantics, Escape, focus containment/return and safe-area padding.
- `RuneContextMenu`: semantic menu container; compose items from `RuneButton` with `role=menuitem`.

## Material rules

Functional glass belongs to navigation, controls, floating toolbars, popovers, menus, compact utility windows, Dock and Orb. Repeated content cards use `--rune-surface-content`, without backdrop blur. A surface may be translucent only when seeing context through it helps orientation.

## Migration order

1. Consolidate new, unfrozen utility surfaces already duplicating button/overlay behavior.
2. Replace page-local icon buttons that fail 44px, focus or pressed-state contracts.
3. Migrate segmented controls and switches after checking their state owner.
4. Consolidate popovers/sheets only after matching focus, dismissal and persistence semantics.
5. Reopen frozen Sidebar, Dock or Rune Login Gate only through their documented process.

## Acceptance checklist

All states are visible; pointer-down is immediate; keyboard behavior is complete; accessible name/state is correct; hit target is 44px; reduced motion remains functional; light/dark and wallpapers remain legible; 390/430px do not overflow; no store/route/persistence owner changes; no runtime errors.

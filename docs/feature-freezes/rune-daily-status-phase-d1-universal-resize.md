# Rune Daily Status — Phase D.1 Freeze

Status: **FROZEN**<br>
Effective: **2026-10-16**<br>
Canonical surface: the desktop `TodayStatusFloat` (`src/components/home/DailyTideFloatingWindow.tsx`, styles in
`src/styles/dailytide.css`)<br>
Phase: **Phase D.1 — Universal Desktop Resize Affordance Closure** (reopens **only** the Phase D grip's display and
activation contract; the Phase D geometry/gesture runtime stays frozen)<br>
Prerequisites: Phase A = FROZEN · A.1 = CLOSED · B = FROZEN · C = FROZEN · D = FROZEN

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Runtime owner | `TodayStatusFloat` | unchanged |
| Free box / clamped bounds / projections | `freeGeometry` + `windowGeometry.ts` (`clampGeometry` / `resizeGeometry`) | **no algorithm change** |
| Persistence | `lunartide-daily-tide-window-position`; writer `commitWindowGeometry()` | **the only** key and writer |
| Gesture runtime | the single `gestureRef` session (move + resize) | **no second pointer runtime** |
| Resize affordance | one keyed `.dt-window-resize` element, rendered in Anchored **and** Free | Phase D.1 |
| Anchored geometry source | `measureAnchoredGeometry()` — the live bounding rect through `clampGeometry()` | Phase D.1; never the stored payload |
| Mobile sheet | frozen Phase A/B contract | **UNTOUCHED** (no grip, no geometry access) |

## 2. Frozen contract

- **One grip, both desktop presentations.** The keyed `.dt-window-resize` button renders whenever `canFree`
  (desktop and the viewport can host a free window) in Anchored and in Free. `innerWidth < 768` keeps the frozen
  sheet with no grip and no desktop geometry access; a desktop viewport that cannot host a free window renders no
  grip at all (no dead affordance).
- **Visual (unchanged from D):** 15px pale ice-blue double diagonal inside a transparent, borderless **44×44** hit
  box at `right: 8px; bottom: 8px`; `nwse-resize`; `touch-action: none`; hover halo; `focus-visible` ring;
  never a solid button. The reserved corner gutter is `60px` in **both** desktop presentations
  (`.dt-window.dt-status-popover .dt-dock-body`), so the grip can never cover a dock-body control or the 6px
  scrollbar (the mobile `.dt-sheet` is untouched).
- **Activation threshold:** `RESIZE_ACTIVATION_THRESHOLD = 4px` on the larger axis. Below it the press stays a
  click; at or above it the gesture is a resize.
- **Anchored activation (handoff, not a mode switch):** on `pointerdown` the session snapshots the **live anchored
  bounding rect** (`x/y/width` + `maxHeight` = rounded rendered height) through `clampGeometry()`; on threshold
  crossing the same session sets `mode: 'free'` and continues through the ordinary `resizeGeometry()` projection
  from that snapshot. The projection already carries the full pointer offset, so the box tracks the pointer with
  **no jump, no lost movement, and no resumption of the stored free payload**. The user never switches mode manually.
- **DOM / capture continuity:** the grip is keyed, so React reuses the same element across the promotion — pointer
  capture survives, the window is not remounted, the active tab and any in-window draft are preserved.
- **Commit:** only on `pointerup`, and only when the gesture was promoted. A click or a sub-threshold move writes
  nothing and never leaves Anchored. Anchored mode still never reads or writes the payload on its own.
- **Cancellation:** Escape, `pointercancel`, window blur, window close and unmount restore the **origin**
  presentation — an anchored start returns to Anchored and restores the free geometry byte-for-byte, a free start
  restores its own pointerdown snapshot. No write, capture released, `body` classes cleared, no gesture residue.
- **Keyboard:** the focused grip keeps the Phase D steps (ArrowLeft/Right = width ∓8, ArrowUp/Down = cap ∓8,
  Shift = 32, each step committed in Free). In Anchored, **Enter/Space** enters Free from the live anchored box
  without writing, and an **arrow press** promotes and commits that one step. Roving tab order is unchanged.
- **Geometry contract untouched:** width 380 … min(720, 100vw − 24), cap floor 420, viewport margin 12, `72dvh`
  default cap, `maxHeight` is a **cap and never a fixed height**, payload `{ x, y, width?, maxHeight? }` and the
  legacy parser/serializer are byte-compatible.

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- add a second grip, a second resize handler, a second pointer runtime or a second geometry/mode owner;
- promote to Free without the 4px activation threshold, or promote from the stored payload instead of the live
  anchored rect;
- commit geometry from a click, a sub-threshold move, or any path other than a completed gesture;
- remove the anchored corner gutter, shrink the 44×44 target, or let the grip cover a dock-body control;
- change the clamps, the payload shape, the parser/serializer, or turn the cap into a fixed height;
- make Anchored read or write the geometry payload, or let anchor positioning and free positioning own the same box;
- make the grip appear on the mobile sheet or give mobile any desktop geometry access;
- change the keyboard contract silently, or break the roving tab order.

Allowed without reopening: documentation, evidence integrity, test-side robustness fixes, and token/helper cleanup
that does not change the rendered or persisted contract.

## 4. Checkpoint status

Standalone Git checkpoint: **NONE** — the working tree carries a large uncommitted baseline that predates this
phase, so a phase-isolated commit cannot be produced safely. Delivery is report + evidence + acceptance spec.

## 5. Validation baseline

- Acceptance `e2e/rune-daily-status-phase-d1-universal-resize.spec.ts`: **Chromium 13/13**, **WebKit 12 passed +
  1 skipped** (evidence capture is Chromium-only).
- Frozen regressions re-run on both engines: Phase D `rune-daily-status-phase-d-corner-resize` (21),
  `rune-daily-status-phase-d-acceptance-matrix` (15), Phase C `rune-daily-status-phase-c-anchored-free-window` (21),
  Phase A `daily-status-compact-overview-phase-a`, Phase B `daily-status-borderless-moonveil`,
  `daily-status-capsule-phase2` (**24/24** after its one display assertion was updated for D.1 — see the report §1),
  `daily-status-checkin-state-consistency`, `rune-daily-mood-phase1`, `hydration-canonical-phase2c-b2`,
  `usage-boundary-ui-4d`.
- TypeScript **0 errors**; `vitest` **2046/2046**; production build **PASS**; `git diff --check` clean; runtime
  errors **0**.
- Evidence: `docs/reports/evidence/rune-daily-status-phase-d1/` — anchored grip, live promotion and committed
  captures + `metrics-phase-d1.json` + `INDEX.md`.
- Report: `docs/reports/rune-daily-status-phase-d1-universal-resize.md`.

## 6. Status

**PHASE D.1 = FROZEN · UNIVERSAL DESKTOP RESIZE = CLOSED.** No further phase was started.

# Rune Daily Status — Phase D Freeze

Status: **FROZEN**<br>
Effective: **2026-10-16**<br>
Canonical surface: the desktop `TodayStatusFloat` (`src/components/home/DailyTideFloatingWindow.tsx`, styles in
`src/styles/dailytide.css`)<br>
Phase: Rune Daily Status — Phase D: Bottom-right Corner Resize (opened from the Phase C freeze boundary, §3
"add free sizing / resize grip / edge or corner handles … (Phase D)")<br>
Prerequisites: Phase A (Compact Overview) = FROZEN · Phase A.1 = CLOSED · Phase B (Borderless Moonveil) = FROZEN ·
Phase C (Anchored / Free Window Runtime) = FROZEN

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Presentation mode (`anchored` / `free`) | `TodayStatusFloat` component state | transient, **never persisted** |
| Anchored placement | `anchorBox` in the same component | unchanged from Phases A/B/C |
| Free window box (`x/y/width/maxHeight`) | `freeGeometry` in the same component | **the only** free-geometry owner |
| Bounds, parser, clamp, move/resize projections | `src/features/home/windowGeometry.ts` (pure) | `resizeGeometry()` added; `clampGeometry()` still the one clamp path |
| Geometry persistence | `lunartide-daily-tide-window-position`; writer `commitWindowGeometry()` | **the only** key and writer |
| Free-mode gestures | one `gestureRef` runtime in the same component (move + resize) | only one gesture can be live |
| Move affordance | `.dt-window-grip` strip | free mode only, Phase C contract unchanged |
| Resize affordance | `.dt-window-resize` corner grip | added by this phase; **superseded by Phase D.1**: it now renders in both desktop presentations (see `rune-daily-status-phase-d1-universal-resize.md`) |
| Mode switch chrome | `.dt-dock-mode` in the existing header row | still the only Free switch, no second entry point |
| Check-in / hydration / usage / date engine / tab state / focus return | their canonical owners | **UNTOUCHED** |
| Mobile sheet (`.dt-sheet`) | frozen Phase A/B contract | **UNTOUCHED** |
| Terminal palette / scanlines / typography | frozen Terminal Phase 1 contract | **UNTOUCHED** |

## 2. Frozen contract

- **One** resize affordance: bottom-right `.dt-window-resize` —
  `data-testid="daily-status-resize-handle"`, `data-dt-resize`, `aria-label`/`title` 調整視窗大小, a 44×44
  `<button>` at `right: 8px; bottom: 8px` inside the shell (≥44×44 pointer target; the visible glyph stays a 15px
  double diagonal at its bottom-right), `cursor: nwse-resize`, `touch-action: none`,
  `border-radius: 999px`, `border: 0`, `background: transparent` (strokes only — never a solid button).
  No edge handles, no second corner, no native `resize`.
- **Free mode only** — *superseded by Phase D.1*, which renders the same grip in Anchored as well and promotes a
  real anchored drag to Free. The reason for the original restriction is unchanged and still enforced: Anchored
  itself never reads or writes the geometry payload, and `innerWidth < 768` renders the frozen sheet with no grip
  and no desktop geometry access.
- **Pointer contract** (shared with the move grip): `pointerdown` → `setPointerCapture` on the grip →
  `pointermove` projected from the **pointerdown snapshot** through `resizeGeometry()` → `pointerup` → commit
  through the single writer. Press-and-drag only — no long press, no threshold, no double-click mode.
- **Resize projection** `resizeGeometry(snapshot, { dx, dy }, viewport)`:
  `dx` drives width (`380 … min(720, 100vw − 24)`), `dy` drives the height cap
  (`clampMaxHeight(snapshot.maxHeight ?? 72dvh + dy, vh, snapshot.y)`, floor 420), and the result is re-clamped by
  `clampGeometry()`. `dy === 0` keeps `maxHeight` exactly as it was, so a horizontal resize never materialises a
  cap out of the 72dvh default. A non-finite delta is a dead gesture, never a resize.
- **Cap, never a fixed height**: the shell stays `height: auto` with `.dt-dock-body` as the **only** scroll owner;
  the vertical axis moves the same `maxHeight` cap the parser and the drag already use.
- **Live update**: while the pointer is held the box follows the gesture (width always; height whenever the content
  is taller than the cap); the payload is written **only** on a completed gesture.
- **Cancellation**: `pointercancel`, `window blur` and Escape (capture-phase, `stopPropagation`) restore the
  pointerdown box and write nothing. Escape with no live gesture keeps closing the window.
- **One gesture at a time**: a live move refuses a resize and a live resize refuses a move; `body` carries
  `dt-window-dragging` (move, `cursor: grabbing`) or `dt-window-resizing` (resize, `cursor: nwse-resize`) for the
  duration only.
- **Keyboard equivalent**: with the grip focused, ArrowLeft/Right = width ∓8, ArrowUp/Down = cap ∓8, Shift = 32
  (`KEYBOARD_RESIZE_STEP` / `KEYBOARD_RESIZE_STEP_LARGE`); each press is a completed, committed gesture.
- **Reserved corner gutter** — *Phase D.1 widened the selector to both desktop presentations*
  (`.dt-window.dt-status-popover .dt-dock-body`): `.dt-window.dt-status-popover[data-window-mode='free'] .dt-dock-body` kept
  `padding-bottom: calc(60px + env(safe-area-inset-bottom, 0px))`, so the grip can never cover a dock-body control
  or the 6px scrollbar (the grip sits 10px in from the right edge). Anchored keeps the frozen 16px padding.
- **Visual**: ice-blue `var(--crystal-edge, #81bfe7)` double diagonal strokes (62% at rest), a weak halo on hover
  (`0 0 10px` at 22%), a brighter state for the whole drag (`0 0 16px` at 34%), 2px focus ring, and no transition
  under `prefers-reduced-motion`. No new surface, border or opaque fill — the Phase B Borderless Moonveil look and
  the frozen terminal palette are unchanged.
- **Reflow, not scale**: content reflows through the existing `dt-status-overview` container query (370px / 460px
  tiers). Font sizes stay fixed px; no `transform`/zoom/cqw scaling of the window.
- **Clamps move the box, never break it**: a wider window near the right edge slides left instead of overflowing the
  12px viewport margin (canonical `clampGeometry()`); the top-left corner stays anchored whenever the clamp allows.

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- add edge handles, a second corner, four-corner resize, snap layouts, maximize, per-tab sizes or mobile resizing;
- move the grip out of the free window's bottom-right corner, or make it cover a dock-body control / the scrollbar;
- change the grip's 44×44 hit region, the reserved 60px gutter, the `nwse-resize` cursor or the stroke-only look;
- change the clamp values (380 / 420 / 720 / 72dvh / 12), the default width (406) or the payload shape incompatibly;
- add a second geometry store, a second `localStorage` key, a second writer or a mode key;
- make anchored mode read or write the geometry payload, or let both presentations own the same box at once;
- turn `height: auto` into a fixed height or add a second scroll owner;
- make a non-explicit area (tabs, calendar cells, mood editor, hydration/boundary controls, scroll body) a resize or
  drag entry, or commit geometry outside a completed gesture (move, resize, keyboard step);
- alter the terminal palette, scanlines, typography, tab state, calendar semantics, mood store, boundary engine,
  usage calculations, `selectedDate` ownership or focus-return ownership through this surface.

Allowed without reopening: documentation, evidence integrity, test-side robustness fixes, and token/helper cleanup
that does not change the rendered or persisted contract.

## 4. Checkpoint status

Standalone Git checkpoint: **NONE** — the working tree carries a large uncommitted baseline that predates this phase,
so a phase-isolated commit cannot be produced safely. Delivery is report + evidence + acceptance spec.

## 5. Validation baseline

- Acceptance `e2e/rune-daily-status-phase-d-corner-resize.spec.ts`: **Chromium 21/21**, **WebKit 20 passed +
  1 skipped** (evidence capture is Chromium-only).
- Acceptance matrix `e2e/rune-daily-status-phase-d-acceptance-matrix.spec.ts`: **Chromium 15/15**, **WebKit 14 passed +
  1 skipped** (reflow evidence is Chromium-only) — desktop 1024/1280/1440, the 380/406/480/580/720 reflow matrix,
  both-axis shrink, close/unmount mid-resize, keyboard steps + clamps + Tab order, glyph containment.
- Combined Phase D + Phase C run on both engines: **111 passed / 0 failed / 3 skipped** (the three skips are the
  Chromium-only evidence captures).
- Frozen Phase C suite `e2e/rune-daily-status-phase-c-anchored-free-window.spec.ts`: **19/19** on both engines
  (the drag contract was re-verified after the gesture runtime was shared).
- Unit contract: `src/features/home/windowGeometry.test.ts` **20/20** (6 new corner-resize projections).
- Regression: Phase A / Phase B frozen suites, capsule-phase2, window-chrome-final, checkin-state-consistency,
  rune-daily-mood-phase1, hydration-canonical-phase2c-b2, usage-boundary-ui-4d.
- TypeScript **0 errors**; vitest **2046/2046**; production build **PASS**; `git diff --check` clean; runtime errors
  **0**.
- Evidence: `docs/reports/evidence/rune-daily-status-phase-d/` — 7 Chromium captures (rest / hover / live / committed /
  clamps / light theme) + `mobile-390-sheet-chromium.png` + `metrics-phase-d.json` + `INDEX.md` (SHA-256), regenerated
  by `scripts/phase-d-evidence-index.mjs`.
- Report: `docs/reports/rune-daily-status-phase-d-corner-resize.md`.

## 6. Status

**PHASE D = FROZEN · DAILY STATUS FREE WINDOW = CLOSED** (final acceptance round 2026-10-16; report §9).

## 7. Next phase

Not started and not authorized by this phase: edge/corner-handle families, snap layouts, maximize, per-tab sizes,
mobile resizing, Rune Actor reaction, Daily Status ↔ Rune interaction, new check-in features.

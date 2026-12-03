# Rune Daily Status Window Resize — Phase 1 Freeze

Status: **FROZEN**<br>
Effective: **2026-09-27**<br>
Canonical surface: the desktop TodayStatusFloat (`TodayStatusFloat` in `src/components/home/DailyTideFloatingWindow.tsx`)<br>
Phase: Rune Daily Status Window Resize Phase 1 — Desktop Resizable Float (authorised by the Phase 0 ownership & geometry audit)

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Desktop window element, position, size, gestures | `src/components/home/DailyTideFloatingWindow.tsx` | the single window owner (extended by this phase) |
| Geometry clamps + persistence payload | `src/features/home/windowGeometry.ts` (pure) | new; single source of the bounds and the payload shape |
| Geometry persistence | `lunartide-daily-tide-window-position` — `{ x, y, width?, maxHeight? }` | **the only** geometry key; single writer `persistGeometry()` |
| Handle + corner gutter + size plumbing | `src/styles/dailytide.css` | presentation only |
| Check-in / hydration / usage / Time Lock / date engine / tab state / focus return | their canonical owners | **UNTOUCHED** |
| Mobile sheet (`.dt-sheet`) | frozen Terminal Phase 1 contract | **UNTOUCHED** (no handle, no size application) |
| Terminal palette / scanlines / typography | frozen Terminal Phase 1 contract | **UNTOUCHED** (the handle adopts the existing palette) |

## 2. Frozen contract

- **One** resize affordance: bottom-right `.dt-term-resize` button, desktop only, `aria-label`/`title` 調整視窗大小,
  28×28 hit region, `cursor: nwse-resize`, `touch-action: none`, focus ring `2px solid #a9f3c7` (offset 2px).
- **No** left/right/top/bottom edge handles, no 4-corner system, no native `resize: both`.
- Clamps: width **360 … min(720, 100vw − 32)**; height cap **300 … min(72dvh, vh − y − 12)**.
- Default width stays **640px**; a user who never resizes keeps the legacy `{ x, y }` payload.
- The shell keeps `height: auto` + `.dt-dock-body` as the **only** scroll owner; `maxHeight` is a cap, never a fixed height.
- Resize and window drag can never be active at the same time; the header drag guard includes `[data-dt-resize]`.
- Escape during an active resize cancels and restores the drag-start geometry **without** closing; Escape with no
  active resize keeps closing the window.
- Keyboard: ArrowLeft/Right = width ∓8, ArrowUp/Down = cap ∓8, Shift = 32, all clamps applied.
- After any size change the canonical `measureWindow()` → `placeInViewport()` runs, so no edge can leave the viewport.
- The reserved corner gutter (`.dt-window .dt-dock-body` bottom padding) must stay large enough that the handle
  never overlaps a control; it must remain **padding** so the C.2 `trailingGap ≤ 24` formula stays satisfied.
- `innerWidth < 768` renders the frozen sheet: no handle, and the persisted desktop width/maxHeight must never
  be read into it. `isMobile` is re-synced on every open.
- Reset is the single control 重設視窗 (`aria-label` + `title`): position **and** size return to the defaults
  (right-gutter placement, 640px, no user cap). No second reset button.

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- add edge handles, snap layouts, maximize, per-tab sizes or mobile resizing;
- change the clamp values, the default width or the payload shape incompatibly;
- introduce a second geometry key/store or a second writer;
- turn `height: auto` into a fixed height, or add a second scroll owner;
- remove the corner gutter or let the handle overlap a control;
- alter the terminal palette, scanlines, typography, tab state or focus-return ownership through this surface;
- start Rune Actor reaction, Daily Status ↔ Rune interaction or new check-in features.

Allowed without reopening: documentation, evidence integrity, test-side robustness fixes, and token/helper
cleanup that does not change the rendered or persisted contract.

## 4. Checkpoint status

Standalone Git checkpoint: **NONE** — the working tree carries a large uncommitted baseline that predates this
phase, so a phase-isolated commit cannot be produced safely. Delivery is report + evidence + acceptance spec.

## 5. Validation baseline

- Acceptance `e2e/rune-daily-status-window-resize-phase1.spec.ts`: **Chromium 14/14**, **WebKit 13 + 1 skipped**
  (evidence capture is Chromium-only).
- Frozen Terminal Phase 1 suite: Chromium 15/15 (incl. pixel proof), WebKit 14 + 1 skip.
- Regression: `daily-status-c2-compact-calendar` 32/32 both engines; `today-status-float-consolidation`,
  `daily-ritual-visual-polish`, `checkin-consequence-phase1` (Chromium 56/56 batch, WebKit 45/45 batch);
  hydration + usage families 41 passed / 4 skipped (Chromium).
- TypeScript **0 errors**; vitest **1694/1694** (10 new geometry tests); production build **PASS**;
  `git diff --check` clean; runtime errors **0**.
- Evidence: `docs/reports/evidence/rune-daily-status-window-resize-phase1/` — 7 artifacts + `INDEX.md` (SHA-256).
- Report: `docs/reports/rune-daily-status-window-resize-phase1.md`.

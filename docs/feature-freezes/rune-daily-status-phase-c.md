# Rune Daily Status — Phase C Freeze

Status: **FROZEN**<br>
Effective: **2026-10-16**<br>
Canonical surface: the desktop `TodayStatusFloat` (`src/components/home/DailyTideFloatingWindow.tsx`, styles in `src/styles/dailytide.css`)<br>
Phase: Rune Daily Status — Phase C: Anchored / Free Window Runtime (restored after the Phase A/A.1/B presentation
phases)<br>
Prerequisites: Phase A (Compact Overview) = FROZEN · Phase A.1 = CLOSED · Phase B (Borderless Moonveil) = FROZEN

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Presentation mode (`anchored` / `free`) | `TodayStatusFloat` component state | transient, **never persisted** |
| Anchored placement | `anchorBox` in the same component | unchanged from Phases A/B |
| Free window box (`x/y/width/maxHeight`) | `freeGeometry` in the same component | the only free-geometry owner |
| Bounds, parser, clamp, payload | `src/features/home/windowGeometry.ts` (pure) | reused unchanged |
| Geometry persistence | `lunartide-daily-tide-window-position`; writer `commitWindowGeometry()` | **the only** key and writer |
| Drag gesture | `.dt-window-grip` + window listeners in the same component | free mode only |
| Mode switch chrome | `.dt-dock-mode` in the existing header row | the only Free switch, no second entry point |
| Check-in / hydration / usage / date engine / tab state / focus return | their canonical owners | **UNTOUCHED** |
| Mobile sheet (`.dt-sheet`) | frozen Phase A/B contract | **UNTOUCHED** |
| Terminal palette / scanlines / typography | frozen Terminal Phase 1 contract | **UNTOUCHED** |

## 2. Frozen contract

- **Anchored is the default** on every open; Free mode requires the explicit in-chrome switch. No mode key exists.
- Anchored mode: no drag runtime, no grip, **no read and no write** of the geometry payload; the anchor maths,
  header entry and open/close behaviour stay exactly as frozen by Phases A/A.1/B.
- Free mode: reads the canonical payload through `parseGeometry()`, applies `clampGeometry()`, falls back to the safe
  default (`DEFAULT_WINDOW_WIDTH` 406 at the live anchored placement) when the payload is missing or illegal, and
  never rewrites illegal/legacy bytes as a side effect.
- Width **380 … min(720, 100vw − 24)**, default **406**; height follows the Phase B max-height contract
  (user cap ≥ 420, default `72dvh`, viewport-safe ceiling). Free mode is viewport-positioned
  (`position: fixed`) and the shell stays `overflow: hidden` with `.dt-dock-body` as the **only** scroll owner.
- Exactly one presentation owns the box: anchor positioning and free positioning must never drive the same window
  at the same time.
- **One** drag affordance: the `.dt-window-grip` strip (22px, `data-testid="daily-status-drag-handle"`,
  `data-dt-drag-handle`, `touch-action: none`). Tabs, calendar date cells, the mood editor, hydration controls,
  boundary controls and the scroll body are never drag entries.
- Pointer contract: `pointerdown` → `setPointerCapture` on the grip → `pointermove` resolved from the pointerdown
  snapshot + `clampGeometry()` → `pointerup` → commit through the single writer. Only a completed drag commits.
- `pointercancel`, Escape (capture-phase, `stopPropagation`) and `window blur` cancel and restore the pointerdown
  snapshot without writing; Escape during a drag must **not** close the window, while Escape with no active gesture
  keeps closing it.
- Unmount releases every listener, the pointer capture and `body.dt-window-dragging`; leaving free mode or closing
  the window cancels a live gesture without writing.
- Enablement gate: `supportsFreeWindowViewport()`. When it is false the Free switch is not rendered, no drag runtime
  is mounted, nothing is written and nothing is cleared; a resize while free re-runs `clampGeometry()` (no write) and
  an unsupported desktop viewport falls back to the anchored presentation with the stored geometry preserved.
- `innerWidth < 768` renders the frozen sheet: no Free mode, no mode switch, no drag handler, no resize grip and
  **zero** desktop geometry read/write. Focus containment, `aria-modal`, safe area, internal scrolling and close
  behaviour stay intact.
- **No resize affordance** in this phase: no grip, no edge/corner handles, no native `resize: both`. Phase D owns
  sizing.

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- add free **sizing** / resize grip / edge or corner handles / snap layouts / maximize / per-tab sizes / mobile
  resizing (Phase D);
- add a second geometry store, a second `localStorage` key, a mode persistence key or a second writer;
- make anchored mode read or write the geometry payload, or let anchor positioning and free positioning own the same
  box at the same time;
- change the clamp values, the default width (406) or the payload shape incompatibly;
- turn the shell into a fixed height or add a second scroll owner;
- make a non-explicit area (tabs, calendar cells, mood editor, hydration/boundary controls, scroll body) a drag
  entry, or commit geometry outside a completed drag;
- alter the terminal palette, scanlines, typography, tab state, calendar semantics, mood store, boundary engine,
  usage calculations, `selectedDate` ownership or focus-return ownership through this surface.

Allowed without reopening: documentation, evidence integrity, test-side robustness fixes, and token/helper cleanup
that does not change the rendered or persisted contract.

## 4. Checkpoint status

Standalone Git checkpoint: **NONE** — the working tree carries a large uncommitted baseline that predates this
phase, so a phase-isolated commit cannot be produced safely. Delivery is report + evidence + acceptance spec.

## 5. Validation baseline

- Acceptance `e2e/rune-daily-status-phase-c-anchored-free-window.spec.ts`: **Chromium 21/21**, **WebKit 20 passed +
  1 skipped** (evidence capture is Chromium-only). The frozen baseline was Chromium 19/19 and WebKit 18 + 1; the two
  test-side coverage additions are documented in the Phase C report §13 and change no runtime contract.
- Frozen Phase A / Phase B suites: pass on Chromium + WebKit.
- Regression green: Phase A + Phase B frozen suites, capsule-phase2, window-chrome-final,
  checkin-state-consistency, rune-daily-mood-phase1, hydration-canonical-phase2c-b2, usage-boundary-ui-4d.
- Regression **pre-existing red** (A/B verified identical without the Phase C runtime; stale relative to the frozen
  Phase A/A.1/B contracts — not caused by this phase): `rune-daily-status-terminal-phase1`,
  `today-status-float-consolidation`, `daily-status-crystal-cui-1/2`, `daily-status-c2-compact-calendar`,
  `hydration-settings-consolidation-phase1`, `hydration-quick-amount-picker-phase2`,
  `usage-control-phase1.1-light-repair`, `usage-control-phase1.1b`. Details and mechanisms:
  `docs/reports/rune-daily-status-phase-c-anchored-free-window.md` §10.
- TypeScript **0 errors**; vitest **2040/2040**; production build **PASS**; `git diff --check` clean; runtime errors
  **0**.
- Evidence: `docs/reports/evidence/rune-daily-status-phase-c/` — 6 screenshots + `metrics-phase-c.json` +
  `INDEX.md` (SHA-256).
- Report: `docs/reports/rune-daily-status-phase-c-anchored-free-window.md`.

## 6. Next phase

Phase D = **READY** (free sizing + resize grip). Not started by this phase.

> Delivered afterwards under its own contract: **Phase D — Bottom-right Corner Resize**
> (`docs/feature-freezes/rune-daily-status-phase-d-corner-resize.md`), then **Phase D.1 — Universal Desktop Resize
> Affordance** (`docs/feature-freezes/rune-daily-status-phase-d1-universal-resize.md`), which reopened only the
> grip's display/activation contract: the grip now also renders in Anchored and a real anchored drag promotes to
> Free. Ownership, clamps, payload, the drag contract, the anchored box and the mobile sheet stay as frozen here
> (the Phase C acceptance suite is re-run green after both phases).

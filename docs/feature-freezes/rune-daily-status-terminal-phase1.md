# Rune Daily Status Terminal — Phase 1 Freeze

Status: **FROZEN**<br>
Effective: **2026-09-27**<br>
Canonical surface: the single TodayStatusFloat (`TodayStatusFloat` in
`src/components/home/DailyTideFloatingWindow.tsx`) — 報備 / 飲水 / 使用<br>
Phase: Rune Daily Status Terminal Visual Phase 1 — Safe Terminal Restyle

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Float presentation (surface, chrome, tabs, summary, calendar grammar, scanlines, hydration + usage skin, mobile sheet) | `src/styles/dailytide.css` (terminal section scoped to `.dt-window` / `.dt-sheet`) | changed by this phase |
| Float markup / tab state / focus logic / drag geometry | `src/components/home/DailyTideFloatingWindow.tsx` | presentation-only additions: `TerminalChrome`, `TerminalScanlines`, `.dt-dock-header-row` / `.dt-dock-actions`, `--dt-term-ok` retint |
| Check-in data + streak + consequence | `useCheckInStore` (`lunartide-check-in` v1) | **UNTOUCHED** |
| Hydration data + quick amounts + goal | `useHydrationStore` (`lunartide-hydration-v1` v3) | **UNTOUCHED** |
| Usage data + Time Lock settings | `useUsageStore` (`lunartide-usage`) | **UNTOUCHED** |
| Time Lock settings surface | `UsageHost` + `UsageLockSettings.css` | **UNTOUCHED** (not redesigned as a second terminal subsystem) |
| Float open/tab store | `useTideRailStore` | **UNTOUCHED** |
| Window position persistence | `lunartide-daily-tide-window-position` | **UNTOUCHED** |
| Rune Actor / Launcher / Companion / Top Utility Island | their canonical owners | **UNTOUCHED** |

## 2. Frozen presentation contract

The float is a **Rune Terminal / cyber console**: near-black translucent surface, muted phosphor
green, mono typography on labels and numerals, thin terminal borders, restrained static scanlines
and a compact information hierarchy. Both themes keep the terminal identity (it never becomes a
white terminal).

Measured reference (Chromium, light + dark):

| Property | Value |
| --- | --- |
| Desktop shell fill | `rgba(5, 13, 10, 0.88)` + depth gradient |
| Mobile sheet fill | `rgba(6, 15, 12, 0.95)` light / `rgba(4, 11, 9, 0.96)` dark |
| Border / radius | `rgba(140, 226, 178, 0.4)`, 16px (sheet top corners 16px) |
| Accent green | `#8fe3b0` (base) / `#a9f3c7` (bright, active, focus) |
| Missed red | `#e08a80` |
| Scanlines | `rgba(173,255,214,.032)` 1px / 3px, `pointer-events:none`, no animation |
| Tabs / close / reset | ≥44×44 px, labels visible at 360 / 390 / 430 |
| Focus | `2px solid #a9f3c7`, `outline-offset: 2px`, never hidden |
| Contrast (worst case) | ink ≥12:1 · dim label ≥6.4:1 · missed red ≥5.6:1 |

Must hold:

- 報備 / 飲水 / 使用 remain one float with exactly one dialog (`role="dialog"`, name 今日狀態);
- the month calendar stays permanent 報備 content (no 查看歷史 toggle, no second modal), seven
  columns, thin unfilled markers behind the date number;
- the summary keeps the canonical values (`✓ 今日已報備`, `HH:MM`, `連續 N 天`) — the
  `STATUS` / `TIME` / `STREAK` keys are decorative CSS and add no data;
- hydration and usage keep their controls, owners and draft/commit semantics;
- Escape, focus trap and focus return to the real opener work for every entry (capsule, orb, water
  entry) and for the Time Lock sub-dialog;
- browsing the float writes nothing (second pass over all three tabs is byte-identical in storage);
- no moving scanlines, no glitch animation, no CRT distortion, no shader/canvas/WebGL;
- the console chrome label is a label only — never a command input or editable prompt.

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- restore the cream/opaque surface, the 28px radius, the 32px window controls or the 34px tabs;
- hide the mobile tab labels again (`clip-path: inset(50%)`);
- introduce `[OK]` / `[MISS]` text markers into narrow calendar cells;
- add terminal command input, glitch/CRT animation, or a second terminal subsystem for the Time Lock
  sheet;
- modify check-in / hydration / usage / Time Lock semantics, stores, persistence keys, focus logic or
  tab state through this surface;
- start Rune Actor reaction, Daily Status ↔ Rune integration, new check-in features or a punishment
  system (explicitly out of scope for Phase 1).

Allowed without reopening: documentation, evidence integrity, token extraction/cleanup that does not
change the rendered contract, and test-side robustness fixes.

## 4. Checkpoint status

Standalone Git checkpoint: **NONE** — the working tree already carried a large uncommitted baseline
before this phase (`src/styles/dailytide.css` and `src/components/home/DailyTideFloatingWindow.tsx`
had diverged from `HEAD`), so a phase-isolated commit cannot be produced safely. Delivery is
report + evidence + acceptance spec.

## 5. Validation baseline

- Acceptance `e2e/rune-daily-status-terminal-phase1.spec.ts`: **Chromium 15/15**, **WebKit 14 + 1
  skipped** (pixel decode is chromium-only evidence).
- Regression (Chromium): `daily-status-c2-compact-calendar` 32/32, `today-status-float-consolidation`
  4/4, `daily-ritual-visual-polish` 3/3, `checkin-consequence-phase1` 18/18,
  `hydration-settings-consolidation-phase1` 6/6, `hydration-quick-amount-picker-phase2` 8/8.
- Regression (WebKit): 54 passed across the same families plus the new acceptance spec; the two wheel
  timing flakes were removed by the `wheelUntilMoved()` guard (8/8 twice afterwards).
- TypeScript **0 errors**; production build **PASS**; `git diff --check` clean; runtime errors **0**.
- Evidence: `docs/reports/evidence/rune-daily-status-terminal-phase1/` — 82 files + `INDEX.md`
  (SHA-256 per artifact).
- Report: `docs/reports/rune-daily-status-terminal-phase1.md`.

## 6. Amendment — Window Resize Phase 1 (2026-09-27, explicitly authorized)

`Rune Daily Status Window Resize Phase 1` reopened exactly two presentation points of this freeze; both
were scoped, reviewed and verified, and everything else in §2 still holds:

1. **Desktop resize affordance added** — the bottom-right `.dt-term-resize` button (28×28, terminal
   palette, `2px solid #a9f3c7` focus ring) plus a reserved corner **padding** gutter on
   `.dt-window .dt-dock-body`, and the shell's size plumbing
   (`width: min(var(--dt-window-width, 640px), calc(100vw − 32px))`,
   `max-height: min(var(--dt-window-max-height, 72dvh), 72dvh)`).
   Unchanged by the amendment: the near-black translucent surface, border/radius/shadow, mono
   typography, chrome line, tab grammar/44px targets, summary rows, calendar grammar, scanlines,
   month line, hydration/usage skins, and the mobile sheet.
2. **Reset label/semantics** — because size is now persisted, the single desktop reset control is
   **重設視窗** (position + size → default placement, 640px, no user cap) instead of 重置位置. The
   `aria-label`/`title` were updated with it; no second button was added.

Verification of the amendment: Terminal Phase 1 acceptance re-run green (Chromium 15/15, WebKit 14 + 1
skip), C.2 32/32 on both engines, full resize acceptance green — see
`docs/reports/rune-daily-status-window-resize-phase1.md` and
`docs/feature-freezes/rune-daily-status-window-resize-phase1.md`.

# Home Clock Transparent Hero Phase 1 Freeze

Status: **FROZEN**<br>
Effective: **2026-09-20**<br>
Canonical surface: the Home fixed clock (hero) at the top of the Home view

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Clock presentation (card shell, scrim, typography, responsive block) | `src/styles/home.css` | the only production file changed by this phase |
| Clock component / markup | `src/components/home/MoonGlassClock.tsx` | **UNTOUCHED** (mtime 2026-09-08) |
| Time source / ticker | component + existing hook | unchanged |
| Seconds toggle | existing clock settings | unchanged |
| Date line | existing model | unchanged |
| Lunar calendar data | existing model | unchanged |
| 干支 pillars | existing model | unchanged |
| 節氣 / 時辰 context | existing model | unchanged |
| Timezone | existing zone owner | unchanged |
| Persistence (clock settings, Home widget layout) | existing stores | unchanged |

Frozen behaviour: time source unchanged · seconds unchanged · date unchanged · lunar data
unchanged · 干支 unchanged · 節氣 / 時辰 unchanged · timezone unchanged · persistence unchanged.

## 2. Frozen presentation contract

The clock is a **transparent floating Home hero**.

Must hold:

- no solid card fill;
- no visible rectangular border;
- no card shadow;
- no glass-card blur shell;
- no visible rounded rectangle edge.

Allowed (and present):

- a subtle radial scrim that fades to fully transparent;
- subtle text shadow / ink glow for legibility;
- decorative moon;
- orbital decoration (low opacity, background layer).

Visual hierarchy (time dominant, decorative lowest):

1. 時間
2. 日期
3. 干支
4. 節氣 / 時辰
5. decorative moon / orbit

Reference geometry (measured, both engines):

| Viewport | Hero height | Time size |
| --- | --- | --- |
| 390 | ≈135px | 54.6px |
| 430 | ≈140px | 60px |
| 1440 | ≈162px | 68px |

Card-edge signature (mean RGB delta between a ring 4px inside and 20px outside the hero rect,
sampled over the full height): **0.12–0.61** after vs **8.7–23.3** before.

The legacy card shell must not be restored — neither the cream panel, nor the heavy glass, nor a
rounded rectangular shell, nor the `::before` hairline sheen (neutralized with
`content: none !important`).

## 3. Freeze boundary

Without an explicit, separately authorized reopen, do not:

- restore the clock card;
- restore heavy glass / blur shell;
- restore a rounded rectangular shell;
- modify time / date / lunar logic;
- add clock settings;
- add new clock modes;
- modify Home widgets below the clock;
- modify Daily Tide;
- modify the bottom nav.

Allowed without reopening: documentation, evidence integrity, and checkpoint/staging work that
references this baseline.

## 4. Checkpoint status

Standalone Git checkpoint: **DEFERRED** — see
`docs/reports/home-clock-transparent-hero-phase1-checkpoint-audit.md`.

Reason: the phase's production scope is a single shared stylesheet (`src/styles/home.css`) whose
diff against its last committed baseline (`b02b136`) is 39 hunks / +5409 / −202, of which one
monolithic pure-addition hunk carries 5,125 lines (94.7% of all insertions) in which the 168
clock-marker lines are interleaved with 4,957 other-Home-phase lines. The clock hunks cannot be
safely separated, whole-file staging is not permitted, and no mixed commit is created.

## 5. Validation baseline

- Acceptance `e2e/home-clock-transparent-hero-phase1.spec.ts` (A–C): **6/6** (Chromium + WebKit).
- Live clock family (phase spec + `home-hero-clock-interaction` + `home-moon-glass-clock` +
  `home-clock-mobile-2x2` + `home-flow-day-clock` + `home-widget-shell-phase1`): **66/66**.
- TypeScript: **0 errors**. Vitest: **1605/1605**. Production build: **PASS**.
- `git diff --check`: clean.
- Evidence: `docs/reports/evidence/home-clock-transparent-hero-phase1/` — 36 PNG + 5 metrics JSON
  + `INDEX.md`; **41/41 SHA-256 PASS**.
- Report: `docs/reports/home-clock-transparent-hero-phase1.md`.

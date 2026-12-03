# Rune Daily Status — Usage Visual Phase 1.1 Freeze (Amendment)

Status: **FROZEN**<br>
Effective: **2026-09-30**<br>
Presentation note: the fixed seven-column chart contract in §2.1 was superseded
on 2026-10-16 by [`rune-usage-activity-heatmap-phase1.2.md`](./rune-usage-activity-heatmap-phase1.2.md).
The historical evidence and every non-chart Phase 1.1 clause remain intact.<br>
Supersedes nothing — this is an **additive amendment** to
[`rune-usage-visual-phase1.md`](./rune-usage-visual-phase1.md), which stays in force.<br>
Phase: Information Hierarchy Polish (presentation only)

The Phase 1 freeze is **not reopened**. Every Phase 1 clause below remains true, and this
amendment only adds the surfaces Phase 1.1 was authorised to touch.

## 1. What Phase 1.1 changed

| Layer | Owner | State |
| --- | --- | --- |
| 最近 7 天 markup (fixed 7-slot rhythm) | `src/components/usage/UsageControlPanel.tsx` | **changed** (presentation only) |
| 今日使用最多 markup (ranked summary + share indicator) | `src/components/usage/UsageControlPanel.tsx` | **changed** (presentation only) |
| TIME LOCK markup (compact status block) | `src/components/usage/UsageControlPanel.tsx` | **changed** (presentation only) |
| Usage tab base skin (`.usage-ctrl-chart-*`, `.usage-ctrl-module-*`, `.usage-ctrl-lock-*`) | `src/components/usage/UsageControlPanel.css` | **changed** |
| Terminal skin override for the above | `src/styles/dailytide.css` (`.dt-window` / `.dt-sheet` scope) | **changed** |
| Desktop float shell — companion safe region | `src/components/home/DailyTideFloatingWindow.tsx` | **changed** (one attribute, desktop shell only) |
| Radial Usage Clock core semantics | `src/components/usage/UsageControlPanel.tsx` | **UNTOUCHED** |
| Usage data + Time Lock settings | `useUsageStore` (`lunartide-usage` v1) | **UNTOUCHED** |
| Usage types / schema | `src/types/usage.ts` | **UNTOUCHED** |
| Check-in / Hydration | `useCheckInStore`, `useHydrationStore` | **UNTOUCHED** |
| Companion positioning system | `CompanionPetHost` + `PetSafeRegionResolver` | **UNTOUCHED** (consumed, not modified) |
| Window geometry / persistence | `windowGeometry.ts`, `lunartide-daily-tide-window-position` | **UNTOUCHED** |

No new persistence key. No migration. No store/schema expansion. No new tracking source.

## 2. Frozen Phase 1.1 contract

### 2.1 最近 7 天 — fixed 7-slot rhythm
- Always **7** slots, `grid-template-columns: repeat(7, minmax(0, 1fr))` → equal widths, no horizontal overflow at 360/390/430.
- Every slot owns a **30px low-contrast track** (`--usage-chart-muted`); a day with **0 activity keeps its track** with a 0% fill.
- The fill is **phosphor green** (`--usage-chart-primary`); the current day is emphasised (bright fill + green weekday label).
- A weekday initial (`日一二三四五六`) is always rendered — no information depends on hover.
- Track 30px / radius 4px (terminal 3px) are the frozen values.

### 2.2 今日使用最多 — compact ranked summary
- Rows are the **existing** `topModules` ranking (same `slice(0, 5)`, same sort, same data).
- Each row: surface name (primary) → duration (secondary, tabular) → a 3px relative-share bar = `moduleMs / todayTotalMs` clamped to 1.
- No new aggregation: the share is inline presentation arithmetic on already-derived values.

### 2.3 TIME LOCK — compact status block
- Capsule label `TIME LOCK` → status row (dot + `時間鎖` + `開啟`/`關閉`) → two metrics (`每日上限`, `剩餘`).
- Lock **off** → `關閉`, and both metrics render an explicit em dash (`—`).
- Lock **on** → `formatDuration(limitMs)` and `formatDuration(remainingMs)`; an active temporary extension renders `延長中 · N 分`.
- Owner stays `useUsageStore.lockSettings`; the CTA stays `data-testid="usage-ctrl-lock-settings"` → `設定時間鎖`.

### 2.4 Companion safe region
- The **desktop** `.dt-window` shell carries `data-pet-safe-region="daily-status-float"`, so its visible bounds join the
  canonical `PetSafeRegionResolver` through the existing `[data-pet-safe-region]` contract.
- No second positioning system: no new store, no new resolver, no z-index, no `CompanionPetHost` change.
- The attribute unmounts with the window, so the reserved region — and therefore the movable area — is restored on close.
- The mobile sheet is unchanged: it is already reserved via `[role="dialog"][aria-modal="true"]`, and the companion is
  suppressed while it is open.

### 2.5 Density budget
The panel must remain scroll-free at 1440×900 for a typical 2–3 module day. Frozen paddings:
chart section `8px 16px 8px`, modules `8px 16px 4px`, lock `8px 0` / `gap 6px`, ring block `10px 16px 10px`,
actions `4px 16px 2px`. A 5-module day may still scroll inside the body — the body remains the only scroll owner.

## 3. Explicitly NOT done (frozen out of scope)

No ring resize / colour / glow change, no Focus Timer, no timer session model, no Usage Store change,
no Time Lock behaviour change, no daily-average, no weekly/monthly analytics, no new usage metric,
no new tracking source, no Check-in / Hydration change, no terminal-theme rework,
no second companion positioning system.

## 4. Final acceptance gate

Verified 2026-09-30, acceptance only — no production visual was changed by that round.

| Gate | Command | Result |
| --- | --- | --- |
| Freeze acceptance (the 14 checks) | `npx playwright test e2e/rune-daily-status-usage-phase1.1-freeze.spec.ts --project=chromium --project=webkit` | **34 passed / 0 failed** |
| Phase acceptance | `npx playwright test e2e/rune-daily-status-usage-phase1.1.spec.ts --project=chromium --project=webkit` | **25 passed / 1 skipped** |
| Pre-existing daily-status / usage suites | 6 suites × chromium + webkit | **170 passed / 0 failed / 2 skipped** |
| TypeScript | `npx tsc -b` | exit 0 |
| Production build | `npx vite build` | `✓ built` |

Full record: [`docs/reports/rune-daily-status-usage-phase1.1-final-acceptance.md`](../reports/rune-daily-status-usage-phase1.1-final-acceptance.md).
Final freeze record (12 confirmations):
[`docs/reports/rune-daily-status-usage-phase1.1-freeze-record.md`](../reports/rune-daily-status-usage-phase1.1-freeze-record.md).

```
RUNE DAILY STATUS
USAGE PHASE 1.1 = FROZEN
```

Any change to the frozen contract above must reopen this document explicitly.

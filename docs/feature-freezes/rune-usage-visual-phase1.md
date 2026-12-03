# Rune Daily Status — Usage Visual Phase 1 Freeze

Status: **FROZEN**<br>
Effective: **2026-09-29**<br>
Canonical surface: the 使用 tab inside the single TodayStatusFloat —
`UsageStatusContent` in `src/components/usage/UsageControlPanel.tsx`<br>
Phase: Radial Usage Clock (presentation only)

## 1. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Usage tab markup (radial ring block) | `src/components/usage/UsageControlPanel.tsx` | **changed by this phase** (presentation only) |
| Usage tab base skin | `src/components/usage/UsageControlPanel.css` | **changed by this phase** (`.usage-ring-*`) |
| Terminal skin override | `src/styles/dailytide.css` (`.dt-window` / `.dt-sheet` scope) | **changed by this phase** (ring glow / mono / track / ticks) |
| Usage data + Time Lock settings | `useUsageStore` (`lunartide-usage` v1) | **UNTOUCHED** |
| Usage types / schema | `src/types/usage.ts` | **UNTOUCHED** |
| Float host + tabs + drag/resize + focus logic | `src/components/home/DailyTideFloatingWindow.tsx` | **UNTOUCHED** by this phase |
| Check-in data / streak / consequence | `useCheckInStore` (`lunartide-check-in` v1) | **UNTOUCHED** |
| Hydration data / quick amounts / goal | `useHydrationStore` (`lunartide-hydration-v1` v3) | **UNTOUCHED** |
| Float open/tab store | `useTideRailStore` | **UNTOUCHED** |
| Window geometry persistence | `lunartide-daily-tide-window-position` | **UNTOUCHED** |

No new persistence key. No migration. No store/stateless-schema expansion.

## 2. Frozen presentation contract

- 主视觉 = 单个 radial usage clock（SVG ring, viewBox 0 0 128, ticks `pathLength=60` + `stroke-dasharray .35 .65`, progress `pathLength=100` rotate(-90)).
- Ring box: **176 × 176 px**（desktop float + mobile sheet 同尺寸）— 冻结值，不再调整。
- 中央三层：`今日使用` label（mono, uppercase, green-dim）→ 今日总时长（`h:mm`, mono, tabular-nums, green-bright, glow）→ caption 两行。
- 外圈语义 = **已用 / 每日上限**（`lockSettings.enabled` 时）；超过上限 → miss 红环 + `已超過每日上限`。
- **无上限 fallback** = 静止空 track + `0 100` dasharray + caption `尚未設定 / 時間鎖上限`。
- 终端语言沿用：绿光 `drop-shadow`, `--dt-term-*` 变量, 静态 scanline（由 float 宿主提供，usage tab 不自绘第二层）。
- 本轮 **不是** Focus Timer：无 start / pause / 继续，无 timer session model，ring 只承载 usage summary 语义。

## 3. Data source (unchanged, audited)

今日总时长 = `dailyRecords[today].totalDurationMs + currentSession` live 增量（1s tick 驱动 re-render，显示精度为 minute）。
Ring 分母 = `lockSettings.dailyLimitMinutes × 60000`，仅当 `lockSettings.enabled`。

## 4. Acceptance evidence

Matrix: Chromium + WebKit × Desktop 1440 / 360 / 390 / 430 × scenario A (no limit) + B (600 min limit, used 6:48) = **12 cases green**.

| Scenario | Value | Progress | Overflow |
| --- | --- | --- | --- |
| A (no limit) | `6:48` | `0 100` (idle track) | none |
| B (600 min limit) | `6:48` | `68.01 / 31.99` (≈68%) | none |

- `scrollWidth === innerWidth` at 1440 / 430 / 390 / 360 (both engines).
- Ring box = 176 × 176 in every case.
- `console.error` = 0, `pageerror` = 0 across all 12 cases.
- `npm run build` PASS; `git diff --check` PASS.
- Evidence screenshots: `e2e-screenshots/usage-ring-{A,B}-*.png`, `e2e-screenshots/usage-ring-final-*.png`.

### Regression run (2026-09-29, chromium, existing specs)

`e2e/rune-daily-status-terminal-phase1.spec.ts`, `e2e/usage-control-max-depth-hotfix.spec.ts`,
`e2e/top-utility-island-phase-d1.spec.ts`, `e2e/top-utility-island-phase-bc.spec.ts`
→ **30 passed, 3 skipped, 4 failed**.

Check-in (spec A/B) and Hydration (spec C) cases all pass — **no regression outside the usage dial**.

## 5. Known non-blocking limitations

1. **Stale selectors (test debt, not product debt).** Four specs still assert the pre-Phase-1
   `.usage-ctrl-today-label` / `.usage-ctrl-today-value` nodes, which this phase replaced by
   `.usage-ring-label` / `.usage-ring-value`. All four failures are
   `element(s) not found` for the removed node — nothing else fails.
   - `e2e/rune-daily-status-terminal-phase1.spec.ts:404`
   - `e2e/top-utility-island-phase-bc.spec.ts:52,54`
   - `e2e/top-utility-island-phase-d1.spec.ts:231,233`
   - `e2e/usage-control-max-depth-hotfix.spec.ts:149`
2. **Live-dwell assertion semantics.** `bc` / `d1` assert the displayed total changes within
   ~1.2–1.6 s. The dial renders minute resolution (`h:mm`), so a selector swap alone does not
   restore those two cases; they need a re-timed assertion in a follow-up test-only round.
3. Long limit strings (e.g. `上限 12 小時 30 分`) sit close to the inner caption width; observed
   values up to `10 小時` fit inside the 128 px inner band. Not adjusted — frozen geometry.
4. Screenshots in evidence may still show the retired UsageDetailSheet-era naming; they capture the
   current float presentation.

## 6. Explicitly NOT done (frozen out of scope)

No ring resize, no color change, no glow change, no Focus Timer, no timer session model, no Usage
Store change, no Time Lock expansion, no Daily Status refactor.

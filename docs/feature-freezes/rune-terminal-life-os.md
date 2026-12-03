# Rune Terminal — Life OS Freeze

- **Freeze ID:** `RUN-TERMINAL-LIFE-OS-1`
- **Status:** **FROZEN**
- **Effective:** 2026-11-29
- **Owner acceptance:** Owner completed the seven manual checks on the real `/tidewatch` and approved this Freeze in the 2026-11-29 directive. This is a final sign-off on the existing production delivery, not a new build phase.
- **Canonical route:** `/tidewatch` → Today (user view); agent view is unchanged legacy.
- **No secrets, no API keys, no private check-in contents** are recorded in this document.

## 1. Owner checks accepted (seven)

1. `/tidewatch` Today spacing is tighter; the panel remains readable over a complex wallpaper.
2. MoonLex shows two independent rows: 「掌握 N / 總數」 and 「收藏 N / 總數」; at 0 mastered the purple bar is empty.
3. Water with no entries shows both 「尚未記錄」 and the goal (2,000 mL).
4. Recording water updates immediately; check-in updates immediately; completing a task updates the ratio and the review timeline immediately.
5. Scrolling to the bottom exposes the last row above the Dock.
6. The five tabs, `/today`, and the legacy task/rule/consequence operations still work.
7. 320 / 390 / 430 / 1440 and Light/Dark were reviewed.

## 2. Canonical ownership (frozen)

| Layer | Owner |
| --- | --- |
| Today presentation | `src/components/tidewatch/LifeOsToday.tsx` + `.css` |
| Read-only model | `src/features/tidewatch/lifeOs/lifeOsModel.ts` |
| Model unit lock | `src/features/tidewatch/lifeOs/lifeOsModel.test.ts` |
| Store-to-UI integration lock | `src/components/tidewatch/LifeOsToday.integration.test.tsx` |
| Terminal wiring (Today tab only) | `src/pages/TidewatchPage.tsx` (`shelf === 'today'` user presentation) |
| Production acceptance | `e2e/life-os-today-production.spec.ts` |
| Responsive freeze recheck | `docs/reports/evidence/rune-terminal-life-os-freeze-recheck-20261129/` (`recheck-viewport.spec.ts`) |

Frozen source fingerprints (SHA-256, verified again 2026-11-29):

```
LifeOsToday.tsx                 7f476f0842ece229f381cb576ec3fc2ee9803073903e7493e43b08d43ef0a4db
LifeOsToday.css                 02b63e8188abf4a50a7eb8c6b53a5e0478f047c1eeb5fc6729f915959242988e
lifeOsModel.ts                  482643aa374a980e5cb2a216c697fb5f28fac5a8b834c1455c528d04193e9fd0
lifeOsModel.test.ts             931227aa79b9246d2eb813c91e9abb30c83c7b1fb32a42f2fe4b05d81793b6b4
TidewatchPage.tsx               45939fd126528825b332c8d0e3390fe467da754c6420b14b8a7260300a4fc7dc
LifeOsToday.integration.test.tsx 10e5656701f127cb845f7cdb026d74b400b96ffd6cc82d5f27619b519e56bfe5
e2e/life-os-today-production.spec.ts b1772db9c82c3c6a68b466efecb8ad2c3a6f5f4f0e8a2376acca38d11cca302e
```

## 3. Frozen product contract

- Today = **A Pulse** (2×2 metrics + skills) and **C Timeline** (review spine), exactly as shipped.
- Metrics: sleep 7h 10, water × goal with a clamped bar, MoonLex mastered/favourite as two independent ratios, usage time foreground.
- Three states for each value: real value / empty / missing. Missing water keeps the goal visible; 0 mastered renders a zero-width purple bar and no fabricated percentage.
- Timeline is composed from real owners only: sleep receipts, check-in (only with a real `clockInAt`), MoonLex practice, hydration, usage daily records (only when durability + clock are valid), focus sessions, completed/uncompleted quest events, check-in policy. No invented events; no backfilled timestamps.
- Stable event IDs deduplicate the timeline; the newest event is first.
- Focus session rows deduplicate by session id; foreground usage is explicit.
- The five Terminal tabs, command row, `CheckInIsland`, `TodayMetricDialog`, and the legacy task/rule/consequence block remain mounted and reachable.
- Agent view keeps the original four-card metric layout (not re-skinned by this phase).
- Presentation is route-scoped (`.lo-today`); global wallpaper / Theme / Glass / Header / Dock are not modified by Life OS work.

## 4. Data owners (read-only; unchanged)

| Data | Owner |
| --- | --- |
| Sleep | `useSleepStore` receipts (`sleepReceipts`) |
| Water | `useHydrationStore` (`lunartide-hydration-v1`) goal + entries |
| Lexicon | `useMoonLexStore` practice + mastery |
| Usage | `useUsageStore` daily records (durability + clock gated) |
| Focus | `useFocusStore` session log |
| Quests | `useQuestStore` |
| Check-in / policy | `useCheckInStore`, Tidewatch policy |

No new Store, storage key, schema, permission, AI call, MCP, Gateway or Cloudflare dependency is introduced by the freeze.

## 5. Responsive freeze recheck (2026-11-29)

Independent rerun of the archived bundle `RUNE_LIFE_OS_VIEWPORT_RECHECK` (20 cases, every case sets and asserts its own viewport before screenshotting):

| Engine | Chrome/Chromium | WebKit |
| --- | --- | --- |
| 320 × 720 × Light/Dark | PASS | PASS |
| 360 × 780 × Light/Dark | PASS | PASS |
| 390 × 844 × Light/Dark | PASS | PASS |
| 430 × 932 × Light/Dark | PASS | PASS |
| 1440 × 900 × Light/Dark | PASS | PASS |

Result: **20/20 passed** (Chromium 10, WebKit 10). Each case asserts:

- `window.innerWidth/innerHeight` equal the requested viewport (no silent fallback);
- four `.lo-t-metric` cells;
- two-column `.lo-t-status` grid;
- document scroll width within 1px of the viewport;
- screenshot PNG dimensions exactly `width × height`;
- JSON + PNG written under an independent evidence directory.

Environment: macOS, Node v22.23.2, Playwright 1.61.1, bundled Chromium + WebKit, user-owned `127.0.0.1:5173` (PID 7002, cwd = Git root). No restart, no production write by the recheck.

Evidence: `docs/reports/evidence/rune-terminal-life-os-freeze-recheck-20261129/` — 20 PNG + 20 JSON + `INDEX.md` + `INDEX.sha256` + source fingerprint + the exact recheck spec/config/helper. **40/40 artifacts**, index SHA-256 verified.

## 6. Validation baseline

- Production acceptance `e2e/life-os-today-production.spec.ts`: Chromium 7/7, WebKit 7/7.
- Store-to-UI integration: 3/3 (MoonLex, Focus, sleep fixture).
- Responsive recheck: 20/20 (above).
- `tsc -b`: 0 errors.
- Production build: pass.
- Runtime console/page errors: 0 in the accepted runs.
- Historical final polish: `rune-terminal-life-os-final-polish.md`, evidence `rune-terminal-life-os-polish/`.

Run before/after any approved reopen:

```bash
npx playwright test e2e/life-os-today-production.spec.ts --project=chromium --project=webkit
npx vitest run src/features/tidewatch/lifeOs/lifeOsModel.test.ts
npm run build
```

## 7. Known limitations and accepted debt

Preserved exactly as reported; this freeze does **not** fix them:

1. Sleep / MoonLex / Focus full UI-to-Today end-to-end flows remain **SKIP**; the data chain is covered by the integration test, not by faking UI.
2. Water above goal shows the true value; only the bar is clamped.
3. The rulebook panel inside Today is read-only; full operations live in the legacy block.
4. The review timeline is composed live; it cannot be edited retroactively.
5. Agent view still uses the old four-card layout.
6. `TidewatchPage.tsx` keeps its pre-existing `react-hooks/set-state-in-effect` lint error.
7. Pearl is the existing material fallback, not a third theme preset.
8. Real-device Safari / WKWebView remains **SKIP**.
9. **54 existing regression debts remain red and are not skip-relaxed**:
   - `TD-TERMINAL-01` — Daily Status floating window no longer mounts the calendar (`DailyTidePanel`); 15 stale cases.
   - `TD-TERMINAL-02` — event-retention UI removed; 1 case.
   - `TD-HYDRATION-01` — retired old quick-chip test ids; 1 case.
   - `TD-TIDEWATCH-01` — 2A–2C.1 date-dialog/rulebook assumptions; 25 cases.
   - Check-in / consequence / daily-ritual group: 12 stale cases.
10. Existing evidence from previous rounds is retained; screenshots are not overwritten by the freeze recheck.

## 8. Reopen rules

- Any change to the frozen Today UI, layout, spacing, copy, model fields, data owners, timeline rules, metric semantics, or the legacy/agent split requires an explicit **Owner reopen authorization** naming the surface and the allowed change.
- A bug fix requires concrete evidence of a real defect (reproduction or a failing test); the freeze is not authorization to refactor or modernize.
- The 54 debt items stay independent; fixing them does not reopen Life OS unless the fix changes a frozen surface.
- No new Store, storage key, schema, API, MCP, Gateway or Cloudflare dependency may be introduced through a Life OS reopen without separate approval.
- Known limitations in §7 are not authorization for open-ended rework.

## 9. Rollback

```bash
cp docs/reports/checkpoints/life-os-polish-20261128T200651/bytes/src/components/tidewatch/LifeOsToday.tsx src/components/tidewatch/
cp docs/reports/checkpoints/life-os-polish-20261128T200651/bytes/src/components/tidewatch/LifeOsToday.css src/components/tidewatch/
cp docs/reports/checkpoints/life-os-polish-20261128T200651/bytes/src/features/tidewatch/lifeOs/lifeOsModel.ts src/features/tidewatch/lifeOs/
cp docs/reports/checkpoints/life-os-polish-20261128T200651/bytes/src/features/tidewatch/lifeOs/lifeOsModel.test.ts src/features/tidewatch/lifeOs/
rm -f src/components/tidewatch/LifeOsToday.integration.test.tsx
cp docs/reports/checkpoints/life-os-polish-20261128T200651/bytes/e2e/life-os-today-production.spec.ts e2e/
npx tsc -b && npm run build
```

The freeze-recheck evidence directory is documentation only and may be retained after rollback.

## 10. Declaration

Life OS Today (A Pulse × C Timeline) is **FROZEN** as `RUN-TERMINAL-LIFE-OS-1` at the 2026-11-29 accepted production state. No commit / push / deploy is performed by this freeze record; the working tree remains uncommitted for Owner handling.

---

## 11. Named amendment — Check-in Entry Repair (2026-11-29, limited reopen)

Owner explicitly authorized a limited reopen after the Terminal Today screenshot showed the
「未簽到 ×」 state but no discoverable sign-in action.

**Root cause (runtime evidence, not data loss):** the canonical entry
`[data-testid="life-os-checkin"]` existed, was enabled, and opened the canonical
`CheckInIsland` dialog, but it lived at the bottom of the Today column (after the 2×2 status,
skills, contract tabs and legacy block). At 390×844 its measured `y` was ~1181 inside the
`.app-main` scrollport (~844 viewport), so it was outside the first viewport. The check-in
data was present and the dialog worked; this was a discoverability defect, not a store or
settlement defect.

**Scope of the amendment (only this):**

- Added an additive `每日報備` strip directly below the 2×2 status panel in
  `src/components/tidewatch/LifeOsToday.tsx`: state copy + one 44px button
  (`data-testid="life-os-checkin-inline"`) that calls the existing `onOpenCheckin`.
- Added scoped `.lo-t-checkin-entry` / `.lo-t-checkin-inline` presentation in
  `src/components/tidewatch/LifeOsToday.css`.
- The original bottom entry `[data-testid="life-os-checkin"]` remains, unchanged.
- No new store, key, schema, date source, boolean, settlement path, consequence, quest action
  or Life OS projection write. The same `CheckInIsland` / `CheckInTabContent` owner handles
  the submit; no duplicate check-in system.

**New fingerprints (two files changed; all other freeze fingerprints unchanged):**

```
LifeOsToday.tsx   f6bb03cd047a025f5a0b60af784ccce5f5c9e9dec5c9694eb82faeb59a6fbe75
LifeOsToday.css   329edab101b51210adc36d7bcd26d70e6417abca6026b6754547bdbbb46ff76d
```

Pre-change fingerprints remain recorded in §2 / `life-os-polish-20261128T200651`.

**Validation:**

- New `e2e/terminal-checkin-entry-repair.spec.ts`: Chromium 3/3, WebKit 3/3
  (320/390/430; entry visible in first viewport; click opens canonical dialog; success writes
  one record; reopening has no second action; Life OS review shows 完成報備; reload keeps one
  record; no duplicate settlement).
- Frozen `e2e/life-os-today-production.spec.ts`: Chromium 7/7, WebKit 7/7.
- No change to the 54 known debts or the documented SKIPs.

This amendment does not re-freeze or re-accept the rest of Life OS.

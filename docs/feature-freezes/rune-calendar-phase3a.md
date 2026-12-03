# Rune Calendar Phase 3A — Final Freeze + Safe Checkpoint

> Superseded presentation note (2026-10-19): later Calendar phases retired
> Canvas, Settlement, Cycle, and the Calendar Body utility. The surviving
> Inspector utilities are 日程, 紀念日, and 生活. Body records remain owned by
> `HealthStore` and are managed at `/health/body`. See
> `docs/reports/calendar-body-retirement-2026-10-19.md` for the verified
> retirement boundary. The historical evidence below is retained as written.

Date: 2026-09-22 (Asia/Shanghai)
Status: **FROZEN**
Scope: Phase 3A-0, 3A-1, and 3A-2 only. This record closes the existing Month View + Day Inspector presentation work. It does not begin Phase 3B.

## Freeze scope

- Month View + Day Inspector architecture is the approved Calendar presentation.
- `CalendarPage.selectedDate` remains the single canonical selected-day flow, mirrored to the `date` URL parameter. No parallel date owner exists.
- The Day Inspector is container-aware: it presents docked, sheet, or defensive floating form from measured Calendar container state; it is not viewport-owned layout state.
- Day Inspector modes are 日程, 畫布, 結算, 週期, 身體, and 生活. `CalendarTodoList` is the existing TIDEQUEST projection, relocated into 日程 mode.
- The legacy selected-day strip and the legacy lower Daily Settlement presentation are retired. No user data, receipt data, or canonical domain owner was retired with them.
- This freeze excludes Holiday, Festival, Public Holiday, 調休, Reminder, Notification, schema work, and any layout redesign.

## Canonical ownership (unchanged)

| Domain | Canonical owner / contract |
| --- | --- |
| Selected day | `CalendarPage.selectedDate`; `CalendarView` receives the selected value and callback. |
| Calendar events | Existing Calendar / `useAppStore` event flow. |
| Day tasks | `useQuestStore`; `CalendarTodoList` is a projection and uses the existing completion seam. |
| Period | Existing Period records and `PeriodRecordSheet`; Inspector receives `selectedDate`. |
| Hydration | `useHydrationStore`. |
| Check-in | `useCheckInStore`. |
| Focus | `useAppStore.focusSessionLog`. |
| MoonLex | `useMoonLexStore` and `selectTodayVocabulary`. |
| Daily Settlement | `src/features/calendar/dailySettlement.ts`, persisted as `lunartide-calendar-daily-settlements-v1` v1. It reads the above domains; it owns none of them. |

No new Calendar, TIDEQUEST, Period, Settlement, preview, date, or responsive-layout store was introduced.

## Presentation ownership

- `CalendarPage` owns the workspace composition, one Inspector panel seam, selected-date context, and the container-aware presentation decision.
- `DayInspectorSlots.tsx` owns the two Inspector presentations:
  - `CanvasPreviewSlot` is a compact, read-only Shared Day Canvas preview.
  - `SettlementSummarySlot` is the compact Daily Settlement summary and the entry seam for Full Receipt.
- Daily Settlement presentation moved from the legacy lower Calendar section to `DayInspectorSlots.tsx` → `SettlementSummarySlot`. This is a presentation relocation only.
- `CalendarTodoList` moved from the lower selected-day presentation to Inspector 日程 mode; its TIDEQUEST ownership and completion semantics did not move.

## Settlement Phase 1 immutable-data contract

**Unchanged and frozen.** Daily Settlement remains date-scoped immutable receipt snapshots with revision history, `previousReceiptId` lineage, deterministic source fingerprinting, stale detection, retained historical receipts, and re-settlement as a new revision. The compact Inspector view reads the existing settlement result; it does not mutate, normalize, rewrite, or duplicate receipt data.

The Full Receipt remains the same receipt presentation and data contract. It is portaled to `body` solely so the Inspector sheet transform cannot contain it; this does not create a new receipt owner or alter its content, classes, strings, revision chain, or persistence.

## Shared Day Canvas / Full Receipt preservation contract

- Full Shared Day Canvas remains the existing fullscreen `MobileShellOverlay` + `CalendarDayCanvas` workflow, editor, and snapshot writer.
- Compact canvas preview derives from the canonical `buildCalendarDayScene(dateKey)` path through shared presentation primitives. It is read-only and has no preview snapshot, cache, or store.
- The Inspector's expand action opens the preserved Full Canvas for the same `selectedDate`.
- SettlementSummarySlot exposes the preserved Full Receipt for the same `selectedDate`; receipt history remains intact.

## Responsive contract

- The presentation is measured from the Calendar workspace container. Docked Inspector begins at the approved wide-container threshold; phone-frame layouts use the existing bottom sheet; the defensive floating base remains non-primary.
- The wide Calendar shell is route-scoped. Other routes retain their canonical frame.
- On phone layouts the sheet is modal, bottom-anchored, full-width, respects the existing dock/safe-area behavior, returns focus to its trigger, and supports Escape/backdrop dismissal.
- On docked layouts the Inspector remains in flow and persistent; rail controls switch modes; no dismiss action is offered and Escape does not close it.
- The full Canvas and Full Receipt retain their independent overlay/dialog behavior at every presentation size.
- Verified acceptance includes 390px and 430px phone frames, wide docked workspaces, Chromium and WebKit, keyboard/focus behavior, and no runtime console/pageerror findings.

## Evidence and verification baseline

The final reported Phase 3A verification baseline is retained as evidence, not reinterpreted as a new feature run:

| Gate | Result |
| --- | --- |
| Chromium touched Calendar regression | 61/61 passed |
| WebKit touched Calendar regression | PASS |
| Calendar Phase 3B glass regression | 9/9 WebKit passed |
| Vitest | 1619/1619 passed |
| TypeScript | PASS |
| Production build | PASS |
| `git diff --check` | clean |
| Runtime console / `pageerror` in touched acceptance | 0 |

Evidence sets: `docs/reports/evidence/calendar-phase3a1/` and `docs/reports/evidence/calendar-phase3a2/`. Supporting closure reports: `docs/reports/calendar-phase3a1-wide-workspace-day-inspector.md` and `docs/reports/calendar-phase3a2-day-inspector-content.md`.

## Safe checkpoint

Observed repository state on 2026-09-22:

- Branch / HEAD: `main` / `cc71b85`.
- Staged entries: **0**.
- Working tree: deliberately dirty and mixed across unrelated workstreams (133 modified-or-renamed, 28 deleted, 1149 untracked at audit time).
- Porcelain status fingerprint before adding this freeze record: `30eb6022eff6be63cba0a50539783f84f36be2d0a4d3d63731d406cabbd7f37e`.

**Checkpoint status: DOCUMENTED, NOT COMMITTED.** No files were staged, committed, restored, cleaned, or reset. A standalone Phase 3A Git checkpoint is unsafe until Calendar production, tests, evidence, and documentation can be isolated from the shared dirty worktree. This record is the safe recovery boundary; it is not authorization to stage unrelated work.

## Known issues / non-blockers

- Human visual review of the captured Phase 3A evidence remains advisable; automated verification covered geometry, computed styles, contrast, interaction, persistence, and runtime errors.
- Pre-existing stale suites remain outside this freeze: `calendar-life-tools-phase2b`, `calendar-life-utilities-phase2b3`, `life-ledger-phase1b/1c`, `calendar-health-phase2a`, `calendar-interaction-refactor`, and `calendar-checkin-residual-closure`. Their stale owners/selectors were documented in the Phase 3A-1 report and were not changed here.
- The known production build warnings (bundle size and ineffective dynamic imports) are pre-existing and are not a Phase 3A blocker.

## Phase 3B readiness

**READY, but not started.** The frozen Inspector architecture and its retained Phase 3B glass regression give Phase 3B a stable presentation seam. Any Phase 3B work must be explicitly authorized in a separate task and must not reopen the immutable Settlement, Full Canvas, Full Receipt, or canonical ownership contracts without a documented reopen decision.

STOP. Do not begin Phase 3B from this checkpoint.

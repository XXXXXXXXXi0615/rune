# LIFE UTILITY IA SIMPLIFICATION — Audit & Migration Plan

Date: 2026-09-15
Status: **PLAN = REVIEW READY** (audit + plan only; no production change in this round)
Scope: Life utility IA simplification — Tide Ledger retirement, Cashflow retirement, Exchange extraction, Moon Dew rehome, lifecycle demotion, receipt retention.

Grounding: every claim below was read from source in this session (five parallel read-only audits plus targeted spot checks). Line references are relative to the current working tree (`main`, dirty workspace). Nothing in this document is inferred from older reports.

---

## 1. Current IA

**Calendar — Life utility** (`/calendar?view=life`, sub via `?sub=`)

| Entry (current) | Panel | Links out |
|---|---|---|
| 物品 (`sub=items`) | `ItemsContent` — lifecycle counts + recent changes | `/objects` |
| 生命周期 (`sub=lifecycle`) | `LifecycleContent` | `/objects`, `/objects/archive` |
| 潮汐账本 (`sub=ledger`) | `LedgerContent` — daily finance totals + 月露餘額 | `/ledger?tab=money`, `/ledger?tab=moon_dew`, `/ledger?tab=exchange` |
| 收据 (`sub=receipts`) | `ReceiptsContent` — Life Ledger diet receipts | `/life-ledger?section=diet` (dead: redirects to `/calendar?view=life`, section dropped) |

**Tide Ledger** (`/ledger` → `src/pages/MoonLedgerPage.tsx`, testid `tide-ledger-shell`)

- Segments (`LedgerSegmentedSwitch`): **money (現金流 / Cashflow)** · **moon_dew (月露)** · **exchange (換匯)** — `MoonLedgerPage.tsx:50-53`
- money views (`LedgerViewTabs` CASHFLOW_VIEWS): overview / transactions / budget / subscriptions / settings — `MoonLedgerPage.tsx:247-254`
- moon_dew views (`MOON_DEW_VIEW_TABS`): 總覽 overview / 明細 history / 潮階 progress / 成就 achievements / 規則 rules + hero card
- Entry points: Life panel deep links; registry module `ledger` (`appModuleRegistry.ts:214-232`); `/subscriptions` → `/ledger?tab=subscriptions` (`App.tsx:171`, which lands on money/overview — the page only honors `money | moon_dew | exchange`)

**Home — check-in**

- Live surface: `DailyTideFloatingWindow`, mounted in `AppShell.tsx:220` (reads `useCheckInStore`)
- `HomeWidgetStack` slot `daily-checkin` returns `null` (`HomeWidgetStack.tsx:127-128`) — the Home check-in widget is currently unmounted
- Orphaned check-in components (no importers): `DailyTideWidget.tsx`, `DailyTidePanel.tsx`, `DailyCheckInWelcomePanel.tsx`, `HomeCheckInWidget.tsx`, `HomeCheckInEntry.tsx`

**Objects** — `/objects`, `/objects/archive`, `/objects/:id` (+ `ObjectsLayout`), owned by `useObjectMemoryStore`.

---

## 2. Current canonical owners

| Concern | Canonical owner | Read side | Notes |
|---|---|---|---|
| Life utility UI | `src/components/calendar/LifeWorkspace.tsx` (+ `lifeUtilityContent.ts`) | read-only projection | presentation only, no writes |
| Life Ledger canonical store | `src/features/lifeLedger/**` — `repository.ts`, `domain.ts`, `mutations.ts`, `readModel.ts`, `canonicalFinanceStore.ts`, `canonicalItemStore.ts` | `loadLifeLedgerReadModel()` | IndexedDB `lunartide-life-ledger-v1` v2 |
| Tide Ledger UI | `src/pages/MoonLedgerPage.tsx` | — | page shell for money / moon_dew / exchange |
| Cashflow state (UI + settings) | `useAppStore` — `moneyTransactions` `:644-648`, `subscriptions` `:635-638`, `ledgerEntries` `:639-643`, `paymentSources` `:662-666`, `ledgerAccounts` `:667-671`, `ledgerBudgets` `:672-676` | `MoneyHeroCard`, `LedgerOverview`, `LedgerTransactions`, `LedgerBudget`, `LedgerSubscriptions`, `LedgerSettings` | `moneyTransactions` is the Zustand cache of canonical Life Ledger finance entries |
| Cashflow window store | `src/store/useLedgerWindowStore.ts` | `LedgerFloatingWindow.tsx` (never mounted) | dead |
| Money (canonical entries) | Life Ledger `entries` type `expense|income` via `canonicalFinanceStore.ts` → `mutations.ts` | `readModel.financeEntries`, `deriveDailyFinanceTotals` | must be preserved |
| Moon Dew ledger (currency) | `useAppStore.moonDewLedger` `:649`, mutators `:3329-3408` | `MoonDew*`, `LifeWorkspace`, `PeriodPage`, `FocusStatisticsView`, `QuestPage` | persisted in `lunartide_data` |
| Moon Dew engine / rules | `src/utils/moonDewEngine.ts` (`MOON_DEW_RULES:9-23`, caps `:36-45`) | — | pure functions |
| Moon Dew progression (潮階) | `src/features/moon-dew/getMoonDewProgression.ts` (`MOON_DEW_LEVELS:45-51`) | `MoonDewOverview/Progress/HeroCard` | `checkInStreak` reads **legacy** `tideCheckIn.currentStreak` `:122` |
| Moon Dew achievements | `src/components/ledger/MoonDewAchievements.tsx:5-141` | derived, never persisted | depends on the legacy streak |
| Reward / deduction writers | `useCheckInStore.clockIn:97-107` (`check_in`, 1–3) · `useFocusSessionStore.ts:653` → `useAppStore.ts:3375-3392` · `useQuestStore.ts:167-198` · `PeriodPage.tsx:399-405` | — | `grantPlayroomMoonDew`, `addTidePoints`, `spendTidePoints` have no callers |
| Home check-in | `src/features/tideclock/useCheckInStore.ts` (key `lunartide-check-in` v1) + `tideclockEngine.ts` (`calculatePerfectStreak:55-78`) | `DailyTideFloatingWindow` | `clockIn` already awards Moon Dew via `addMoonDewEntry` |
| Legacy check-in (duplicate) | `useAppStore.tideCheckIn` + `checkInToday:3544-3618` | **no UI callers** | still persisted; awards 10–15 月露 under a different idempotency key |
| Exchange UI | `src/components/ledger/CurrencyExchange.tsx` (prop-less) | `MoonLedgerPage.tsx:240-241` | owns its data |
| Exchange rate store | `src/store/useExchangeRateStore.ts` (key `lunartide_exchange_rates_v2` v3) | `CurrencyExchange` only | preferences live here |
| Exchange provider | `src/utils/exchangeRateProvider.ts` (Frankfurter v2 catalog / v1 quotes, 10s timeout) | — | cache: rates 1h fresh / 24h stale, catalog 24h / 7d, 30s dedupe |
| Item owner | `src/store/objectMemoryStore.ts` (`lunartide_object_memory`) + canonical `entries` type `item` via `canonicalItemStore.ts` | `ObjectMemory*Page`, Life panel | store = native view/cache; DB = canonical |
| Item lifecycle | Life Ledger `item_lifecycle_events` (`AppendItemLifecycleEvent`, `mutations.ts:613-663`) | `readModel.lifecycleEvents` → `lifeUtilityContent.ts:75-107` | native mirror on `object.lifecycleEvents` |
| Receipts (canonical) | Life Ledger `diet_receipts` (`domain.ts:103-116`, `repository.getDietReceipts`, `mutations.ts:758-783`) | readModel `receipts` → `deriveDailyReceiptSummaries` | **KEEP** |
| Daily Settlement 票根 (different feature) | `src/features/calendar/dailySettlement.ts` (`lunartide-calendar-daily-settlements-v1` v1) | `DailySettlementSection.tsx` | frozen; must never be conflated with receipts |
| Calendar life adapters | `src/features/integration/calendarCrossAppAdapters.ts` + `appEntityReference.ts` | `CalendarCrossAppSummary.tsx` (**unmounted**) | emits dead `/life-ledger?entry=…` routes |
| Registry / routes | `appModuleRegistry.ts` (`lifeLedger:157-175`, `objects:176-194`, `ledger:214-232`), `App.tsx:171-175`, `modulePreferences.ts` (`LEGACY_LEDGER_IDS=['diet','objects','ledger']:22`, version 3) | Rune orbit (no ledger/objects slots), dock (`/ledger` → `more`) | — |

---

## 3. Persistence map

| Key / DB | Version | Owner | Content relevant to this plan |
|---|---|---|---|
| `lunartide-life-ledger-v1` (IndexedDB) | DB 2 / migration 2 | `features/lifeLedger/repository.ts` | `entries` (item / expense / income / food), `item_lifecycle_events`, `diet_receipts`, `recipes`, `cooking_logs`, `migration_meta` |
| `lunartide_data` (localStorage) | 3 | `useAppStore` | `moneyTransactions`, `subscriptions`, `ledgerEntries` (dead), `paymentSources`, `ledgerAccounts`, `ledgerBudgets`, `ledgerDomain`, `ledgerMigrationVersion`, `moonDewLedger`, `tideCheckIn` (legacy), `focusSessionLog`, … |
| `lunartide_object_memory` | 0 (no explicit version) | `objectMemoryStore` | `objects`, `lifecycleEvents` |
| `lunartide-check-in` | 1 | `useCheckInStore` | `records`, `corrections`, `settlements`, `policy`, `milestoneRewards` |
| `lunartide_exchange_rates_v2` | 3 | `useExchangeRateStore` | rates, `currencies`, `catalogItems`, `favoriteIds`, `recentIds`, `lastUsedSourceCurrency` |
| `lunartide-calendar-daily-settlements-v1` | 1 | `features/calendar/dailySettlement.ts` | immutable settlement receipts (frozen, separate feature) |
| `lunartide_module_preferences_v2` | 3 | `modulePreferences.ts` | hidden ids / order / visibility remap |
| `lunartide_reward_rules_v1` | — | `src/config/rewardRules.ts` | **Emotion** reward rules — NOT Moon Dew |

Notes:
- `CATALOG_STORE_KEY = 'lunartide_exchange_currency_catalog_v2'` is declared (`useExchangeRateStore.ts:15`) but never written (dead constant).
- Retired-key stripping currently exists only for MoonDiet keys (`storage.ts:1456-1459`).
- The one-shot `ledgerMigrationVersion = 1` block (`storage.ts:1395-1454`) migrates `ledgerEntries → moneyTransactions` and `tideCheckIn.pointLedger → moonDewLedger`; ordering matters for any future migration work.

---

## 4. Duplicate ownership risks (verified)

| Concern | Canonical | Legacy duplicate | Risk |
|---|---|---|---|
| Check-in records | `useCheckInStore.records` | `useAppStore.tideCheckIn.checkIns` (no UI callers) | two histories; naive date reconciliation loses makeup/late nuance |
| **Streak (split-brain)** | `calculatePerfectStreak(useCheckInStore.records)` | `tideCheckIn.currentStreak`, read by `MoonDewHeroCard.tsx:9`, `MoonDewPanel.tsx:32`, `getMoonDewProgression.ts:122` (feeds overview/achievements) | Moon Dew UI shows a streak fed by an unfed legacy store while Home shows the live one; they can disagree |
| Daily check-in Moon Dew grant | `useCheckInStore.clockIn` → key `checkin:<date>:clock_in`, 1–3 | `checkInToday` → key `checkin:<date>`, 10–15 | double-grant if the legacy writer is ever re-wired (keys differ, dedupe will not catch it); rules copy says +10 (`MoonLedgerPage.tsx:308`) — three-way mismatch |
| Reward ledger | `moonDewLedger` | `tideCheckIn.pointLedger` (dead; migrated once) | a new balance introduced before migration completes could strand legacy points |
| Milestone / claim | `useCheckInStore.milestoneRewards` (claim grants nothing) | `tideCheckIn.makeupTickets` (+1 on 7-day) | two “7-day reward” notions |
| Achievement progress | derived only | — | no persisted state → low risk, but depends on the legacy streak |
| Check-in presentation | `DailyTideFloatingWindow` | 4 orphaned components | pick one live surface; preserve every test id |
| Finance read paths | Life Ledger `entries` + `readModel.financeEntries` | `moneyTransactions` Zustand cache (`syncCanonicalFinanceToStore`) | cache can diverge until a write re-syncs |
| Objects | canonical `entries` (item) | `objectMemoryStore` native view | same cache pattern as finance |
| Dead surfaces | — | `LifeLedgerPage.tsx` (unrouted), `Subscriptions.tsx` (unrouted), `LedgerFloatingWindow.tsx` + `useLedgerWindowStore` (unmounted), `CalendarCrossAppSummary.tsx` (unmounted) | safe to retire after a mount check |

**Not duplicates:** `moneyTransactions` ≠ Cashflow budgets; Life Ledger `diet_receipts` ≠ Daily Settlement 票根 ≠ chat read receipts.

---

## 5. Retire list (candidates, after verification)

**Tide Ledger / page shell**
- `src/pages/MoonLedgerPage.tsx` (once its three domains are retired or re-homed), route `/ledger`, registry module `ledger` (`appModuleRegistry.ts:214-232`), `/subscriptions` redirect.
- Orphaned surfaces: `src/pages/LifeLedgerPage.tsx`, `src/pages/Subscriptions.tsx` (+ `.module.css`, lazy import `App.tsx:28`), `src/components/ledger/LedgerFloatingWindow.tsx` + `src/store/useLedgerWindowStore.ts`, `src/components/calendar/CalendarCrossAppSummary.tsx` + `src/features/integration/calendarCrossAppAdapters.ts` (dead `/life-ledger?entry=` links).

**Cashflow-only UI / state**
- UI: `MoneyHeroCard.tsx`, `LedgerOverview.tsx`, `LedgerTransactions.tsx`, `LedgerBudget.tsx`, `LedgerSubscriptions.tsx`, `LedgerSettings.tsx`, `SubscriptionEditor.tsx`, `TransactionEditor{Dialog,Sheet,Form}.tsx` (`src/components/ledger/`), cashflow portion of `ledger.css`.
- State: `subscriptions`, `paymentSources`, `ledgerAccounts`, `ledgerBudgets`, `ledgerEntries`, `ledgerDomain`, `ledgerMigrationVersion`, plus the `add/update/deleteLedgerEntry` compat adapter (`useAppStore.ts:3261-3304`) — **data-retention decision required** (§12-2).
- Dead writers: `checkInToday` (`:3544-3618`), `addTidePoints` / `spendTidePoints` (`:3488-3510`), `grantPlayroomMoonDew` (`:3394-3407`).
- i18n keys with no reader: `nav.subscriptions`, `home.noSubscriptions`, `home.subscriptionHint`.

**Presentation (after rehome)**
- The four orphaned check-in components, once the single live Home check-in surface is chosen.
- 生命週期 as a top-level Life entry (becomes an internal view of 物品檔案).
- 潮汐账本 Life entry (decision in §12-1).

---

## 6. Keep list

- `src/features/lifeLedger/**` (repository, domain, mutations, readModel, canonicalFinanceStore, canonicalItemStore, diagnostics, migration) + IndexedDB `lunartide-life-ledger-v1` v2 — including **`diet_receipts`**.
- `moneyTransactions` + chat expense ingestion (`ChatPage.tsx:1396-1407`, `ChatLedgerConfirmCard.tsx`, `utils/expenseParser.ts`) + `ledgerUtils.ts` helpers used by retained readers.
- Life panel projections: `deriveDailyFinanceTotals`, `deriveDailyReceiptSummaries`, `deriveItemLifecycleCounts`, `deriveRecentLifecycleChanges` (`lifeUtilityContent.ts`).
- Objects stack (`objectMemoryStore`, `ObjectMemory*Page`, canonical item bridge, `item_lifecycle_events`).
- Life Ledger receipts (`diet_receipts`) and the Life 收据 panel + `e2e/life-ledger-phase1b/1c/1d-b` contracts.
- `useCheckInStore` (`lunartide-check-in` v1), `tideclockEngine`, `DailyTideFloatingWindow`, check-in / tidewatch specs.
- `moonDewLedger` as the canonical reward ledger + `moonDewEngine.ts` rules + `getMoonDewProgression.ts`.
- Exchange: `CurrencyExchange.tsx`, `useExchangeRateStore.ts`, `exchangeRateProvider.ts`, `exchange.css`; exchange specs are retargeted, never deleted.
- Daily Settlement (`lunartide-calendar-daily-settlements-v1`) — frozen, unrelated.
- Calendar rails / tokens / diffused-glass work (frozen).

---

## 7. Migration list

| From (current) | To (target) | Data movement |
|---|---|---|
| Moon Dew panels at `/ledger?tab=moon_dew` | Home check-in system | **none** — presentation rehome; `moonDewLedger` stays the single ledger |
| Moon Dew `checkInStreak` (legacy `tideCheckIn.currentStreak`) | `useCheckInStore` perfect streak | none — repoint the selector |
| Legacy daily grant (`checkInToday`, 10–15, key `checkin:<date>`) | live grant (`clockIn`, 1–3, key `checkin:<date>:clock_in`) | remove/gate the legacy writer; align rules copy and amounts |
| Exchange tab `/ledger?tab=exchange` | standalone Life utility 匯率換算 with its own route | none — store/provider untouched; add target-pair persistence |
| Life entry 生命周期 (sibling) | internal view inside 物品檔案 (deep-link compatible) | none |
| Life entry 潮汐账本 | retire entry; finance data untouched | decision in §12-1 |
| Life 收据 link `/life-ledger?section=diet` | `/calendar?view=life&sub=receipts` | none |
| Nav modules `ledger` / `lifeLedger` / `objects` | `exchange` (new) + `objects` + Calendar-only Life surface | `modulePreferences` remap (`'ledger'` must keep resolving) + registry update + version bump |
| Legacy `tideCheckIn` fields (`checkIns`, `currentStreak`, `longestStreak`, `pointLedger`, `makeupTickets`, `penaltyEnabled`, prompt fields) | retire after one release of verification | archive-then-strip (MoonDiet `retiredDietKeys` precedent) |

---

## 8. Target IA (recommended)

```
Calendar
└─ Life Utility (rail 生活)
   ├─ 物品檔案        ← /objects (+ internal view: 物品 | 生命週期)
   ├─ 匯率換算        ← standalone route (extracted from Tide Ledger)
   └─ 收據            ← canonical Life Ledger receipts (unchanged)

Home
└─ Check-in System  (今日簽到 · streak · reward / deduction · achievements · rules)
   └─ reward currency = 月露 (canonical `moonDewLedger`, unchanged)

Tide Ledger  = RETIRED
Cashflow UI  = RETIRED   (finance entries stay canonical; chat ingestion + Life finance projection preserved)
Daily Settlement 票根 = unchanged (Calendar, frozen)
```

**Open product decisions (needed before Phase E — not this round):**

1. **Finance read/edit surface.** After the money UI retires, expense/income entries remain canonical and are still written by chat. Options: (a) retire the read surface too, (b) keep a read-only 花銷 summary inside the Life utility, (c) keep a minimal transactions editor. Recommendation: (b) by reusing the existing read-only `LedgerContent` projection, which needs no ledger page.
2. **Cashflow user-data retention.** `subscriptions`, `budgets`, `accounts`, `paymentSources` are user data. Recommendation: archive for one release (`retired_cashflow_v1`), verify, then strip in `normalizeStore` — never drop in the same release that removes the UI.

---

## 9. Naming options

**System name and reward-currency name must not be the same ambiguous word.**

| Role | Candidates | Recommendation |
|---|---|---|
| **System** (check-in + streak + rewards + rules) | 月潮簽到 · 月相簽到 · 月印 · 潮印 | **月潮簽到** — explicit, matches existing 月潮 / MoonTide vocabulary, does not collide with the currency name. (月印 is short and Rune-ish but reads like a token/currency.) |
| **Reward currency** | 月露 (keep) · 月印 · 潮印 · 露珠 | **月露 (keep)** — already canonical in labels (月露餘額, 月露 +1) and in `moonDew*` identifiers; zero data risk |

Engineering note: renaming the **system label** never renames identifiers or storage keys — `moonDew*`, `lunartide_data.moonDewLedger`, `lunartide-check-in` stay unchanged. Only presentation strings change (i18n + component titles).

---

## 10. Migration sequence (safe order)

| Phase | Scope | Why this position |
|---|---|---|
| **A. Ownership closure & dead-surface fencing** | Freeze the two check-in owners; dev-warn/guard the dead writers (`checkInToday`, `addTidePoints`, `spendTidePoints`, `grantPlayroomMoonDew`); retire the already-dead surfaces (`LifeLedgerPage`, `Subscriptions`, `LedgerFloatingWindow` + `useLedgerWindowStore`, `CalendarCrossAppSummary` + adapters) into `artifacts/retired/`; fix the dead receipts link; **A2: streak split-brain reconciliation** (repoint Moon Dew progression to `useCheckInStore`; align the 1–3 / 10–15 / “+10” policy) | A2 is a correctness fix (wrong streak on screen + latent double-grant). It must land **before** any Moon Dew presentation move, otherwise the rehome would cement the wrong source of truth |
| **B. Cashflow retirement** | Retire the money-segment UI (overview / transactions / budget / subscriptions / settings + orphan `Subscriptions.tsx`), keep finance entries + chat ingestion + Life finance projection; handle cashflow user data per §12-2 | Independent of exchange/moon-dew; shrinks the ledger page to two segments |
| **C. Exchange extraction** | New standalone route + registry entry + Life utility entry 匯率換算; lift `CurrencyExchange` + `useExchangeRateStore` + provider + CSS; fix UX (persist the pair, validate defaults against the rate-supported set, never land on an unsupported pair, surface stale/error states); retarget exchange specs | Must precede E: the Life 匯率換算 entry cannot exist before the standalone route does |
| **D. Moon Dew rehome** | Move the MoonDew* presentation under the Home check-in system (single live surface); retire `/ledger?tab=moon_dew`; keep `moonDewLedger` canonical | Depends on A2 (streak) and benefits from B shrinking the page |
| **E. Life utility IA cleanup** | Entries become 物品檔案 (with internal view) / 匯率換算 / 收據; retire the 潮汐账本 entry per §12-1; registry + `modulePreferences` + routes updated; retire the `/ledger` shell | Last IA move; requires C and D so no feature loses its home |
| **F. Naming + presentation** | Apply the system/currency naming decision to labels only (no identifiers/keys); i18n sweep | Cosmetic once the IA is stable |
| **G. Diffused glass presentation** | Apply the Calendar diffused-glass language to the new Life entries and Home check-in surfaces | Presentation last, on a frozen IA |

Deviations from the expected order, and why:
1. The **streak reconciliation is pulled forward into A (as A2)** because it is a data-correctness defect, not cosmetics.
2. **Exchange (C) must precede the Life-IA cleanup (E)** because the Life 匯率換算 entry needs the standalone route first.
3. **Cashflow (B) precedes D/E** so the ledger page shrinks before the remaining features are re-homed.

---

## 11. Test impact

| Suite | Impact |
|---|---|
| `e2e/tide-ledger-phase2.spec.ts` | money/Cashflow seeds + tabs retire with Phase B; its exchange assertions are already stale (expects `.ex-panel`, `…_v1` keys) → rewrite at C or retire |
| `e2e/tide-ledger-exchange.spec.ts`, `e2e/tide-ledger-exchange-hotfix-2.7.2.spec.ts` | every test navigates `/ledger?tab=exchange` → retarget to the new route at C |
| `e2e/calendar-life-utilities-phase2b3.spec.ts` | asserts 換匯 href `/ledger?tab=exchange` (`:65`) and ledger deep links → update at C/E |
| `e2e/calendar-phase3a-utility-rail.spec.ts:29` | snapshots `lunartide_exchange_rates_v2` — keep the key name stable |
| `e2e/calendar-life-tools-phase2b2.spec.ts` | four sub-tool triggers → three entries after E |
| `e2e/life-ledger-phase1b/1c/1d-b.spec.ts` | keep canonical read/redirect contracts; revisit the 收据 panel and `/objects`, `/ledger` reachability assertions when `/ledger` retires |
| check-in / tidewatch suites (`home-daily-checkin-phase1/2b`, `home-checkin-floating-panel`, `home-presence-checkin-polish`, `tidewatch-*`, `tideclock-phase1`) | untouched by A/B/C; touched by D (single live surface, preserve every test id) |
| unit: `tideclock.test.ts`, Moon Dew progression tests, `useQuestStore.test.ts`, `calendarTodoCompletion.test.ts` | streak/grant reconciliation in A2 updates expectations |
| unit: `canonicalFinanceStore.test.ts`, `mutations.test.ts`, `calendarLifeUtilityProjection.test.ts`, `settingsCompanionRemoval.test.ts:45` | finance/receipt tests stay green; the subscription assertion is removed with Phase B |
| registry/prefs: `appModuleRegistry.test.ts`, `phase1c.test.ts`, `modulePreferences` remap tests | updated at E (+ prefs version bump) |
| Frozen contracts to keep green | Calendar (todo / settlement / lower-content / glass), Home phases, Life Ledger baseline, MoonDiet retirement, sidebar / topbar — each phase must re-run its focused set on Chromium + WebKit |

---

## 12. Risks / blockers

1. **Frozen subsystems overlap the target.** Home Daily Check-in (Phase 1 / 2B) and Home Widget System (2B) are frozen; the Moon Dew rehome (D) touches check-in presentation → requires an explicit reopen decision per the freeze document, not a silent edit.
2. **Data-retention decision** (§8-2). Retiring cashflow user data must follow the MoonDiet precedent: archive for one release (`retired_cashflow_v1`), verify, then strip in `normalizeStore`.
3. **Double-grant / split-brain (A2).** Until reconciled, the Moon Dew card shows the legacy streak and the legacy writer can mint a second daily grant under a different idempotency key.
4. **Three-way amount mismatch** (1–3 live / 10–15 legacy / “+10” rules copy) — a product decision, not just code.
5. **`/ledger` deep links** exist in the Life panel, dock/usage maps, module preferences and two specs; retiring the route without a compatibility redirect will strand them (recommend `/ledger → /calendar?view=life` plus `/ledger?tab=exchange → new exchange route`).
6. **Name collision risk:** `ledger` in this repo means three different things (Tide Ledger UI, Life Ledger canonical store, Tide-Rail ledgers). Plan language must always qualify which one.
7. **Existing test/code drift** to clean during A/B rather than opportunistically: stale exchange assertions inside `tide-ledger-phase2`, dead `LedgerFloatingWindow` / `useLedgerWindowStore`, unwritten `CATALOG_STORE_KEY`, `/subscriptions` redirect that lands on the wrong view.
8. **Orphaned Home check-in components** read the same store; consolidating to one live surface is behavior-neutral but must preserve every `data-testid` used by the check-in suites.

---

## Closure of this round

- This document is the only artifact produced. No production file, persistence key, route, label, or style was changed.
- Implementation of Phases A–G requires a separate, explicitly authorised round per phase.

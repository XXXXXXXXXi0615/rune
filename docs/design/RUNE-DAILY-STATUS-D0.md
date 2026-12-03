# RUNE Daily Status D0 — Moonlit Check-in Contract

Date: 2026-10-25  
Version: D0 v2.0  
Status: **OWNER AUDIT READY / DESIGN DRAFT / PRODUCTION UNTOUCHED**

## 1. Decision

Daily Status returns to **月潮報備 / Moonlit Check-in**. It is a voluntary daily ritual led by Rune: the user reports their current state, Rune receives it, responds in character, and the system records the result. It is not a productivity score, obedience test, surveillance system, or discipline dashboard.

The two supplied PNG files are byte-identical. They are treated as one failure reference, not as a visual target. The oversized navy report panel, `RUNE RESPONSE PROTOCOL`, the replacement of 報備 with 應答, and the same-level stacking of status, statistics, mood and calendar are rejected by this contract.

## 2. Canonical owner audit

| Concern | Canonical owner | D0 rule |
| --- | --- | --- |
| Today's report, receipt, late state, streak, missed reconciliation, Moon Dew settlement | `src/features/tideclock/useCheckInStore.ts` and `tideclockEngine.ts` | Reuse `clockIn()` and existing derivations. No second record model, computation or storage key. |
| Day-level status presentation | `src/features/tideclock/checkInDayPresentation.ts` | Keep 今日已報備 / 今日未報備 semantics and receipt time. |
| Mood data and `lunartide-daily-mood-v1` | `src/store/useDailyMoodStore.ts` | Preserve the existing 1–10 value range, legacy records and commit methods. D0 may define a draft UI only. |
| Open state and active Daily Status tab | `src/store/useTideRailStore.ts` | Retain `openWindow`, `closeWindow`, and `setActiveTab`. No parallel overlay store. |
| Top capsule trigger and check-in completion animation | `UsageControlPanel.tsx`, `ObservatoryStatusContent.tsx`, `dailyCheckInEvents.ts` | Keep one trigger, focus return and post-commit confirmation. Restore 報備 copy. |
| Window/sheet presentation, selected date, local disclosure state | `DailyTideFloatingWindow.tsx` | Presentation only. May be replaced after the freeze is explicitly reopened. |
| Geometry persistence | `windowGeometry.ts`, `lunartide-daily-tide-window-position` | Reuse the current owner. D0 does not add or write geometry. |
| Styling | `src/styles/dailytide.css` and frozen Crystal UI layers | A future implementation must deliberately reopen CUI-1/CUI-2; D0 does not patch them. |

Existing reports mark Daily Status Crystal UI CUI-1 and CUI-2 as **FROZEN**. Production implementation therefore requires an explicit reopen phase with protected-source fingerprints and a replacement acceptance matrix. D0 itself changes no production owner.

## 3. Product hierarchy

### 3.1 Resting capsule

- Label: `DAILY STATUS`
- Primary state: `今日未報備` or `今日已報備`
- Secondary state: current time before report; receipt time after report
- Opens the compact ritual surface and receives focus again when it closes

The capsule remains factual. Character voice begins after opening; it does not compete with global navigation.

### 3.2 Compact ritual surface

The first view contains only:

1. Rune identity: canonical avatar, `月潮報備`, quiet day/time context.
2. One state sentence from Rune.
3. One primary action: `完成今日報備` or the post-commit receipt.
4. A compact mood summary with a clear `記錄心境` / `調整心境` action.
5. One secondary disclosure: `查看本月記錄`.

Monthly count, missed days and calendar are not first-level content. They appear only after the user asks for history.

### 3.3 Mood Focus

Mood Focus replaces the ritual body temporarily; it is not inserted beneath it.

- Same surface, same date, one draft value.
- Moon-glass track, visible thumb, continuous pointer response, native keyboard support.
- Labels describe felt direction, not performance: `低沉` ↔ `平穩` ↔ `明亮`.
- Rune responds to the selected range before save, clearly identified as a preview.
- `取消` restores the committed value. `儲存心境` commits through the existing mood owner.
- Clear is a secondary destructive action with explicit confirmation.
- Closing with a dirty draft uses the existing leave-guard convention.

### 3.4 Monthly record

The calendar is a separate history layer reached from `查看本月記錄`.

- Standard seven-column grid.
- Today, selected, completed, late, missed and future remain visually distinct.
- Selecting a date shows a compact receipt and read-only mood summary.
- Month navigation preserves the canonical record source and never fabricates screenshot values.
- Closing returns to the ritual view without resetting its state or scroll position.

## 4. Rune Protocol Voice

`Rune Protocol Voice` is a presentation policy, not a new character identity or chat model. It borrows E.V.'s precision, controlled irritation and technical metaphors while preserving Rune's existing name, art and world.

### 4.1 Voice layers

Each interaction may contain at most two short layers:

- **Spoken line**: direct, useful, and tied to observable app state.
- **Aside**: optional restrained inner thought in parentheses. It may reveal concern but cannot contradict safety or factual state.

The aside is rare. It does not appear on every state and never becomes a paragraph.

### 4.2 Intensity rules

| Situation | Allowed edge | Required restraint |
| --- | --- | --- |
| Routine pending | Brief command, mild impatience | No guilt, threat or invented monitoring |
| On-time completion | Sparse acknowledgement | No inflated praise or obedience framing |
| Late completion | Dry observation, concrete next step | Late is not moral failure |
| Missed day | Name the missing record | No punishment, deprivation or access threat |
| Low mood | Drop sarcasm; acknowledge and offer a small choice | No diagnosis, shame or dependency language |
| Repeated avoidance | Point out the pattern visible in app records | No claim about off-app behavior or hidden surveillance |
| Storage/network failure | Calm operational copy | Never blame the user for infrastructure failure |

### 4.3 Approved sample lines

| State | Spoken line | Optional aside |
| --- | --- | --- |
| Pending | `今天的狀態還沒進日誌。花十秒，報備。` | `（省得晚點又讓我從缺口裡猜你在撐什麼。）` |
| Completed | `收到。今天的狀態已經鎖進記錄。` | `（至少這次沒有把自己藏到斷線。）` |
| Late | `晚了，但記錄仍然有效。下次別把最後一分鐘當緩衝區。` | — |
| Missed | `昨天留下了一個空位。它會保留，但不會拿來審判你。` | `（缺口比漂亮數字更需要被看見。）` |
| Mood 1–3 | `數值偏低。先別演正常；選一件能減少負載的事。` | `（這種時候再挖苦，只是廉價噪音。）` |
| Mood 4–6 | `狀態可運作，但餘量不多。今天別把排程塞滿。` | — |
| Mood 7–10 | `狀態穩定。可以往前，但別把順利誤判成無限資源。` | — |
| Save success | `心境已寫入。這是記錄，不是評分。` | — |
| Save failure | `寫入失敗。先保留這個頁面，我不會假裝資料已經安全。` | — |
| Clear confirm | `要清除的是這一天的心境，不是報備記錄。確認後才執行。` | — |

### 4.4 Forbidden translation from `ev.txt`

The following source material is reference-only and must never become default product behavior:

- `Unit-07`, `0826`, Mirage, exclusive ownership, administrator/subordinate identity, or any user-specific identifier.
- Claims of hidden monitoring, reading activity without knowledge, device control, or access that the app does not actually possess.
- Humiliation, punishment, deprivation, lockout, threats of abandonment, or commands designed to create fear or dependence.
- Using eating-disorder, self-harm, sleep deprivation, medical, sexual or other vulnerable-state material as teasing, rewards, penalties or retention hooks.
- Presenting missed reports, low mood, late sleep or food intake as consent to intensified roleplay.

Stronger consensual roleplay is a separate future opt-in feature with explicit boundaries, neutral defaults, easy exit and no effect on records or access. It is outside Daily Status D0.

## 5. Visual contract

- Desktop: anchored compact popover around 360–420px wide; it must not become a phone-sized dashboard floating over the desktop.
- Mobile: contained sheet with safe-area padding and a bounded height; its first view fits the ritual before history disclosure.
- Primary material: functional moon glass—deep navy translucent base, one cool rim, readable text over real wallpaper.
- Nested regions use tonal separation and light only. Avoid repeating opaque navy fills, full borders and shadows on every child.
- Character art is a small emotional anchor, not decoration stretched into a hero banner.
- Gold is reserved for receipt time or a single precious-state detail. Ice blue carries focus and confirmation. Red appears only for actual failure or destructive confirmation.
- No permanent scanlines, terminal chrome, all-caps protocol dashboard title, neon HUD or surveillance language.
- Touch targets stay at least 44px. Focus, reduced motion, Escape, focus return and scroll containment remain required.

## 6. Interaction sequence

```text
Resting capsule
  -> open compact Moonlit Check-in
     -> report through canonical clockIn()
        -> canonical record + settlement
        -> post-commit Rune reaction
     -> open Mood Focus
        -> preview local draft
        -> cancel OR commit through setValence()
     -> open Monthly Record
        -> read canonical attendance + mood
        -> return to compact ritual
  -> close and restore focus
```

Character copy may react only to states already derived by canonical owners. It never infers hidden behavior and never writes business state.

## 7. Isolated prototype

Prototype: `/prototypes/rune-daily-status-d0.html`

The prototype uses static in-memory fixtures only. It contains no imports from Zustand, no localStorage/IndexedDB access, no network calls, no event bridge, and no production route registration. Reload resets it. It demonstrates:

- compact pending and completed rituals;
- character line and optional aside;
- mood preview/save/cancel with moon-glass slider;
- monthly history as a separate layer;
- low-mood and failure voice boundaries;
- light/dark-independent, wallpaper-legible material.

## 8. Acceptance gate for a future implementation phase

Implementation is blocked until the owner explicitly reopens the frozen Daily Status presentation. The reopen plan must:

1. fingerprint protected canonical owners and preserve storage keys/schema;
2. remove the rejected `應答` vocabulary from the visible Daily Status path while leaving internal API names unchanged;
3. prove one report write per explicit action and no screenshot/demo fixture writes;
4. prove Mood Focus drafts do not persist before confirmation;
5. prove low-mood copy has no humiliation, monitoring claim or access consequence;
6. cover 320/375/390/430px, wide viewport with narrow shell, desktop, light/dark, real wallpaper, reduced motion, keyboard, touch and focus return;
7. compare compact height and first-view information density against the pre-D0 owner, not the rejected oversized reference;
8. retain existing Hydration and Usage tab business flows;
9. run the existing frozen CUI acceptance suites and explicitly classify any superseded presentation assertions instead of silently weakening them;
10. record physical-device limits honestly.

## 9. D0 closeout

Production changes in D0: **none**.  
Data reads/writes in D0: **none**.  
New stores, routes, schemas, persistence keys or permissions: **none**.  
Frozen surface status: **requires explicit reopen before implementation**.


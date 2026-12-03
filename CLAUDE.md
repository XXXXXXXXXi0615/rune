# Lunartide Agent Entry

STOP.

Before making ANY changes:

1. Read PROJECT_CONTEXT.md
2. Read DESIGN.md
3. Read AGENT_RULES.md
4. Read ARCHITECTURE.md

Do not modify files before reading them.

## Project Overview

Lunartide is a React + TypeScript + Vite application.

Key systems:

* Home Dashboard
* Chat
* Memory
* MoonRead
* Music
* Settings
* Pet System

## Required Inspection

After reading project documents:

* inspect routes
* inspect App.tsx
* inspect import graph
* inspect Zustand stores
* inspect package.json
* inspect active drawers
* inspect active modals

## Before Deleting Any File

Must verify:

* no direct imports
* no route references
* no dynamic imports
* no store references
* no lazy loaded references
* build passes after deletion

## Forbidden Changes

Unless explicitly requested:

* Do not modify store schema
* Do not rename routes
* Do not remove user data
* Do not delete MoonRead
* Do not delete PetAppearancePage
* Do not delete active pages
* Do not delete active stores
* Do not remove AI providers

## Build Verification

Before completion:

npm run build

If build fails:

* stop
* fix build
* rebuild

Do not report completion until build succeeds.

## Required Report Format

1. Modified files
2. Reason
3. Build result
4. Remaining issues
5. Risks (if any)

## Project Principle

Prefer:

* stability
* maintainability
* small safe changes

Avoid:

* large refactors
* unnecessary rewrites
* deleting files without verification

## Attribution

Fishing engine API design and local playroom integration are inspired by:

`tutusagi/ai-fishing-game` (MIT License)

Phase 1 uses an API contract and an original local mock fallback; it does not copy or execute the Python engine in the browser.

## Phase Anchored Summary

### ✅ Done
- **Phase 5.5 — Memory Intelligence** (LunartideMemoryPage.tsx): Related Memories scoring engine, Timeline View toggle, Memory Stats grid, Memory Review modal, AI Summary section.
- **Phase 6 — Life Graph** (LunartideMemoryPage.tsx): Mode tabs (知識庫/生活圖譜), unified 10-source timeline, cross-module correlations, dot-line visual.
- **Phase 6.5 — Life Insights Engine**: `lifeInsightEngine.ts` 8-rule engine, `LifeInsightsCard.tsx` home dashboard widget, per-day localStorage caching, swappable AI design.
- **Todo Ticket System 2.0** (TodoPage.tsx): Today stats card (completed/uncompleted/rate), weekly heatmap bars, today's suggestion (sleep+todos+overdue), recent 3 completed tickets, upgraded empty state with historical stats.
- **Phase 7 — MoonDiet System**: `MealEntry` type + `useAppStore` CRUD actions, `/diet` route, MoonDietPage with SleepCenter-style glass-card dashboard (intake ring chart, nutrition bars, calorie step chart, 7-day trend, MealPass ticket cards, diet insights), photo upload with compression, home DietSummaryWidget, Life Graph integration (diet entries in timeline + diet→mood/sleep/period correlations), 4 Life Insights diet rules (high calorie, high carb, low protein, low water).
- **LUNARIS Playroom / 潮汐釣場**: `/playroom` + `/playroom/fishing` routes, Playroom hub + FishingGamePage, mock fallback engine (`fishingClient.ts`), Zustand persist (`usePlayroomStore`), user/lunaris/coop modes, auto-fishing timer, fishingLog (200 max), fishingCollection with rarity filter, clear log with confirm. Python `ai-fishing-game` engine not yet wired; Phase 2 backend bridge pending. Mock fishing table: 6 species (silver-minnow, moon-carp, glass-shrimp, tide-ray, star-eel, blue-moon-whale).

### ⏳ In Progress
- *(none)*

### 🚫 Blocked
- *(none)*

### 🔮 Future
- **TideActionOrb** (`TideActionOrb.tsx` / `TideActionOrb.css`): Phase 1 component created (Liquid Glass orb + glass popover + route action labels). Currently **removed from MobileDock** — waiting for real action handlers to be wired before re-enabling. 恢复时在 `MobileDock.tsx` 的 `TABS.map()` 中间插入 `<TideActionOrb />`。

---

## ⚠ Build Backlog

### 恢復 CSS minify（lightningcss @keyframes 解析問題）

**狀態：** 🟡 workaround

**Workaround:**
```ts
// vite.config.ts
build: {
  cssMinify: false
}
```

**原因：**
lightningcss 在 CSS minify 階段對 `@keyframes record-spin`（`src/components/layout/MiniPlayer.css`）報 `Unknown at rule: @keyframes`，疑似 bundle 後 `@keyframes` 出現在不合預期位置。

**後續修復方向：**
1. 定位哪個 CSS 檔或上游 block 導致 lightningcss 解析失敗（檢查 `@media`、nesting、comment、未閉合 block）
2. 嘗試升級或降級 vite / lightningcss
3. 修復後移除 `cssMinify: false`
4. `npm run build` + `tsc --noEmit` 均 0 errors

---

### ResizableEditorWindow cleanup（移除 `setProperty('important')` workaround）

**狀態：** 🟡 workaround

**Workaround：**
`src/components/ui/ResizableEditorWindow.tsx` 使用 `el.style.setProperty('width', '520px', 'important')` 直接 DOM 操作，繞過 CSS cascade 對 React inline style 的覆蓋。

**原因：**
`.rew-window` 的 React inline style（`width: 520px`）被未知 CSS 規則覆蓋，導致窗口橫向鋪滿 viewport。已有 CSS defensive positioning（`right: auto; bottom: auto;`）仍無法阻止。根部 CSS cascade 在 `createPortal` 到 `document.body` 後產生非預期覆蓋。

**後續修復方向：**
1. 用 DevTools computed styles 追蹤：哪條 CSS 規則把 `.rew-window` 的 `width` 從 `520px` 撐成 `auto` 或 `100%`。
2. 定位後移除衝突規則（或提升 `.rew-window` 選擇器優先級）。
3. 把 `applyFrame()` / `clearFrame()` 移除，改回 React state-driven rect：
   - `useState({ x, y, width, height })`
   - inline `style={{ left, top, width, height }}`
4. 確認 desktop（viewport > 640px）不被 `@media (max-width: 640px)` mobile fallback 誤套。
5. 確認 Add Item window 仍為 520px draggable / resizable floating window。
6. `npm run build` + `tsc --noEmit` 均 0 errors。

**相關檔案：**
- `src/components/ui/ResizableEditorWindow.tsx` — `applyFrame()`、`clearFrame()`、`computeInitFrame()`
- `src/components/ui/ResizableEditorWindow.css` — `.rew-window` desktop/mobile rules
- `src/styles/global.css` — `body` flex layout 可能影響 portal children
- `src/styles/desktop.css` — media queries 可能誤觸發
- `src/pages/ObjectMemoryPage.css` — `@media (max-width: 640px)` 與 ResizableEditorWindow 的 mobile rule 重疊

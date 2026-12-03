# Rune Stash Phase 2C — Mobile Presentation Closure Freeze

Status: **FROZEN**<br>
Effective: **2026-09-30**<br>
Surface: `/stash` (`RuneStashPage.tsx` presentation + `RuneStashPage.css`)<br>
Phase: mobile presentation closure (presentation only)

## 1. Why this phase existed

`#app` is a **430px phone frame at every browser width** (430 at <768px, 560 at 768–1023px, and still
430 at ≥1024px because the desktop override referenced a `desktop.css` that does not exist). Rune
Stash therefore always renders in a ≤430px column — but its header, search, category rail and empty
state were partly driven by *browser-width* media queries. At 1440×900 the page consequently showed a
**48px wordmark and an 85px `＋ 新增` pill inside a 390px column**, and the empty state was a 278px
dashed CMS-style card.

## 2. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Header / search / rail / empty presentation | `src/pages/RuneStashPage.css` (Phase 2C block at the end) | **changed by this phase** |
| Page markup | `src/pages/RuneStashPage.tsx` | **UNTOUCHED** |
| Stash data + schema | `src/features/stash/useRuneStashStore.ts` (`lunartide-rune-stash-v1` v1) | **UNTOUCHED** |
| Color Lab / Color Collection | `src/components/stash/ColorLab.tsx`, `ColorCollectionBoard.tsx`, `ColorWheel.tsx` | **UNTOUCHED** |
| Chat Theme bridge | `src/features/stash/chatThemeDraftBridge.ts` + `/chat/theme-studio` | **UNTOUCHED** |
| Companion | `CompanionPetHost` / `PetSafeRegionResolver` | **UNTOUCHED** |
| Daily Status | `DailyTideFloatingWindow` / usage surface | **UNTOUCHED** |
| Cursor category / cursor runtime | — | **UNTOUCHED** |

No new store, no new material type, no migration, no new persistence key, no illustration dependency.

## 3. Frozen presentation contract

**Header compact**
- `.stash-header` — `display:block`, `margin-bottom:12px`, and `padding:0` (overrides the global
  `header { padding: 44px 22px 14px }` rule from `global.css`).
- Wordmark `h1` — `font-size: clamp(22px, 6vw, 26px)`, `line-height 1.05`, margins `4px 0`.
- Eyebrow — 9px, `letter-spacing .2em`, `--text-3`, weight 600, `opacity .85`.
- Subtitle `p` — 13px, `--text-3`.
- Primary action `.stash-add` — 44×44 pill, icon-only (`b` hidden), accent background, `flex:none`.
- Secondary `.stash-import` — `min-height:36px`, 11px.
- Result: header footprint **138px → 75px** at 390, **155px → 75px** at 1440.

**Search compact**
- `.stash-toolbar` — `margin-top:12px`, always a column.
- `.stash-search` — `min-height:48px`, `padding:0 14px` (inside the requested 48–52px band).
- Behaviour and the `useState` search owner are unchanged.

**Category rail**
- One horizontal scrolling row: `overflow-x:auto`, `flex:none` chips, `padding:12px 0 6px`, `gap:6px`.
- Chip `min-height:44px` (≥44px touch target), `padding:0 14px`, 13px.
- Selected chip keeps the existing pill treatment (accent-mixed background + border).
- Never wraps (`rows === 1`) and never breaks the page: extra categories scroll inside the rail, so
  `document.scrollWidth - clientWidth` stays ≤ 0.

**Empty state compact**
- `.stash-empty` — `margin:20px auto 16px`, `padding:18px 20px`, `width:min(340px,100%)`,
  `border-radius:16px`, and a **thin solid hairline** instead of the dashed CMS border.
- Icon 22px, `h2` 14px, `p` 12px, CTA `min-height:44px` / 12px.
- Keeps exactly: `素材庫還是空的` · the explanation · `新增第一筆素材`.
- Result: **278px → 170px (−38.8%)** at 390; the block starts 125px higher.

**Bottom dock / safe-area**
- `.stash-page` — `padding-top:14px`, `padding-bottom: calc(124px + env(safe-area-inset-bottom))`
  (≥ the 96px dock reservation), so the empty state never overlaps `.mobile-tab-bar` and the scroll
  end keeps safe padding.

**CLAWD**
- The existing CLAWD / Rune empty-state decoration is untouched; no artwork was replaced and no new
  illustration was added. The companion replacement remains a separate, unfinished effort.

## 4. Explicitly NOT done (frozen out of scope)

No cursor category work, no cursor runtime work, no Stash schema change, no new material type, no new
store, no Color Lab change, no Chat Theme change, no Companion change, no Daily Status change.

## Named scoped reopen — STASH IA3 / 2026-10-30

Owner explicitly accepts IA1A B as the information-architecture and Moon Glass direction and authorizes **parent Presentation integration only**. This is **not final Production visual acceptance or a new Freeze**.

Production whitelist: `src/pages/RuneStashPage.tsx`, `src/pages/RuneStashPage.css` only. The previous single horizontal category rail is replaced by two primary entries, **素材庫 / 創作工坊**, and a readable 2×2 index of **顏文字 / 指針 / Prompt / 聊天外觀** within the existing app canvas. Existing `/stash`, `/stash?studio=chat`, legacy studio redirect, hidden color compatibility workspace and palette bridge remain supported. Primary navigation state is component-memory only; no new route, key, store or schema.

This named exception supersedes only the parent rail/container/entry geometry and local material requirements. Existing touch-target, no-overflow, readable text, keyboard/focus, safe-area/Dock clearance, unsaved-draft and data-compatibility obligations remain mandatory. Prompt details/editor, Cursor and Chat Theme internals, global Theme/Wallpaper/Dock/Top Bar and all persistence owners remain closed. Primary navigation and tool entry must use canonical Prompt `requestLeave` before unmounting a dirty editor. Avoid filtered fixed-modal ancestors and duplicate workbench instances.

Verification association:
- New production presentation spec: `e2e/stash-hub-presentation.spec.ts`.
- `e2e/rune-stash-phase2c-mobile-closure.spec.ts`: only superseded navigation assertions are amended; older unrelated menu/search/empty assertions and their failures remain documented rather than weakened.
- Isolated baseline bytes, phase gates, browser results, screenshots, remaining failures and recovery manifest: `/Users/shidaoxiang/Documents/Stash-IA3-20261030/`.
- First navigation gate exposed a dirty-Prompt tool-entry teardown defect; fixed in the parent. Navigation gate then passed 12/12 Chrome/WebKit. Final presentation matrix passed 78/78, including corrected grid-spacer geometry. These results do not imply all legacy regression suites pass; consult the final evidence report for actual PASS/FAIL/SKIP and test limitations.

Owner must still review actual Production light/dark wallpaper readability, density and editor entry/return behavior. No IA2/IA4, keyboard/avatar/pet integration or expansion of this authorization is implied. Recover only the scoped files from the byte-for-byte pre-IA3 snapshot after checking current hashes; do not reset Git, rewrite data or replace other Agent work.

## Named scoped amendment — STASH IA3.1 / 2026-10-31

Owner explicitly approves **Navigation-Only Hub & Hero Softening**. This extends only the existing parent Presentation exception: `/stash` initially shows 素材庫 / 創作工坊 navigation; the four existing category entries open separate parent content views with 返回素材庫. Search, filters, lists and add actions belong to the relevant content view, not the Hub. Workshop cards launch only the existing tools.

Production remains limited to `src/pages/RuneStashPage.tsx` and `src/pages/RuneStashPage.css`. Header retains Rune Stash, text scaling and a fixed subtitle; replace the bordered/shadowed panel with a soft local gradient scrim, without filtered ancestors of fixed editors or any global Theme/Wallpaper/Top Bar changes.

Optional `stashHubView` metadata is owned solely by the parent in existing Router history state; keep `/stash`, query/hash, unrelated state, `/stash?studio=chat`, legacy redirect and color/seed/mapping compatibility. No new route or Storage key. Restore view scroll and entry focus on return/Back/Forward. The local POP observer only snapshots scroll; it cannot block navigation or replace the existing canonical Prompt guard.

All departures from mounted Prompt content use the original `requestLeave`. On explicit confirmation, tear down the old Prompt tree before executing the pending navigation/tool action, avoiding duplicate route-guard confirmation. Cancel must retain unsaved bytes. Browser Back remains protected by the original editor guard. No Prompt, Cursor, Chat Theme, asset or persistence Owner is reopened.

Acceptance: `e2e/stash-hub-presentation.spec.ts`; isolated evidence, original bytes, hashes, historical failures and recovery instructions at `/Users/shidaoxiang/Documents/Stash-IA31-20261031/REVIEW.md`. Navigation-first gate 18/18; final Chrome/WebKit delivery 90/90. These are engineering results, not Owner visual acceptance, physical-device/IME verification or a new Freeze. Original protections and historical limitations above remain in force.

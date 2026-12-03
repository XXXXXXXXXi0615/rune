# Moonlit Room Scene v0.1 — Freeze

Status: **FROZEN** (v0.1) · **v0.1.1 dialogue FROZEN 2026-11-15** · **v0.1.2 portrait FROZEN 2026-11-17**<br>
Effective: **2026-11-15 (GMT+8)** · v0.1.2 effective **2026-11-17 (GMT+8)**<br>
Approval: Owner 驗收通過，批准 Freeze；保留現有房間背景、角色互動、Galgame 對話框、Runtime 證據及世界地圖回退能力。<br>
Branch / HEAD: `feature/moonlex-word-folders` / `15d2c85c55e730597052928d4c22e1d4d291ad26`<br>
Working tree: mixed，**原樣保留**（no reset / clean / stash / commit / push / deploy）

本文件是 Moonlit Room v0.1 的凍結契約。凍結的是**目前已被驗收的狀態**，不是一份待辦清單。任何改動 UI、版型、間距、字級、顏色、素材、台詞池、控制項配置或對外 selector 的行為，都必須先滿足 §9 的重開條件。

---

## 1. 凍結範圍（Owner 指定保留）

| # | 保留項目 | 凍結內容 |
|---|---|---|
| 1 | 房間背景 | `moonlit-loft.jpg` 原圖 byte-identical（1500×1049、sha256 `ecc0f46b…`）；相機平移／縮放模型、Rune 正規化錨點 |
| 2 | 角色互動 | Idle / Talking / Headpat 三態、既有 sprite 重用、點擊／鍵盤開啟對話、8px 拖曳閾值 |
| 3 | Galgame 對話框 | 月光玻璃 + `--mr-pearl` fallback、名稱牌、`aria-live` 台詞、三選項、✕ 關閉、Escape 契約 |
| 4 | Runtime 證據 | `docs/reports/evidence/moonlit-room-v01/` 全部截圖、`e2e/moonlit-room-v01.spec.ts`、驗收報告 |
| 5 | 世界地圖回退能力 | `HOME_SCENE_MODE` 單行開關、舊 `RunePixelWorld` 元件／CSS／actor runtime／`rune-world/*` 素材 |

---

## 2. Canonical ownership

| 職責 | Owner | 狀態 |
|---|---|---|
| 場景常數、相機純函式、台詞池與選句 | `src/features/home/moonlitRoom.ts` | FROZEN |
| 場景模式唯一開關 | `src/features/home/homeSceneMode.ts` | FROZEN（`room`） |
| 房間元件／樣式／對話 UI | `src/components/home/MoonlitRoom.tsx`、`.css` | FROZEN |
| 全螢幕 overlay 容器（dialog / ESC / variant） | `src/components/MapOverlay.tsx`、`.css` | FROZEN（v0.1 新增檔） |
| 首頁入口與場景切換接線 | `src/components/home/HomeWidgetStack.tsx` | FROZEN（目前工作樹版本） |
| 房間圖與資產描述 | `public/assets/home/moonlit-room/` | FROZEN，不重壓、不換圖 |
| 角色 sprite | `public/assets/home/rune-world/actors/rune/v0.1/*` | **沿用既有，未修改** |
| 舊世界地圖 | `RunePixelWorld.tsx` / `.css`、`runePixelWorld.ts`、`runeWorldActorRuntime.ts`、`rune-world/{day,night}.png` | **未修改**，回退面 |

**沒有**第二套 Store、沒有新的 persistence key、沒有 schema／migration、沒有 AI provider／Chat／Memory 接線。台詞只存在於元件本地 state，不寫入任何儲存。

---

## 3. 凍結的技術契約

- **相機，不是 `object-fit: cover`**：房間圖永不裁切；`roomFitScale` / `roomBaseScale`（`max(fit, max(vh, ROOM_MIN_SCENE_HEIGHT)/H)`）/ `roomMinScale` / `roomMaxScale = base × 1.9` / `clampRoomCamera` / `zoomRoomCamera` 以游標為焦點不漂移。
- **正規化座標**：`MOONLIT_ROOM_RUNE = { x: .42, feetY: .66, heightRatio: .22 }`；Rune 按鈕與場景共用同一組數字，與視窗、縮放、Dpr 無關。
- **互動**：拖曳／方向鍵平移、＋／− 鍵與滾輪縮放、Enter 開對話、8px 閾值區分點擊、控制項 early-return 清除拖曳旗標、對話面板不覆蓋角色腳部。
- **對話 Escape 契約**：對話層 `preventDefault()` 並關閉對話；`MapOverlay` ESC handler 檢查 `event.defaultPrevented` 後才關整個房間。
- **無障礙／材質降級**：`prefers-reduced-motion` 關閉 `mr-rise` 與手勢動畫、`prefers-reduced-transparency` / `forced-colors` / `@supports not (backdrop-filter)` 使用實色 `rgb(26,32,56)` 且關閉 blur。
- **對外 selector（e2e 契約，不可改）**：`moonlit-room`、`moonlit-room-rune`、`moonlit-room-dialogue`、`moonlit-room-line`、`data-art-state`、`data-mood`、`home-map-entry`、`map-overlay`、`.map-overlay--stage` / `--framed`、`縮小場景` / `放大場景` / `結束對話`。
- **台詞**：`ROOM_LINES` + `pickRoomLine(pool, daySeed + turn, previous)`，同日同輪固定、不連續重複、不持久化。line pool 為本輪新增，**仍待 Owner 文案定稿**；[Rune Voice Contract](../character/RUNE-VOICE-CONTRACT.md) 只批准表達原則，不自動批准任何 line pool。

---

## 4. DO NOT（未經重開不得為之）

- 不改／不刪舊世界地圖元件、CSS、actor runtime、`day.png` / `night.png`；不放棄 `HOME_SCENE_MODE` 單行回退。
- 不重壓、不替換、不重取樣 `moonlit-loft.jpg`；不改 `MOONLIT_ROOM` 尺寸常數。
- 不新建第二個 Store、不新增 persistence key / localStorage / IndexedDB、不改 store schema 或 migration。
- 不改 route 結構、不改 Frozen 模組（Image Editor v1.0、Moments、Chat、Calendar、Dock、Theme/Wallpaper Owner、MoonLex、Music Island、Usage）。
- 不把家具做成可點擊入口、不加尋路／碰撞／二樓。
- 不以 `z-index` / `pointer-events` hack 取代既有 ownership 修法。
- 不刪除或修改 §1 列出的 Runtime 證據與 `e2e/moonlit-room-v01.spec.ts`。

---

## 5. 明確不在本輪（Future candidates，需另開授權）

| 候選需求 | 本輪狀態 | 重開時需要先處理 |
|---|---|---|
| **角色專屬摸頭動畫** | 未做。現況 = wave sprite 6 幀 + CSS 彈跳 + 星形提示 | 需 3–4 幀 672×768 專用素材（被摸→縮肩→別過頭），對齊既有切圖規格，否則錨點與尺寸要重算 |
| **桌面全寬場景** | 未做。1440 仍受 App shell 約 428px 手機欄限制，房間是 396×620 直立舞台 | 需 shell 級全螢幕容器授權，會動到 `AppShell`／全域版型，屬獨立 Phase |
| **自由 AI 對話** | 未做。對話是固定 line pool，零 AI 接線 | 需明確授權 AI provider / Chat / Memory ownership；禁止以本元件另建第二套對話資料契約 |

同屬 v0.2 素材候選（非本輪）：3/4 或側向 idle、坐下／靠沙發 idle。

---

## 6. Runtime 證據與驗證

| 驗證 | 凍結基線 |
|---|---|
| `e2e/moonlit-room-v01.spec.ts` Chromium | 6 passed |
| 同上 WebKit | 6 passed |
| `src/features/home/moonlitRoom.test.ts` | 9 passed |
| `npm run typecheck` | clean |
| `npx vite build --outDir /tmp/<isolated> --emptyOutDir false` | ✓ built（22.32s） |
| 回退能力 probe（雙引擎，本輪新增） | Chromium PASS / WebKit PASS |

驗收報告：`docs/reports/moonlit-room-v01-acceptance.md`。證據圖：`docs/reports/evidence/moonlit-room-v01/`（360/390/430/1440、對話、摸摸頭、首頁入口、Reduced Motion/Transparency、回退世界地圖）。

```bash
npm run typecheck
npx vitest run src/features/home/moonlitRoom.test.ts
npx playwright test e2e/moonlit-room-v01.spec.ts --project=chromium --project=webkit
```

註：本機 `npm run build` 會被 WorkBuddy sandbox 的 `SAFE_DELETE_BULK_CONFIRM_REQUIRED`（清空 `dist/assets` 215 檔 > 50 閾值）擋在 `vite:prepare-out-dir`，**不是編譯失敗**；`tsc -b` 與 `vite build` 隔離輸出目錄皆通過。既有前例見 AGENTS.md 與 Rune Stash Phase 2C 報告。

補充：本輪曾額外啟動全量 `npx vitest run` 作為非必要基線，11m25s 無輸出後終止，**未列為通過、失敗或回歸**；本凍結的 gate 僅為上表四項聚焦驗證。詳 `checkpoint/verification.txt`。

---

## 7. 世界地圖回退能力（FROZEN，已實證）

唯一開關：

```ts
// src/features/home/homeSceneMode.ts
export const HOME_SCENE_MODE: HomeSceneMode = 'room';  // → 'world' 即回退
```

回退後：入口文案 `查看地圖`、overlay `variant='framed'`、渲染既有 `RunePixelWorld`、舊 941×1672 `day.png` / `night.png` 正常載入；房間元件零 DOM。

本輪以 **Vite 模組回應攔截**（只改 HTTP response，不動磁碟任何檔案）在 Chromium / WebKit 各實證一次：`entryText=查看地圖`、`framedOverlay=true`、`stageOverlay=false`、`moonlitRoomCount=0`、`worldCount=1`、`dayNatural=[941,1672]`、`overflowX=0`、console/page errors 0。證據 `rollback-world-390-{chromium,webkit}.png`。

**誠實邊界**：`MapOverlay.tsx` / `.css` 在 HEAD 並不存在，是 v0.1 新增的容器；HEAD 的 `pixel-world` 原本是首頁內嵌 widget。因此 `'world'` 回退的語意是「**再次顯示未修改的舊世界地圖與舊素材**」，不是「byte-identical 回到 HEAD 首頁版型」。舊元件與舊素材本身確實全程未修改。

完整移除房間（非必要）：刪 `MoonlitRoom.tsx/.css`、`moonlitRoom.ts/.test.ts`、`moonlit-room/`、`e2e/moonlit-room-v01.spec.ts`，`HomeWidgetStack` 還原 3 行；`MapOverlay` 三個新 prop 皆有預設值，不影響其他 overlay。無資料庫／schema／持久化變更，回退不影響任何使用者資料。

---

## 8. 已知限制與邊界外發現（如實記錄，本輪未處置）

1. **實體機未測**：僅 Chromium / WebKit + Playwright 指標／觸控／鍵盤；未上真機 Safari 雙指縮放、未驗證實體 Reduced Transparency。
2. **角色視角**：正面 chibi 立於 3/4 俯視房間，v0.1 可接受；側向素材見 §5。
3. **摸摸頭反應**：非專用動畫，見 §5。
4. **pixel-diff**：本輪只做幾何／行為／像素來源斷言，未做視覺 pixel-diff 回歸。
5. **`HomeWidgetStack.tsx` 含邊界外變更**：`git diff` 顯示除了場景接線，一併移除了 `HomePresencePill` import 與 `case 'presence'` 的渲染、`homeWidgets` 過濾新增 `widget.id !== 'presence'`。這不在 Moonlit Room v0.1 需求內，且與數個既有 spec 的失效相關。本輪 **Freeze 不回退、不擴充、不裁定**，原樣保留，留待 Owner 另開任務。
6. **`e2e/tmp-moonlit-probe.spec.ts`** 是診斷用暫存 spec（untracked），會被 Playwright 收集、輸出 `console.log` 並寫 `/tmp/moonlit-*.png`。**非凍結契約、非驗收依據**；本輪不刪除，已原樣歸檔進 checkpoint，清理需另開授權。
7. **台詞**待 Owner 文案定稿（§3）。
8. **證據截圖在 Freeze 複驗時被同名重寫**：`e2e/moonlit-room-v01.spec.ts` 會把截圖寫回 `docs/reports/evidence/moonlit-room-v01/` 原路徑，本輪重跑 12/12 因此於 12:05 重新產生原有 12 張 PNG（同 viewport、同情境、同引擎），**非 11:09 原始 byte**；原始 byte 為 untracked 且從未納入先前檢查點，已無法還原。內容與 §6 的行為／幾何斷言一致，並另加 2 張回退證據（共 14 張）。此為本輪唯一非預期的 artifact 變動，已記入 `verification.txt`。
9. **`AGENTS.md` 是 untracked 指令檔**（不在 HEAD、未被 ignore）；本輪只在其 Frozen Features 表尾追加 1 行註冊，未重排既有列。

---

## 9. Reopen conditions

只有以下情況可重開本凍結，且須 Owner 明確授權並記錄新的驗收基線：

- §5 任一未來候選需求正式立項；
- §8 第 5／6 項的邊界外變更需要處置；
- 發現 P0/P1 runtime 缺陷且無法在不改凍結契約的前提下修復；
- Owner 要求更換房間美術或角色素材。

重開時必須：先讀本文件 → 建立新 checkpoint → 保留 §1 的 Runtime 證據 → 重跑 §6 全部驗證 → 更新本文件狀態，不得靜默覆蓋。

---

## 10. Checkpoint

`docs/reports/checkpoints/moonlit-room-v01-freeze-20261115/`

| 檔案 | 內容 |
|---|---|
| `moonlit-room-v01-source.tar.gz` | 原始碼／樣式／資產／測試／報告／證據圖／本契約／`AGENTS.md` 註冊版，gzip 校驗通過 |
| `MANIFEST.md` | 建立時間、branch/HEAD、逐檔 md5、資產 sha256、壓縮包 md5 |
| `git-status-snapshot.txt` | 凍結當下的工作樹狀態 |
| `verification.txt` | 本輪複驗指令與結果摘要 |

沒有 reset / clean / stash / commit / push / deploy；混合工作樹原樣保留。

---

## 11. v0.1.1 dialogue amendment（2026-11-15，Owner Scoped Visual GO）

Owner 只重開「Galgame 對話框呈現」子範圍。場景、相機、房間背景、角色定位、互動狀態、台詞內容／資料 Owner、世界地圖回退全部不變。

本節**取代** v0.1 對話呈現的舊描述（桌面 ≥720px 左側 52% 窄欄、56/64px 獨立立繪區）：

| 層 | v0.1.1 契約 |
|---|---|
| 位置 | 固定舞台底部；`left/right: 10px`（≤380px 為 8px）、`bottom: 10px`（桌面 14px）、`max-width: 560px`、`margin-inline: auto` |
| 寬度 | 隨場景容器自適應；1440 實測 376/396 = 95%，不再是 52% 左欄 |
| 名牌 | `__head` 在文字區頂部：28px 圓形小頭像（sprite 第 1 幀、`width:400%`）+「Rune」+ 關閉 |
| 立繪區 | **移除**；DOM 不再有 `.moonlit-room__portrait` / `.moonlit-room__body` |
| 台詞 | 橫向段落；`max-height: 6.2em`（≤380px 5.8em）、`overflow-y: auto`、`overflow-wrap: anywhere`；長句在框內捲動，面板不長高 |
| 選項 | 獨立浮動 rail：`position:absolute; right:0; bottom:calc(100% + 8px)`，不佔台詞空間；≤380px 縮 chip（32px / 11.5px）不縮台詞 |
| 材質 | 沿用 `--mr-glass` / `--mr-line` / `--mr-pearl`；rail chip 亦有實色 fallback、reduced transparency、forced-colors |
| 不遮 Rune | 390 長句：rail top 67.7% > Rune feet 66.0%，`overlapRuneDialogue = overlapRuneOptions = 0` |
| 不變 | 四功能（聊聊天／摸摸頭／先看看房間／結束對話）、Escape 契約、Tab/Enter、`aria-live`、關閉後 focus 回 Rune、reduced motion |

新增驗證：`e2e/moonlit-room-v011-dialogue.spec.ts`（6 例 × Chromium/WebKit = 12 passed）。v0.1 spec 未修改且仍 12/12；v0.1 證據 14 檔 md5 與 §10 checkpoint 完全一致（回歸跑完已還原）。

回退：從 §10 的 `moonlit-room-v01-source.tar.gz` 取回 `src/components/home/MoonlitRoom.tsx` 與 `.css` 覆蓋，即回到 v0.1 對話框；其餘檔案不動。

### 11.1 v0.1.1 正式凍結（Phase Gate，2026-11-15）

Owner 已接受 v0.1.1 的視覺、操作與 §8 已知限制，v0.1.1 記錄為 **FROZEN**：

- 局部檢查點：`docs/reports/checkpoints/moonlit-room-v011-freeze-20261115/`
- 凍結對象：`MoonlitRoom.tsx`（dialogue JSX）、`MoonlitRoom.css`（Dialogue 區塊）、`e2e/moonlit-room-v011-dialogue.spec.ts`、驗收報告、32 張證據、本契約 §11。
- 已接受的限制：rail chip 36px（≤380px 32px）；桌面 stage 396px 受 shell 限制；WebKit Home Dock／`+` 穿透為既有 shell stacking，非對話 UI 缺陷；長句以注入方式驗證。
- 本輪之後只重開 v0.1.2「半身立繪」子範圍；Click-to-Move v0.2、Memory、Everyday Archive B1 不在授權內。

### 11.2 v0.1.2 final closure amendments（2026-11-17，Owner 授權）

以下 v0.1.1 條款被 v0.1.2 最終視覺要求取代：

| v0.1.1 原條款 | 取代後 |
|---|---|
| `__head` 內 28px 圓形小頭像 | **移除**；標題只保留「Rune」文字（DOM `.moonlit-room__avatar` = 0） |
| 選項為單行橫排 floating rail | **縱向 rail**：`flex-direction: column`，三行、等寬、右緣一致，位於立繪右側的對話卡內 |
| 對話框固定舞台底部 overlay | 房間下方 in-flow（Click-to-Move 佈局的既有結果，非本輪）；本輪只保證立繪不被對話卡覆蓋 |

v0.1.1 spec 的兩處斷言已同步（360 rail 三行；`avatarCount === 0`），其餘斷言未動。v0.1 spec 未改。

---

## 12. v0.1.2 half-body portrait（2026-11-15，Scoped Asset & UI Integration）

Owner 批准新增獨立 Portrait Layer。場景、相機、角色座標、台詞資料、v0.1.1 對話佈局全部不變。

| 層 | v0.1.2 契約 |
|---|---|
| 資產 | `public/assets/home/moonlit-room/portrait/rune-neutral.png`；Owner `Rune图像存档/Rune.png` 的 byte-identical copy；1024×1536 RGBA；29.7% 全透明像素；sha256 `9612aba8…` |
| 圖層 | `.moonlit-room__portrait-layer`（**不可**改名回 `.moonlit-room__portrait`，那是 v0.1.1 已移除立繪區的墓碑 selector，v0.1.1 spec 用它斷言 count=0） |
| 幾何 | `left:-8%; bottom:0; width:44%; aspect-ratio:7/10; z-index:2; pointer-events:none`；右緣 36% of stage |
| 進出 | 對話時 opacity 0→1（.34s）、關閉時 0 + `visibility:hidden`；`prefers-reduced-motion` 直接切換 |
| 狀態接口 | `data-portrait-state` ∈ neutral / talking / headpat；`data-portrait-asset="neutral"` 誠實標記共用圖；不得聲稱已有不同表情 |
| 不變 | 場景像素 Rune（仍是唯一可互動角色，overlap ≤ 195 px²）、相機、對話框、台詞、回退開關 |
| 幾何限制 | 立繪寬度受「不遮場景 Rune」約束；要更大立繪須 Owner 授權接受重疊或調整角色座標 |

驗證：`e2e/moonlit-room-v012-portrait.spec.ts`（9 例 × 2 = **18 passed**；寬度測試每個 viewport 一個 test，避免同一 page 連續切 viewport 的 Chromium stale 合成層）、`e2e/moonlit-room-v012-shell-hit.spec.ts`（2 passed）、v0.1 12/12、v0.1.1 12/12、unit 9/9、typecheck clean、isolated build。

回退：刪 `portrait/` 資產與 TSX 的 portrait layer 區塊、CSS 的 Portrait 區塊即可；或從 §11.1 checkpoint 取回 `MoonlitRoom.tsx/.css`（回到 v0.1.1）。

### 12.1 v0.1.2 portrait correction（2026-11-16，Owner Scoped Fix GO）

v0.1.2 **仍在 ACCEPTANCE READY，未 Freeze**。本節取代 §12 的資產與幾何，其餘不動。

| 項 | 修正後 |
|---|---|
| 資產 | `portrait/rune-dazed-pajamas.png`（1199×1312 RGBA，透明 41.59%，sha256 `ed6944…`）；由 Owner 第二張黑底 PNG 去背（`lum<18 & chroma<8` + 1px 邊緣 alpha + un-premultiply）；舊 `rune-neutral.png` 保留 |
| 幾何 | `left:0; bottom:0; height:44%; width:auto; aspect-ratio:1199/1312; object-fit:contain`（取代 `left:-8% / width:44% / aspect 7/10`） |
| 臉部 | 390 立繪 249×273、top 56.0%、臉底 73.6% < 選項 top 76.0%；360 臉底 73.6% < 77.4% |
| Rune | 立繪 top 56.0% 在 Rune 頭底 56.1% 之下，頭部完整；下半身重疊 6.8–7.4k px²，pointer-events none |
| 舞台 | 髮絲不超出舞台（x=0，右緣 62.6–75.9%）；360/390/430/1440 overflowX = 0 |
| 驗證 | v012 spec 18/18（workers=1）、shell 2/2、v01/v011 鏡像（僅字體 stub）24/24、unit 9/9、typecheck clean、isolated build ✓ |

回退：把 `MoonlitRoom.tsx` 的 `PORTRAIT_DAZED` 指回 `portrait/rune-neutral.png`，並把 CSS 三行還原為 `left:-8%; width:44%; aspect-ratio:7/10`。

### 12.2 v0.1.2 正式凍結（2026-11-17）

Owner 最終視覺驗收通過，批准 Freeze。**§12 與 §12.1 的幾何段落被本節取代**（保留為歷史記錄，不再具約束力）。

| 層 | v0.1.2 FROZEN 契約（權威） |
|---|---|
| 資產 | `public/assets/home/moonlit-room/portrait/rune-dazed-pajamas.png`（1199×1312 RGBA，透明 41.59%，sha256 `ed6944744c39fef09f20dddaf4d6103b80e54b6bc2d21e3eba4a6bbcbd498221`）；`rune-neutral.png` 保留供回退（sha256 `9612aba8…`） |
| 幾何 | in-flow 佈局：`.moonlit-room__below` 內 `width: min(190px, 48%); aspect-ratio: 1199/1312; height: auto`；`img` `inset:0 / 100%×100% / object-fit: contain`；響應式 210px·52%（≥720）、160px·46%（≤400） |
| 遮擋 | 立繪與對話卡重疊 **0 px²**（360/390/430/1440 雙引擎）；立繪不溢出容器、不裁切、overflowX = 0 |
| 小頭像 | **永久移除**。`__head` 只保留文字「Rune」；`.moonlit-room__avatar` 必須維持 DOM count = 0 |
| 選項 | **縱向 rail**：`flex-direction: column; align-items: stretch`，三按鈕等寬、`justify-content: flex-start`、右緣一致 |
| 狀態接口 | `data-portrait-state` ∈ neutral / talking / headpat；`data-portrait-asset="dazed-pajamas"`；仍只有一張圖，**不得聲稱已有表情差分** |
| 不變 | 房間背景（sha256 `ecc0f46b…`）、相機、像素 Rune 座標與互動、台詞資料、世界地圖回退開關（`HOME_SCENE_MODE`）、Chat / Moments / Image Editor |

- 局部檢查點：`docs/reports/checkpoints/moonlit-room-v012-freeze-20261117/`
- 凍結範圍：`MoonlitRoom.tsx/.css`、`moonlitRoom.ts/.test.ts`、`moonlitRoomPath.ts/.test.ts`、`homeSceneMode.ts`、`MapOverlay.tsx/.css`、`HomeWidgetStack.tsx`、`RunePixelWorld.tsx/.css`、`runePixelWorld.ts`、`runeWorldActorRuntime.ts`、`portrait/` 全部資產、四支 moonlit spec、`e2e/helpers/unlock.ts`、本契約、驗收報告與 16 張最終證據。
- 已接受的限制（不再重開）：對話時舞台 358×250（Click-to-Move 既有佈局）；立繪 151–206px 寬、臉部 45–60px；只有 neutral 一張；WebKit Tab 鏈為平台行為；斷網下凍結 spec 的 screenshot 等字體超時（以只加 stub 的鏡像證明不回歸）；`npm run build` 被 sandbox 的 `dist` 清空防護攔截（改用隔離輸出目錄）。
- 回退：從 `moonlit-room-v012-freeze-20261117/moonlit-room-v012-source.tar.gz` 取回 `MoonlitRoom.tsx/.css` 即回到本輪凍結狀態；取回 §11.1 checkpoint 的兩檔即回到 v0.1.1（立繪整層消失）；或改 `PORTRAIT_DAZED` 指回 `rune-neutral.png` 只換圖不換佈局。
- 未涵蓋（不在本輪授權）：Click-to-Move v0.2、Memory、Everyday Archive B1、表情差分、桌面全寬場景、自由 AI 對話。

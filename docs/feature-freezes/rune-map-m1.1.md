# Rune Map M1.1 — Freeze Contract

**Freeze 日期**：2026-11-22
**Owner 決議**：接受 Map M1.1 四屏視覺與互動成果、接受 WebKit Escape 修復及既有驗收結果（17 PASS／1 預期 SKIP），**正式批准 Map M1.1 Freeze**。
**範圍**：Rune Map 正式實作（M1 基線＋M1.1 tile-error 修復＋Escape gate 閉合）。此 Freeze 不影響其他 Phase。

## 1. 凍結檔案與 SHA-256（實測）

| 檔案 | 狀態 | SHA-256（完整） |
|---|---|---|
| `src/pages/RuneMapPage.tsx` | untracked（正式實作） | `d3f83fbdc3e29ae93ba4b99855d24ee5513abed0702bccff1b0210c64edd0fc8` |
| `src/pages/RuneMapPage.css` | untracked | `f47b4436d4d8d8fc3307592a28215c2878807edaba39a840e68cdb03fb49f59a` |
| `src/pages/useRuneMapCanvas.ts` | untracked | `ade2a1052c61575f1f2298a01ae2f7b0fca9d093deaf7aa493f0cef20b3663d7` |
| `src/features/personalPlaces/geometry.ts` | untracked | `da050f34a98bb710a455dc6177b39ce7dc733259c1b45889e3218afe8e9dcd8c` |
| `src/features/personalPlaces/mapLoadError.ts` | untracked（M1.1 tile-error） | `4c403b156e0e197a4f1b9c340c53d05891ce9d635c23a6263a587a74b2e951f2` |
| `src/features/personalPlaces/mapLoadError.test.ts` | untracked | `c617985d8ee01b49350165330219a6ec1cb406fda1f986b3220fb90835f858b5` |
| `src/features/personalPlaces/repository.ts` | untracked（資料 Owner） | `f8e7b5c1c17de40e83d07dec007ea4bd202e7ac391fa60ca311c6f54161b28d1` |
| `src/features/personalPlaces/repository.test.ts` | untracked | `2dd6c13dde894c7089df15c908857d2f731eb9e67675f85f21b84dbb87a3dd28` |
| `e2e/helpers/rune-map.ts` | untracked | `b72edbc57cbbaae07a0c17585a15f08b55f7eeafb705a026634a248685884d05` |
| `e2e/rune-map-m1.1.spec.ts` | untracked（驗收契約） | `722a7a7a8e837a330121b786104f2b6d7c0041b85f80a7a2803fbf54173a7898` |

**共用檔案不逐字節凍結**：`src/App.tsx`（混合工作樹中本就 dirty 的共用路由檔）。M1.1 對其唯一契約＝`/map` route（`src/App.tsx:230`：ErrorBoundary→Suspense→lazy `RuneMapPage`）維持存在且可達；非授權不得改動 Map 相關路由行。

## 2. 資料 Owner 與禁止契約

- 資料 Owner：`src/features/personalPlaces/repository.ts`（`readPlaces`／`updatePlaces`／`parsePlaceBook`／`emptyBook`）。
- Storage Key：**`rune.personalPlaces.v1`**（`personalPlacesKey`）；Schema `version:1`，`Place`（pin/circle＋radiusMeters）不變。
- 禁止（Reopen 前）：修改 store／key／schema／詞彙外的任何持久化語義；改動 geolocation 策略（M1.1 實測「不得請求定位」）；接管 Dock/AppShell；改動其他 Frozen 模組。
- 已凍結行為契約：
  - Escape 關閉鏈與焦點位置無關（WebKit 修復後語義）：popover→confirmDelete→surface→placing→drawer 順序不變，section 內外事件皆可達同一 `escapeAction()`。
  - tile error 含 payload＝可恢復；無 payload＝fatal（`mapLoadError.ts`）。
  - 插旗／圈選、保存、匯出／匯入、搜尋、刪除確認、名單抽屜手勢幾何與 safe-region 標記。
  - 內部導覽關閉後焦點返回來源（新增地點鈕／抽屜鈕等）。

## 3. 驗收結果（存證）

- M1.1 全家族（`e2e/rune-map-m1.1.spec.ts`，chromium＋webkit）：**17 PASS / 1 預期 SKIP（Chromium-only touch 於 webkit）/ 0 FAIL**。
- 原 2 項 WebKit Escape FAIL 已閉合（390/1440 owner-recording 2/2 pass）。
- typecheck 0；`src/features/personalPlaces` vitest 4/4；eslint 0；隔離建置 ✓（專案 `dist` 未動）。
- 5173 user-owned（PID 9594）全程保留；Map 資料持久化未破壞（repository test＋spec 重載斷言）。
- 證據：`docs/reports/evidence/rune-map-m11-escape-closure-20261122/`、`docs/reports/evidence/rune-map-m11-tile-error-20261121/`、`docs/reports/evidence/rune-map-m1-integration/`（既有）、報告 `rune-map-m11-escape-closure.md`／`rune-map-m11-tile-error-20261121.md`。

## 4. 已知實機驗證限制

1. Escape 修復輪未保存 Playwright 錄影（僅失敗時產 video）；以截圖＋斷言＋probe 對照實驗為證。
2. M1.1 owner-recording 的視覺接受基於 390/1440 截圖；Owner 已明示接受。
3. 隔離建置於 `/tmp` 副本執行；專案 `dist/` 未重建（避免 bulk-delete guard 與混合樹污染）。
4. 地圖底圖依賴 OpenFreeMap 線上 tiles；離線環境的視覺呈現不屬本 Freeze 保證。

## 5. Reopen 條件

1. Owner 明示批准 Map M1.2＋ 或新需求。
2. 修復本契約內檔案的缺陷時，必須先建立檔案級檢查點、保留原 bytes／SHA，並在報告列出 diff 範圍。
3. 任何觸及 `rune.personalPlaces.v1` 資料遷移者，需 Owner 另案授權（含 migration 計畫與回退）。

## 6. 局部回退能力

- 本 Freeze 未建立新 commit；所有檔案為 untracked 現狀＋本契約 SHA 紀錄。
- Escape 修復前後的 byte checkpoint：`docs/reports/checkpoints/rune-map-m11-escape-<ts>/bytes/`（修復前 `97a2eb8b…`）＋反向 `escape-fix.patch`。
- tile-error 檢查點：`docs/reports/checkpoints/rune-map-m11-tile-error-20261121/`（含 candidate.patch 與 baseline-files.json）。
- 回退＝byte-restore 任一檔案至契約 SHA 或對應檢查點；不清除 `rune.personalPlaces.v1` 資料。

**FROZEN — RUNE MAP M1.1（Owner approved 2026-11-22）。修改前必須先讀本文件。**
---

## 7. Amendment — 2026-11-25（Owner 視覺決策：Desktop 手機式框架）

Owner 明確決策：桌面 `/map` 改為「置中的手機尺寸 Map 容器 + Bottom Sheet」，取消固定右側欄。
此決策只取代 **desktop（≥1024）布局契約**，其餘 M1.1 契約（四屏、drawer 幾何、Escape、tile-error、
焦點返回、地點 CRUD、`rune.personalPlaces.v1`）不變。

- 受影響凍結檔（仍在 M1.2 授權重開範圍內）：`src/pages/RuneMapPage.tsx`、`src/pages/RuneMapPage.css`。
- 驗收契約更新：`e2e/rune-map-m1.1.spec.ts` 1440 分支
  - 舊：`canvas.width > 500`、`panel.left > canvas.right`、`panel.top ≈ canvas.top`
  - 新：`canvas.width ≤ 480`、`panel.width > canvas.width * 0.9`、`panel.bottom ≤ credit.top + 1`
  - 新 SHA-256：`81040d8f7e250584ac0607f375d9a0c81aeba7862207eef356b6bf0f2a22f536`（2026-11-25）
- 逐項證據：`docs/reports/rune-map-m1.2-mobile-frame.md`、`docs/reports/evidence/rune-map-m1.2-mobile-frame/`。
- 未變更的 7 個 boundary 檔仍為 §1 所列 SHA。

**FROZEN 範圍其餘不變。**

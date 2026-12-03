# Rune Lexicon L0.1 — Prototype Design Freeze Contract

**Freeze 日期**：2026-11-22
**Owner 決議**：「L0.1 視覺驗收通過，批准設計 Freeze。」
**凍結標的**：**隔離原型之設計契約**（非 Production 實作）。此 Freeze 僅批准 L0.1 設計，**不代表 L1 Production GO**。

## 1. Canonical 交付物（不可覆蓋）

| 項目 | 路徑 | SHA-256（前 12） |
|---|---|---|
| L0 原始原型（保留） | `/Users/shidaoxiang/Desktop/rune-lexicon-l0-demo.html` | `2591018b…` |
| L0.1 修正後原型（本契約標的） | `/Users/shidaoxiang/Desktop/rune-lexicon-l0.1-demo.html` | `61c0a85b…` |
| L0.1 副本＋pre-fix 檢查點＋證據 | `docs/reports/evidence/rune-lexicon-l0.1-acceptance/`（46 檔，含 `INDEX.md` 全量 SHA-256 manifest） | — |
| L0 驗收證據（未覆蓋） | `docs/reports/evidence/rune-lexicon-l0-acceptance/` | — |
| 報告 | `docs/reports/rune-lexicon-l0-visual-acceptance.md`、`docs/reports/rune-lexicon-l0.1-final-correction.md` | — |

回退：L0 與 L0.1 並存互不覆蓋；`l0-pre-fix-checkpoint.html`（SHA=`2591018b…`）為 L0.1 修改前逐字節檢查點。本契約建立未做任何 git commit/push（依 Owner 指示）；局部檢查點為檔案級。

## 2. 凍結的設計契約

### 2.1 首頁資訊架構與版面
- 區塊順序 mobile（<740px）：一起觀看 → 我的詞夾 → 字幕共學 → 最近收錄；桌面 ≥740px 雙欄：main=一起觀看＋最近收錄、side=我的詞夾＋字幕共學；1440 兩欄底邊差 0px（I20）。
- 六個迷你詞夾：3 列×2 行、夾圖寬 76–92px（360=76.0／390=85.8／430+=92.0）、名稱＋詞數在下方；不重設計美術、不新增大型實心面板。
- 360／390／430／1440 水平溢出 0；Light／Dark 完整。

### 2.2 Folder Open & Card Reveal（in-flow slot 契約）
- 開啟時卡片插入詞夾 grid 開啟列之後（`grid-column:1/-1`），height 0→content→auto 動畫（`--motion:260ms`）；**卡片永不覆蓋任何詞夾 trigger／名稱／詞數**（I2：triggerOverlap=0、nameCovered=0）。
- 收回路徑四條：再次點擊同一詞夾（pointer/touch/Enter/Space）、× 鈕（44×44）、Escape、點擊詞夾區外；後三者於動畫期間以 force 生效。
- **busy 狀態鎖**：開合動畫期間忽略詞夾點擊（防連點）；動畫結束 `settled` 後卡片才可互動。
- 關閉後 slot 節點移出 DOM，焦點返回來源 trigger。
- Reduced Motion：transition 趨零、空間 transform 取消、狀態與四條收回路徑完整。
- 空詞夾顯示空狀態卡，不生成假詞；卡片→學習 modal 為既有學習流程之 seam 示意。

### 2.3 字幕點詞契約
- `.word` 為 `inline-flex; min-height:44px`，相鄰命中區零重疊，窄容器下自然換行（I18）；時間碼 44px、跳轉同步 cue／active line。
- 點詞 → Rune 語境筆記（示例）；「收錄到詞冊」僅顯示「原型不寫入資料」（零寫入契約）。

### 2.4 對比與 focus token（實測值）
- Light：`--muted #56697a`、`--blue #386d94`、`--focus #8a5f16`；Dark：`--blue #91c6e1`、`--focus #e7b765`。
- 實測：文字對照組 light min **4.58**、dark min **5.51**（≥4.5）；focus outline light 11.48/10.04、dark 11.11/14（≥3）。量測含半透明背景 alpha 合成。

### 2.5 資料語義
- 原型內詞數、單字、影片、字幕、語境筆記**全部為明示示例**；不讀正式資料、不連外、不寫任何持久化。

## 3. 驗收基準（L1 沿用）
- 57 項唯一檢查（chromium 59/59、webkit 59/59 PASS，0 FAIL 0 SKIP）；腳本存證 `acceptance-l01.mjs`（需於隔離靜態服務 8931 執行，勿用 5173）。
- 斷言不得為轉綠而放寬。

## 4. Reopen 條件
- 修改本契約任何設計條目需 Owner 明示批准。
- L1 Production 施工需 Owner 另次 GO（第一批僅限：正式 Lexicon 首頁布局、六迷你詞夾、Folder Open & Card Reveal、沿用原 Wordbook 資料與學習功能）。
- 本契約不凍結任何 Production 檔案；正式 MoonLex Phase 1.1／1.2 freeze 契約獨立有效且優先。

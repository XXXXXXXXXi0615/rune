# Selene — 生理週期模組重整設計規格（Phase 1）

Owner 請求：將「生理周期」模組正式更名為 **Selene**，從說明密集的工具頁轉為
輕、快、溫柔、私密的記錄專欄。本文件交付 Owner 指定的六項產出：
IA、頁面布局、快速記錄彈層、歷史列表互動、視覺與動效清單、補充狀態。

範圍決策（實作邊界）：

- **記錄專欄 surface**＝現行 Cycle Studio popover（`CycleStudioSheet`，calendar toolbar／
  Rune utility launcher／home widget 的共同入口）。Owner 截圖即此 surface；
  六項 IA 需求全部落在這裡，以新元件 `SeleneView` 完整重建。
- **`/period` 頁面**＝Selene 身份（script 標題＋副標＋暖色 header＋CTA 文案），
  保留既有 bento 分析儀表作為「更多深度」（趨勢、票券 archive、mini cards）。
  Route 不改名、bento 契約不重開（6 個既有 bento spec 維持綠）。
- **資料 owner 不變**：`src/utils/periodStorage.ts`、key `lunartide_period_records_v1`、
  schema v1。零 schema 變更、零 migration、零新 store。
  唯一新增為唯讀 helper `readPeriodStorageState()`（corrupt 偵測，供 error state）。
- **預測 owner 不變**：`buildCycleStudio()`（`cycleStudioModel.ts`）原樣复用。
- **編輯器不变功能**：`PeriodRecordSheet` 保留全部欄位、validation、duplicate 處理、
  ticket 生成；僅 restyle＋文案軟化＋成功 toast。testid `period-record-sheet` 保留。
- 顯示層 rename 覆蓋：calendar toolbar、utility launcher、home widget、i18n nav/period/
  terminal、insights/memory/usage 標籤、App ErrorBoundary copy。

---

## 1. 重整後的頁面 IA

```
Selene column（popover surface, 380×≤480, 內部捲動）
├─ Header（固定，不隨內容捲動）
│   ├─ [←] 返回（= 關閉 column，focus 回 anchor；Escape 同義）
│   ├─ Selene（script serif bold italic，左上最上方）
│   │   └─ 副標：輕輕記下身體的月相
│   ├─ [◌] 隱私遮罩 toggle（aria-pressed，持久化）
│   └─ [] 更多（展開 column 底部 settings region）
├─ Scroll body（唯一 scroll owner，暖色 scrollbar）
│   ├─ Summary card（首屏唯一卡片）
│   │   ├─ 狀態句：記錄中／等待記錄／本次已結束／還在熟悉你的節奏
│   │   ├─ 上次開始 date ｜ 下次預估 date-range（或軟性不足文案）
│   │   ├─ 多筆進行中警示（僅異常時，role=status）
│   │   └─ CTA row：[＋ 記一下]（進行中時=[結束這次]＋[補充狀態]）
│   ├─ History list（全量、newest-first、可捲動）
│   │   └─ row：date-range ｜ 量感・心緒 chips ｜ [編輯]
│   │       ├─ swipe-left → 露出 [刪除]（follow-finger）
│   │       ├─ swipe-right → 直接開編輯器
│   │       └─ ongoing row 附加 [結束這次] capsule
│   └─ More region（預設收合；header ⋯ 控制）
│       ├─ 顯示週期預測 switch（canonical owner 不变）
│       ├─ 四 phase 圖例＋實線/虛線 key＋重疊 note
│       └─ 關於預估（collapsed disclaimer；醫療声明不在主視圖）
└─ Undo bar（刪除後 6s，column 底部固定）：已刪除這筆紀錄 ・ [撤銷]
```

首屏不出現：長說明、醫療声明、phase 圖例、設定開關。全部收進 More／disclaimer。

## 2. Selene 頁面詳細布局

- Popover 幾何 owner 不变（`useCyclePopoverPosition`：width 380、maxHeight
  min(480, 58vh)、置中、dock safe-bottom）。Selene 只換內容與皮膚。
- Header 56px：back 44×44、title block（Selene 26px script italic 700＋副標 11px）、
  privacy 44×44、more 44×44。title 是唯一 script 字；body/按鈕一律 regular UI font。
- Summary card：radius 20、暖半透明填色＋1px capsule border；狀態句 13px 600；
  facts 兩欄 dt 10px uppercase-tracking / dd 15px tabular-nums；CTA 44px 全寬 capsule。
- History row：min-height 64、radius 16、row 間 8px；date 14px 600、chips 11px capsule；
  編輯 entry 為 row 右側 44px capsule button（鍵盤可達）＋swipe-right 同義。
- More region：switch row 44px、圖例 2-col grid、disclaimer `<details>` 44px summary。
- `/period` page：header h1 改 `Selene` script＋副標「輕輕記下身體的月相」，
  暖色 header skin；bento body 原樣（分析深度），hero CTA 文案軟化。
- 字體 seam：index.html W1 non-blocking loader 的 css2 href 追加
  `Playfair Display ital,wght@1,700`；token `--font-selene-display`。
  CDN 失敗時 fallback serif italic，布局不變（W1 契約維持）。

## 3. 快速記錄彈層結構（≤10s 完成）

`PeriodRecordSheet`（testid 不变）restyled 為 Selene composer：

```
[type label 隱藏] Selene · 記一下 ／ 編輯紀錄 ／ 結束這次   [×]
├─ 日期 row：[開始日期] → [結束日期]（預設今天；wheel picker 不变）
│   └─ [ ] 這次已經結束（新增/ongoing 時）
├─ 量感：5 orb（無/點滴/輕/中/重）— 選中 halo＋微 bounce
├─ 心緒：5 刻度 slider（平穩/輕柔/明亮/暗湧/風暴）— 透明 native range 仍為 input owner
├─ note 一行軟文案（非長說明）
└─ footer：[刪除(兩步確認)] ｜ [取消] [記錄開始/儲存/確認結束]
```

- 預設值：start=今天（或右鍵日期）、end=null、flow/mood 未選 → 三次 tap 內可存。
- 成功 toast（canonical `useToastStore`）：新增「已經替你記下了」、編輯「已經替你更新了」、
  結束「已經替你記下結束日」。ticket reveal 動畫保留。
- 暖色皮膚：cream 半透明 sheet、capsule border、radius 24、orb/slider 暖色 accent；
  欄位 label（開始日期/結束日期/心情）與 footer 按鈕文案保留（既有 spec 契約）。

## 4. 歷史列表互動方案

- Row 內容層 pointer-driven：pointerdown（非 button 目標）→ capture；move 時
  `translateX(clamp(dx, -96, 96))` follow-finger、transition none；
  release：|dx|≥56 或 |dx|≥40 且 |velocity|>0.5px/ms → 判定方向，否則回彈。
- swipe-left：露出左側 84px 刪除區（暖紅 capsule [刪除]）；tap 刪除 →
  `deletePeriodRecord`＋`deleteTicketsForRecord`（與 composer 刪除同語義）→ undo bar。
- swipe-right：release 越閾直接 `onEdit(record)`（開 composer）。
- 刪除 undo：snapshot record＋該 record 的 active tickets（archive 不受刪除影響、不需復原）；
  6s 內 [撤銷] → `savePeriodRecord(snapshot)`＋逐筆 `saveGeneratedPeriodTicket` 原票復原
  （不重新生成、不虛構）；逾時或新刪除覆蓋舊 bar。toast「已復原這筆紀錄」。
- 鍵盤/a11y：row main button Enter=編輯；刪除可經 composer 兩步確認達成；
  露出之刪除 button 僅在 open 時进 Tab order；swipe 不影響垂直捲動（touch-action: pan-y）。
- 列表全量顯示（newest-first），取消舊「查看全部/收合」toggle；scroll owner 仍為
  `.cycle-scroll`（class 保留）＋暖色 thin scrollbar。

## 5. 視覺與動效清單

Palette（subject-derived，暖月經專欄）：
cream `#f7efe4`、blush `#e8a5a0`、apricot `#e9b98a`、lilac-gray `#a28fb8`、
soft gold `#d9b36a`、warm ink `#4a3f3a`；dark theme 對應深暖底＋同 hue 提亮。
語義：success=blush-gold glow、danger=暖紅 `#c64545`（既有）、info=lilac。
Popover glass 契約不变（surface alpha .48/.56、blur 10px）；暖色落在 content tint、
border、chips、CTA、scrollbar、focus ring。

Motion（全數 Reduced Motion 自動降级為 none/immediate）：
| 事件 | 規格 |
|---|---|
| column 進場 | fade＋rise 8px，200ms cubic-bezier(.22,.61,.36,1) |
| 按鈕 press | scale .98，120ms |
| orb/chip 選中 | halo glow＋scale 1.04 bounce 160ms |
| swipe | follow-finger（無 transition）；release 回彈/定位 180ms |
| 刪除 row | collapse 180ms 後 undo bar rise 200ms |
| save toast | canonical Toast（2200ms） |
| skeleton | 暖色 shimmer 1.2s loop（reduced: 靜態） |
| privacy blur | filter blur(7px) 160ms |

Scrollbar：width 8px、track transparent、thumb apricot 35%、hover 55%、radius 999。

## 6. 空狀態／加載／刪除／隱私等補充狀態

- **Loading**：records 尚未自 storage 讀回（host effect 邊界）→ skeleton：
  summary card 輪廓＋3 row 輪廓，暖 shimmer。
- **Empty**：無紀錄 → 暖卡「還沒有紀錄。」＋「從今天開始，輕輕記一下。」＋[＋ 記一下]。
- **Insufficient**：<3 次合格開始 → 狀態句「還在熟悉你的節奏」＋
  預估欄「再記幾次開始日期，就能給你更穩定的預估。」（不說教、不長文）。
- **Irregular / Overdue**：「這幾次節奏不太穩定，先不預估。」／
  「上次的預估已過期，等你記下新的開始。」
- **Error**：`readPeriodStorageState()` 回 corrupt → 暖錯誤卡
  「紀錄暫時讀不到。」＋[重試]（真重讀）；不刪資料、不假裝成功。
- **Delete**：swipe-left → undo bar 6s（見 §4）；composer 刪除維持兩步確認。
- **Privacy**：header toggle → summary dates、row dates/chips blur(7px)＋
  user-select none；狀態句與 CTA 不遮（仍可操作）；持久化
  `lunartide_selene_privacy_v1`（UI preference，非 health data、非 store schema）。
- **Multiple ongoing**：summary 內 role=status 警示，軟文案保留「不會自動刪除」語義。
- **Reduced transparency / forced colors**：沿用 Rune glass 既有 fallback 契約。

## 契約變更摘要（test-only 更新依據）

保留 testids：`cycle-studio-panel/-estimate/-add/-records/-edit-<id>/-end-<id>/-settings/-multiple-ongoing`、
`period-record-sheet`、`period-ended-toggle`、`date-wheel-picker`。
Dialog aria-label：生理週期 → **Selene**；關閉 button aria：關閉Selene → **關閉 Selene**。
Primary CTA 文案：新增紀錄 → **＋ 記一下**（ongoing: 結束這次）。
退役：查看全部/收合紀錄 toggle、主視圖長文案與醫療声明（移入 More/disclaimer）。
Row detail 格式：`經量：X · 情緒：Y` → `X · Y` chips。
受影響 specs：`e2e/calendar-cycle-studio.spec.ts`、`CycleStudioSheet.test.tsx`、
`CycleStudioSheet.ongoing.test.tsx`（copy/interaction 斷言更新；幾何/glass/a11y 斷言保留）。
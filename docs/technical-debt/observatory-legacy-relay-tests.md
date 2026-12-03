# TD-OBS-LEGACY-RELAY-001 — Legacy Relay 測試契約失配

Status: **OPEN — independent test debt**

歸因：既有協議／測試契約失配，與 Phase 5.2 資訊架構無關。沒有修改 Relay 或資料採集邏輯。

## 已發生的失敗

`e2e/tidewatch-codex-relay-phase1bc1.spec.ts` 在 Chromium、WebKit 各五項，共十項，全都先進入同一個 `openAgent()`，停在第 25 行的 `data-state="live"` 斷言。原始結果是 `disconnected`。其後 POST、DB、reload、USER 舊面板等斷言並未執行，不能宣稱這些未執行斷言已通過或失敗。

## 具體證據

1. 舊測試第 22 行注入 `__TIDEWATCH_CODEX_RELAY_URL__ = ws://.../events`；第 12–15 行啟動歷史 WebSocket relay。`scripts/tidewatch-codex-relay.mjs:45` 的 HTTP handler 對 GET /events 不提供 SSE；第 69–76 行只在 WebSocket upgrade 時接受 /events。
2. 實際掛載 `AgentLivePanel.tsx:7` 訂閱 `liveTelemetry`，第 18 行直接把 `state.connection` 寫入 data-state。`agentRuntimeTelemetry.ts:2` 的有效狀態只有 disconnected、ready、running、completed。
3. `liveTelemetry.ts:87` 使用 EventSource，固定讀 `http://127.0.0.1:47832/events`；第 93–98 行依 telemetry event 解碼／失敗關閉。它不讀舊 WebSocket override。舊 `connectCodexTelemetryBridge` 在 production src 中只有定義、沒有掛載呼叫。
4. Phase 5.2 存檔 patch 僅變更 HomePage、TidewatchPage、UserTrace.tsx、UserTrace.css；完整 patch 可由本輪保留的 task-start 副本重建，與目前 source 完全相符。
5. 最終收尾使用 disposable browser contexts，把這四個 UI 檔案替換為 task-start 版本，保留相同正式 Agent owner/decoder；再以現版 UI 比較。每一原失敗情境均驗證 baseline 檔案實際被請求，且 USER 的舊 TRACE tab 實際存在；現版則沒有舊 tab。離線輸入在前後皆得到 disconnected；有效現行 telemetry 在前後皆得到 running。兩種 UI 都不可能得到舊測試要求的 live。

完整逐項表、原始失敗 log 與十組 before/current JSON：
[Final acceptance report](/Users/shidaoxiang/Desktop/lunartide-react/reports/rune-observatory-phase5-2-closure-2026-10-18/report.md)

## 範圍限制

本輪沒有啟動、重構或修改 Relay；沒有重跑需要啟動歷史 Relay 的舊 suite。保留的是上一輪完整原始十項失敗紀錄，本輪新增的是隔離 UI 回退的 gate 對照。這證明這十項已發生失敗不是 Phase 5.2 引入；不代表完整真實網路 Relay E2E 已通過。

## 未來獨立處理邊界

獨立測試維護任務應將 historical suite 明確分類，或依現行 provider/transport 契約重寫其 fixture、狀態與來源／資料斷言。必須保留失敗證據，不得只將 live 改成任意非空字串，不得為讓舊測試通過而回退正式 transport、採集邏輯或 schema。未執行本段工作。

# Rune Observatory — Phase 5.2

Status: **ACCEPTED / FROZEN**

## Frozen scope

- Home 今日活動 preview：已驗證今日 Usage、簡短七日真實趨勢、既有觀測站入口。
- USER 三區：今日概覽、歷史趨勢、可展開活動記錄；保留今日任務／規則及 AGENT 檢視。
- 未記錄、明確零值、不可靠狀態必須分開；缺失日期不可推算成零。
- 今日使用與本輪累計屬不同時間範圍；保留既有資料 owner、統計與採集口徑。

Owner files: HomePage 的 preview 掛載、TidewatchPage 資訊架構、UserTrace 及其專屬 CSS。此 freeze 不涵蓋 Home 其餘獨立功能，也不授權修改統計引擎或 Relay。

## Acceptance

[Final closure report](/Users/shidaoxiang/Desktop/lunartide-react/reports/rune-observatory-phase5-2-closure-2026-10-18/report.md)

本輪 30/30 Chromium/WebKit；前輪 42/42 功能回歸、38/38 unit、TypeScript、Production Build。最終收尾 production source 完全不變。

## Known independent debt

[TD-OBS-LEGACY-RELAY-001](/Users/shidaoxiang/Desktop/lunartide-react/docs/technical-debt/observatory-legacy-relay-tests.md)：原十項舊 Relay 測試已確認協議／契約失配。它們沒有被修成綠色；不屬於 Phase 5.2 引入的回歸。

## Regression command

```text
npx playwright test e2e/observatory-final-acceptance.spec.ts e2e/observatory-phase5-2.spec.ts --project=chromium --project=webkit --workers=2
```

修改封版範圍前需使用者明確重新開啟對應工作。未開啟任何後續功能。

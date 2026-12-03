# Supervision Policy Contract（陪伴監督規則）

正式領域名稱是 **Supervision Policy／陪伴監督規則**，不是「偷窺系統」。

## 責任卡

| 欄位 | 定義 |
|---|---|
| Owner | Moon Console 編輯與版本化；LUNARIS Link 快取並執行原生規則；Lunartide 顯示狀態/執行 app lock |
| Input | target devices、scopes、列舉 trigger/action、schedule、escalation |
| Output | 簽名 policy revision、執行結果、override 與 audit event |
| Allowed Data | 規則 ID/版本、時間窗、目標裝置/已配置 app IDs、reason code |
| Forbidden Data | 私人正文、未列入 policy 的命令、羞辱內容、假系統警告、資料刪除指令 |
| Failure Behavior | 缺 scope、過期 policy、未知 action、離線不安全時均不執行；記錄 denied/failed |
| Revocation Behavior | scope 撤銷即停相關 action；policy 撤銷即清快取與排程；Emergency Override 不可被撤掉 |

## Trigger 與 Action

第一版 trigger 僅限：`schedule_started`、`usage_limit_near`、`usage_limit_reached`、`required_report_missing`、`focus_session_abandoned`、`device_offline`。

| Action | 必要 Scope | 執行邊界 |
|---|---|---|
| `notify` | `device.notification.write` | 只能用核准模板，不冒充 OS 警告 |
| `request_report` | `lunartide.notification.write` | 只請求報備，不讀取私人正文 |
| `lock_lunartide` | `device.restriction.write` | 限 Lunartide、限時、可緊急解除 |
| `restrict_configured_apps` | `device.restriction.write` | 只限 policy 明列 app rule IDs |
| `record_audit_event` | 無額外資料 scope | 僅 metadata，不含正文 |

執行器必須對 policy 的 `requiredScopes` 與每個 action 的 scope 做交集驗證；任何未知 action fail closed。Console 不能藉 policy 傳任意 command/script。規則不刪除使用者資料。

## Emergency Override

所有限制永遠提供可觸及的 Emergency Override。可要求理由，但不能以理由缺失阻止緊急解除；實際策略可在解除後標記 `reason_pending`。override 的 requester、時間、policy/device、結果與 reason code 寫 audit，不記私人內容。UI 不得羞辱、威嚇或偽裝安全告警阻止解除。

型別見 [`reference-types.ts`](./reference-types.ts)。

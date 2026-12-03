# Permission Scopes Contract

狀態：Phase 0 草案；僅供契約評審，不接 Runtime。Scope 授權是「主體 × 裝置 × 單一能力」，沒有 `all`、`admin` 或隱含繼承。

## 契約欄位

| 欄位 | 定義 |
|---|---|
| Owner | 資料來源產品；授權決策永遠屬於使用者 |
| Input | grantee、device、scope、用途、期限與逐項同意結果 |
| Output | `PermissionGrant` 與不含秘密的稽核事件 |
| Allowed Data | scope 名稱、授權主體、時間、來源、撤銷狀態 |
| Forbidden Data | 密碼、Token、API Key、私人內容正文、未授權資料 |
| Failure Behavior | deny by default；回傳穩定 reason code；不造假、不建立部分 grant |
| Revocation Behavior | 單項立即失效；停止讀寫/執行；刪除不再必要快取；寫入 audit |

## Registry v1

| Scope | Owner | 操作 | 敏感 | 允許資料 | 明確禁止／未授權降級 |
|---|---|---:|---:|---|---|
| `lunartide.profile.read` | Lunartide | read | 否 | 顯示名稱、頭像資產 ID、語言 | 不含密碼、聊天、手記；回傳 unavailable |
| `lunartide.focus.summary.read` | Lunartide | read | 否 | 區間、完成狀態、分鐘摘要 | 不含焦點內容正文；空結果不是假資料 |
| `lunartide.quest.summary.read` | Lunartide | read | 否 | 任務計數、狀態、期限摘要 | 不含任務私人描述；回傳 unavailable |
| `lunartide.iteration.read` | Lunartide | read | 否 | TideRail iteration 狀態摘要 | 不含草稿正文；拒絕讀取 |
| `lunartide.notification.write` | Lunartide | write | 否 | 已核准模板、排程、目的地 | 不得冒充系統警告；不送出並記錄 denied |
| `voice.profile.read` | Moon Console | read | 否 | 可用 profile 摘要與版本 | 不含 samples/provider response；隱藏選項 |
| `voice.profile.use` | Moon Console | execute | 否 | 指定已 ready 的 profile/version | 不得使用 revoked profile；回退已配置預設或靜音 |
| `voice.sample.write` | Moon Console | write | 是 | 明確錄製工作階段的音訊資產 | 不持續背景錄音；取消並刪除暫存 |
| `voice.training.request` | Moon Console | execute | 是 | profile、sample IDs、consent record | 不含 API Key；拒絕排程 |
| `device.activity.summary.read` | LUNARIS Link | read | 是 | 類別化時長與區間摘要 | 不含完整瀏覽/檔案/畫面內容；回傳 unavailable |
| `device.notification.write` | LUNARIS Link | write | 否 | 已核准通知模板與排程 | 不偽裝系統警告；不排程 |
| `device.restriction.write` | LUNARIS Link | execute | 是 | 指定 app rule、時間窗、override | 不得擴大至未列 app；不執行並 audit |
| `device.microphone.capture` | LUNARIS Link | execute | 是 | 前景、可見錄音 session | 不持續背景錄音；立即停止 capture |
| `health.sleep.summary.read` | Lunartide | read | 是 | 睡眠區間與彙總指標 | 不含健康明細；回傳 unavailable |
| `health.activity.summary.read` | Lunartide/Link | read | 是 | 步數/活動分鐘摘要 | 不含原始 HealthKit samples；回傳 unavailable |
| `location.city.read` | LUNARIS Link | read | 是 | 城市級名稱/代碼與粗略時間 | 禁止座標與軌跡；回傳 unavailable |

敏感 Scope 必須逐項、前景、具用途說明地確認，不可被「全部允許」預選。`read`、`write`、`execute` 不互相推導。到期、撤銷或裝置解除綁定均在授權檢查層 fail closed。

## Reference

型別見 [`reference-types.ts`](./reference-types.ts) 的 `PermissionScope`、`PermissionGrant` 與 `PermissionScopeDefinition`。

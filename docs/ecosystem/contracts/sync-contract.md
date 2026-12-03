# Sync Contract

## 責任卡

| 欄位 | 定義 |
|---|---|
| Owner | 各 domain source of truth；同步層只搬運已授權 projection，不取得資料所有權 |
| Input | domain revision、scope grant、device identity、sync mode、encrypted payload |
| Output | 驗證後 projection、ack/checkpoint、衝突或拒絕結果 |
| Allowed Data | 各 domain 表格列明的摘要、metadata、版本與 audit metadata |
| Forbidden Data | 預設聊天/健康/手記全文、精確位置、未授權資料、跨裝置共用秘密 |
| Failure Behavior | 保留 source of truth；重試具 idempotency；不造假、不用全域 LWW 覆蓋 |
| Revocation Behavior | 停止 domain flow；刪除非必要 replica/cache；保留法定最小 audit metadata |

## 模式

- `local_only`：所有資料只在來源裝置；不建立跨裝置 replica。
- `paired_local`：同裝置 Lunartide/Link 經受控容器或 authenticated bridge 交換授權摘要。
- `cloud_assisted`：經驗證後端、device credential、scope check 與端到端傳輸加密同步授權 projection。

## Domain rules

| Domain | Source of truth | Mode | Retention | Encryption | Offline behavior | Conflict policy |
|---|---|---|---|---|---|---|
| Pairing Credential | Authorization service；私鑰在裝置 | paired/cloud | 到期或撤銷即刪；descriptor 依 audit policy | Keychain + transit | 可用未過期 credential；不可離線新增 pairing | server issuance epoch/rotation generation 勝出，撤銷優先 |
| Permission Grant | Authorization service | paired/cloud | 授權期 + 最小 audit | rest + transit | 採最後已驗證 grant；未知即 deny | revoked > expired > active；同 revision 依 server sequence |
| Voice Profile Metadata | Moon Console | cloud | 直到刪除/撤銷 + version tombstone | rest + transit | 可選最後已簽名 ready summary | profile version DAG；不可覆寫歷史版本 |
| Voice Sample | 採集端/受控 asset vault | local/cloud opt-in | 依 consent 最短期限 | secure storage + rest + transit | 保留加密 upload queue；可取消清除 | immutable asset ID；hash 相同去重，不合併音訊 |
| Supervision Policy | Moon Console | paired/cloud | active + 有限 revision/audit | rest + transit | 只執行未過期簽名快取；不安全 action 停止 | revision number + signature；撤銷 tombstone 優先 |
| Device Activity Summary | LUNARIS Link | paired/cloud opt-in | 短期聚合窗 | rest + transit | 本機加密佇列；超 retention 丟棄 | device/time-bucket upsert；來源 revision 較新者，禁止跨 bucket 覆蓋 |
| Focus Summary | Lunartide | paired/cloud opt-in | 使用者設定摘要期 | rest + transit | 本機繼續，稍後送 checkpoint | session ID 事件合併；終態不可被較早進度覆蓋 |
| Quest Summary | Lunartide | paired/cloud opt-in | 使用者設定摘要期 | rest + transit | 本機為準，稍後送 revision | quest ID + monotonic revision；刪除 tombstone 優先 |
| Audit Event | 事件產生端，雲端 append ledger 可作副本 | paired/cloud | 明示安全 retention | rest + transit | append-only 本機 queue | append-only/event ID 去重；永不更新正文欄位 |

所有 payload 必須帶 schema version、domain revision、device ID、correlation/idempotency ID。衝突不能以全域 `last-write-wins` 解決。

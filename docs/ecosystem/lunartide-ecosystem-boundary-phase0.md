# Lunartide Ecosystem Boundary — Phase 0

狀態：**Phase 0 契約草案**  
範圍：Product Boundaries、Pairing、Permission Scopes、Voice Profile、Supervision Policy、Sync、Security/Privacy、Phase 1–6 Roadmap。  
非目標：本文件不建立 Runtime、Moon Console 正式 UI、SwiftUI/Xcode 專案、正式後端、真實 Voice Provider 或原生監督權限。

## 0. 決策摘要與 Product Responsibility Matrix

| 能力/資料 | Lunartide | Moon Console | LUNARIS Link |
|---|---|---|---|
| 聊天、群聊、角色卡、世界書 | **Owner / 執行與保存** | 禁止讀完整內容 | 不重做 UI；不保存完整歷史 |
| 手記、記憶、健康、飲食 | **Owner / 本機 source of truth** | 僅可得明確授權摘要 | 可選原生資料摘要，不擁有 Lunartide UI |
| MoonRead、音樂、TIDEQUEST、TIDEBOUND、TideRail | **Owner / 執行端** | 僅配置核准摘要 scope | 不重做 |
| CLAWD／LUNARIS 桌寵 | **Owner / 呈現與互動** | 可配置但不直接控制私人內容 | 原生通知/限制輔助，不重做桌寵 |
| AI Provider / Model Profile | 使用已配置 profile | **Owner / 配置與稽核** | 不保存 provider secret |
| Voice Profile / training | 選用 ready summary | **Owner / profile、sample 版本、adapter** | sample 採集端（明確前景授權） |
| 配對、scope、rotation | 顯示/同意/使用 grants | **Owner / 建立、管理、撤銷** | 原生配對與 Keychain credential |
| Supervision Policy | 顯示狀態、執行 app 內 lock | **Owner / 編輯、版本、稽核** | **原生規則執行與離線快取** |
| 裝置級權限與限制 | 禁止管理 | 配置意圖，不直接越權執行 | **Owner / OS 權限與執行** |
| Audit | 產生 app 事件 | **查詢設定/安全事件 metadata** | 產生原生執行/override 事件 |

總原則：資料留在最接近 source of truth 的產品；跨邊界只交換具 scope 的最小 projection。任何 Console 配置都不等於裝置 OS 授權，任何 pairing 也不隱含私人資料存取。

## 1. Lunartide 保留什麼

| 契約欄位 | 規則 |
|---|---|
| Owner | Lunartide 是個人生活、互動與執行端，擁有現有 React/Capacitor 體驗及其本機資料 |
| Input | 使用者互動、本機生活資料、已配置 Model/Voice Profile 摘要、有效 grants/policy 狀態 |
| Output | 聊天與群聊、角色/世界書、手記/記憶、MoonHealth/MoonDiet、MoonRead、音樂、TIDEQUEST/TIDEBOUND/TideRail、桌寵體驗與授權摘要 |
| Allowed Data | 本機生活資料、使用者明確授權資料、ready voice/model profile 摘要、監督狀態 |
| Forbidden Data | Voice training、Provider 大量管理、裝置權限管理、Screen Time 執行、跨裝置管理、管理員式稽核 |
| Failure Behavior | Profile/scope/bridge 不可用時保留本機能力並標示 unavailable；不生成假資料、不把錯誤當同步成功 |
| Revocation Behavior | 立即停止該 scope 的輸出/操作、移除不必要快取與選用 profile；不刪使用者原始生活資料 |

Lunartide 不因生態系擴充而被重寫。既有 route/store/persistence 不在 Phase 0 變更範圍；未來 integration 必須走 adapter/projection boundary。

## 2. Moon Console 負責什麼

| 契約欄位 | 規則 |
|---|---|
| Owner | Moon Console 是配置、控制、配對與稽核端 |
| Input | 使用者管理操作、provider adapter config、device/instance descriptors、scope decisions、policy/profile revisions |
| Output | Model/Voice Profile metadata、pairing challenge、grants、policy、notification rules、rotation/revocation 與 audit views |
| Allowed Data | AI Provider 配置、profile metadata/sample asset reference、裝置清單、scope/policy、設定與安全 audit metadata |
| Forbidden Data | 完整私人聊天/健康/手記、未授權精確位置、完整裝置檔案、明文密碼、前端 API key |
| Failure Behavior | 後端/裝置不可用時顯示真實 stale/failed 狀態；不直接 fallback 成「已套用」 |
| Revocation Behavior | 撤銷單 scope/device/profile/policy，傳播 tombstone，停止控制；不可藉撤銷刪除 Lunartide 原始資料 |

Console 未來可管理 AI Provider、Model Profile、Voice Profile/sample 版本、裝置與 Lunartide instance、scope、Supervision Policy、通知/宵禁/使用限制/每日報備、pairing/rotation 與 audit。它沒有內容瀏覽器特權。

## 3. LUNARIS Link 負責什麼

| 契約欄位 | 規則 |
|---|---|
| Owner | LUNARIS Link 是 SwiftUI 原生裝置能力與本機規則執行端 |
| Input | OS 權限結果、device credential、簽名 policy、前景 capture 操作、本機活動摘要 |
| Output | 配對/權限摘要、通知、voice sample asset、活動摘要、限制結果、override/audit、離線 checkpoint |
| Allowed Data | Keychain credential、必要本機規則快取、明確授權的麥克風/健康/活動摘要、城市級位置 |
| Forbidden Data | 不必要完整聊天、持續錄音、預設錄屏、預設精確位置、背景偷偷提升權限、重做 Lunartide UI |
| Failure Behavior | OS 拒絕/離線/stale policy 時安全降級；高風險 action 不執行；本機顯示真實狀態 |
| Revocation Behavior | 停止 capture/restriction/sync、取消排程、刪除非必要 cache/credential；保留最小 audit |

Universal Link/QR 只作短效 pairing 入口。Keychain 是私鑰與 credential 的裝置邊界；Phase 0 不建立實際 SwiftUI project。

## 4. 配對與解除綁定流程

| 契約欄位 | 規則 |
|---|---|
| Owner | Console 建 challenge；authorization service 驗證/簽發；使用者逐項決策；接收裝置保管 credential |
| Input | Console identity、10 分鐘一次性 challenge、nonce、device proof、requested/approved scopes |
| Output | 每裝置獨立 credential、Permission Grants、pairing/audit descriptors |
| Allowed Data | 短效 challenge reference、Console 名稱、scope 清單、裝置/公鑰 identifiers |
| Forbidden Data | URL 長期 token、全權 token、明文 code、秘密/私人正文、跨裝置共用 credential |
| Failure Behavior | expired/replayed/nonce mismatch/scope escalation 原子拒絕，不建立半完成裝置 |
| Revocation Behavior | 單裝置 credential/grants 立即失效；停止同步/遠控、清 cache；其他裝置不受影響 |

### Pairing Sequence Diagram

```mermaid
sequenceDiagram
  participant U as 使用者
  participant C as Moon Console
  participant A as Authorization Service
  participant D as Lunartide / LUNARIS Link
  C->>A: create one-time challenge (TTL 600s)
  A-->>C: QR / HTTPS short-lived reference
  U->>D: open pairing entry
  D->>A: resolve challenge + Console identity
  A-->>D: requested scopes + expiry + nonce binding
  D->>U: explain and confirm each scope
  U->>D: approved subset / denied subset
  D->>A: challenge + device proof + decisions
  A->>A: atomic expiry/replay/nonce/scope validation
  A-->>D: device credential + grants
  A-->>C: paired descriptor + grants
```

解除綁定由 Console 或裝置發起，authorization service 先建立 revocation，再由各端停止操作並清除 credential/cache。離線裝置重新上線時第一個動作是取得 revocation state；不可在未知狀態續用高風險 scope。完整契約見 [`pairing-contract.md`](./contracts/pairing-contract.md)。

## 5. Permission Scopes

| 契約欄位 | 規則 |
|---|---|
| Owner | 各資料產品是 resource owner；使用者是授權決策者；authorization service 保存 grant state |
| Input | scope、grantee/device、用途、期限、逐項 consent |
| Output | 可查詢、可到期、可逐項撤銷的 `PermissionGrant` |
| Allowed Data | scope/grantee/timestamps/source/revocation metadata |
| Forbidden Data | `all`/`admin`、read/write/execute 混用、以 pairing 推導敏感內容權限 |
| Failure Behavior | 未授權即 deny/unavailable；不假造 summary，不自動要求更大 scope |
| Revocation Behavior | 立即 fail closed，清除該 projection 的非必要 cache，保留最小 audit |

Registry v1 共 16 項，涵蓋 Lunartide profile/focus/quest/iteration/notification、voice profile/sample/training、device activity/notification/restriction/microphone、health sleep/activity 與 city location。健康、位置、麥克風、裝置限制、voice sample/training 屬敏感 scope，必須單獨確認。完整逐項 Allowed/Forbidden/降級見 [`permission-scopes.md`](./contracts/permission-scopes.md)。

## 6. Voice Profile Contract

| 契約欄位 | 規則 |
|---|---|
| Owner | Moon Console 擁有 profile/consent/sample version 與 provider adapter；Lunartide 只消費 ready summary |
| Input | consent record、sample asset IDs、語言、provider-neutral training request |
| Output | 明確版本的 profile、ready/revoked summary、preview reference、安全錯誤碼 |
| Allowed Data | profile metadata、版本、語言、狀態、consent/asset IDs |
| Forbidden Data | Provider API Key/raw response、未授權第三方聲音、預設同步原始 samples |
| Failure Behavior | `failed` + 安全錯誤類型；不把 provider payload 或假 profile 暴露 UI |
| Revocation Behavior | 禁止新使用/訓練並清除衍生 cache；歷史語音仍解析到原不可變版本 |

`displayName` 不可代替版本。第三方 voice 必須 `thirdPartyVoice=true` 且有 consent record；Provider 只能透過 adapter。詳細狀態與錯誤見 [`voice-profile-contract.md`](./contracts/voice-profile-contract.md)。

## 7. Supervision Policy Contract

| 契約欄位 | 規則 |
|---|---|
| Owner | Console 編輯/版本/稽核；Link 執行原生規則；Lunartide 顯示狀態與執行 app 內 lock |
| Input | target devices、required scopes、列舉 trigger/action、schedule/escalation |
| Output | 簽名 revision、執行/拒絕結果、Emergency Override、audit event |
| Allowed Data | policy metadata、已配置 app rule IDs、時間窗、reason codes |
| Forbidden Data | 任意 command、私人正文、羞辱訊息、假系統警告、刪除資料 action |
| Failure Behavior | 缺 scope、未知 action、stale/invalid policy 一律不執行；安全通知可標示失敗 |
| Revocation Behavior | scope/policy 撤銷即停 action、清排程/cache；Emergency Override 永遠存在 |

第一版 triggers/actions 嚴格封閉列舉，每項 action 所需 scope 見 [`supervision-policy-contract.md`](./contracts/supervision-policy-contract.md)。所有 override 都寫 metadata-only audit；解除不可被羞辱或威嚇介面阻擋。

## 8. 本機／雲端同步模式

| 契約欄位 | 規則 |
|---|---|
| Owner | domain source of truth；同步層只持有受 scope 限制的 projection |
| Input | signed revision、grant、device identity、mode、encrypted payload、idempotency ID |
| Output | verified replica/checkpoint、ack、domain-specific conflict result |
| Allowed Data | domain matrix 明列的摘要、metadata、版本與 audit metadata |
| Forbidden Data | 預設同步私人全文/健康明細/精確位置、全域 LWW、未授權 replica |
| Failure Behavior | 保留 source of truth、可冪等重試、標記 stale/conflict；不造假、不粗暴覆蓋 |
| Revocation Behavior | 停止 flow、刪除不必要 replica/cache、傳播 revocation tombstone |

### Data Flow Diagram

```mermaid
flowchart LR
  U["使用者：逐項同意 / 撤銷"] --> C["Moon Console：配置與稽核"]
  C -->|"challenge / profile / signed policy"| A["Authorization + Sync Boundary"]
  A -->|"device credential / scoped projection"| L["LUNARIS Link：原生執行"]
  A -->|"profile summary / grants / policy status"| T["Lunartide：生活與互動"]
  T -->|"focus / quest summary only"| A
  L -->|"activity summary / audit only"| A
  L <-->|"paired_local authenticated bridge"| T
  P["Provider Adapter"] <-->|"server-side secret boundary"| C
  V["Voice Asset Vault"] <-->|"explicit sample consent"| C
```

`local_only`、`paired_local`、`cloud_assisted` 三模式及九個 domain 的 sourceOfTruth/retention/encryption/offline/conflict policy 見 [`sync-contract.md`](./contracts/sync-contract.md)。沒有任何全域 `last-write-wins`。

## 9. 安全與隱私規則

| 契約欄位 | 規則 |
|---|---|
| Owner | 各產品保護本機資料；authorization service 保護授權；Console 保護配置/audit；provider adapter 保護 secrets |
| Input | authenticated principal/device、scope、purpose、revision、encrypted transport |
| Output | 最小結果與不含正文的 audit |
| Allowed Data | identifiers、scope、時間、版本、result/reason/correlation metadata |
| Forbidden Data | log 中 Token/API Key/Voice Sample、URL 長期秘密、明文密碼、精確位置、背景錄音、預設錄屏/全文同步 |
| Failure Behavior | deny by default、單裝置隔離、redacted error、source of truth 不受損 |
| Revocation Behavior | 單裝置撤銷、rotation、停止同步/遠控、刪 replica/cache、保留最小 audit |

### Threat Model（Phase 0）

| 威脅 | 主要控制 | 失敗行為/回復 |
|---|---|---|
| Pairing link 截取/重放 | 10 分鐘 TTL、一次性、hash、nonce、atomic consume | 拒絕且不建半配對；建立新 challenge |
| 單裝置失陷 | device key pair/credential、短效 access、rotation | 僅撤銷該裝置；其他裝置不受影響 |
| Scope escalation | route-scope allowlist、敏感 scope 分開 consent | fail closed + denied audit |
| Console 越權讀私人內容 | summary-only endpoint/projection | 撤 grant、刪 replica、事件處理 |
| Provider/Voice 濫用 | secret vault、adapter、consent record、versioning | rotate key/revoke profile/停止新生成 |
| 任意遠端限制 | 封閉 action enum、signed policy、scope check | 不執行 + Emergency Override |
| 離線 stale policy | expiry、revision、safe offline matrix | 高風險 action 停止，待驗證同步 |
| Audit 洩漏正文 | schema allowlist/redaction/DLP | 隔離違規 event 並修復 producer |
| 精確定位/持續錄音漂移 | city-only transform、foreground capture、OS indicator | 立即停止、清暫存、撤 scope |

完整安全規則與 Threat Model 見 [`security-boundary.md`](./contracts/security-boundary.md)。

## 10. 分階段交付路線

| 契約欄位 | 規則 |
|---|---|
| Owner | 各 Phase 有明確 product owner；跨產品契約由 ecosystem architecture review 控制 |
| Input | 前一 Phase 已驗收 artifacts、threat/privacy review、明確 scope |
| Output | 該 Phase 列明 deliverables 與測試證據 |
| Allowed Data | 僅該階段必要的 mock/metadata/scoped data |
| Forbidden Data | 越級接真實敏感權限、正式 secrets、未審 provider、未經 consent 的資料 |
| Failure Behavior | 不宣稱完成；回退至上一個穩定 boundary；保留 mock/adapter 隔離 |
| Revocation Behavior | 每階段都先驗證 grant/device/profile/policy 可撤銷，再開下一階段 |

| Phase | Owner | Deliverables | 明確不做 | Exit criteria |
|---|---|---|---|---|
| 0 Boundary/Contracts/Threat Model | Ecosystem architecture | 本文件、六 contracts、registry、TS types、diagrams、threat table、roadmap、questions | Runtime/UI/後端/原生權限 | 文件交叉一致、build 通過、無現有 runtime 改動 |
| 1 Moon Console Skeleton | Console | 登入邊界、mock device list、scope registry、pairing simulator | 真實裝置/正式 secrets | mock flow 可測、partial scope/expiry/replay case 有測試 |
| 2 LUNARIS Link Skeleton | Link | SwiftUI shell、Keychain abstraction、pairing UI、permission summary | 執行限制 | credential storage contract 與拒絕流程通過 |
| 3 Pairing Runtime | Auth/Console/Link/Lunartide | 正式 challenge、device credential、revocation、audit | Voice/監督擴張 | replay/rotation/device loss/multi-device integration tests |
| 4 Voice Profile | Console/Voice adapter/Lunartide | sample upload、provider adapter、training state、preview、selection | 寫死 provider/API key 進 profile | consent/revocation/version compatibility tests |
| 5 Supervision | Console/Link/Lunartide | notification、report request、Lunartide lock、原生限制、override | 任意 commands/資料刪除 | scope denial/offline/override/audit tests |
| 6 Production Hardening | 全產品 security/privacy | threat review、rotation、offline recovery、export/deletion、multi-device tests、privacy disclosure | 未評審直接上線 | external review、recovery drills、privacy acceptance |

## TypeScript Reference Types

[`contracts/reference-types.ts`](./contracts/reference-types.ts) 定義 Phase 0 provider-neutral reference types。它位於 `docs/`，是規格參考，不是 runtime module，也不提供 validation。進入 Phase 1 前必須決定 schema/codegen/validation 策略，不能直接把 TypeScript interface 當網路安全邊界。

## Open Questions

1. Authorization service 是自建、現有 Supabase 邊界，還是獨立服務？Phase 0 不替它做決定。
2. Moon Console 與 Lunartide 是否共享 account identity？若共享，device identity 與 user session 仍須分離。
3. Device credential 的演算法、TTL、rotation overlap 與硬撤銷 SLA 為何？
4. `paired_local` 在 iOS/macOS/Android 各自採 App Group、localhost bridge、Keychain access group 或其他機制？
5. 哪些 scope 必須設定到期時間？敏感 scope 是否強制週期性 re-consent？
6. Voice sample 的 retention、刪除 SLA、consent record 法域與第三方 voice 審核流程為何？
7. Voice 歷史訊息在 profile revoked 後允許播放既有音訊，還是只保留不可再生成的 asset？
8. Supervision 的 `lock_lunartide` 是否只限制互動入口，哪些 Emergency/資料匯出功能永遠可用？
9. iOS Screen Time/Family Controls 的 entitlement 與平台審核能否支援目標使用情境？未確認前 Phase 5 不承諾能力。
10. Audit retention、匯出、刪除與使用者可見性如何符合部署法域？
11. City-level location 的轉換在裝置端完成後，是否立即丟棄座標？建議是。
12. Cloud-assisted payload 是否需要 application-layer end-to-end encryption；若需要，Console audit 如何保持最小可用？
13. Multi-device policy conflict 的 Console UX 與「部分裝置離線」狀態如何呈現？
14. 正式 schema 的 backward compatibility、migration window 與最低支援版本如何定義？
15. 安全事件發生時，誰能 suspend Console instance、批次 rotation，但仍不能使用全權 token？

## Phase 0 驗收索引

1. 總邊界文件：本文件。
2. 六份 Contract：[`contracts/`](./contracts/) 下 pairing、permission、voice、supervision、sync、security。
3. Permission Scope Registry：[`permission-scopes.md`](./contracts/permission-scopes.md)。
4. TypeScript reference types：[`reference-types.ts`](./contracts/reference-types.ts)。
5. Product Responsibility Matrix：本文件第 0 節。
6. Data Flow Diagram：本文件第 8 節。
7. Pairing Sequence Diagram：本文件第 4 節。
8. Threat Model 表：本文件第 9 節及 security contract。
9. Phase 1–6 Roadmap：本文件第 10 節。
10. Open Questions：本文件末節。

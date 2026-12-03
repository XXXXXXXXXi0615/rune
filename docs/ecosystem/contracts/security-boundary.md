# Security Boundary and Threat Model

## 責任卡

| 欄位 | 定義 |
|---|---|
| Owner | Console 負責配置與稽核；授權服務負責 challenge/credential；各裝置負責私鑰與本機資料 |
| Input | authenticated request、device credential、scope、policy/profile revision |
| Output | 最小授權結果、去內容 audit、安全錯誤 |
| Allowed Data | 識別碼、scope、版本、時間、結果、reason/correlation code |
| Forbidden Data | Token/API Key/Voice Sample 進 log、明文密碼、私人正文、精確位置、背景錄音/預設錄屏 |
| Failure Behavior | deny by default、隔離單裝置、保留 source of truth、不顯示敏感診斷 |
| Revocation Behavior | 單裝置撤銷、停止同步/遠控、rotate 相關秘密、清除 replica/cache、留下最小 audit |

## 強制規則

採最小權限、明確逐項授權與可撤銷 grants。每台裝置獨立 credential/key pair，支援 rotation 與單裝置撤銷；私鑰進 Keychain/平台安全儲存，不進 JS bundle、URL、localStorage 或 log。敏感資料靜態與傳輸中加密，長期秘密不放 URL。

不預設同步聊天全文、健康明細、手記全文；位置只允許城市級且不保存座標/軌跡。不持續背景錄音、不預設螢幕錄製。所有遠端控制、拒絕、撤銷與 override 寫入不含私人正文的 audit。解除綁定後停止同步與遠端操作。

## Threat model

| 威脅 | 資產/邊界 | 預防 | 偵測 | 失敗/回復 |
|---|---|---|---|---|
| Pairing link 被截取 | challenge | 10 分鐘 TTL、一次性、code hash、nonce、顯示 Console identity | replay/nonce audit | 原子拒絕，不建半配對 |
| Challenge 重放 | authorization service | consumed flag + idempotent transaction | `challenge_replayed` | 拒絕並允許重建新 challenge |
| 單裝置 credential 外洩 | device boundary | device key pair、短效 access、rotation | 異常裝置/來源 audit | 撤銷該裝置，不影響其他裝置 |
| Scope escalation | API gateway | route-to-scope allowlist、敏感 scope 分開同意 | denied audit | fail closed，要求重新授權 |
| Console 越權看私人內容 | product boundary | 僅 summary projection，無正文 endpoint | access/audit review | 停用 grant、刪 replica、事件處理 |
| Provider/API key 外洩 | provider adapter | server-side secret vault、profile 不含 key | secret scanning/redacted logs | rotate key、暫停 adapter |
| Voice 濫用/冒用 | consent boundary | owner/third-party consent record、versioned profile | training/use audit | revoke profile、停止新生成 |
| 惡意 supervision command | policy executor | 列舉 action、簽名 revision、scope check | unknown-action audit | 不執行；Emergency Override |
| 離線 stale policy | Link cache | expiry、signed revision、safe offline matrix | stale revision event | 停止高風險 action、待同步 |
| Audit 洩露私人內容 | logging pipeline | schema allowlist、redaction、禁止正文欄位 | DLP/schema validation | 隔離/刪除違規 event、修復 producer |
| 精確位置/持續錄音漂移 | native capability | OS permission + foreground session + city transform | session indicator/audit | 立即停止、清暫存、撤 scope |

Open security decisions 收錄於總文件；Phase 0 不宣稱已有正式 authorization service 或雲端安全能力。

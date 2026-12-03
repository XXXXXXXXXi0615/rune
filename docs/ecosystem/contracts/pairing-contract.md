# Pairing Contract

## 責任卡

| 欄位 | 定義 |
|---|---|
| Owner | Moon Console 建立 challenge；使用者核准；授權服務簽發；接收端保管裝置憑證 |
| Input | Console identity、一次性 challenge、裝置 identity、requested/approved scopes、nonce |
| Output | device-scoped credential descriptor、grants、pairing audit event |
| Allowed Data | Console 名稱、challenge ID/到期、scope 清單、裝置 ID、公鑰/證明 |
| Forbidden Data | 長期 Token 進 URL、密碼、API Key、聊天/健康/手記正文、明文 pairing code |
| Failure Behavior | 原子失敗；不建立半完成裝置；相同 challenge 重放一律拒絕 |
| Revocation Behavior | 單裝置 credential 與 grants 立即失效、停止同步、清快取、保留不含正文的 audit |

## 一次性流程

```mermaid
sequenceDiagram
  participant U as 使用者
  participant C as Moon Console
  participant A as 授權服務
  participant D as Lunartide / LUNARIS Link
  C->>A: 建立 PairingChallenge（TTL 10 分鐘）
  A-->>C: QR / HTTPS link（只有短效 challenge reference）
  U->>D: 開啟 QR / link
  D->>A: 取 Console 名稱與 requestedScopes
  D->>U: 逐項顯示 scopes（敏感項分開）
  U->>D: 核准部分、拒絕部分
  D->>A: 短效 challenge + nonce + device proof + 決策
  A->>A: 驗證未過期、未使用、nonce、scope 子集
  A-->>D: device-scoped credential + grants
  A-->>C: paired device descriptor + grants
```

Challenge 建議 TTL 600 秒且只能成功兌換一次。伺服器以 `codeHash` 比對、原子標記 consumed；URL 只持有短效 reference 與 state，不得放 credential。配對前必須顯示可信 Console 名稱、目的、每項 scope；拒絕部分 scope 不妨礙其餘項目，但後續能力只能安全降級。

## 狀態與錯誤

`pending → approved` 為唯一成功路徑；到期成 `expired`，主動取消/解除成 `revoked`。`challenge_expired`、`challenge_replayed`、`nonce_mismatch`、`scope_escalation`、`device_proof_invalid` 均不簽發任何 credential，不預先建立 device record。網路中斷後重新查詢 challenge 狀態，不盲目重送兌換。

每台裝置使用不同 key pair、credential ID、rotation schedule 與 grants；單台失陷只撤銷該 device。Rotation 必須先簽發新 credential、確認接收，再以短重疊窗撤銷舊 credential；失竊情境則立即硬撤銷，不留重疊窗。

型別見 [`reference-types.ts`](./reference-types.ts)。

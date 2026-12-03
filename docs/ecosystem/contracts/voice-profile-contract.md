# Voice Profile Contract

## 責任卡

| 欄位 | 定義 |
|---|---|
| Owner | Moon Console 管理 metadata、consent、sample 版本及 provider adapter；Lunartide 僅消費摘要 |
| Input | 明確同意、sample asset IDs、語言、provider-neutral training request |
| Output | versioned profile、可用摘要、安全錯誤碼、preview asset reference |
| Allowed Data | Profile metadata、consent record ID、版本、狀態、資產 ID |
| Forbidden Data | Provider API Key、原始 provider response、未授權第三方聲音、預設下發原始 sample |
| Failure Behavior | 狀態 `failed` + 安全錯誤碼；不把 provider payload 或假聲音塞給 UI |
| Revocation Behavior | 禁止新合成/選用；撤銷授權與衍生快取；歷史訊息保留其原版本 reference |

## 版本與資料面

`VoiceProfile` 是 Console 的管理模型；Lunartide 只拿 `VoiceProfileSummary`：`id`、`displayName`、明確 `version`、語言、`ready|revoked`、可選 preview。`displayName` 不是版本鍵；每次模型更新產生不可變版本 reference，舊語音訊息繼續指向生成時版本，避免重播語意漂移。

原始 samples 留在採集端安全暫存或受控雲端資產庫，依 retention 刪除；不預設同步到 Lunartide。第三方聲音要求 `thirdPartyVoice=true` 且 `consentRecordId` 有效，缺任一條件不得 training。Provider 透過 adapter 隔離；profile 不攜帶 API key，UI 不解析 provider response。

## 狀態機與安全錯誤

`draft → collecting_samples → training → ready`；任何訓練階段可至 `failed`，任何可用狀態可至 `revoked`。安全錯誤僅使用 `consent_missing`、`sample_invalid`、`sample_insufficient`、`provider_unavailable`、`provider_rejected`、`rate_limited`、`unknown_safe`；詳細 provider payload 只進受限診斷系統且去秘密化。

型別見 [`reference-types.ts`](./reference-types.ts)。

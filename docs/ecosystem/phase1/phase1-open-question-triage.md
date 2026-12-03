# Phase 0 Open Questions — Phase 1 Triage

分類：A 本輪實作前決定；B 正式 Pairing Runtime 前；C Voice Phase 前；D Supervision Phase 前；E 暫不阻塞。

| # / 類別 | 問題 | 可選方案 | 建議方案 | 不選其他方案的原因 | 風險 | 決策期限 | 阻塞本輪 |
|---|---|---|---|---|---|---|---|
| 1 / B | Authorization service：自建、Supabase 或獨立服務？ | Supabase；獨立服務；自建 monolith | Phase 3 spike 比較後決定；Phase 1A 只定義 port | 未有正式後端/威脅與維運證據，現在鎖 provider 是假決策 | 延後會影響 Phase 3 排程 | Phase 3 設計開始前 | 否 |
| 2 / B | Console 與 Lunartide 是否共享 account identity？ | 完全共享；federated account；完全分離 | User identity 可 federation，但 user session 與 device identity/credential 永遠分離 | 完全共享容易把登入 session 當 device authorization；完全分離增加使用者負擔 | Identity linking 錯誤可能越權 | Phase 3 auth design 前 | 否 |
| 3 / B | Credential 演算法、TTL、rotation overlap、revoke SLA？ | asymmetric proof；opaque token；mTLS；不同 TTL | 先做 threat/operational spike，偏向 device key pair + short-lived access | 缺正式服務與安全評審，不能在 simulator 假鎖 crypto | 錯誤選型會造成撤銷延遲 | Phase 3 implementation 前 | 否 |
| 4 / E | `paired_local` 各平台 bridge？ | App Group；localhost；Keychain group；custom URL | 各平台 Phase 2 prototype 後分別決定 | 現在沒有 SwiftUI/entitlement/runtime 證據 | 平台限制可能使方案分裂 | Phase 2 exit 前 | 否 |
| 5 / B | 哪些 scope 到期/週期 re-consent？ | 全部 TTL；僅敏感 TTL；風險分級 | 敏感 scope 強制 TTL/re-consent，其餘可 policy-driven；數值待 privacy review | 全部同 TTL 破壞可用性；永不到期不符最小權限 | 過短干擾、過長暴露 | Phase 3 grant model 前 | 否 |
| 6 / C | Voice sample retention/刪除 SLA/法域/第三方審核？ | local-only；受控 vault；provider retention | 法務/Provider 評估後採最短 retention + explicit deletion SLA | 無正式 Provider/法域，不得擅答 | 生物特徵與同意風險高 | Phase 4 provider selection 前 | 否 |
| 7 / C | Profile revoked 後歷史音訊可否播放？ | 繼續播放 asset；封鎖播放；使用者選擇 | 不允許新生成；既有 asset 依 consent/刪除政策處理 | 不能只憑技術方便決定授權效力 | 歷史內容與撤回同意衝突 | Phase 4 data policy 前 | 否 |
| 8 / D | `lock_lunartide` 邊界與永遠可用功能？ | 全 app lock；互動入口 lock；allowlist | 僅限制配置入口；Emergency Override、資料匯出/刪除、安全求助永遠可用 | 全 app lock 可能封死安全出口 | 錯誤限制造成傷害 | Phase 5 UX/spec 前 | 否 |
| 9 / D | Apple Screen Time entitlement 可行性？ | Family Controls；ManagedSettings；不支援 | 必須用真 entitlement/prototype 驗證；未通過就降級為通知 | 無 Apple entitlement 證據，現在承諾是虛假 | 平台審核可能阻斷 Phase 5 | Phase 5 planning gate | 否 |
| 10 / B | Audit retention/export/deletion/user visibility？ | 固定期；依法域；使用者配置 | 法域 + 事件敏感度矩陣；Phase 1A 僅 local metadata | 單一 retention 不適用所有部署 | 過度保存或不足稽核 | Phase 3 storage design 前 | 否 |
| 11 / A | City location 是否在裝置端轉換並丟座標？ | 裝置端；server transform；保存座標 | 鎖定裝置端轉城市，成功後立即丟棄座標 | server 會跨邊界傳精確位置；保存座標違反 Phase 0 | 原生 API 仍需證明真正清除 | 已決定；Phase 2 驗證 | 否 |
| 12 / B | Cloud payload 是否需 application-layer E2EE？ | TLS only；field encryption；E2EE | Threat model + audit use case spike 後決定 | 目前沒有 backend/key recovery 模型 | E2EE 與稽核/復原衝突 | Phase 3 protocol lock 前 | 否 |
| 13 / E | Multi-device conflict 與離線 UX？ | global banner；device status；per-policy matrix | device-level stale/offline 狀態 + action impact | Phase 1A 只有單 fixture 裝置，完整 UX 會是假展示 | 後續多裝置複雜度 | Phase 6 multi-device design 前 | 否 |
| 14 / B | Schema compatibility/migration/min version？ | semver；date version；capability negotiation | 版本化 schema + capability negotiation + supported-version window | 單靠 semver 無 transport migration 行為 | 舊裝置可能越權或失效 | Phase 3 protocol implementation 前 | 否 |
| 15 / B | 誰可 suspend Console、批次 rotation 且無全權 token？ | account owner；多角色；break-glass | scoped security role + audited break-glass flow；不得有 universal token | owner-only 無事件分工；universal token 擴大 blast radius | break-glass 本身成高價值目標 | Phase 3 operational model 前 | 否 |

## Phase 1A 已鎖定

本輪真正阻塞的 decisions 是 repository topology、contract consumption、simulator persistence/auth boundary、route allowlist、deterministic time/ID、sensitive consent 與 audit schema；它們記錄於 architecture decisions。Open Question #11 的資料最小化方向可直接鎖定，但不代表已接入或驗證位置權限。

需要正式 Provider、Apple Entitlement、法域或正式後端的問題均沒有被假裝回答。

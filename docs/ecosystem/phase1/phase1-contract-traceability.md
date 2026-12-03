# Moon Console Phase 1A — Contract Traceability

Phase 0 封版文件是唯一 authority；本文件只追蹤消費與驗證，不回寫 Phase 0。

| Phase 0 source | Phase 1A consumer | Enforcement / evidence |
|---|---|---|
| `reference-types.ts` / `PermissionScope` | generated `phase0-contracts.ts` | generation script 解析 union；必須 16 項 |
| `permission-scopes.md` Registry v1 | generated registry + Permissions/Pair UI | table 解析、category/operation/sensitivity/description；UI 無第二份 IDs |
| `pairing-contract.md` 一次性/600s/partial/replay | `PairingSimulator` | injectable clock、consumed state、atomic credential metadata、replay error |
| `pairing-contract.md` device-scoped/revoke | Devices/Grants simulator | 每 device fixture 獨立 metadata；device revoke 使全部 grants 失效 |
| `security-boundary.md` 禁止 secrets/private content | persistence + audit schema | dev/simulator key；audit field guard；無 Token/code/provider/private fixture |
| `voice-profile-contract.md` | 無 runtime consumer | route 不存在；只保留 Phase 4 decision triage |
| `supervision-policy-contract.md` | 無 runtime consumer | route/action 不存在；只保留 Phase 5 decision triage |
| `sync-contract.md` | local-only simulator persistence | 不實作 cloud/paired bridge；不讀 Lunartide data |

## Snapshot generation

1. Source paths 固定為 sibling `../noctivelle-app/docs/ecosystem/contracts/reference-types.ts` 與 `permission-scopes.md`。
2. Script 計算兩來源內容的 SHA-256。
3. Script 交叉檢查 TypeScript union 與 Markdown registry 正好 16 個相同 ID。
4. 產生 typed registry snapshot；檔首包含 hash 與 generated 警告。
5. `npm test`、`npm run build` 先跑 `contracts:check`；未經 Amendment 的 drift 直接失敗。

這是 sibling-project 階段的可追蹤 bridge。正式 shared package 尚未建立；不得手動修改 generated file 掩蓋 mismatch。

## Route trace

| Route | Phase 1A responsibility | 禁止能力 |
|---|---|---|
| `/login` | 本機 development session boundary | 正式 account/password/security claim |
| `/pair` | challenge → review → partial/all/reject → simulated metadata | 真 QR/link/token/credential/device |
| `/devices` | simulator device metadata、revoke、re-pair | 真裝置 discovery/activity |
| `/permissions` | 16 scopes/grant timestamps/revoke | admin/all、私人資料 |
| `/audit` | 八種 metadata-only simulator events | secret/code/content/coordinates |
| `/not-found` | route deny surface | 隱含 dashboard |

## Isolation evidence checklist

- Lunartide `src/App.tsx` 不新增 Console route。
- Lunartide `src/store/**`、auth 與 persistence 不由本輪修改。
- Lunartide `package.json`、`package-lock.json` 不加入 Moon Console dependency/workspace。
- Moon Console imports 搜尋不得出現 `noctivelle-app/src`。
- Moon Console storage keys 只含 `moon-console-development-*`。
- Moon Console fixture 只含「本機瀏覽器模擬裝置」metadata，沒有私人聊天、健康或活動資料。
- Phase 0 authority 仍只有 `docs/ecosystem/contracts/`；generated snapshot 有 hash/check gate。

# Moon Console Phase 1A — Architecture Decisions

狀態：Locked for Phase 1A。這些決策不修改 Phase 0；需要變更 Phase 0 時必須另提 Amendment。

## ADR-1：獨立 sibling product

- 決策：Moon Console 位於 `/Users/shidaoxiang/Desktop/moon-console`。
- 證據：Lunartide 使用 npm + Vite，沒有 workspace/monorepo 設定；根 `package.json` 無 `workspaces`，亦無 `pnpm-workspace.yaml`。
- 理由：可建立獨立 App，且完全不重構 Lunartide 根目錄、build、route、store 或 auth。
- 不選 `apps/moon-console`：現況沒有 workspace；為 Phase 1A 改造根專案會擴大 lockfile、tooling 與既有髒工作樹風險。
- 重新評估期限：正式 shared package 或多 App CI 啟動前。

## ADR-2：Phase 0 是唯一契約來源

- 決策：權威來源固定為 `noctivelle-app/docs/ecosystem/contracts/`。
- 消費：Moon Console 的 `scripts/generate-phase0-contracts.mjs` 解析 `reference-types.ts` 與 `permission-scopes.md`，生成 `src/contracts/generated/phase0-contracts.ts`。
- 防漂移：snapshot 帶 Phase 0 sources SHA-256；`contracts:check` 在 test/build 前比對，stale 即失敗。
- 限制：generated snapshot 是 Phase 1A bridge，不是第二份人工維護 schema，也不是 runtime validation。
- 未來：repository strategy 鎖定後，把 authoritative schema/validator 放進版本化 shared package；文件由 schema 生成或互相做 CI consistency check。

## ADR-3：純本機 deterministic simulator

- 決策：不建立 backend、network API、真 credential 或安全 token。
- ID：單調固定 `sim-*` sequence；不用 `Math.random`。
- 時間：clock function 注入；challenge TTL 固定 600 秒；測試不 sleep。
- Persistence：`moon-console-development-pairing-simulator-v1`；只保存 simulator metadata/grants/audit。Production runtime 不得使用此 key。
- Credential：僅 `SimulatedCredentialMetadata`，ID 明確以 `sim-credential-metadata-` 開頭，不能驗證或授權任何正式請求。

## ADR-4：登入只是 development boundary

- 決策：`/login` 使用 sessionStorage key `moon-console-development-login-simulator-v1` 恢復同一分頁 reload 狀態。
- 禁止：密碼欄位、正式帳戶宣稱、production 預設 bypass。
- Production：沒有 session state 就必須回 `/login`；未來正式 auth 會替換整個 boundary。

## ADR-5：Route 與資料隔離

- 唯一 routes：`/login`、`/pair`、`/devices`、`/permissions`、`/audit`、`/not-found`。
- Moon Console 不 import Lunartide `src/`、store、auth、private data 或 build output。
- Lunartide 不 import Moon Console；Moon Console build 不在 Lunartide build graph。

## ADR-6：Scope 與敏感 consent

- Registry 必須正好 16 項、ID 唯一，category/operation/sensitivity/description 齊全。
- UI 直接 render generated registry，不硬編碼第二份 Scope ID 清單。
- 敏感 scope 初始不預選；只要批准集合含敏感 scope，就要求額外明示 checkbox。
- 單項 revoke 只撤 grant；device revoke 會撤全部 active grants。

## ADR-7：Audit allowlist

- 只允許 Phase 1A 八種事件。
- event schema 只含 ID、時間、action、result、device/challenge/scope/correlation metadata。
- 禁止 Token、pairing code/hash、API key、voice sample、聊天/健康內容、座標與 stack。

## Amendment status

Phase 1A 未發現必須修改 Phase 0 schema 的矛盾，因此沒有 Amendment。若未來需要 Amendment，記錄必須包含原契約、問題、理由、影響範圍與遷移需求。

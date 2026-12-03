# GitHub Publication Readiness

Audit date: 2026-08-12

## Verdict

**BLOCKED — NOT READY FOR GITHUB PUBLICATION**

Blocking issues: 3

## Audit matrix

| Area | Status | Evidence / remediation |
|---|---|---|
| Secrets | PASS | Current tree 與唯一 Git commit 未命中高可信度 provider key、GitHub token、AWS key 或 private key pattern；沒有 tracked `.env`。提交前仍需再次掃描 staged set。 |
| Privacy | BLOCKED | 唯一 commit author metadata 含個人 Gmail。Owner 必須明確接受公開或在 publication 前改寫該 commit author。大量 untracked workspace 也禁止直接全量 stage。 |
| Licensing | BLOCKED | 專案沒有 LICENSE；不可推定 MIT 或其他授權。 |
| Third-party assets | BLOCKED | `THIRD_PARTY_NOTICES.md` 含 CC BY-NC 4.0 衍生主題與 vendored assets；尚無逐項散布權/provenance matrix。 |
| User content | WARNING | 未發現已 tracked 的 browser database/export；screenshots、artifacts 與 local data 已 ignore。公開截圖必須用乾淨 demo profile。 |
| AI provider configuration | WARNING | Credentials 由 local/native storage 管理，但 static Pages 無 server secret boundary；direct-browser provider 仍有 key exposure/CORS 風險。 |
| Build | PASS | `npm run build` 與 `npm run build:pages` 均成功；存在 chunk size 與 ineffective dynamic import 警告。 |
| Tests | PASS | TypeScript 0 error；Vitest 78 files / 827 tests pass；publication routing Playwright 2/2 pass。 |
| GitHub Pages | WARNING | Pages-only base、router basename、PWA paths、SPA fallback 與本機 `/lunartide/` preview 已通過 pageerror 0、console.error 0、assets HTTP error 0；尚無線上 deployment 證據。 |
| Documentation | PASS | README、getting started、architecture、features、design language、known issues、devlog、journal、changelog 與 roadmap 已建立。 |

## Repository audit

- Branch: `main`
- Remotes: none at audit time
- Git history: 1 commit
- Tracked files at audit time: 284
- Working tree: heavily modified，且含大量未追蹤的現行 source、tests、assets 與 docs
- Loose Git objects: 約 700 MiB；publication 前應在安全備份後評估 housekeeping，但這不是刪檔授權

## Required owner decisions

1. 選定專案 license，或明確維持 source-available / all-rights-reserved。
2. 決定是否公開 commit author email；如否，授權改寫唯一 commit metadata。
3. 完成第三方及原創 assets 的逐項來源與散布權確認。
4. 人工審查首次 staged file list；禁止 `git add .`。

## Local Development Contract evidence

- `npm run dev`：`http://localhost:5173/` 仍以 `/` 啟動，不需要 `/lunartide/`。
- 隔離 fixture browser smoke：Home Shell visible，點擊主要導航進入 `/chat`。
- Localhost：pageerror 0、console.error 0、asset/network HTTP errors 0。
- Pages preview：`/lunartide/` Home Shell visible，導航進入 `/lunartide/chat`，pageerror 0、console.error 0、asset/network HTTP errors 0。
- Browser storage 與 provider 設定程式碼未更改；兩個 origin 的 localStorage / IndexedDB 按 browser security model 各自隔離。

在上述 blocking issues 全部歸零前，不得標記 READY，也不得直接建立 public repository。

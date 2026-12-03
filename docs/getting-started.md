# Getting Started

## Requirements

- Node.js 24
- npm（使用 repository 內的 `package-lock.json`）
- 現代 Chromium、Firefox 或 WebKit browser

## Install and run

```bash
git clone <repository-url>
cd noctivelle-app
npm ci
npm run dev
```

開啟 `http://localhost:5173/`。開發伺服器固定使用根路徑 `/`；不需要也不應加入 `/lunartide/`。

## Local data

Noctivelle 會在 browser origin 下使用 localStorage、IndexedDB、Cache Storage 與 service worker。既有 `lunartide-*` 名稱是資料相容識別，會繼續保留。不同 origin（例如 `127.0.0.1:5173` 與 GitHub Pages）資料彼此隔離。清除 site data 會移除本機內容，操作前先使用應用內可用的匯出功能。

AI provider 由 Settings 內配置。不要把真實 API key 寫進 `.env`、測試 fixture 或原始碼。直接從 browser 呼叫 provider 仍受 CORS、provider policy 與金鑰暴露風險限制。

## Verification

```bash
npm run typecheck
npm test
npm run build
```

GitHub Pages 專用 build：

```bash
npm run build:pages
npm run preview:pages
```

Pages build 的 base 是 `/lunartide/`；一般 build 與 `npm run dev` 仍是 `/`。

## Common failures

- Port 5173 已被占用：停止原程序；此專案使用 `strictPort`，不會悄悄換 port。
- 首次載入卡在 splash：檢查 logo asset、console 與 service worker cache。
- AI provider offline：確認 endpoint、CORS、credential 與 browser network policy。
- Deep-link on Pages：deployment artifact 必須包含由 workflow 產生的 `404.html` fallback。

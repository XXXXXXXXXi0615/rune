# Architecture

## Application shell and routing

`src/main.tsx` 負責全域樣式、appearance restore、migration、mobile shell、boot splash 與 service worker。`src/App.tsx` 以 `BrowserRouter` 和 lazy route modules 組成 route tree；`basename` 取自 Vite `BASE_URL`，因此本機為 `/`，Pages build 為 `/lunartide/`。

`AppShell` 擁有全域 navigation、wallpaper、dock、island 與跨頁 overlays。部分 object-memory routes 在主 Shell 外使用專用 `ObjectsLayout`。

## State and domain ownership

- `useAppStore`：profile、auth、legacy/shared application state 與多項 migration ownership。
- Domain stores：Chat、Journal、MoonRead、Focus、Quest、Health、Diet、Ledger、Wallpaper、Music 等各自管理資料與狀態。
- Drawer / modal stores：只管理跨頁 overlay state；頁面內 sheet/dialog 多為 component-local state。
- TIDEBOUND focus：`useFocusSessionStore` 是計時與 session state 的唯一權威；其他功能只讀取或訂閱。

Store schema 與 persistence key 是相容性邊界，不應為部署重命名。

## Persistence

- localStorage：Zustand persist stores、偏好、索引與小型結構化資料。
- IndexedDB：圖片、wallpaper、閱讀資產、credentials 等不適合塞入 JSON 的資料。
- Cache Storage / service worker：app shell 與靜態資產；不應 cache provider API response 或使用者資料。
- Native secure storage：Capacitor 可用時保存 provider credentials；web fallback 仍屬該 origin 的本機資料。

GitHub Pages 與 `localhost` 是不同 origin，資料不共享，也不需要 migration 到 `/lunartide/`。

## Assets

- 編譯期 assets 放在 `src/assets`，交由 Vite hashing 與 base rewrite。
- 原樣公開 assets 放在 `public`；runtime URL 必須尊重 `import.meta.env.BASE_URL`。
- 使用者匯入檔案只進 browser storage，不應進 repository。

## AI providers

Provider metadata、request adapters、credential storage 與 runtime 分離。OpenAI-compatible、Anthropic、Google 及 local/custom endpoints 由使用者在 Settings 配置。GitHub Pages 沒有 server-side secret boundary；直接 browser transport 可能因 CORS 或 provider policy 失敗。

## Static deployment

`vite.config.ts` 只在 `pages` mode 設 `base: '/lunartide/'`。Pages workflow 產生 `404.html` 作為 SPA deep-link fallback，並在 CI 成功後才部署。這不等同於 provider 或 native feature 的完整 production hosting。

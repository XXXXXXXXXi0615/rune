# Known Issues

## CSS minification disabled

`vite.config.ts` 目前設定 `cssMinify: false`。Lightning CSS 在 bundle minify 階段曾對 `@keyframes record-spin` 回報解析錯誤；需定位上游 CSS block 後才能移除 workaround。

## ResizableEditorWindow imperative frame workaround

`ResizableEditorWindow.tsx` 仍以 `style.setProperty(..., 'important')` 對抗不明 cascade，尚未完全回到 React state-driven rect。

## GitHub Pages limitations

- BrowserRouter deep-link 依賴 deployment workflow 產生 `404.html` fallback。
- GitHub Pages 沒有 server-side credential boundary；直接 provider request 可能暴露 key 或遇到 CORS。
- 正式 Pages deployment 尚未執行，因此目前只有本機 artifact／preview 證據。

## Publication blockers

- 專案授權尚未選定。
- 第三方與原創 product assets 尚未完成逐項公開散布權審核。
- 唯一 Git commit author metadata 含個人 email，需由 owner 決定接受或改寫。
- 工作樹含大量尚未納入 Git 的現行 source 與測試；第一次正式 commit 必須人工分批審查，禁止直接 `git add .`。

## Runtime acceptance still open

真實 AI provider、Capacitor 實機、完整跨 browser regression 與正式 Pages URL 均不能由單次 static build 推定通過。

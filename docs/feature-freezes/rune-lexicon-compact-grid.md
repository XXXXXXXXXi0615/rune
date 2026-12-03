# Freeze — Rune Lexicon Compact Pill Grid (browse ≠ review)

Status: **FROZEN** (registered 2026-11-23 under the Owner's Daily Rotation Production GO directive §1).
Owner acceptance cited: 2026-11-23 「Owner 已查看正式 `/moonlex` 的最新畫面。目前三欄膠囊網格的視覺方向可保留，不再重建大型沉浸式翻卡頁面。」

## Scope (frozen surfaces)

`src/features/moonlex/wordFolders/study/LexiconStudySurface.{tsx,css}` plus the `study` / `quiz` branches in `MoonLexPage.tsx`.

Frozen contract:

- Three-column pill grid (`repeat(3, minmax(0,1fr))`, 64px pills, 12px gap) for the folder's words; centered single-line text with ellipsis, optional reading, 9px favorite star.
- Clicking a pill opens the word detail: responsive `min(420px,100%) × min(76dvh,520px)`, prev/next with disabled bounds, star, audio, close; Escape / close / scrim each return focus to the source pill; the panel takes focus on open; the workspace behind is `inert`.
- Browsing writes **nothing**; the detail hint states that it does not record results or mastery.
- The only scoring door is 「開始測驗「{詞夾}」」 → the untouched `StageOneStudy` (quiz branch); the quiz surface has no second back nav and no pill grid.
- Glass is alpha `color-mix` without `backdrop-filter`; `prefers-reduced-transparency` → opaque Pearl surfaces; reduced motion and forced colors supported.
- No Dock occlusion, zero horizontal overflow at 320/360/390/430.

## Evidence

- `docs/reports/rune-lexicon-compact-grid.md` (17 tests, both engines; before/after evidence folder)
- `e2e/moonlex-compact-grid.spec.ts` green on chromium + webkit at registration time (webkit: 1 disclosed CDP-only skip).

## Test command

```bash
npx playwright test e2e/moonlex-compact-grid.spec.ts --project=chromium --project=webkit
```

## Reopen conditions

Any change to the grid geometry, the detail dialog, the browse-writes-nothing rule, or the quiz entry contract requires an Owner-approved reopen.

## Round amendment (authorized)

The Daily Rotation directive (§4) adds a Daily Recommendation section elsewhere on the home; the grid, detail and quiz contracts above are untouched by it.

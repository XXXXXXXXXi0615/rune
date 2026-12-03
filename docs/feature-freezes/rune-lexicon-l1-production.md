# Freeze — Rune Lexicon L1 Production (folder home, reading UX, explicit quiz)

Status: **FROZEN** (registered 2026-11-23 under the Owner's Daily Rotation Production GO directive §1).
Owner acceptance cited: the L2 gate answer 「視為已簽核，直接實作 L2」 (accepts the L1 fly-back trade-off and the L1 reading UX) and the Owner's 2026-11-23 statement 「目前三欄膠囊網格的視覺方向可保留，不再重建大型沉浸式翻卡頁面」 after reviewing the production `/moonlex`.

## Scope (frozen surfaces)

- `/moonlex` daily home: `MediaStage` (L2, separate freeze) + six mini folders + 最近單字, rendered by [LexiconHomeCompact.tsx](../../src/features/moonlex/wordFolders/home/LexiconHomeCompact.tsx) inside [MoonLexPage.tsx](../../src/pages/MoonLexPage.tsx).
- Folder → reading panel → explicit quiz flow:
  - reading shows term, phonetic/reading, meanings, example + exampleTranslation, progress `i / N`, ☆, 朗讀, ◀▶, Home/End;
  - the only door to scoring is 「開始測驗「{詞夾}」」 → `StageOneStudy` (judgment buffer, `practiceRecords`, Undo, scheduling unchanged);
  - reading and browsing write **nothing** (no `practiceRecords`, no mastery change);
  - leaving the study surface unmounts at `mode === 'returning'` (the accepted anti-flash fix; the fly-back animation is intentionally not played on the daily exit);
  - focus returns to the folder that opened the study surface.
- Folder derivation: `deriveStoreFolders` / `filterFolderMemberships` (six folders, 今日新詞 = `selectTodayVocabulary` priority queue — **not** a rotation).

## Explicitly not part of this freeze

Wordbook schema/persistence (`useMoonLexStore`), the L0.1 prototype, `/moonlex?view=collage` legacy entry, the L2 media stage, the compact grid (separate freeze), and the Daily Recommendation record (separate contract).

## Evidence

- `docs/reports/rune-lexicon-l1-production-integration.md` (OWNER REVIEW READY, gate answer recorded)
- `docs/reports/rune-lexicon-l1-reading-ux.md`, `rune-lexicon-l1-unified-folders.md`, `rune-lexicon-l1-brand-ia-correction.md`
- `e2e/moonlex-home-l1.spec.ts` (17 tests), `e2e/moonlex-gf08-production.spec.ts` (13 tests) — both green on chromium + webkit at registration time.

## Test command

```bash
npx playwright test e2e/moonlex-home-l1.spec.ts e2e/moonlex-gf08-production.spec.ts --project=chromium --project=webkit
```

## Reopen conditions

Any change to the six-folder definition, the reading panel fields, the quiz entry contract, the read-writes-nothing rule, or the anti-flash unmount point requires an Owner-approved reopen.

## Round amendment (authorized)

The 2026-11-23 Daily Rotation Production directive (§4) authorizes inserting a **Daily Recommendation section** on the home between the media stage and the folder home. That addition is recorded here as an Owner-authorized amendment; the folder, reading and quiz contracts above are unchanged by it.
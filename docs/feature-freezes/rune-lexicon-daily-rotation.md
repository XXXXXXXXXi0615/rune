# Rune Lexicon — Daily Rotation Freeze (Phase 1 Production)

- **Freeze ID:** `RUN-LEX-DAILY-ROTATION-1`
- **Status:** **FROZEN** (Owner final acceptance 2026-11-23)
- **Owner acceptance:** 正式批准 Daily Rotation Freeze — final sign-off on the existing Production delivery, not a new build phase. Four manual checks on the real Rune `/moonlex`:
  1. 今日推薦 shows five English/Japanese words.
  2. Tapping a recommended word shows the correct meaning and source.
  3. Reload keeps the same day's list unchanged.
  4. Manually favoriting a word adds it to the existing Wordbook; unfavorited words are never auto-written.
- **Owner quote:** 「畫面與功能均符合預期，正式批准 Daily Rotation Freeze。」
- **Data owner (single):** `src/features/moonlex/daily/`
- **Single storage key:** `lunartide-moonlex-daily-v1`
- **No secrets, no API keys, no private Wordbook data** are recorded in this document.

## 1. Scope

Frozen surfaces (this document is authoritative for all of them):

- Daily Recommendation production module `src/features/moonlex/daily/` (record, policy, catalog mapping, hook, UI, CSS, unit tests).
- Candidate batch `src/data/lexicon/daily-candidates-v1.ts`.
- The daily wiring inside `src/pages/MoonLexPage.tsx` (section placement, preference memo, 今日新增/待複習 counters, `adoptRecommendation`).
- The acceptance spec `e2e/moonlex-daily-recommendation.spec.ts`.
- The `vitest.config.ts` include line that registers the daily unit tests.
- Protected neighbouring surfaces (unchanged by the Daily round, byte-identical): L1 folder home / reading UX, L2 media stage, compact pill grid, Wordbook store and practice records.

Out of scope (still governed by their own documents): Map, Dock, Settings, Chat, and every other Freeze in `AGENTS.md`.

## 2. Product contract — Daily Recommendation

- 每日最多五詞.
- 預設 EN 3／JA 2; legal backfill when one language pool is short (`policy.ts` alternation, EN first).
- 同日固定: the day's list is persisted once and re-used for the rest of that civil day.
- 跨日不重複 until the available candidate pool is exhausted (`issuedIdentities` guards repeats; pruning `days` never drops them).
- 日期以保存的 `studyTimeZone` 為準 (`Intl` civil-day arithmetic, DST-safe); 時區變更不得偷偷重抽已發行詞 — a saved zone is never re-read from the device.
- 閱讀不記錄練習分數: opening the detail, browsing pills, sources and management write nothing.
- 僅明示收藏操作可加入 Wordbook: existing entry → `starWord(id, true)`; otherwise exactly one `addEntryAction` (favorite on, tag `推薦`, `source.type:'import'`, mastery `new`). No auto-favorite, no practice record, no mastery mark.
- 今日推薦／今日新增／待複習 三者語義獨立: 今日推薦 = the daily batch (independent key); 今日新增 = Wordbook entries created since local midnight; 待複習 = the existing review schedule (`selectDueCount`-driven review folder).
- 候選不足時誠實顯示 `partial` (剩餘數量) 或 `exhausted`; no silent repetition, no fabricated filler.
- EN candidates carry no phonetic and no examples (no licensed data); nothing is invented. JA difficulty is a frequency proxy, explicitly labelled as such (not JLPT).

## 3. Persistence contract

- Single writer: `src/features/moonlex/daily/dailyRecord.ts` (record + CAS) and `useDailyRecommendation.ts` (the only module that reads/writes the key).
- Envelope `{version:1,state}`; strict whitelists: state exactly `modelVersion / studyTimeZone / revision / cycle / catalogSignature / issuedIdentities / days`; day exactly `dayKey / assignedAtMs / supply / identityKeys / sourceVersions`; unknown fields fail closed.
- Cross-day uniqueness of identities; ≤5 identities per day; `dayKey` must equal `studyDayKey(assignedAtMs, studyTimeZone)`.
- `days` cap 366 (`pruneDays` drops the oldest day; `issuedIdentities` is never pruned).
- **semantic CAS** (`commitDailyRecord`): a missing key equals the fresh record (first allocation writes); bytes that parse to the same record are the same record regardless of formatting/key order; valid different bytes are adopted with no rewrite by the adopter; invalid bytes are refused with the original bytes preserved. Revision increments only on real writes.
- 跨分頁 adopt: `storage` events re-sync; an adopting tab never overwrites the other tab's valid bytes.
- 損壞 fail-closed: `corrupt-json` / `unknown-field` / `unsupported-version` / model / zone / day / duplicate / quota problems surface as a degraded section; bytes stay untouched.
- 匯出（download of the exact bytes）／匯入（validated, write-refused when invalid）／明示重設（two-step confirm removes only this key）.
- 單 Key 回退: removing `lunartide-moonlex-daily-v1` rolls the feature back without touching the Wordbook; the next page load re-allocates.

Protected — must not be modified by any Daily work:

- `lunartide-moonlex-v1` key, its envelope (`{version:2,state}`), its schema (`schemaVersion: 2`), its per-field whitelists, and its responsibility for practice records (`useMoonLexStore.ts`).
- No second Wordbook store may be introduced.

## 4. Candidate catalog

- First batch: **240 entries** (EN + JA), `DAILY_CANDIDATES_VERSION = '2026-11-23'`, `DAILY_CANDIDATES_COUNT = 240`.
- Catalog signature: `e52801c32f10abe9b85d3f73b49b69e5f5ff0043a2d405f6af2f7ab5f32c0c00` (content signature computed by the verified importer).
- Checksums and provenance: `docs/reports/evidence/rune-lexicon-daily-rotation/import/ATTRIBUTION.md`; the bundle file hash is in §6.
- Licences and attribution duties (in-app 資料來源 entry + `DAILY_SOURCES` strings):
  - **JMdict** — CC BY-SA 4.0, © Electronic Dictionary Research and Development Group (EDRDG), https://www.edrdg.org/ · regular-update duty; the distributed candidate bundle inherits CC BY-SA 4.0.
  - **Open English WordNet 2025** — CC-BY 4.0, © Global WordNet Association, https://en-word.net/.
  - **CEFR-J Wordlist Ver 1.6** — used with citation, compiled by Yukio Tono (Tokyo University of Foreign Studies), https://www.cefr-j.org/ · A1–B2 levels only.
- JA difficulty = frequency proxy only, not JLPT.
- EN has no licensed phonetics or example sentences; no fake data may be substituted.
- At 5 words/day this batch supplies **48 full recommendation days**; afterwards the surface honestly reports `exhausted`. The first batch must never be described as an unlimited permanent source.
- Updating the catalog requires a separate, verified import round: source review, licence review, quality checks, checksums, a new batch version and signature, and an evidence record. A new batch does not reopen the UI.

## 5. Frozen surface integrity (SHA-256, 2026-11-23)

| File | SHA-256 |
|---|---|
| `src/features/moonlex/daily/dailyRecord.ts` | `3c660a3305938a5fff7b4c9563a106d523430ba8f8279336ed0d761443e3f6d5` |
| `src/features/moonlex/daily/policy.ts` | `202b1c0181c7b16aba5a4bb77c2cb4c678624a3624e3d4f2a922b89ec85ccf0b` |
| `src/features/moonlex/daily/dailyCatalog.ts` | `ac312d13d43ea8ab4c0e25087009948d5231530c5503c58b24dc651f3e9730b1` |
| `src/features/moonlex/daily/useDailyRecommendation.ts` | `8afb699864f625c62fe61437630a4bd38310a8bc60ebb15f573890637c2019a5` |
| `src/features/moonlex/daily/DailyRecommendationSection.tsx` | `dceabd845941728ffd51b92b115be32a8fe9c3e405ff9f17007c7e647c7ece14` |
| `src/features/moonlex/daily/dailyRecommendation.css` | `b461ad8c8cc2f49b6a20af8e59263f6c11c2d2e927782bb601600f4f6c1a220b` |
| `src/features/moonlex/daily/dailyRecord.test.ts` | `49cae6d18dd9b34a81702636d280a6c1772194ab685da938a8c6269f77b951d8` |
| `src/features/moonlex/daily/policy.test.ts` | `6b712ab4e1a22456695653540ed8ec5bb9356b75d4abf7a96895ddfa41220975` |
| `src/data/lexicon/daily-candidates-v1.ts` | `00142f61536c12985a9a7a33f19a3aff133abb1fc19b1a63b4bc9746d887e5b0` |
| `src/pages/MoonLexPage.tsx` | `957ce8f3a3992a0e3124af8c63a6003d05e1ad5f65d9e91393103704713800ef` |
| `e2e/moonlex-daily-recommendation.spec.ts` | `71e7f8c5588b2d552dcc8d4ced2f787cb2b9711b7e51689de0af916b773a17ba` |
| `vitest.config.ts` | `36de24c8512352286d4df27cf6ac94e2588e62e96b8098bb207a5bc68bb8c6e6` |

Protected neighbouring files (must stay byte-identical while Daily is frozen):

| File | SHA-256 |
|---|---|
| `src/features/moonlex/catalog.ts` | `e4864fb6657e52c96c9f519347c961934b6367f75ee162e160d884e9cd1817d3` |
| `src/features/moonlex/dailyAssignment.ts` | `b95829e953abe221de66727f743affc332ed287fb678687499776db9298af059` |
| `src/features/moonlex/wordFolders/home/LexiconHomeCompact.tsx` | `a6a4a12b87e2f0b5efd6b60b3ec44a34a70868973b6ea89c5867ef590d2480ff` |
| `src/features/moonlex/wordFolders/home/LexiconHomeCompact.css` | `714f5004ac8df358dcf3b637516c8ff0409e3757febf1dd075a054430e33d0ec` |
| `src/features/moonlex/wordFolders/study/LexiconStudySurface.tsx` | `3dff8db6c455b6177822437979aa68ee642675ea2eaae9194ec79c72f022fc82` |
| `src/store/useMoonLexStore.ts` (Wordbook owner) | `2f19b03ce949a24b59fa8096baff811eac5159a4c789ed9d1f0ace233f39b056` |
| `src/styles/moonlex.css` | `599d97ff138c8aee3f7b830d56b883c104be9e9d64baa2707be8a441335571d6` |
| `e2e/moonlex-home-l1.spec.ts` | `893957c577193c0a003be0ab465d06d4118c1c692f460b67dd47ad12afec51b0` |
| `e2e/moonlex-gf08-production.spec.ts` | `ea6c35d567f19c4e1bb5a10730f20d5a36931a398f2b7dbeac0301defb19a293` |
| `e2e/moonlex-compact-grid.spec.ts` | `17165e6dbb3ab7c474124fdefbe45e6f9238de786646c81f19d56bb68d8ffd96` |
| `e2e/moonlex-l2-media-stage.spec.ts` | `e16bd20a2f5c4bda3d58a82c7d51d81ccf5f97d3c4ee139ce6b68d5df03c6c85` |

`AGENTS.md` is the registry itself and is not hashed here. The freeze assumes the registration
row added in `AGENTS.md` plus the three earlier Lexicon freezes
(`rune-lexicon-l1-production.md`, `rune-lexicon-l2-local-video.md`, `rune-lexicon-compact-grid.md`).

## 6. Source baseline and evidence

- Round checkpoint: `docs/reports/checkpoints/rune-lexicon-daily-production-20261123T173823/` (14 files + `baseline-sha256.txt`; captured before implementation). Integrity after implementation: only `MoonLexPage.tsx`, `vitest.config.ts`, `AGENTS.md` changed; Wordbook store, `moonlex.css`, `catalog.ts`, `dailyAssignment.ts`, the home/grid components and the four regression specs stayed byte-identical.
- Delivery report: `docs/reports/rune-lexicon-daily-production.md`.
- Evidence dir: `docs/reports/evidence/rune-lexicon-daily-production/` — `before/` 6 PNG, `after/` 18 PNG, 2 smoke PNG; `INDEX.sha256` 25/25 verified after the freeze-round run.
- Test evidence:
  - **Re-executed at freeze time:** `e2e/moonlex-daily-recommendation.spec.ts` **40/40** (chrome-local 20 + webkit 20, runtime errors 0).
  - **Referenced prior acceptance evidence (not re-executed this round, source proven byte-identical):** L1 / GF-08 / grid / L2 regressions **141 passed / 1 skipped / 0 failed** (skip = grid `prefers-reduced-transparency` CDP-only on WebKit); `tsc -b` 0; `vitest` 264 files / 2358 tests (first run); `npm run build` ✓ 813 ms; `git diff --check` clean; ESLint on the daily module and the candidate bundle 0 problems; `MoonLexPage.tsx` lint identical to the checkpoint copy (5 errors + 1 warning, pre-existing).
  - Drift proof: `find src e2e -newermt <last verified evidence INDEX>` returned nothing between the delivery verification and this freeze round; the freeze round itself re-ran only the acceptance spec and refreshed screenshots.

## 7. Known limitations (kept, not fixed by freeze)

- Unidentified vitest intermittent: one run in the readiness round (2343/2344) with three green re-runs and zero source delta. Never identified; **not** claimed resolved.
- `MoonLexPage.tsx` pre-existing lint debt (5 errors + 1 warning in the legacy deck block) — unchanged by design.
- WebKit cannot emulate `prefers-reduced-transparency` without CDP → the grid spec skips that one rule on WebKit only.
- The 240-word batch supplies 48 full days, then `exhausted`; no silent extension.
- EN candidates have no licensed phonetics/examples; JA difficulty is a frequency proxy (not JLPT).
- `document.body.scrollWidth` carries a pre-existing 8px wallpaper bleed (`.global-wallpaper`); `documentElement` horizontal overflow is 0.
- Long JA terms ellipsize inside 320–390px pills (full text in the detail dialog).

## 8. Rollback (minimum, evidence-backed)

1. Delete `src/features/moonlex/daily/`, `src/data/lexicon/daily-candidates-v1.ts`, `e2e/moonlex-daily-recommendation.spec.ts`, and the `vitest.config.ts` daily include line.
2. Restore `src/pages/MoonLexPage.tsx` from the checkpoint bytes (`bytes/src_pages_MoonLexPage.tsx`, SHA `5f51afee…`). Optionally restore `vitest.config.ts` (SHA `01f70cfc…`).
3. Remove the single daily key (`localStorage.removeItem('lunartide-moonlex-daily-v1')` or the surface's 重設推薦). The Wordbook never needs rollback: it was written only by explicit adoption through the canonical owner.

## 9. Reopen rules

- Any change to the frozen UI, copy, layout, behavior, policy, record schema, key name, or CAS semantics requires an explicit **Owner reopen authorization** naming the surface and the allowed change.
- A new candidate batch is its own verified import round (sources, licences, quality, checksums, new version + signature). It may update the bundle and the sources disclosure, but must not silently alter existing records; `issuedIdentities` must continue to prevent repeats.
- Bug fixes require concrete evidence of a real defect (reproduction or failing test); freeze is not a reason to refactor or modernize.
- Wordbook schema, storage key and practice-record responsibilities remain outside any Daily reopen.
- Known limitations in §7 are not authorization for open-ended rework.

## 10. Test command

```
npx playwright test e2e/moonlex-daily-recommendation.spec.ts --project=chrome-local --project=webkit
```

(Replace `chrome-local` with `chromium` where the bundled Chromium browser is installed.)
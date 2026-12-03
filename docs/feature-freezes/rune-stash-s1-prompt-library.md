# Rune Stash Prompt Library — S1 Freeze

Status: **FROZEN**<br>
Effective: **2026-10-26** (user final visual sign-off)<br>
Surface: Rune Stash → Prompt Library (`src/components/stash/PromptLibrary.tsx` + `.css`)<br>
Phase: S1 detail presentation / density / scroll ownership closure

Acceptance report: `docs/reports/rune-stash-s1-final-closure.md`<br>
Evidence: `docs/reports/evidence/rune-stash-s1-final-closure/` (52 files incl. `INDEX.md`)

## 1. Why this phase existed

1. A single-paragraph Prompt whose title was derived from its own body rendered an
   **empty detail body**. The duplicate-title suppression compared both sides after
   truncation, so the only paragraph matched its generated title and was removed.
2. Chinese long Markdown read as an oversized preview (`15px / 24.75px`).
3. The detail used a grid whose optional source/tags rows could drift, allowing the
   body/footer relationship to become inconsistent.
4. WebKit hit-tested the next card's action row above an open card menu, making
   `删除` unclickable on non-last cards.

## 2. Canonical ownership

| Layer | Owner | State |
| --- | --- | --- |
| Prompt data + schema + persistence key | `src/utils/inspirationStorage.ts` (`lunartide_inspiration_items`) | **UNTOUCHED by S1**; category-only change authorized as S1.2 (§10) |
| Prompt Library presentation | `src/components/stash/PromptLibrary.tsx` / `.css` | **S1 changed** |
| Markdown rendering | `renderPromptMarkdown` | **UNTOUCHED** |
| Canonical Prompt Markdown (`content`) | persisted Inspiration item | **never rewritten by S1** |
| Rune Stash data (`lunartide-rune-stash-v1`) | `useRuneStashStore` | **UNTOUCHED** |
| Cursor Library (`lunartide-rune-cursor-v1`) | cursor module | **UNTOUCHED** (Wait PNG recorded only) |
| Chat / Memory / Journal / Auth / Companion / Dock / Navigation | — | **UNTOUCHED** |

S1 introduced no new store, no second Prompt store, no storage key, no schema version,
no migration, no route, and no write-back of normalized data.

## 3. Frozen presentation contract

**Detail layout**
- `.prompt-detail` is a flex column (`display:flex; flex-direction:column`).
- `header`, `.prompt-detail-source`, `.prompt-detail-tags`, `footer` are `flex:0 0 auto`.
- `.prompt-markdown` is `flex:1 1 auto; min-height:0; overflow-y:auto` and is the
  **only scroll owner** in the detail.
- Body bottom equals footer top in every tested viewport; the footer can never cover
  body content.
- Source and tags remain optional rows; their presence or absence must not change the
  scroll ownership rule.

**Title**
- Header title is clamped to two lines (`-webkit-line-clamp:2`), `overflow:hidden`,
  `overflow-wrap:anywhere`, `font-size:1.1875rem`, `font-weight:650`,
  `line-height:1.35`.
- A long title must not grow the header indefinitely; measured header footprint stayed
  within `130px` across the S1 matrix.
- Header close control remains 44×44.

**Body typography (measured, canonical)**
- `font-size: .875rem` (14px), `font-weight:400`, `line-height:1.6`
  (22.4px), `letter-spacing:.01em`.
- Paragraph margin `.55em` (7.7px); list item margin `.22em` (3.08px);
  `strong` 600; headings 600.
- `user-select:text`; full long-content scrolling; `scroll-padding-bottom:20px`.
- Text selection and exact clipboard copy operate on canonical `content`.

**Footer**
- Footer buttons remain 44px high, `flex-shrink:0`; actions are
  `加入收藏／取消收藏`, `复制原文`, `编辑`.
- On narrow surfaces the footer may scroll horizontally rather than compress below
  44px.

**Card menu (WebKit)**
```css
.prompt-card:has(.prompt-card-menu){z-index:4}
```
- Applies only while a card menu is open; resting card geometry and appearance are
  unchanged. This protects existing delete behavior.

## 4. Frozen data / rendering contract

- Canonical Markdown is **never** rewritten, trimmed, regenerated, or normalized for
  display or copy.
- Save → reload preserves the same Prompt ID and **byte-identical** `content`
  (including leading/trailing whitespace, tabs, quotes, code fences, final newlines).
- Duplicate generated-title suppression is presentation-only:
  - Paragraphs are compared using their **full, untruncated** normalized text.
  - A paragraph equal to the title is removed only when another non-empty block
    remains.
  - Headings may use the truncated comparison; the last non-empty block is never
    removed.
- Favorite, edit, cancel, save, save-failure recovery, delete, dirty guard, search,
  compact pill list, and existing Prompt metadata (`title/content/tags/source/pinned`)
  remain in force.
- Prompt categories are read through `PROMPT_CATEGORIES` /
  `resolvePromptCategory`; unknown values resolve to `other`.
- Category values are `airp`, `work`, `study`, `visual_generation`, `other`
  (S1.2 authorized category-only amendment, §10); `other` remains last.
- A missing category (legacy Prompt) resolves to `other` and is **not** written
  back on load.

## 5. Modification boundary

Changes to the frozen contracts in §3 and §4 require a documented reopen. Without a
reopen, do not change:

- detail layout / flex ownership / body scrolling or typography;
- title clamp or header geometry;
- footer actions, sizing, or placement;
- duplicate-title suppression semantics;
- canonical Markdown handling or copy behavior;
- the card menu z-index rule;
- data ownership, storage key, schema, or category resolver behavior.

Explicitly out of scope and prohibited by this freeze:

- S2 Markdown Toolbar;
- Cursor Gallery or any Cursor module change;
- Chat, Memory, Journal, Auth, Companion, Dock, Navigation;
- a second Prompt store or a second persistence key;
- rewriting existing Prompt categories or content.

The category-only S1.2 amendment (`visual_generation` / `圖像／影片`) was explicitly
authorized on 2026-10-26 and is recorded in §10. It does not alter §3.

## 6. Acceptance evidence

Verified source hashes (SHA-256):

```
c2a2c9363d2d834b41fa5e670c0f1e3732a6a1f88e7872ea95907753cf87ca45  src/components/stash/PromptLibrary.tsx
1b5d502b7f6bea013475c1698d4fa533bd3ce8a3e0b8830e682ac1ad91c893a7  src/components/stash/PromptLibrary.css
13387ae4de43df4823d68150bf294ba6bf2d0f06ce162cc60082a546bcddbc0f  e2e/rune-stash-prompt-library-s1.spec.ts
c268e5309c3bd3d826a1319823365a2bc9384457c4e37e87e3e14de06cd53dc9  e2e/rune-stash-s1-final-closure.spec.ts
2c6a0a7657c0df2fd57e80cabbcc833f55815f36df2df99f28c34fd5f5e3323d  e2e/rune-stash-s1.2-visual-generation.spec.ts
7d2cfc115a08590879d410a94c5464d74b46f286c8c458a971e83d9dca79022a  src/utils/inspirationStorage.ts
2099f4b7bef2b275f76aebab6716875a5d75e2a81c7cfe4a4bdfb96c590463dc  src/utils/inspirationStorage.test.ts
```

`e2e/rune-stash-prompt-library-s1.spec.ts` changed once after the S1 freeze for the
S1.2 contract only (filter count `5 → 6`); its assertions are otherwise unchanged.
`PromptLibrary.tsx` / `.css` hashes are identical to the S1 freeze.
`e2e/rune-stash-s1.2-visual-generation.spec.ts` was amended again during final
acceptance (previous hash `bd59ee2e…`): a test-only `settleLayout()` wait was added
before screenshot capture — `.prompt-card` and the filter selection pill are driven by
framer-motion `layout` JS transforms that Playwright `animations: 'disabled'` does not
stop — plus a `settledCardGap` field in the matrix evidence JSON. **No assertion was
weakened or removed**; all 14 tests per engine and their expectations are unchanged.
A second test-only amendment followed (`71c142e3… → 2c6a0a76…`): `boot()` and
`reloadToPromptLibrary()` now call `expectComponentStyleApplied()`, which waits for a rule
only `PromptLibrary.css` can produce (`.prompt-filters` → `display: flex` and
`overflow-x: auto`) and reloads once when the component stylesheet has not entered the
cascade. WebKit intermittently renders the Prompt Library with the `<style>` element
present and its `sheet.cssRules` populated (155 rules) while computed styles are still UA
defaults (`min-height` 15px instead of 44px, `overflow-y: visible`, `font-size` 24px
instead of 19px), and it does not self-heal inside Playwright's 5s retry window. The gate
absorbs the race without relaxing any assertion — a genuinely unstyled page still fails.
This surfaced pre-existing S1-suite debt; see §12.

Evidence index: `docs/reports/evidence/rune-stash-s1-final-closure/INDEX.md`<br>
S1.2 evidence index: `docs/reports/evidence/rune-stash-s1.2-visual-generation/INDEX.md`.

> Evidence note (2026-10-26, S1.2 final acceptance): `e2e/rune-stash-s1-final-closure.spec.ts`
> rewrites its own PNG/JSON artifacts on every run, so re-running the frozen suite changes
> those bytes (screenshot encoding, generated IDs) without any change in measured outcomes.
> The S1 index was therefore regenerated from the bytes currently on disk and re-verified
> 51/51; the S1.2 index 52/52. No S1 production file, spec assertion, or frozen contract
> was modified by S1.2.

Key evidence:

- Blank-body before/after (`before-D1-en-blank-body.png`,
  `A-en-long-body-390x844-light-*.json`): text length `0` → `174`, one `<P>`,
  canonical `content` unchanged.
- Density before/after (`before-D2-zh-long-density.png`,
  `B-zh-detail-390x844-light-*.json`): `15px/24.75px` → `14px/22.4px`.
- Save/reload byte identity (`D-reload-exact-*.json`): `byteIdentical: true`.
- Scroll/footer metrics (`C-*`, `G-*`): body bottom equals footer top at all tested
  sizes.
- Cursor Wait PNG record (`F-cursor-wait-record-*.json`): `complete:true`, `48×48`;
  no Cursor change.

## 7. Official verification

```bash
npx playwright test e2e/rune-stash-prompt-library-s1.spec.ts e2e/rune-stash-s1-final-closure.spec.ts e2e/rune-stash-s1.2-visual-generation.spec.ts --project=chromium
npx playwright test e2e/rune-stash-prompt-library-s1.spec.ts e2e/rune-stash-s1-final-closure.spec.ts e2e/rune-stash-s1.2-visual-generation.spec.ts --project=webkit
npm run typecheck
npm run build
git diff --check
```

Results at S1 freeze: Chromium **40/40**, WebKit **40/40**, TypeScript **0 errors**,
build **PASS** (pre-existing chunk warnings only), `git diff --check` **PASS**.<br>
Results after the S1.2 amendment: combined three-spec suite **54/54 per engine**
(Chromium **54/54**, WebKit **54/54**), full Vitest **2098/2098** (230 files),
TypeScript **0 errors**, build **PASS**, `git diff --check` **PASS**.

Matrix covered: `360×800`, `390×844`, `430×932`, `390×500`, `1440×900` (430px Shell),
light/dark, both engines.

## 8. Reopen conditions

Reopen only with an explicit, scoped authorization that names the contract to change
and the reason. Minimum bar for any reopen:

- re-run both S1 specs on Chromium and WebKit;
- re-prove same-ID save/reload byte identity;
- re-measure body/footer separation and long-title header cap;
- preserve exact copy and canonical Markdown;
- keep the authorized category set (`airp`, `work`, `study`, `visual_generation`,
  `other`) and the storage key;
- record new evidence and update this freeze document.

## 9. Working-tree preservation

The Rune Stash files were already untracked/dirty before S1 and before this freeze.
Nothing was staged, committed, reset, cleaned, or overwritten. The freeze records the
existing state; it does not claim a clean worktree or a checkpoint commit.

## 10. S1.2 authorized amendment — `visual_generation` category

Authorized: **2026-10-26** (explicit user approval, category-only scope).<br>
Report: `docs/reports/rune-stash-s1.2-visual-generation.md`<br>
Evidence: `docs/reports/evidence/rune-stash-s1.2-visual-generation/` (52 files + `INDEX.md`)

### 10.1 Authorized change

Only `src/utils/inspirationStorage.ts` was changed in production:

- `PromptCategory` gains `visual_generation`;
- `PROMPT_CATEGORIES` gains `{ value: 'visual_generation', label: '圖像／影片' }`
  between `study` and `other`; `other` stays last;
- `resolvePromptCategory` accepts `visual_generation`; every other unknown value
  still resolves to `other`.

The existing Prompt Library category projection (filter rail, editor picker, card and
detail labels, label search) consumes `PROMPT_CATEGORIES`, so `PromptLibrary.tsx` and
`PromptLibrary.css` needed no change and remain byte-identical to §6.

### 10.2 Unchanged by S1.2

- Storage key `lunartide_inspiration_items`; no second Prompt store, key, schema
  version, or migration.
- Existing Prompt `id`, `title`, `content`, `tags`, `source`, `pinned`, `createdAt`,
  `updatedAt`, and original category.
- Load path never writes back; legacy Prompts without a category still resolve to
  `other` in memory only and their raw bytes stay unchanged.
- New Prompt default category remains `other`; the user must actively select
  `圖像／影片`; no AI/keyword auto-classification.
- §3 presentation contract (detail layout, typography, footer, card menu) untouched.
- S2 Markdown Toolbar, WYSIWYG, Cursor Gallery, Chat/Memory/Journal/Auth/Companion/
  Dock/Navigation are out of scope.

### 10.3 Verification

- Unit: category order/labels/resolver, legacy raw-byte preservation across all four
  legacy values, visual round-trip with exact Markdown, single canonical prompt key.
- E2E `e2e/rune-stash-s1.2-visual-generation.spec.ts` (14 tests per engine):
  six filter options and counts, `圖像`/`影片`/`visual` label search, editor picker,
  create → reload → edit with stable ID and exact content, legacy/unrelated-store
  integrity, and a `360×800 / 390×844 / 430×932 / 390×500 / 1440×900` × light/dark
  matrix (rail scrolls, last chip 44px and inside the rail, no document overflow,
  1440 renders in the 430px Rune Shell).
- S1 suite updated only for the filter count (`5 → 6`); all other S1 contracts
  re-passed.

## 11. Status

`visual_generation` / `圖像／影片` is part of the frozen S1 category contract as of
this amendment. Any further category, schema, or presentation change requires a new
documented reopen under §8.

## 12. Known WebKit debt surfaced by the S1.2 final acceptance (2026-10-26)

**Symptom.** A WebKit page load renders the Prompt Library while the component stylesheet
has not entered the cascade. Measured in a standalone Playwright probe against
`http://127.0.0.1:5173/stash` and against the built bundle served by `vite preview`:

| Measured | Value |
| --- | --- |
| `<style>` containing PromptLibrary.css | present in `<head>`, `sheet` non-null, `sheet.cssRules.length = 155`, not disabled |
| `getComputedStyle('.prompt-detail > footer button').minHeight` | `15px` (UA/flex-auto) instead of `44px` |
| `getComputedStyle('.prompt-markdown').overflowY` | `visible` instead of `auto` |
| `getComputedStyle` detail heading | `font-size 24px`, `font-weight normal`, `line-height normal`, `line-clamp none` instead of `19px / 650 / … / 2` |
| Recovery | does **not** self-heal within 2s of waiting, nor within Playwright's 5s `toHaveCSS` retry |
| Rate | 2/40 loads (dev, 360px light) and 2/30 loads (production `dist`, same probe); 0/45 in a later dark run; 0 in Chromium across every run in this verification |

**Scope.** It is a WebKit + page-load race, not a CSS authoring defect:
- it reproduces in the production bundle, so it is not a dev-server injection artifact;
- it hits arbitrary assertions and migrates between specs between runs;
- it appeared inside the frozen S1 suite while S1.2's own spec was not even part of the
  invocation (`rune-stash-s1-final-closure.spec.ts` alone, WebKit: 31 passed / 1 failed,
  same signature);
- Chromium never showed it in this verification.

**Mitigation applied (test-only, S1.2 scope).** `e2e/rune-stash-s1.2-visual-generation.spec.ts`
gained `expectComponentStyleApplied()` in its `boot()` / `reloadToPromptLibrary()` paths.
After the gate: S1.2 alone 28/28, S1.2 in the three-spec WebKit invocation 0 failures
(54/54 once, 106/108 with the two remaining failures inside the frozen S1 closure spec).

**Not done, deliberately.** The same gate has **not** been added to the frozen
`rune-stash-prompt-library-s1.spec.ts` / `rune-stash-s1-final-closure.spec.ts`, and the
three-spec invocation is therefore not deterministically green on WebKit. That requires
explicit authorization to touch the S1 acceptance harness (§8), or a project-wide
harness helper in `e2e/helpers/unlock.ts`. Recorded here so future S1 runs are judged
against real behavior rather than an assumed-clean baseline.

> S1.2 is now separately frozen: `docs/feature-freezes/rune-stash-s1.2-visual-generation.md`
> (`RUNE STASH S1.2 — ACCEPTED / FROZEN`, 2026-10-26). This document remains the parent
> contract for the Prompt Library itself. The WebKit stylesheet-cascade risk recorded in
> §12 is carried forward unchanged and is **not** a blocker for the S1.2 visual sign-off.

> W0 update (2026-10-26): root cause confirmed — a pending Google Fonts stylesheet
> (injected post-`load` by `index.html`) suspends WebKit's style application for the whole
> document. Deterministic reproduction and the minimal `index.html`-only fix proposal are
> in `docs/reports/rune-stash-s1.2-webkit-cascade-w0.md`. **F1 has since been applied in
> W1** (`index.html` only — non-blocking font sheet), and the frozen S1 specs were left
> untouched; see `docs/reports/rune-webkit-w1-font-nonblocking.md`. §12's warning about an
> unguarded frozen-spec harness remains true as a code fact, even though the underlying
> stall no longer reproduces after F1.

# Rune Stash S1.2 — `visual_generation` / 「圖像／影片」 — Freeze Record

**Status: ACCEPTED / FROZEN** (2026-10-26)

```
RUNE STASH S1.2 — ACCEPTED / FROZEN
```

This document freezes the S1.2 category amendment. It is built from the acceptance
report, the two evidence indexes, the boundary SHA-256 list and the test runs performed
during final acceptance. It is a documentation record only: **no production code was
changed to create it, and the working tree was not cleaned, staged or reset.**

- Acceptance report: `docs/reports/rune-stash-s1.2-visual-generation.md`
- Parent freeze (S1 Prompt Library): `docs/feature-freezes/rune-stash-s1-prompt-library.md`
- Evidence: `docs/reports/evidence/rune-stash-s1.2-visual-generation/INDEX.md` (52 entries),
  `docs/reports/evidence/rune-stash-s1-final-closure/INDEX.md` (51 entries)

## 1. What S1.2 is

A single category was added to the canonical Prompt taxonomy:

```ts
{ value: 'visual_generation', label: '圖像／影片' }
```

It is inserted between `study` (`學習`) and `other` (`其他`), giving six filter entries
including `全部`. Nothing else about the Prompt Library changed.

## 2. Canonical ownership (unchanged, frozen)

| Layer | Owner | Frozen state |
| --- | --- | --- |
| Category union / labels / resolver | `src/utils/inspirationStorage.ts` (`PromptCategory`, `PROMPT_CATEGORIES`, `resolvePromptCategory`) | single source of truth |
| Persistence | `lunartide_inspiration_items` + `lunartide:inspiration-updated` | unchanged key and event; no second store, key, schema or migration |
| Library projection | `src/components/stash/PromptLibrary.tsx` / `.css` | byte-identical to the S1 freeze; the rail, editor picker, card label, detail label and label search all derive from `PROMPT_CATEGORIES`, so S1.2 needed **zero** component change |
| Page shell | `src/pages/RuneStashPage.tsx` | unchanged |

## 3. Frozen data contract

- `visual_generation` round-trips create → reload → edit → reload with the same `id`,
  the same category and byte-identical Markdown (leading/trailing newlines, tabs, code
  fences preserved).
- Legacy items are never rewritten: loading does not write back, items without a
  category stay without one on disk, and the four legacy values `airp` / `work` /
  `study` / `other` load unchanged.
- Canonical Markdown is never trimmed or normalised. `save()` documents this
  intentionally.
- `lunartide-rune-stash-v1`, `lunartide-rune-cursor-v1` and `lunartide_data` are
  byte-unchanged across the flow.
- Display: `圖像／影片` appears in the filter rail, the editor category picker (five
  options), the card label and the detail header. Search matches the label (`圖像`,
  `影片`) and the value token (`visual`).

## 4. Boundary hashes (SHA-256)

```
7d2cfc115a08590879d410a94c5464d74b46f286c8c458a971e83d9dca79022a  src/utils/inspirationStorage.ts
2099f4b7bef2b275f76aebab6716875a5d75e2a81c7cfe4a4bdfb96c590463dc  src/utils/inspirationStorage.test.ts
c2a2c9363d2d834b41fa5e670c0f1e3732a6a1f88e7872ea95907753cf87ca45  src/components/stash/PromptLibrary.tsx
1b5d502b7f6bea013475c1698d4fa533bd3ce8a3e0b8830e682ac1ad91c893a7  src/components/stash/PromptLibrary.css
4b4c788e761a36fd3f2fb6a89e35e81fdebf5c7e3c9b243658fc8d7342995c3a  src/pages/RuneStashPage.tsx
13387ae4de43df4823d68150bf294ba6bf2d0f06ce162cc60082a546bcddbc0f  e2e/rune-stash-prompt-library-s1.spec.ts
c268e5309c3bd3d826a1319823365a2bc9384457c4e37e87e3e14de06cd53dc9  e2e/rune-stash-s1-final-closure.spec.ts
2c6a0a7657c0df2fd57e80cabbcc833f55815f36df2df99f28c34fd5f5e3323d  e2e/rune-stash-s1.2-visual-generation.spec.ts
```

`PromptLibrary.tsx` / `.css` and the two frozen S1 specs match the S1 freeze exactly
(the S1 library spec differs from its pre-S1.2 state only by the filter count `5 → 6`).
The S1.2 spec carries two **test-only** robustness helpers added during final
acceptance — `settleLayout()` (framer-motion `layout` transforms are not stopped by
Playwright `animations: 'disabled'`) and `expectComponentStyleApplied()` (§7). Neither
weakens an assertion.

## 5. Evidence

| Index | Entries | Verification |
| --- | --- | --- |
| `rune-stash-s1.2-visual-generation/INDEX.md` | 52 (28 PNG + 24 JSON) | `shasum -a 256 -c` → **52/52 OK** |
| `rune-stash-s1-final-closure/INDEX.md` | 51 | `shasum -a 256 -c` → **51/51 OK** |

Formal screenshot groups for the sign-off:

1. Category filter — `s12-filter-all-*` plus `s12-filter-visual-*` (20 viewport × theme ×
   engine cells) and `s12-search-visual-*`.
2. Editor Picker — `s12-editor-picker-360x800-light-{chromium,webkit}.png`.
3. Prompt Detail — `s12-detail-visual-390x844-light-{chromium,webkit}.png`.

Every matrix cell records `settledCardGap: 8` (20/20), `documentOverflow: 0`, a 44px
last chip inside the rail, and the expected shell (360 / 390 / 430; 1440 renders the
430px Rune Shell).

## 6. Verification results (as measured, 2026-10-26)

| Gate | Result |
| --- | --- |
| TypeScript (`npx tsc --noEmit`) | 0 errors |
| Unit (`npm run test -- --run`) | 230 files / 2098 tests passed |
| Unit — owner (`npx vitest run src/utils/inspirationStorage.test.ts`) | 6/6 |
| S1.2 suite alone (Chromium + WebKit) | 28/28, repeated four times |
| Frozen S1 suites alone (Chromium + WebKit) | 80/80; S1 prompt-library on WebKit alone 24/24 ×3 |
| Three-spec combined invocation | best **108/108**; also observed **107/1** and **106/2** |
| Production build (`npx vite build`) | exit 0 |
| `git diff --check` | exit 0 |

**No claim of stable all-green cross-suite regression on WebKit is made.** Every failure
observed in the combined invocation was WebKit-only and occurred inside the frozen S1
specs; the cause is the stylesheet-cascade race in §7, not S1.2 logic.

## 7. Known risk — WebKit stylesheet-cascade race (carried, not closed)

WebKit intermittently renders the Prompt Library before `PromptLibrary.css` participates
in the cascade. Measured state during a failure: the `<style>` element is in `<head>`,
`sheet` is non-null, `sheet.cssRules.length = 155`, `disabled = false` — while computed
styles are UA defaults (`min-height: 15px` instead of `44px`, `overflow-y: visible`,
`font-size: 24px` instead of `19px`, `line-clamp: none`). It does not heal inside
Playwright's 5s retry window.

- Reproduced against the dev server (2/40 loads) **and the production bundle** served by
  `vite preview` (2/30 loads) — so it is not a dev-server injection artifact.
- Chromium: 0 occurrences across every run.
- It migrates between specs and also appears when the S1.2 spec is absent from the
  invocation (`rune-stash-s1-final-closure.spec.ts` alone: 31 passed / 1 failed, same
  signature), so it is not caused by S1.2.
- S1.2's own suite is guarded by `expectComponentStyleApplied()` (wait for
  `.prompt-filters` → `display:flex` + `overflow-x:auto`, one reload if the cascade is
  missing), which absorbs the race without relaxing assertions.
- The frozen S1 specs are **not** guarded, so a WebKit run can still flake there.

Full measurements, root-cause work and the proposed minimal fix whitelist are tracked
separately as the W0 investigation (`docs/reports/rune-stash-s1.2-webkit-cascade-w0.md`).
This risk must be quoted whenever S1/S1.2 WebKit results are reported.

## 8. Working-tree preservation

Existing modified and untracked files were preserved exactly as found. Nothing was
staged, committed, reset, cleaned, stashed or overwritten by this freeze. The repository
was already divergent from `HEAD` before S1.2, which is why these files show as
untracked.

## 9. Reopen conditions

S1.2 may only be reopened by an explicit user decision to change one of:

1. the category set, order or display label;
2. the storage key, schema or migration for Prompt categories;
3. the Prompt Library presentation owned by `PromptLibrary.tsx` / `.css` (read the S1
   freeze first);
4. the S1.2 acceptance spec's assertions.

A harness-only change (for example a shared style-readiness helper in `e2e/helpers/` or a
gate added to the frozen S1 specs) is **not** an S1.2 product reopen, but it does modify
frozen acceptance files and therefore also needs explicit authorization.

## 10. Dev-server state at freeze

`5173` absent at the start and at the end of the freeze work. No server was started for
this documentation-only step. Playwright runs used its own managed server with
`reuseExistingServer`; every task-owned server from the acceptance round was stopped by
that task.

## 11. Status

```
RUNE STASH S1.2 — ACCEPTED / FROZEN
```

Accepted visually by the user. S1 remains frozen. No S2 Markdown toolbar, no Dock D0/D1/D2
work and no Moon Glass work has been started.

### 7.1 W0 update (2026-10-26) — root cause confirmed, fix awaiting approval

The W0 read-only investigation identified the cause: `index.html` appends the Google Fonts
stylesheet after `window.load`, and while that stylesheet is pending **WebKit suspends
style application for the whole document** — parsed sheets (app bundle, route chunk) stop
participating in the cascade, so the page paints with UA defaults. Proven deterministically
by delaying only `fonts.googleapis.com`: 2/2 loads unstyled while pending, styled on
release; aborting it: styled immediately; inserting it as non-blocking media: styled
throughout. Chromium: 0 occurrences. Reproduced on the production bundle (1/120 loads).

The minimal fix (F1) touches `index.html` only — not S1/S1.2 code, not frozen specs.
W0 evidence and the whitelist are in `docs/reports/rune-stash-s1.2-webkit-cascade-w0.md`.

**F1 was approved and implemented in W1** (2026-10-26): the post-`load` font sheet is
inserted as non-blocking `print` media and promoted to `all` on load, with `failed` /
15 s `timeout` fallback paths. Verification: `docs/reports/rune-webkit-w1-font-nonblocking.md`
— deterministic before/after probe (8 s delay: UA defaults → fully styled while pending),
W1 spec 7/7 on WebKit and on the Chromium family, and 3 × 54 WebKit plus 3 × 54
Chromium-family stash-suite tests with no recurrence of the W0 signature.
F2 (gate inside the frozen S1 specs) and F3 (`applyTypography.ts`) remain **unapplied**;
the S1.2 spec keeps its own `expectComponentStyleApplied()` guard as defence in depth.

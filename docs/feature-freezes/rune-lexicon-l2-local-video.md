# Freeze — Rune Lexicon L2 Local Video (media stage, VTT, pause-frame annotation)

Status: **FROZEN** (registered 2026-11-23 under the Owner's Daily Rotation Production GO directive §1).
Owner acceptance cited: the L2 gate answer 「視為已簽核，直接實作 L2」 and the 2026-11-23 direction 「保留現有三欄膠囊網格及本機影片功能」.

## Scope (frozen surfaces)

`src/features/moonlex/media/` — `MediaStage`, `useLocalMediaSession`, `localMedia`, `parseVtt`, `annotation`, `FrameAnnotator`, `mediaStage.css`, rendered above the folder home on `/moonlex`.

Frozen contract:

- **Local files only.** No upload, no external video/subtitle source, no new provider. Choosing a file is the only way media enters.
- Playback: play/pause, ±5s, seek timeline, clock, volume/mute, rate, subtitle toggle, expand (native fullscreen + in-page fallback).
- Blob URL owned by the session hook, revoked on replace / unmount / `pagehide`; reload returns to the empty state (no filename memory, no fake persistence).
- VTT: real parsing with honest failure text for malformed files; synced cues; clicking a word pauses on the sentence; a word already in the Wordbook may be favorited **only** through the canonical seam (`starWord` → `persistAction(toggleFavorite)`); a missing word says so and creates nothing.
- Watching, highlighting and annotating never write the Wordbook and never create `practiceRecords`; highlights/annotations are session-only.
- Annotation strokes are stored in native frame pixels; export produces a real PNG or an honest failure (no blank image on taint/block).
- Honest decode states: MOV best-effort, truncated files surface `MediaError`, audio-only files surface `no-video-track`.

## Evidence

- `docs/reports/rune-lexicon-l2-local-video.md`
- `e2e/moonlex-l2-media-stage.spec.ts` (24 tests) green on chromium + webkit at registration time; real fixtures in `e2e/fixtures/lexicon-media/`.

## Test command

```bash
npx playwright test e2e/moonlex-l2-media-stage.spec.ts --project=chromium --project=webkit
```

## Reopen conditions

Any change to the local-only rule, the Blob URL lifecycle, the session-only mark policy, the annotator geometry, or the honest failure states requires an Owner-approved reopen.

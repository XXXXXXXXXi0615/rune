# lexicon-media fixtures — provenance

Real locally generated video fixtures for the Rune Lexicon local-video learning
stage acceptance. No downloads, no ffmpeg, no synthetic/mislabeled files.
Generated on macOS (darwin arm64) with Swift/AVFoundation and the repo's
installed Playwright chromium. Nothing under `src/`, `e2e/*.spec.ts`, `docs/`,
or `package.json` was touched. Port 5173 was never started, touched, or killed.

## Generators (kept here for reproducibility)

- `gen_fixture.swift` — parameterized copy of
  `/Users/shidaoxiang/Desktop/rune-lexicon-l2/tools/gen_video.swift`.
  Renders 640x360 @ 25fps H.264 with burned-in MM:SS clock, animated tide
  line, progress bar, and cue text matching `lexicon-tide.vtt`.
  Compile: `swiftc -O gen_fixture.swift -o /tmp/gen_fixture`
  (AVFoundation et al. link automatically; only deprecation warnings on macOS 27).
- `gen_webm.mjs` — Playwright chromium MediaRecorder capture of a 640x360
  canvas animation (same visual language: tide line, moving dot, burned-in
  clock, progress bar, same cue text). Resolves `playwright` from the repo's
  `node_modules` via `createRequire('<repo>/package.json')`.

## Files

| File | Container / codec | Res / fps | Duration | Bytes | SHA-256 |
|---|---|---|---|---|---|
| `lexicon-tide.mp4` | MP4 / H.264 (AVAssetWriter, ~1.2 Mbps) | 640x360 / 25 | 8.00 s | 212184 | `a9a6636c3f788ce5cbb61fe0cd05abfac4be7628662b00c81e5ee2ab9da5d9fe` |
| `lexicon-tide.mov` | QuickTime MOV / H.264 (same settings) | 640x360 / 25 | 8.00 s | 212316 | `dbe0dcef46f56d04452d2a15a0877d1e0374363c0a12cc3a3632254089652923` |
| `lexicon-tide.webm` | WebM / VP9 (`video/webm;codecs=vp9`, MediaRecorder actually produced vp9; 1.2 Mbps) | 640x360 / 25 (captureStream) | 5.95 s | 320663 | `a5293a470faee5df29a5b5c2a74261644ecbff495665827113979835fd40d57b` |
| `lexicon-truncated.mp4` | First 4096 bytes of `lexicon-tide.mp4` — real truncated H.264 MP4, must fail decode | — | — | 4096 | `fd4052588d52997416ae8a2edcf20004272ea97c4aa44e17e613fa96ae82ac1e` |
| `lexicon-tide.vtt` | WebVTT, 3 cues (0–3, 3–6, 6–8) matching burned-in cue text | — | — | 227 | `2bac07d5f682cadeb6d7c381f0310184d646886454502aeb4e0bb453c672ec3a` |
| `lexicon-malformed.vtt` | WEBVTT header + text lines, no `-->` timelines (honest "no usable timeline" case) | — | — | 205 | `450e94ec47e8ee2335ccd6b2e4b4cb1cabf92ee59f12490f929509a4dd88e55c` |
| `gen_fixture.swift` | generator source | — | — | 5349 | `5fa73fd45493a454ece320e61afe28b131a0599a3b13b2a458fcec6b7c870754` |
| `gen_webm.mjs` | generator source | — | — | 4069 | `a54747254bf5b7168bc2aa276e9bdf14fe399909dbfb6f73616eccb3b1570436` |

## Exact generation commands

```sh
swiftc -O /tmp/gen_fixture.swift -o /tmp/gen_fixture
/tmp/gen_fixture <dir>/lexicon-tide.mp4 mp4 8
/tmp/gen_fixture <dir>/lexicon-tide.mov mov 8
head -c 4096 <dir>/lexicon-tide.mp4 > <dir>/lexicon-truncated.mp4
# from repo root (cwd=/Users/shidaoxiang/Desktop/noctivelle-app):
node /tmp/gen_webm.mjs <dir>/lexicon-tide.webm 6
```

## Measured decode verification (Playwright, headless, Blob URL, `loadedmetadata`)

Chromium:
- `canPlayType('video/mp4; codecs="avc1.42E01E"')` = `probably`
- `canPlayType('video/webm; codecs="vp9"')` = `probably`
- `canPlayType('video/quicktime')` = `""` (empty — yet the .mov H.264 file still
  decodes: 640x360, duration 8, readyState 4)
- `lexicon-tide.mp4`: 640x360, duration 8, readyState 4
- `lexicon-tide.mov`: 640x360, duration 8, readyState 4
- `lexicon-tide.webm`: 640x360, duration 5.950854, readyState 4
- `lexicon-truncated.mp4`: `error` event, `MediaError.code = 4`
  (`PipelineStatus::DEMUXER_ERROR_COULD_NOT_OPEN: FFmpegDemuxer: open context failed`), readyState 0

WebKit (Playwright, macOS):
- `canPlayType('video/mp4; codecs="avc1.42E01E"')` = `probably`
- `canPlayType('video/webm; codecs="vp9"')` = `probably`
- `canPlayType('video/quicktime')` = `maybe`
- `lexicon-tide.mp4`: 640x360, duration 8, readyState 1 (HAVE_METADATA)
- `lexicon-tide.mov`: 640x360, duration 8, readyState 1
- `lexicon-tide.webm`: 640x360, duration 5.95, readyState 1
- `lexicon-truncated.mp4`: `error` event, `MediaError.code = 4` (empty message), readyState 0

Note: WebM duration is ~5.95 s, not exactly 6, because MediaRecorder stops at
the last captured frame; acceptance specs should tolerate ~±0.1 s.


## Added by the L2 Production round (2026-11-23)

### lexicon-audio-only.mp4
- Bytes: 20609
- SHA-256: `dcb72539e7e12359ec596b99962fa3d1822fd747cb69e716028cec4a887fd063`
- Container: ISO-BMFF (`ftyp M4A `), **audio track only, no video track** — a genuine
  `videoWidth === 0` case, not a renamed text file.
- Generated locally, no downloads:
  ```bash
  say -o /tmp/lxm-audio.aiff "The tide rises slowly under a silver moon"
  afconvert -f m4af -d aac /tmp/lxm-audio.aiff e2e/fixtures/lexicon-media/lexicon-audio-only.mp4
  ```
- Measured acceptance behaviour (both engines): `data-lxm-status="failed"`,
  `data-lxm-failure="no-video-track"`, message names `videoWidth = 0`, no player offered.
- `not-a-video.txt` was created and then removed: the file input's `accept`
  attribute filters non-video files before any Blob URL is created, so that branch is
  covered by `src/features/moonlex/media/localMedia.test.ts` instead.

# Message Box D2 — Presentation, Draft Protection & Local Save Feedback

## Status

**Engineering review ready for Owner visual acceptance.** This amendment records the explicitly authorized D2 presentation scope. It does not declare the entire Reception feature re-frozen.

Authorized owner scope: `Reception — Message Box D2 Presentation, Draft Protection & Local Save Feedback`.

## Preserved owners and data contract

- Keep `/reception`, the login floating panel, the four existing access phases, Passcode verification/setup, Session checks, and their existing route ownership.
- Keep `appendReceptionMessage()` and its existing local Repository unchanged. The existing key remains `rune-moon-gate-reception-v1`; no new key, schema, repository, or transport was added.
- Saved messages remain local and `local-unsent`. The UI says they are saved on this device and have not been delivered.
- Preserve the existing 2,000-character textarea contract. The D1 prototype's 500-character limit and simulated save controls are not used in Production.
- A successful local append clears the draft and reports the local result. A failed append keeps the exact draft and presents a retryable error.
- D1's approved Rune PNG is decorative, has empty alt text, and does not receive pointer input. It is not connected to Companion runtime.

## Draft leave protection

The same pending-draft confirmation protects floating-panel close, Escape, backdrop close, direct return, browser Back, ending a session, and clearing a session. Choosing to continue restores editing focus; choosing to discard proceeds with the requested action. A native `beforeunload` prompt protects refresh/close. Saving is blocked while composition is active or a save is in progress. Enter remains a textarea newline.

## Authorized file scope

Only these nine paths were authorized:

1. `src/components/reception/MoonGateReceptionSurface.tsx`
2. `src/components/reception/MoonGateReceptionSurface.css`
3. `src/components/reception/MoonGateReceptionPanel.tsx`
4. `src/components/reception/MoonGateReceptionPanel.css`
5. `src/pages/MoonGateReceptionPage.css`
6. `e2e/message-box-d2.spec.ts`
7. `e2e/moon-gate-reception-v1a.spec.ts` (presentation labels and draft-leave assertions only)
8. `e2e/reception-floating-panel-p2.spec.ts` (presentation labels and draft-leave assertions only; security checks retained)
9. `docs/feature-freezes/message-box-d2-presentation.md`

The original Reception Repository, schema/types, Auth, Session/Passcode logic, routing, Login Audio, Companion, and historical evidence files were not modified by this D2 work.

## Verification

- Playwright: 48/48 passed across Chromium and WebKit. Coverage includes existing P2 permission/session/security assertions; legacy local message rendering; local append and reload; append failure retention/retry; duplicate-submit guard; close/Escape/backdrop/return/browser Back draft protection; focus restoration; synthetic IME composition; light/dark surfaces; 320/375/390/430 widths, 390×500 short viewport, desktop and 430px shell; no horizontal overflow; Reduced Motion CSS.
- TypeScript typecheck: passed.
- ESLint on changed TypeScript/Playwright files: passed.
- Production build to an external output directory: passed. Vite emitted existing warnings about ineffective dynamic imports and large chunks; no build error.
- V1A screenshot-producing tests were skipped to preserve their historical evidence. The isolated non-screenshot `verified owner initializes a separate passcode` test passed in Chromium and WebKit (2/2). Existing assertions were not weakened; new D2 coverage and the P2 floating-panel suite also ran.

## Evidence and limits

Final browser output and screenshots are stored outside the repository at:

`/Users/shidaoxiang/Documents/Message-Box-D2-20261103/browser-final/`

Byte backups and Before/After SHA-256 manifests are stored at:

- `/Users/shidaoxiang/Documents/Message-Box-D2-20261103/before-manifest.json`
- `/Users/shidaoxiang/Documents/Message-Box-D2-20261103/after-manifest.json`

Before comparison images are the preserved P2.1 files under `docs/reports/evidence/reception-p2-1/`; D2 did not overwrite that historical evidence.

The pre-D2 comparison images remain in the historical P2.1 evidence directory. Browser automation is not physical-device acceptance. Real iOS/Android Safari/Chrome, physical safe-area insets, system keyboard/IME, and manual screen-reader review remain **NOT TESTED**. Owner visual acceptance is still pending.

## Revert

Restore each of the seven pre-existing authorized files from the byte-for-byte copies and SHA-256 manifest in:

`/Users/shidaoxiang/Documents/Message-Box-D2-20261103/before/`

Remove only the two D2-added files (`e2e/message-box-d2.spec.ts` and this amendment) if reverting the whole D2 scope. The previously approved Rune asset is not part of this change and must remain untouched.

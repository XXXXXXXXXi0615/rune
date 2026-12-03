# Freeze — Rune Login Pet · DSH Animation

**Freeze ID**: `RUN-LOGIN-PET-DSH-1B`
**Frozen**: 2026-11-27
**Surface**: `http://127.0.0.1:5173/login` — the decorative login-gate pet only
**Owner acceptance**: nine manual checks completed by the Owner on the real login page (2026-11-27)
**Report**: `docs/reports/login-pet-phase1b-dsh-animation.md`, `docs/reports/login-pet-position-contract-gate.md`
**Evidence**: `docs/reports/evidence/login-pet-phase1b/` (35 files + INDEX)

> This freeze protects **Login Pet contracts only**. `AuthGate.tsx` and
> `useCompanionPetStore.ts` are shared files; unrelated, legitimate work on them is
> not blocked. Anything that changes the contracts below needs a documented reopen.

---

## 1. Owner acceptance (manual, real login page)

| # | Check | Result |
| --- | --- | --- |
| 1 | 待機呼吸 | accepted |
| 2 | 透明影片效果 | accepted |
| 3 | 點擊回應 | accepted |
| 4 | 滑鼠／觸控拖曳體驗 | accepted |
| 5 | 角色大小與位置 | accepted |
| 6 | 固定浮動及捲動避讓 | accepted |
| 7 | 顯示／隱藏／重設 | accepted |
| 8 | 登入流程 | accepted |
| 9 | 整體畫面與動畫節奏 | accepted |

This round did not redesign the pet. Only the **position responsibility** was
corrected (invisible at runtime, see §2).

---

## 2. Final position responsibility (data contract)

| Scene | Persisted slot | Written by |
| --- | --- | --- |
| Login pet | `lunartide-companion-pet-v1` → `state.preferences.routePresentation['/login']` → `{ x, y }` (normalized) | `LoginPet` drag / reset only |
| Companion base | `state.preferences.position[breakpoint]` | **never** touched by the login pet |
| Companion routes | `state.preferences.routePresentation['/…']` (e.g. `'/'`) | **never** touched by the login pet |

- Store key, store version (**6**), preference field set and `partialize` shape are
  unchanged — no second store, no new storage key, no schema change.
- `'/login'` is the login scene key the project already uses for the login companion
  (`CompanionDisplaySettings` resets `routePresentation['/login']` as its
  “重設 Login 位置” action), so no new namespace was invented.
- The login pet normalizes over `(viewport − character box)` in both directions, so a
  reload cannot drift (verified at the frame edge, ±2px).
- `CompanionPetHost` is **not mounted** anywhere in this build (0 nodes on `/`); the
  companion store is currently the persisted owner + settings surface. The login pet
  therefore cannot disturb any live in-app pet, and the persisted data stays correct
  for a future mount.
- Reset = delete only `routePresentation['/login']`; `position` and real routes keep
  their values.

Verified by `e2e/login-pet-position-contract.spec.ts` A–F (Chromium 6/6, WebKit 6/6):

| Case | Assertion |
| --- | --- |
| A | login drag leaves `position` + `'/'` byte-equal, writes only `'/login'` `{x,y}` |
| B | reload restores (±2px), including the bottom-right limit |
| C | reset clears only `'/login'`, `position` + `'/'` untouched |
| D | stored position survives 390 → 430 reload, stays inside the frame |
| E | app navigation keeps `'/login'`; the companion settings “重設位置” is the only other writer and resets it by design |
| F | same key, version 6, same preference field set, no `login-pet` key |

---

## 3. Animation Pack licence (third-party, removable)

- Path: `public/assets/login-pet/dsh/` (4 WebM + 4 MOV + 4 posters + `PACK.json`
  + `ATTRIBUTION.md` + `LICENSE-CC-BY-NC-SA-4.0.txt`).
- Source: `PC2005-cloud/dsh-pet`, commit `fb38ce620576f5ed3735a99536d2b1a4a9eb313f`;
  MOV from release `assets-mov` (2026-11-06, 145,841,604 B). Bytes are shipped
  unmodified (no transcode); Chinese filenames are mapped to ASCII ids.
- Licence: **CC BY-NC-SA 4.0** (code MIT, not used here). Attribution is shipped in
  `PACK.json`, `ATTRIBUTION.md` and the in-product settings panel
  (`@上善无形` / `@ZipPipe` / repo link).
- Rune is a private, non-commercial project (Owner decision B, 2026-11-26).
  **If Rune becomes commercial, remove this pack (or obtain a separate licence) before
  shipping.**
- The character is a community fan character and is **not** a Rune original.
- Removal: delete the folder (or disable `<LoginPet />`); a full missing-pack run is
  covered by acceptance I (pet not rendered, login unaffected).

---

## 4. Frozen contracts

Behavioural (do not change without reopen):

- Idle breathing loop; randomised look-around (12–20 s, 4.7 s window); one-shot click
  reaction (no stacking); drag clip while held; release → idle.
- 7px drag threshold; drag with `setPointerCapture`; `pointercancel` /
  `lostpointercapture` restores the drag origin.
- Fixed floating layer above the wallpaper, below the card; draggable inside the
  visible safe area (`8px + env(safe-area-inset-*)`).
- Scroll re-placement: the pet stays on screen and never overlaps the form, inputs,
  CTA, theme toggle or audio control.
- Show / hide / reset through the existing “登入頁桌寵” entry; attribution line present.
- Character height 96px (<768) / 136px (≥768); pointer surface limited to the character
  silhouette (<0.6 of the box); default slot left of the theme toggle.
- Container selection: Apple vendor → HEVC MOV, otherwise VP9 WebM; `canPlayType` is
  never used for alpha. Poster fallback on codec/asset failure and under Reduced Motion.
- Zero AI/API/network beyond the local pack; no auth participation; asset failure never
  blocks login.

Numbers frozen with the code (source of truth = `LoginPet.tsx`):

| Constant | Value |
| --- | --- |
| `WINDOWS.idle` | 0 → 10.042 (native loop) |
| `WINDOWS.look` | 0.1 → 4.8 |
| `WINDOWS.react` | 5.0 → 7.3 |
| `WINDOWS.drag` | 1.2 → 8.2 (window loop) |
| `LOOK_MIN_MS` / `LOOK_MAX_MS` | 12 000 / 20 000 |
| `DRAG_THRESHOLD` | 7 |
| `CHAR` bbox | 0.306 / 0.069 / 0.705 / 0.919 of the 640×360 frame |

---

## 5. Source & asset checksums

Source (SHA-256, frozen bytes):

| File | SHA-256 |
| --- | --- |
| `src/components/login/LoginPet.tsx` | `3b14331d6c177ed5da0260ae74fff02d32d7f1fb9acf8242d1622122e6d9956e` |
| `src/components/login/LoginPet.css` | `b95dc0884be1208ca63686b5f2b358a8334d8d1fc887a1d9cef0fd54dbca4d0a` |
| `src/pages/AuthGate.tsx` | `f14c46201a3b62bdcd77739ef8f33b1c92c8ee2e612931fceea035805a22f247` |
| `src/store/useCompanionPetStore.ts` | `517f2341d20dd9dee3c4211605d8f977e11ecd56392ef4aaadf2bd0d942d72f7` |
| `e2e/login-pet-phase1b.spec.ts` | `12f37237d021a778e6e2faf38d1e0153965b0d420c5d9f523c641ecfb165a87e` |
| `e2e/login-pet-position-contract.spec.ts` | `08632f91c4df98d0f93ee2dda9d6f3713da161274110114b54ac5111c3ca5719` |
| `scripts/record-login-pet.mjs` | `26cbb11147f7c972e3de76960675655223503885b708c60665381dbc9292f3bd` |

Assets (full list + upstream mapping in `public/assets/login-pet/dsh/PACK.json`):

| Asset | SHA-256 |
| --- | --- |
| `webm/idle.webm` | `deb965d05a85dacf5ff4a20faa757846f0d11679598c3ec578a5571487660395` |
| `webm/look.webm` | `a20ed02ccc5e72075a3ca83fabb57d9aac5ded699f52d00ec6de72069799fcd5` |
| `webm/drag.webm` | `31373a86026636eecc890db763760309360310eb095cf5575b13c9ca2a6cc80e` |
| `webm/react.webm` | `537dde496e0f776e775dec1bb7bfe3fbc5eebf89112469a1a910ad0433ccde66` |
| `mov/idle.mov` | `55123a6a8666bfa41cf04826c9e2d8387b68a6992aca136c9baa802eee46d029` |
| `mov/look.mov` | `911ef5a6f2ac74f047cb0e31331d99d9ba4d11230d671574f2c7f840195859d1` |
| `mov/drag.mov` | `4daa8572a09c5cc05f3d4c36ae539575e2d84d282f625227febe4812eb1cfa3d` |
| `mov/react.mov` | `157f39cc0611dd55dd6f4b66ac2d5631b47e31b879d14fafe7b566bc243b9160` |
| `poster/idle.png` | `a47bf54ca28ce8c226279cc598e0d167f363a0f887559a0ca010ae464f734219` |
| `poster/look.png` | `0c2442ad89c425d9a95592aad76c1fd0d81817aa6ac50b5659e670dbd9be1240` |
| `poster/react.png` | `8bc3de9978619f5b25e4833529fca30c80f4bc87976bbac391032f4ff88df863` |
| `poster/drag.png` | `4089f3c92ae693c91bc1ae253dd70c4c991376e8acb37beb11ed16c5d29e259d` |
| `LICENSE-CC-BY-NC-SA-4.0.txt` | `e66c269d4819aaab34b49ef5220c4ddab6756f21bb5180761a4eb8561f2b7bbd` |

Pre-change checkpoint (position fix): `docs/reports/checkpoints/login-pet-position-isolation-20261127T045357/`.

---

## 6. Verification (this round, post-fix)

| Gate | Result |
| --- | --- |
| `e2e/login-pet-position-contract.spec.ts` | **Chromium 6/6, WebKit 6/6** |
| `e2e/login-pet-phase1b.spec.ts` (re-run after the fix) | **Chromium 15/15; WebKit 14 passed + 1 skipped** (N = CDP touch) |
| Login regression (`rune-auth-login-experience-s1b`, `login-layout-p1`, `login-curious-glass-wallpaper`, `login-ambient-audio`, `companion-login-only-scope`, `login-now-playing-n2`, `rune-login-final-runtime-closure`) | **Chromium 44 passed** |
| Login regression (three main suites) WebKit | **28 passed** |
| `tsc -b` | 0 |
| `eslint src/components/login/LoginPet.tsx` | 0 |
| `vitest run` | **270 files / 2440 passed** |
| `npm run build` | ✓ 841 ms |
| `git diff --check` | clean |
| Runtime console / pageerror / unhandled | 0 |

Evidence in `docs/reports/evidence/login-pet-phase1b/` (re-generated after the fix):
placement matrix (20), alpha proof (2), react (2), drag (2), hidden settings (2), look (2),
scrolled (2), three real screen recordings (idle → drag → click → look-around).

Note: the test harness now seeds storage **once per tab**; previously the fixture
re-ran on reload, which made the reload-persistence assertion vacuous. The corrected
harness is what proves §2-B.

---

## 7. Known limitations (recorded, not waived into a refactor)

- **Safari / WKWebView device: SKIP** (no device). Playwright WebKit verified HEVC-alpha
  transparency; iOS low-power mode can block autoplay → poster fallback.
- **WebKit CDP touch test: SKIP** (Chromium-only CDP); touch tap is covered on WebKit (O).
- **iOS autoplay limits** → poster fallback is the supported degradation.
- **~7.8 MB** pack in `dist` (WebM + MOV both ship; static host cannot split by build).
- **Mobile power** not measured.
- **`navigator.vendor` container strategy** applies to Apple-vendor engines (Safari, all
  iOS browsers) vs the rest; untested on Firefox (WebM path expected).
- **Playback windows are hand-tuned** to the 10.042 s clips (`WINDOWS` table).
- **Scroll re-placement can move the pet** (a jump) when the card would cover it — this
  is the accepted trade-off of the fixed layer.
- **AuthGate lint debt**: 1 pre-existing error + 2 warnings (`set-state-in-effect`,
  `isFirstDay` exhaustive-deps), untouched.
- **Existing stale login specs** (`rune-login-production-assets`,
  `rune-login-gate-rebuild` C1/D-*) still reference the retired `rune-login-portrait`.
- **Phase 1 static Logos version is SUPERSEDED** (`docs/reports/login-pet-phase1.md`,
  evidence moved to `login-pet-phase1-logos-superseded/`).
- **No in-app companion host is mounted**; “drag the in-app companion” is not a live
  surface, so that cross-check is data-level only.

---

## 8. Local rollback

```bash
# A. Revert only the position-responsibility fix (keep the animation)
cp docs/reports/checkpoints/login-pet-position-isolation-20261127T045357/bytes/src/components/login/LoginPet.tsx \
   src/components/login/LoginPet.tsx

# B. Remove the pet entirely (back to the pre-pet login gate)
cp docs/reports/checkpoints/login-pet-20261126T020016/bytes/src/pages/AuthGate.tsx src/pages/AuthGate.tsx
rm -rf src/components/login public/assets/login-pet e2e/login-pet-phase1b.spec.ts \
       e2e/login-pet-position-contract.spec.ts scripts/record-login-pet.mjs
npx tsc -b && npm run build

# C. Remove only the animation pack (keep the interaction layer)
rm -rf public/assets/login-pet/dsh
```

---

## 9. Reopen rules

Any of the following requires an explicit Owner-authorized reopen:

1. Changing the login pet's visual design, character, size, default slot or z-order.
2. Changing idle/look/react/drag timing, thresholds, or the `WINDOWS` table.
3. Changing the position storage slot, normalization frame, or the scene key `'/login'`.
4. Adding any storage key, store, schema field or version bump.
5. Replacing/adding clips, changing the licence, or commercialising Rune while the pack
   is installed.
6. Touching the login form, CTA, auth flow, entry challenge or dialogs.
7. Changing Reduced Motion or fallback behaviour.

New catalog/asset batches (more DSH clips) require their own verified import round with
checksums and licence review; they are not a silent swap inside this freeze.

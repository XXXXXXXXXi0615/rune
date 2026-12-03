# Rune Login Gate Freeze

Status: **FROZEN**  
Effective phase: **Final Runtime Closure**  
Canonical route: `/login`

## Frozen ownership

- Auth and presentation owner: `src/pages/AuthGate.tsx`
- Presentation stylesheet: `src/pages/rune-login-gate.css`
- Asset manifest owner: `src/components/branding/runeBrandAssets.ts`
- Auth state and actions: `src/store/useAppStore.ts`
- Exit Rune owner: `src/pages/SettingsPage.tsx`

Auth schema, Invitation Code semantics, Access String semantics, onboarding persistence,
Exit Rune semantics, route ownership, portrait assets, wordmark assets, and asset manifest
ownership are frozen. Visual layout, surface material, spacing, typography, colors,
atmosphere, portrait geometry, theme toggle, focus treatment, validation geometry, and
control arrangement and the validated runtime state machine are also frozen at the Final
Runtime Closure baseline.

## Accepted presentation contract

- One centered portrait composition at mobile and desktop: moon/character behind, Login
  Surface in front. The former desktop character/form split is retired.
- Mobile Login Surface width is `calc(100vw - 32px)`, capped at 390px and centered at
  390×844 and 430×932.
- First run shows Invitation Code only. Success shows `Rune is ready.`, the generated Access
  String, Copy, Regenerate, and Enter Rune. Returning shows Access String only.
- Returning hierarchy remains `Welcome back,` / `Master.` / `Rune is waiting.`.
- Regenerate is present only on the first-run success screen and is disabled while verifying.
- The validation slot is persistent; invalid feedback does not move the CTA or change the
  Login Surface height.
- Returning Access String is concealed by default and has one accessible show/hide control.
  Empty or whitespace-only input keeps Enter Rune disabled; paste and keyboard Enter use the
  same canonical submit path.
- Returning submission is deterministic: idle → verifying → success or invalid. During
  verifying, the input, visibility control, and submit button are disabled, the CTA reads
  `Verifying…`, and duplicate submission is blocked.
- Input focus uses a 1px icy border, 1px visible outline, and low-opacity glow.
- Atmosphere contains one moon disc, two orbit ellipses, three stars, and one ambient glow.
- Canonical portraits remain `rune-login-neutral.png` and `rune-login-soft.png` with a
  220ms opacity crossfade.
- The Login Surface overlaps the lower jacket/chest only; face and hair remain unobstructed.
- Theme utility and Login Surface padding respect safe-area insets; controls remain at least
  44px high and are not clipped.
- At keyboard-equivalent visual heights (390×500 and 430×560), hero presentation yields while
  the Login Surface, focused input, validation slot, and CTA remain visible without document
  scrolling.

## Validation baseline

- TypeScript: pass
- Production build: pass
- Final runtime Chromium/WebKit: 17/17 pass, 1 WebKit clipboard-permission skip
- Canonical Auth/Exit Rune Chromium: 15/15
- Portrait production matrix Chromium/WebKit: 18/18
- Rune asset unit tests: 4/4
- Runtime errors: console.error 0, pageerror 0, unhandledrejection 0
- Evidence: `docs/reports/evidence/rune-login-final-runtime/`

Run before and after any approved reopen:

```bash
npx playwright test e2e/rune-login-production-assets.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-final-runtime-closure.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-gate-rebuild.spec.ts --project=chromium
npm run build
```

## Reopen conditions

Reopen only when the user explicitly requests a Rune Login Gate change, a canonical asset
is formally replaced, an accessibility defect is demonstrated, or a supported viewport/browser
regression is reproduced. Unrelated Auth, Home, Chat, Boot Splash, or global theme work is not
a reopen condition.

---

## Phase Amendment — S1A Local Identity Foundation (2026-09-30)

Status: **FROZEN contract reopened for the named S1A scope only** (authorized by
`docs/reports/rune-auth-simplification-phase-s0-audit.md`, verdict READY FOR S1).

Authorized reopen — exactly these contracts:

- **Auth schema (additive):** optional `AuthState.localIdentity: RuneLocalIdentity`
  (`verifierScheme: 'sha256-legacy' | 'pbkdf2-sha256-v1'`). No second store, no second
  persistence key, no persist-version bump.
- **Credential verification:** one canonical seam
  `verifyRuneCredential()` (`src/features/auth/runeIdentity.ts`). The gate's
  returning-submit call (`AuthGate.handleReturningSubmit`) and the Usage (Time Lock)
  lock (`UsageLockGate.handleVerify`) both consume it; no second verifier logic remains.
- **Legacy additive migration:** idempotent `ensureRuneLocalIdentity()` backfill on
  hydration mints `sha256-legacy` metadata for pre-S1A credentials. No forced logout,
  no profile/conversation/asset changes.
- **New credential generation contract (inactive in the UI until S1B):** Crockford
  Base32 `RUNE-XXXXX-XXXXX-XXXXX-XXXXX` (100 bits) + PBKDF2-SHA-256 verifier; no
  plaintext Access Key persistence for `pbkdf2-sha256-v1` identities.

Not reopened — unchanged by S1A:

- Login presentation, layout, typography, copy, invitation states, atmosphere, portraits.
- `RUNE_INVITATION_CODE` / `isValidInvitationCode` (still in source; UI retirement and
  Login redesign belong to S1B).
- Access String semantics of the existing first-run flow, Exit Rune semantics, route
  ownership, asset manifest ownership.

Run before and after any further approved reopen:

```bash
npx playwright test e2e/rune-auth-identity-foundation-s1a.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-production-assets.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-final-runtime-closure.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-gate-rebuild.spec.ts --project=chromium
npx vitest run src/features/auth/runeIdentity.test.ts src/features/auth/runeIdentityMigration.test.ts
npm run build
```

Validation baseline (S1A): TypeScript 0 errors; `npm run build` pass; full Vitest suite pass
(184 files / 1723 tests); S1A spec 3/3 Chromium + 3/3 WebKit; `rune-login-gate-rebuild`
15/15 Chromium; first-run bootstrap 2/2 Chromium; `rune-login-production-assets`
18/18 Chromium+WebKit; Usage Time Lock 4/4 Chromium; runtime errors 0.

Known pre-existing red noted at S1A **resolved by S1B**: the three
`rune-login-final-runtime-closure` safe-geometry tests now pass on Chromium and WebKit
(the responsive geometry contract was rebuilt; see the S1B amendment below).

---

## Phase Amendment — S1B Single-User Login Experience (2026-09-30)

Status: **FROZEN contract reopened for the named S1B scope** (First Run UX + Login presentation),
authorized by the S1A closure (`docs/reports/rune-auth-simplification-phase-s1a-local-identity-foundation.md`).

Authorized reopen:

- **First Run**: the Invitation Code step is retired from normal UI. The card auto-generates the
  identity draft — Account ID (`crypto.randomUUID`, displayed `RUNE · XXXXXXXX`) and Access Key
  (`RUNE-XXXXX-XXXXX-XXXXX-XXXXX`) — with Copy / Regenerate (pre-commit only) and `建立 Rune`,
  committing through the S1A action `establishRuneLocalIdentity({ username, accessKey, accountId })`.
  `accountId` is the S1A additive wiring so the previewed identity equals the committed one.
- **Returning**: presentation copy updated (`Access Key`, `Access Key 不正確`); verification remains
  the S1A seam `verifyRuneCredential`; the pre-S1B verifying pacing (busy state held before the
  commit resolves) and the post-invalid focus restoration (commit-safe effect, not raw rAF) are kept.
- **Responsive geometry contract rebuilt**: the artwork reserves only leftover vertical space, the
  Login Surface centers inside the safe area, and there is a single scroll owner — the old
  `max-height` patch tiers are gone. This resolves the pre-existing safe-geometry reds by rebuild,
  not by patching.
- `RUNE_INVITATION_CODE` / `isValidInvitationCode` remain in source as inactive legacy fallback;
  their e2e coverage is retired to `e2e/retired/` (`auth-a1-gate-ia.retired-spec.ts`,
  `rune-first-run-bootstrap-runtime-check.retired-spec.ts`).

Not reopened: auth schema / verifier / KDF (S1A unchanged beyond the `accountId` passthrough),
invitation constants in source, Guest Lounge internals, Settings Exit Rune, route ownership,
portrait/wordmark assets, atmosphere and tokens, `lunartide_data` persistence and version.

Run before and after any further approved reopen:

```bash
npx playwright test e2e/rune-auth-login-experience-s1b.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-gate-rebuild.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-final-runtime-closure.spec.ts --project=chromium --project=webkit
npx playwright test e2e/rune-login-production-assets.spec.ts --project=chromium --project=webkit
npx vitest run src/features/auth
npm run build
```

Validation (S1B): TypeScript 0 errors; `npm run build` pass; full Vitest suite pass; S1B spec
18/18 Chromium + WebKit; `rune-login-gate-rebuild` 15/15; `rune-login-final-runtime-closure`
9/9; `rune-login-production-assets` 9/9; frost + Guest Lounge + S1A batches green; Chromium
84/84 and WebKit 83 passed + 1 clipboard skip; runtime errors 0. See
`docs/reports/rune-auth-simplification-phase-s1b-login-experience.md`.

---

## S1C amendment — Recovery entry point

Authorized by: user, 2026-10-01 (Recovery UI round). Recorded against
`docs/reports/rune-auth-recovery-surface-s1c.md`.

Scope of the amend — exactly one addition to the Login Surface, on the
**Returning** screen only:

- One text link below `Enter Rune`: `忘記 Access Key？恢復 Rune 身份` → `/recovery`
  (`data-testid="rune-login-recovery-link"`).
- One matching style rule `.rlg-recovery-link` in `src/pages/rune-login-gate.css`.

Everything else stays frozen and untouched: no control is rearranged, no existing
control moves, no copy change, no spacing/color/type change to existing elements,
no change to the validation slot, the busy state, focus restoration, or the
verification seam. First Run is unaffected.

Geometry: the addition is a single 12px text line (`margin-top: 4px`), which must
stay inside the slack measured by the S1B responsive contract (smallest Returning
slack was +33.27px at 390×500). Re-measure with the S1B geometry spec after any
further change.

Reopen not granted by this amend: anything else on the Login Surface, Guest Lounge
internals, or the returning copy.

## Named amendment — Login Audio L1 (2026-11-01)
Owner approved Login Ambient Control Presentation & Lifecycle and local-only source asset.
Only AuthGate mount wiring, local login stylesheet, LoginAmbientControl, dedicated e2e, this record, public/audio/login/rune-login-ambient.mp3 and docs/licenses/rune-login-ambient.md are in scope.
Initial silence; explicit user play; read-only Music/Voice subscriptions; ambient yields on playback events (not sample-atomic exclusion). Reception/challenge unmount, route departure, hidden/pagehide and unmount stop playback; no automatic resume, no persistence.
Auth verification, credentials, schema, AudioManager and playback stores remain protected. This amendment is not final visual acceptance or a new freeze.

## Named amendment — Curious Glass Wallpaper & Responsive Composition P1 (2026-11-01)
Owner authorizes desktop-only Curious Glass background: public/assets/brand/rune-login-curious-glass-desktop-v1.png (SHA-256 f71f760ef6e13eb99644dcba0a07aeb60b6e0d49b65deb136e170f55512d3806). AuthGate, local CSS and brand manifest presentation wiring only; dedicated e2e allowed. At Login width >=900px, use proportional cover background and omit old portrait/atmosphere mounts. Narrow layouts retain original presentation. Background remains independent from draggable panel; original assets and drag algorithm retained. No Auth/Credential/Recovery/Reception/Audio/Pet/Store changes. This is a named exception, not final visual acceptance or re-freeze.

## Named amendment — Curious Glass P2 Responsive Full-Bleed Coverage (2026-11-01)
Owner explicitly reopens wallpaper visibility across all Login widths. Remove old fullbody/atmosphere mounting at all widths; retain cover scaling, fallback navy, pointer/ARIA isolation and desktop P1 layout. Narrow layouts use face-prioritized crop and independent readable form. The existing >=900px form layout and drag algorithm remain protected. Same PNG bytes; no new mobile asset, Auth/Recovery/Reception/Audio/Pet/Store/persistence changes. Not final visual acceptance or re-freeze.

## Named amendment — P2A Mobile Crop, Form Spacing & Audio Control Avoidance (2026-11-01)
Owner approved only rune-login-gate.css, e2e/login-curious-glass-wallpaper.spec.ts and this append-only record. Narrow (<900px container) presentation may adjust proportional image focus and form spacing; move audio control into page-scrolling bottom reserve outside card; short viewports prioritize form access. Desktop P1 and >=900 form rules, image bytes, drag algorithm, authentication and audio lifecycle are unchanged. Wide-image mobile cropping remains a disclosed visual limitation. No Owner Accepted/Frozen declaration is made here.

## Named amendment — Now Playing N2 Presentation Integration (2026-11-02)
Owner accepts N1 visual basis and authorizes LoginAmbientControl UI/state observation, LoginNowPlayingPanel.tsx/.css, local utility-button CSS, dedicated N2 test and this append-only record. Existing single Login Audio supplies actual media time/duration/volume and existing play/pause action; panel opening never starts media. No second Audio, queue, history, persistence, Store, authentication, wallpaper or drag change. Existing source remains local-only. This is not full music-system acceptance or re-freeze.

## Named amendment — Personal Identity & Minimal Glass (2026-11-29)

Owner explicitly reopens the Login Surface for one scoped phase: personalized display name,
fixed panel and minimal glass. Authorized production files: `src/pages/AuthGate.tsx`,
`src/pages/rune-login-gate.css`, `src/pages/HomePage.tsx`, `src/styles/home.css`, the existing
`profile.displayName` owner, the new `src/features/auth/loginGreeting.ts`,
`src/components/auth/LoginNameField.tsx`, `src/components/home/HomeGreeting.tsx`, and their
tests. `src/components/auth/useLoginPanelDrag.ts` is retired (no imports remained).

In scope:

- Display name above the Access Key. Reuses `ProfileData.displayName` (existing schema, no new
  Store or Storage Key). Draft only; written through `updateProfile` only after
  `establishRuneLocalIdentity` / `unlockAuth` succeeds. Blank does not delete stored data.
- Random, time-aware greeting chosen once per login attempt, committed only on verified
  success; stable for the page session across render, theme, route and timer; next login
  excludes the previous sentence. Home renders it in the declared `home-welcome` position.
- Login panel drag, drag handle, reset control, keyboard movement and drag state removed.
  Desktop panel stays in the right column, vertically centred; mobile keeps the existing
  scrollable lower layout.
- Glass surface drops to 10% alpha with `blur(14px)`; a local form plate (Light 58%, Dark 84%)
  carries text contrast ≥4.5:1, with reduced-transparency / forced-colors opaque fallbacks.

Unchanged and still protected: auth schema and verification, Access Key, local recovery,
password visibility, Guest Lounge, ambient audio, Login Pet menu/animation/drag/hide/summon,
adaptive wallpaper bytes and 350ms crossfade, asset manifest, Exit Rune, routes and all other
Frozen modules. No commit/push/deploy and no Freeze declaration is made by this amendment.

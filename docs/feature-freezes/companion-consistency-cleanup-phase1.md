# Companion Consistency Cleanup Phase 1 — Feature Freeze

Status: **FROZEN**  
Frozen on: 2026-09-20  
Reopen policy: changes to this contract require an explicit Companion follow-up phase. This freeze does not authorize Phase 1.1.

## Canonical ownership

| Concern | Canonical owner |
| --- | --- |
| Global mount and suppression writer | `AppShell` |
| Presentation and interaction host | `CompanionPetHost` |
| State | `useCompanionPetStore` |
| Persistence | `lunartide-companion-pet-v1` |

No other pet store or persistence key may own this global Companion presentation.

## Frozen behavior

- Settings exposes the **桌寵** entry.
- `/settings/companion` opens the existing Companion presentation controls.
- `enabled`, `pinned`, `scale`, and position reset read and write the existing `useCompanionPetStore` state.
- A pinned Companion remains decorative and non-interactive.
- Settings provides the reliable recovery path for clearing `pinned`.
- Settings, Modal, Sheet, and Dialog surfaces suppress the Companion.
- Home keeps the Companion visible.
- Chat landing keeps the Companion visible without covering onboarding CTAs, tabs, or project actions.
- Chat conversation routes retain their existing `routePresentation` behavior.
- `suppressionReasons` participates directly in `CompanionPetHost.shouldRender`.
- The Companion compact menu remains visible while it owns interaction.
- Stacking remains Host `210`, backdrop `214`, menu `215`.
- Mobile and desktop share the same mount, Host, store, and persistence owner.

## Explicitly prohibited without reopen

- a second pet store;
- a pause mode or pause state;
- autonomous behavior or movement;
- a new animation mode or animation system;
- a new persistence key;
- a parallel suppression owner;
- violent z-index overrides such as `999999`.

## Phase manifest

Production:

- `src/components/layout/AppShell.tsx`
- `src/components/pet/CompanionPetHost.tsx`
- `src/components/pet/CompanionPetHost.css`
- `src/components/settings/CompanionDisplaySettings.tsx`
- `src/features/settings/settingsRegistry.ts`
- `src/pages/SettingsPage.tsx`
- `src/styles/settings.css`
- removed orphan: `src/styles/companion-pet-settings.css`

Tests:

- `src/utils/settingsCompanionRemoval.test.ts`
- `e2e/companion-display-simplify.spec.ts`
- `e2e/settings-final-phase1d.spec.ts`

The canonical store file is deliberately absent from the modified manifest: Phase 1 reused `src/store/useCompanionPetStore.ts` without adding state or changing its persistence key.

## Acceptance baseline

- TypeScript: PASS
- Companion Chromium/WebKit: 14/14 PASS
- Dialog/Sheet/Modal suppression: 2/2 PASS
- Settings IA: 10/10 PASS
- Focused Vitest: 15/15 PASS
- Production build: PASS
- Scoped `git diff --check`: PASS
- Responsive coverage: PASS
- Runtime console/page/unhandled errors: 0

## Safe-checkpoint disposition

A standalone Git checkpoint cannot be formed safely from the current working tree:

- `src/components/layout/AppShell.tsx`, `src/pages/SettingsPage.tsx`, and `src/styles/settings.css` contain substantial unrelated mixed-phase changes relative to `HEAD`.
- `CompanionPetHost.tsx`, `CompanionPetHost.css`, `CompanionDisplaySettings.tsx`, `settingsRegistry.ts`, and the relevant test files are whole untracked shared files, so Git provides no baseline from which to isolate only Phase 1 hunks.
- Staging only the separable documentation or a subset of owners would create an incomplete, non-reconstructible checkpoint.

No production file, test, or documentation file was staged. No commit was created.

**Standalone checkpoint = DEFERRED**

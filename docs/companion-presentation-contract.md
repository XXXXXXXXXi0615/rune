# Companion Pet Current Presentation Contract

Status: current baseline for the manual-only Login Companion.

## Canonical owner

- `AuthGate` is the only production mount owner.
- `CompanionPetHost` is the only presentation host.
- Persistence remains owned by `useCompanionPetStore` under `lunartide-companion-pet-v1`.
- The host is manual-only: it has no idle planner, autonomous movement owner, or presentation timer.
- Guest Lounge suppresses the Login presentation by unmounting the host. It must not mutate the persisted pack, visual, scale, or position.

## Policy vocabulary

- `VISIBLE`: `CompanionPetHost` is mounted and visibly presented. Placement, drag, persistence, safe-region, resize, and runtime contracts apply.
- `OVERLAY_SUPPRESSED`: Guest Lounge temporarily unmounts the host. Persisted state remains intact.
- `NOT_MOUNTED`: the route does not mount Companion presentation.

## Current page matrix

| Shell / page | Route | Policy | Owner / reason |
| --- | --- | --- | --- |
| Rune Login | `/login` | `VISIBLE` | `AuthGate` mounts the canonical host and registers Login controls with `PetSafeRegionResolver`. |
| Guest Lounge | `/login` overlay | `OVERLAY_SUPPRESSED` | The Login owner temporarily unmounts the host while the modal is open. |
| Recovery | `/recovery` | `NOT_MOUNTED` | Recovery is a sibling auth surface and does not own Companion presentation. |
| Authenticated Rune routes | all `AppShell` routes | `NOT_MOUNTED` | `AppShell` no longer imports or renders `CompanionPetHost`. |

## Behavioral contract on Login

- The Pet remains inside the canonical 430px application canvas and inside the viewport.
- It does not overlap the Login glass card, portrait face core, theme toggle, or login actions.
- Opening Guest Lounge temporarily unmounts it; Recovery navigation unmounts Login entirely.
- Rapid surface open/close and viewport resize must not create relocation loops, visible teleport jitter, or persistence writes caused only by safe-region fallback.
- Drag, grab, release, selected visual, scale, and normalized breakpoint positions remain functional and persistent.
- `console.error`, `pageerror`, and `unhandledrejection` remain zero in the current browser suite.

## Current validation suite

Run:

```bash
npm run test:companion-presentation
```

The suite is intentionally limited to current contracts:

- `e2e/companion-login-only-scope.spec.ts`: Login ownership, geometry, safe regions, drag, scale, lock, overlays, auth transition, and authenticated-route absence.
- `e2e/companion-persistence-v5-v6.spec.ts`: persistence migration and reload stability.
- `e2e/companion-settings-c2a.spec.ts`: Settings controls and Login-only copy.

Historical autonomous CLAWD phase specs are not part of this baseline. They describe retired planner, reaction, rest, mini-mode, or legacy-label contracts and must not be used to force those behaviors back into the current product.

## Reopen conditions

Update this document and the page-policy matrix before:

- making the Pet visible on an authenticated route;
- moving the Login mount away from `AuthGate`;
- introducing a second global host;
- restoring autonomous movement or timer ownership;
- changing the canonical app canvas or persistence owner.
